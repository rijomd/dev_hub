import { Resolver, Query, Mutation, Args, Context, Int, ResolveField, Parent, Subscription } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';

import { GqlJwtAuthGuard } from '../auth/gql-jwt-auth.guard';
import { ProjectsRepository } from './projects.repository';
import { ProjectObject, CreateProjectInput, UpdateProjectInput, ProjectErrorObject, ProjectErrorsPage, ProjectErrorsArgs } from './projects.types';
import { ProjectService } from './project.service';
import { ProjectsPubSub } from './projects.pubsub';

@Resolver(() => ProjectObject)
export class ProjectsResolver {
  constructor(
    private readonly projectsRepository: ProjectsRepository,
    private readonly projectService: ProjectService,
    private readonly pubSub: ProjectsPubSub,
  ) { }

  @UseGuards(GqlJwtAuthGuard)
  @Query(() => [ProjectObject], { description: 'Get all projects for the authenticated user' })
  projects(@Context() context: any): Promise<ProjectObject[]> {
    const { userId, userType } = context.req.user;
    return this.projectsRepository.getProjects(userId, userType) as unknown as Promise<ProjectObject[]>;
  }

  @UseGuards(GqlJwtAuthGuard)
  @Query(() => ProjectErrorsPage, { description: 'Get paginated project errors for the authenticated user' })
  projectErrors(
    @Context() context: any,
    @Args() args: ProjectErrorsArgs,
  ): Promise<ProjectErrorsPage> {
    const userId: number = context.req.user.userId;
    return this.projectsRepository.getErrors(userId, args.first ?? 20, args.after);
  }

  @UseGuards(GqlJwtAuthGuard)
  @Mutation(() => ProjectObject, { description: 'Create a new project' })
  createProject(
    @Args('input') input: CreateProjectInput,
    @Context() context: any,
  ): Promise<ProjectObject> {
    const { userId, userType } = context.req.user;
    return this.projectsRepository.createProject(input, userId, userType) as unknown as Promise<ProjectObject>;
  }

  @UseGuards(GqlJwtAuthGuard)
  @Mutation(() => ProjectObject, { description: 'Update an existing project' })
  updateProject(
    @Args('id', { type: () => Int }) id: number,
    @Args('input') input: UpdateProjectInput,
    @Context() context: any,
  ): Promise<ProjectObject> {
    const { userId, userType } = context.req.user;
    return this.projectsRepository.updateProject(id, input, userId, userType) as unknown as Promise<ProjectObject>;
  }

  @UseGuards(GqlJwtAuthGuard)
  @Mutation(() => Boolean, { description: 'Delete a project by ID' })
  deleteProject(
    @Args('id', { type: () => Int }) id: number,
    @Context() context: any,
  ): Promise<boolean> {
    const { userId, userType } = context.req.user;
    return this.projectsRepository.deleteProject(id, userId, userType);
  }

  @ResolveField(() => Int)
  uptime(@Parent() project: ProjectObject) {
    return 100;
  }

  @UseGuards(GqlJwtAuthGuard)
  @Mutation(() => ProjectObject)
  runProject(
    @Args('id', { type: () => Int }) id: number,
    @Context() context: any,
  ) {
    const { userId, userType } = context.req.user;
    return this.projectService.run(id, userId, userType) as unknown as Promise<ProjectObject>;
  }

  @UseGuards(GqlJwtAuthGuard)
  @Mutation(() => ProjectObject)
  stopProject(
    @Args('id', { type: () => Int }) id: number,
    @Context() context: any,
  ) {
    const userId = context.req.user.userId;
    return this.projectService.stop(id, userId) as unknown as Promise<ProjectObject>;
  }

  @UseGuards(GqlJwtAuthGuard)
  @Mutation(() => ProjectObject)
  buildProject(
    @Args('id', { type: () => Int }) id: number,
    @Context() context: any,
  ) {
    const { userId, userType } = context.req.user;
    return this.projectService.build(id, userId, userType) as unknown as Promise<ProjectObject>;
  }

  @UseGuards(GqlJwtAuthGuard)
  @Mutation(() => ProjectObject, { description: 'Restart a running or errored project' })
  restartProject(
    @Args('id', { type: () => Int }) id: number,
    @Context() context: any,
  ) {
    const { userId, userType } = context.req.user;
    return this.projectService.restart(id, userId, userType) as unknown as Promise<ProjectObject>;
  }

  @UseGuards(GqlJwtAuthGuard)
  @Mutation(() => ProjectObject, { description: 'Install a git project locally' })
  installProject(
    @Args('id', { type: () => Int }) id: number,
    @Args('localPath') localPath: string,
    @Context() context: any,
  ) {
    const { userId, userType } = context.req.user;
    return this.projectService.install(id, localPath, userId, userType) as unknown as Promise<ProjectObject>;
  }

  // ← UI subscribes to this for live badge updates
  @Subscription(() => ProjectObject, {
    filter: (payload, variables) =>
      payload.projectStatusChanged.id === variables.id,
  })
  projectStatusChanged(@Args('id', { type: () => Int }) id: number) {
    return this.pubSub.asyncIterator('PROJECT_STATUS_CHANGED');
  }

}

@Resolver(() => ProjectErrorObject)
export class ProjectErrorResolver {
  @ResolveField(() => String, { nullable: true })
  details(@Parent() error: ProjectErrorObject) {
    if (error.details) {
      return typeof error.details === 'string' ? error.details : JSON.stringify(error.details);
    }
    return null;
  }
}
