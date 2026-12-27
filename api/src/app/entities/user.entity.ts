import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, OneToMany } from 'typeorm';
import { ProjectError } from './project-error.entity';

@Entity()
export class User {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ unique: true })
  email!: string;

  @Column({ select: false })
  password!: string;

  @Column()
  name!: string;

  @Column({ name: 'user_type', default: 'dev' })
  userType!: string;

  @Column({ name: 'created_by', nullable: true })
  createdBy!: number;

  @Column({ nullable: true })
  provider!: string;

  @Column({ name: 'provider_user_id', nullable: true })
  providerUserId!: string;

  @Column({ name: 'provider_org_id', nullable: true })
  providerOrgId!: string;

  @OneToMany(() => ProjectError, (error) => error.user)
  projectErrors!: ProjectError[];

  @CreateDateColumn()
  createdAt!: Date;
}
