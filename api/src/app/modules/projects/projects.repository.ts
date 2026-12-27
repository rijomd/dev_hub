import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan } from 'typeorm';
import { Project, ProjectStatus } from '../../entities/project.entity';
import { ProjectError } from '../../entities/project-error.entity';
import { User } from '../../entities/user.entity';
import { UserOrganization } from '../../entities/user-organization.entity';
import { CreateProjectInput, UpdateProjectInput, ProjectErrorEdge, ProjectErrorsPage } from './projects.types';

@Injectable()
export class ProjectsRepository {
  constructor(
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    @InjectRepository(ProjectError)
    private readonly errorRepo: Repository<ProjectError>,
    @InjectRepository(UserOrganization)
    private readonly userOrgRepo: Repository<UserOrganization>,
  ) { }

  /**
   * Get all projects for a user.
   * If the user is a developer → lookup via developer_id in user_organizations.
   * If the user is an organization → lookup via organization_id in user_organizations.
   */
  async getProjects(userId: number, userType: string): Promise<Project[]> {
    const whereKey = userType === 'organization' ? 'organizationId' : 'developerId';

    const userOrgs = await this.userOrgRepo.find({
      where: { [whereKey]: userId, isActive: true },
      relations: ['project', 'organization'],
      order: { createdAt: 'DESC' },
    });

    const seen = new Set<number>();
    const projects: Project[] = [];
    for (const uo of userOrgs) {
      if (uo.project && !seen.has(uo.project.id)) {
        seen.add(uo.project.id);
        const p = uo.project as any;

        if (userType === 'dev' && uo.organizationId) {
          p.addedByOrg = true;
          p.organizationId = uo.organizationId;
          p.organizationName = uo.organization?.name || `Organization #${uo.organizationId}`;
          if (uo.localPath) {
            p.localPath = uo.localPath;
            p.isLocal = true;
          } else {
            p.localPath = null;
          }
          p.isInstalled = Boolean(uo.localPath);
        } else {
          p.addedByOrg = false;
          p.isInstalled = Boolean(p.localPath || p.isLocal);
        }

        projects.push(p);
      }
    }
    return projects;
  }

  async getErrors(userId: number, first: number = 20, after?: string): Promise<ProjectErrorsPage> {
    const limit = first + 1;
    const where: any = { user: { id: userId } };

    if (after) {
      const decoded = Buffer.from(after, 'base64').toString('utf8');
      where.timestamp = LessThan(new Date(decoded));
    }

    const rows = await this.errorRepo.find({
      where,
      order: { timestamp: 'DESC' },
      relations: ['project'],
      take: limit,
    });

    const hasNextPage = rows.length === limit;
    const items = hasNextPage ? rows.slice(0, first) : rows;

    const edges: ProjectErrorEdge[] = items.map((item) => ({
      cursor: Buffer.from(item.timestamp.toISOString()).toString('base64'),
      node: item as any,
    }));

    const endCursor = edges.length > 0 ? edges[edges.length - 1].cursor : undefined;

    return {
      edges,
      pageInfo: { hasNextPage, endCursor },
    };
  }

  /**
   * Get a project by ID for a user.
   * Checks ownership via user_organizations (by developerId or organizationId).
   */
  async getProjectById(projectId: number, userId: number, userType: string): Promise<Project | null> {
    const whereKey = userType === 'organization' ? 'organizationId' : 'developerId';

    const userOrg = await this.userOrgRepo.findOne({
      where: { projectId, [whereKey]: userId, isActive: true },
      relations: ['project', 'organization'],
    });

    if (!userOrg?.project) return null;

    const p = userOrg.project as any;
    if (userType === 'dev' && userOrg.organizationId) {
      p.addedByOrg = true;
      p.organizationId = userOrg.organizationId;
      p.organizationName = userOrg.organization?.name || `Organization #${userOrg.organizationId}`;
      if (userOrg.localPath) {
        p.localPath = userOrg.localPath;
        p.isLocal = true;
      } else {
        p.localPath = null;
      }
      p.isInstalled = Boolean(userOrg.localPath);
    } else {
      p.addedByOrg = false;
      p.isInstalled = Boolean(p.localPath || p.isLocal);
    }

    return p;
  }

