import { Injectable, BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { User } from '../../entities/user.entity';
import { OrganizationJoinRequest } from '../../entities/organization-join-request.entity';
import { UserOrganization } from '../../entities/user-organization.entity';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';

@Injectable()
export class UserRepository {
    constructor(
        @InjectRepository(User)
        private readonly repo: Repository<User>,
        @InjectRepository(OrganizationJoinRequest)
        private readonly joinRequestRepo: Repository<OrganizationJoinRequest>,
        @InjectRepository(UserOrganization)
        private readonly userOrgRepo: Repository<UserOrganization>,
    ) { }

    findByEmail(email: string) {
        return this.repo.findOne({
            where: { email },
            select: ['id', 'email', 'password', 'name', 'userType', 'createdBy']
        });
    }

    findAll() {
        return this.repo.find({ where: { userType: 'organization' } });
    }

    createUser(data: Partial<User>) {
        const user = this.repo.create(data);
        return this.repo.save(user);
    }

    /**
     * List all developers that belong to an organization.
     * A developer belongs to an org if their createdBy = orgId,
     * or if there is an APPROVED join request for them.
     */
    async listDevelopers(orgId: number) {
        // Developers directly created by this org
        const createdDevs = await this.repo.find({
            where: { userType: 'dev', createdBy: orgId },
        });

        // Developers who joined via approved request
        const approvedRequests = await this.joinRequestRepo.find({
            where: { organizationId: orgId, status: 'APPROVED' },
            relations: ['developer'],
        });
        const joinedDevs = approvedRequests.map((r) => r.developer).filter(Boolean);

        // Merge and deduplicate
        const allDevs = [...createdDevs];
        for (const dev of joinedDevs) {
            if (!allDevs.find((d) => d.id === dev.id)) {
                allDevs.push(dev);
            }
        }

        // Fetch all project assignments under this organization
        const orgAssignments = await this.userOrgRepo.find({
            where: { organizationId: orgId, isActive: true },
            relations: ['project'],
        });

        const devProjectMap = new Map<number, any[]>();
        for (const assignment of orgAssignments) {
            if (assignment.developerId && assignment.project) {
                const list = devProjectMap.get(assignment.developerId) || [];
                if (!list.some((p) => p.id === assignment.project.id)) {
                    list.push(assignment.project);
                }
                devProjectMap.set(assignment.developerId, list);
            }
        }

        for (const dev of allDevs) {
            (dev as any).assignedProjects = devProjectMap.get(dev.id) || [];
        }

        return allDevs;
    }

    async assignProjectsToDeveloper(orgId: number, developerId: number, projectIds: number[]) {
        // 1. Verify developer belongs to this organization
        const dev = await this.repo.findOne({ where: { id: developerId } });
        if (!dev) {
            throw new BadRequestException('Developer not found');
        }

        const isCreatedByOrg = dev.createdBy === orgId;
        const hasApprovedRequest = await this.joinRequestRepo.findOne({
            where: { developerId, organizationId: orgId, status: 'APPROVED' },
        });

        if (!isCreatedByOrg && !hasApprovedRequest) {
            throw new BadRequestException('Developer does not belong to this organization');
        }

        // 2. Find all projects belonging to this organization
        const orgProjects = await this.userOrgRepo.find({
            where: { organizationId: orgId },
            select: ['projectId'],
        });
        const orgProjectIds = new Set(orgProjects.map((p) => p.projectId));

        // Filter valid projects that belong to this organization
        const validProjectIds = projectIds.filter((pid) => orgProjectIds.has(pid));

        // 3. Find current assigned projects for this developer under this organization
        const currentAssignments = await this.userOrgRepo.find({
            where: { organizationId: orgId, developerId },
        });
        const currentActiveAssignments = currentAssignments.filter((a) => a.isActive !== false);
        const currentActiveAssignedIds = new Set(currentActiveAssignments.map((a) => a.projectId));
        const newProjectIdsSet = new Set(validProjectIds);

        // 4. Add or reactivate assignments: orgid + projectid + devid (isActive: true)
        const toAdd = validProjectIds.filter((pid) => !currentActiveAssignedIds.has(pid));
        for (const pid of toAdd) {
            const existingInactive = currentAssignments.find((a) => a.projectId === pid);
            if (existingInactive) {
                existingInactive.isActive = true;
                await this.userOrgRepo.save(existingInactive);
            } else {
                const entry = this.userOrgRepo.create({
                    organizationId: orgId,
                    projectId: pid,
                    developerId,
                    isActive: true,
                });
                await this.userOrgRepo.save(entry);
            }
        }

        // 5. Deactivate deselected assignments
        const toDeactivate = currentActiveAssignments.filter((a) => !newProjectIdsSet.has(a.projectId));
        for (const entry of toDeactivate) {
            entry.isActive = false;
            await this.userOrgRepo.save(entry);
        }

        return true;
    }

    async createDeveloperForOrg(data: Partial<User>, orgId: number) {
        let user = await this.repo.findOne({ where: { email: data.email } });
        if (!user) {
            user = this.repo.create({ ...data, userType: 'dev', createdBy: orgId });
            user = await this.repo.save(user);
        }
        return user;
    }

    async updateDeveloper(id: number, data: Partial<User>) {
        await this.repo.update(id, data);
        return this.repo.findOne({ where: { id } });
    }

    async removeDeveloperFromOrg(developerId: number, orgId: number) {
        const dev = await this.repo.findOne({ where: { id: developerId } });

        if (!dev) {
            throw new BadRequestException('Developer not found');
        }

        // Set is_active = false on user_organizations table (findout by devid + orgid)
        await this.userOrgRepo.update(
            { developerId, organizationId: orgId },
            { isActive: false }
        );

        if (dev.createdBy === orgId) {
            // Created by this org: remove user completely from DB
            await this.repo.remove(dev);
        } else {
            // Self-registered developer:
            // 1. Update APPROVED join request to REMOVED status
            await this.joinRequestRepo.update(
                { developerId, organizationId: orgId, status: 'APPROVED' },
                { status: 'REMOVED' }
            );
        }
        return true;
    }

    async requestJoinOrganization(developerId: number, orgId: number, message?: string) {
        const existingRequests = await this.joinRequestRepo.find({
            where: { developerId, organizationId: orgId },
            order: { createdAt: 'DESC' }
        });

        if (existingRequests.length > 0) {
            const approved = existingRequests.find((r) => r.status?.toUpperCase() === 'APPROVED');
            if (approved) {
                throw new BadRequestException('Request already approved');
            }

            const pending = existingRequests.find((r) => r.status?.toUpperCase() === 'PENDING');
            if (pending) {
                throw new BadRequestException('Request already pending');
            }

            const rejected = existingRequests.find((r) => r.status?.toUpperCase() === 'REJECTED');
            if (rejected) {
                throw new BadRequestException('Request already rejected');
            }
        }

        // If previously REMOVED, reuse and reset to PENDING
        const removedRequest = existingRequests.find((r) => r.status?.toUpperCase() === 'REMOVED');
        if (removedRequest) {
            removedRequest.status = 'PENDING';
            removedRequest.message = message;
            return this.joinRequestRepo.save(removedRequest);
        }

        const request = this.joinRequestRepo.create({
            developerId,
            organizationId: orgId,
            message,
        });
        return this.joinRequestRepo.save(request);
    }

    async listPendingRequests(orgId: number) {
        return this.joinRequestRepo.find({
            where: { organizationId: orgId, status: 'PENDING' },
            relations: ['developer']
        });
    }

    async listDeveloperJoinRequests(developerId: number) {
        return this.joinRequestRepo.find({
            where: { developerId },
            relations: ['organization', 'developer'],
            order: { createdAt: 'DESC' }
        });
    }

    async approveJoinRequest(requestId: number, orgId: number) {
        const request = await this.joinRequestRepo.findOne({ where: { id: requestId, organizationId: orgId } });
        if (!request) throw new BadRequestException('Request not found');

        request.status = 'APPROVED';
        await this.joinRequestRepo.save(request);
        return true;
    }

    async rejectJoinRequest(requestId: number, orgId: number) {
        const request = await this.joinRequestRepo.findOne({ where: { id: requestId, organizationId: orgId } });
        if (!request) throw new BadRequestException('Request not found');

        request.status = 'REJECTED';
        await this.joinRequestRepo.save(request);
        return true;
    }
}
