import { ObjectType, Field, Int, InputType, PartialType } from '@nestjs/graphql';

@ObjectType()
export class UserObject {
  @Field(() => Int)
  id!: number;

  @Field()
  email!: string;

  @Field()
  name!: string;

  @Field()
  userType!: string;

  @Field({ nullable: true })
  provider?: string;

  @Field({ nullable: true })
  providerUserId?: string;

  @Field({ nullable: true })
  providerOrgId?: string;

  @Field(() => Int, { nullable: true })
  createdBy?: number;

  @Field(() => [DeveloperAssignedProjectObject], { nullable: true })
  assignedProjects?: DeveloperAssignedProjectObject[];

  @Field()
  createdAt!: Date;
}

@ObjectType()
export class DeveloperAssignedProjectObject {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field({ nullable: true })
  language?: string;

  @Field({ nullable: true })
  framework?: string;

  @Field({ nullable: true })
  status?: string;
}

@InputType()
export class CreateDeveloperInput {
  @Field()
  email!: string;

  @Field()
  password!: string;

  @Field()
  name!: string;

  @Field({ nullable: true })
  provider?: string;

  @Field({ nullable: true })
  providerUserId?: string;
}

@InputType()
export class UpdateDeveloperInput extends PartialType(CreateDeveloperInput) {
  @Field(() => Int)
  id!: number;
}

@ObjectType()
export class JoinRequestObject {
  @Field(() => Int)
  id!: number;

  @Field(() => Int)
  developerId!: number;

  @Field(() => Int)
  organizationId!: number;

  @Field()
  status!: string;

  @Field({ nullable: true })
  message?: string;

  @Field(() => UserObject, { nullable: true })
  developer?: UserObject;

  @Field(() => UserObject, { nullable: true })
  organization?: UserObject;

  @Field()
  createdAt!: Date;

  @Field()
  updatedAt!: Date;
}
