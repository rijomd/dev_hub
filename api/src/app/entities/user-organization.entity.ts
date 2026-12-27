import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  type Relation,
} from 'typeorm';
import { User } from './user.entity';
import { Project } from './project.entity';

/**
 * user_organizations junction table.
 *
 * For a developer-created project:  developerId = user.id, organizationId = null
 * For an org-created project:       organizationId = user.id, developerId = null
 */
@Entity('user_organizations')
export class UserOrganization {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'project_id' })
  projectId!: number;

  @Column({ name: 'developer_id', nullable: true })
  developerId?: number;

  @Column({ name: 'organization_id', nullable: true })
  organizationId?: number;

  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @Column({ name: 'local_path', nullable: true })
  localPath?: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project!: Relation<Project>;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'developer_id' })
  developer?: Relation<User>;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'organization_id' })
  organization?: Relation<User>;

  @CreateDateColumn()
  createdAt!: Date;
}
