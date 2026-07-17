import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { hash } from 'bcryptjs';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { stripPasswordHash } from './user-response.util';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUserDto) {
    const email = dto.email.toLowerCase();
    const duplicate = await this.prisma.user.findUnique({ where: { email } });
    if (duplicate) {
      throw new ConflictException('Email already in use.');
    }

    if (dto.companyId) {
      const company = await this.prisma.company.findUnique({
        where: { id: dto.companyId },
      });
      if (!company) {
        throw new NotFoundException('Company not found.');
      }
    }

    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash: await hash(dto.password, 12),
        name: dto.name,
        role: dto.role,
        companyId: dto.companyId,
        phone: dto.phone,
      },
      include: { company: true },
    });

    return stripPasswordHash(user);
  }

  async findAll(requestUser: AuthenticatedUser) {
    if (requestUser.role !== Role.ADMIN && !requestUser.companyId) {
      throw new ForbiddenException('User does not belong to a company.');
    }

    const users = await this.prisma.user.findMany({
      where:
        requestUser.role === Role.ADMIN
          ? undefined
          : { companyId: requestUser.companyId },
      include: {
        company: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return users.map(stripPasswordHash);
  }

  async findOne(id: string, requestUser: AuthenticatedUser) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { company: true },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    this.assertCanAccessUser(user.companyId, requestUser);
    return stripPasswordHash(user);
  }

  async update(id: string, dto: UpdateUserDto, requestUser: AuthenticatedUser) {
    const existing = await this.prisma.user.findUnique({ where: { id } });

    if (!existing) {
      throw new NotFoundException('User not found.');
    }

    this.assertCanAccessUser(existing.companyId, requestUser);

    if (dto.email && dto.email !== existing.email) {
      const duplicate = await this.prisma.user.findUnique({
        where: { email: dto.email.toLowerCase() },
      });
      if (duplicate) {
        throw new ConflictException('Email already in use.');
      }
    }

    if (requestUser.role !== Role.ADMIN) {
      if (dto.role && dto.role !== existing.role) {
        throw new ForbiddenException('Only admins can change user roles.');
      }
      if (dto.companyId !== undefined && dto.companyId !== existing.companyId) {
        throw new ForbiddenException(
          'Only admins can change company assignments.',
        );
      }
    }

    const user = await this.prisma.user.update({
      where: { id },
      data: {
        ...dto,
        email: dto.email?.toLowerCase(),
      },
      include: { company: true },
    });

    return stripPasswordHash(user);
  }

  private assertCanAccessUser(
    companyId: string | null,
    requestUser: AuthenticatedUser,
  ) {
    if (requestUser.role === Role.ADMIN) {
      return;
    }

    if (!requestUser.companyId || requestUser.companyId !== companyId) {
      throw new ForbiddenException(
        'You cannot access users from another company.',
      );
    }
  }
}