  // auto throw 404
  async getProjectByIdorFail(projectId: number): Promise<Project> {
    return await this.projectRepo.findOneByOrFail({ id: projectId });
  }

  async updateProjectStatus(id: number, status: ProjectStatus): Promise<void> {
    await this.projectRepo.update(id, { status });
  }

  async updateLocalPath(projectId: number, userId: number, localPath: string): Promise<void> {
    await this.userOrgRepo.update(
      { projectId, developerId: userId },
      { localPath }
    );
    await this.projectRepo.update(projectId, { localPath, isLocal: true });
  }

  /**
   * Called once on server start-up.
   * Any project still marked as STARTING / RUNNING / STOPPING / BUILDING
   * belongs to a previous server session — no child process is alive for them.
   * Reset them all to STOPPED so the UI and the procs-Map are consistent.
   */
  async resetStaleProjects(): Promise<number> {
    const staleStatuses: ProjectStatus[] = [
      ProjectStatus.STARTING,
      ProjectStatus.RUNNING,
      ProjectStatus.STOPPING,
      ProjectStatus.BUILDING,
    ];
    const result = await this.projectRepo
      .createQueryBuilder()
      .update(Project)
      .set({ status: ProjectStatus.STOPPED })
      .where('status IN (:...statuses)', { statuses: staleStatuses })
      .execute();
    return result.affected ?? 0;
  }

  /**
   * Create a project and link it to the creating user via user_organizations.
   * - dev user  → developerId set, organizationId null
   * - org user  → organizationId set, developerId null
   */
  async createProject(input: CreateProjectInput, userId: number, userType: string): Promise<Project> {
    if (userType === 'organization') {
      if (!input.gitUrl) {
        throw new BadRequestException('Git URL is required for organization projects');
      }
      input.isLocal = false;
      input.localPath = undefined;
    } else {
      if (input.isLocal && !input.localPath) {
        throw new BadRequestException('Local path is required for local projects');
      }
      if (!input.isLocal && !input.gitUrl) {
        throw new BadRequestException('Git URL is required for remote projects');
      }
    }

    // 1. Create the project (no user FK on project itself)
    const project = this.projectRepo.create({
      ...input,
      status: ProjectStatus.STOPPED,
    });
    const savedProject = await this.projectRepo.save(project);

    // 2. Create user_organizations record
    const userOrgData: Partial<UserOrganization> = {
      projectId: savedProject.id,
      isActive: true,
    };

    if (userType === 'organization') {
      userOrgData.organizationId = userId;
    } else {
      userOrgData.developerId = userId;
    }

    const userOrg = this.userOrgRepo.create(userOrgData);
    await this.userOrgRepo.save(userOrg);

    return savedProject;
  }

  async updateProject(id: number, input: UpdateProjectInput, userId: number, userType: string): Promise<Project> {
    const project = await this.getProjectById(id, userId, userType);

    if (!project) {
      throw new NotFoundException(`Project #${id} not found`);
    }

    Object.assign(project, input);
    return this.projectRepo.save(project);
  }

  async deleteProject(id: number, userId: number, userType: string): Promise<boolean> {
    const project = await this.getProjectById(id, userId, userType);

    if (!project) {
      throw new NotFoundException(`Project #${id} not found`);
    }

    await this.projectRepo.remove(project);
    return true;
  }

  async logError(projectId: number, userId: number, action: string, message: string, details?: any): Promise<ProjectError> {
    const error = this.errorRepo.create({
      project: { id: projectId } as Project,
      user: { id: userId } as User,
      action,
      message,
      details,
    });
    return this.errorRepo.save(error);
  }
}
