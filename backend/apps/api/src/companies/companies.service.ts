import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';

@Injectable()
export class CompaniesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(requestUser: AuthenticatedUser) {
    return this.prisma.company.findMany({
      where:
        requestUser.role === Role.ADMIN
          ? undefined
          : { id: requestUser.companyId ?? '__no-company__' },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: {
            users: true,
            lots: true,
          },
        },
      },
    });
  }

  async findOne(id: string, requestUser: AuthenticatedUser) {
    const company = await this.prisma.company.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            users: true,
            lots: true,
          },
        },
      },
    });

    if (!company) {
      throw new NotFoundException('Company not found.');
    }

    if (
      requestUser.role !== Role.ADMIN &&
      requestUser.companyId !== company.id
    ) {
      throw new ForbiddenException('You cannot access another company.');
    }

    return company;
  }

  async create(dto: CreateCompanyDto) {
    const existing = await this.prisma.company.findUnique({
      where: { taxId: dto.taxId },
    });
    if (existing) {
      throw new ConflictException('Tax ID already exists.');
    }

    return this.prisma.company.create({
      data: {
        name: dto.name,
        taxId: dto.taxId,
        country: dto.country ?? 'EC',
      },
    });
  }

  async update(id: string, dto: UpdateCompanyDto) {
    const company = await this.prisma.company.findUnique({ where: { id } });
    if (!company) {
      throw new NotFoundException('Company not found.');
    }

    return this.prisma.company.update({
      where: { id },
      data: dto,
    });
  }
}
