import { Injectable, BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { User } from '../../entities/user.entity';
import { OrganizationJoinRequest } from '../../entities/organization-join-request.entity';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';

@Injectable()
export class UserRepository {
    constructor(
        @InjectRepository(User)
        private readonly repo: Repository<User>,
        @InjectRepository(OrganizationJoinRequest)
        private readonly joinRequestRepo: Repository<OrganizationJoinRequest>,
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
        return allDevs;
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

        if (dev) {
            if (dev.createdBy === orgId) {
                await this.repo.remove(dev);
            }
        }
        return true;
    }

    async requestJoinOrganization(developerId: number, orgId: number, message?: string) {
        const existing = await this.joinRequestRepo.findOne({
            where: { developerId, organizationId: orgId, status: 'PENDING' }
        });
        if (existing) throw new BadRequestException('Request already pending');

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