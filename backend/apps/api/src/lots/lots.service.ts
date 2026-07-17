import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLotDto } from './dto/create-lot.dto';
import { ListLotsQueryDto } from './dto/list-lots-query.dto';
import { UpdateLotDto } from './dto/update-lot.dto';

@Injectable()
export class LotsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: ListLotsQueryDto, requestUser: AuthenticatedUser) {
    const companyId = this.resolveCompanyScope(query.companyId, requestUser);

    return this.prisma.lot.findMany({
      where: {
        companyId: companyId ?? undefined,
        status: query.status,
        species: query.species,
      },
      include: {
        company: true,
        _count: {
          select: {
            inspections: true,
            reports: true,
            photos: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, requestUser: AuthenticatedUser) {
    const lot = await this.prisma.lot.findUnique({
      where: { id },
      include: {
        company: true,
        photos: true,
        lotMarketStatuses: true,
      },
    });

    if (!lot) {
      throw new NotFoundException('Lot not found.');
    }

    this.assertCanAccessCompany(lot.companyId, requestUser);
    return lot;
  }

  async create(dto: CreateLotDto, requestUser: AuthenticatedUser) {
    const companyId = this.resolveCompanyScope(dto.companyId, requestUser);

    if (!companyId) {
      throw new ForbiddenException('Company is required to create a lot.');
    }

    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
    });
    if (!company) {
      throw new NotFoundException('Company not found.');
    }

    const existing = await this.prisma.lot.findUnique({
      where: { batchCode: dto.batchCode },
    });
    if (existing) {
      throw new ConflictException('Batch code already exists.');
    }

    return this.prisma.lot.create({
      data: {
        batchCode: dto.batchCode,
        companyId,
        species: dto.species,
        weightKg: dto.weightKg,
        originFarm: dto.originFarm,
        harvestDate: dto.harvestDate ? new Date(dto.harvestDate) : undefined,
        containerId: dto.containerId,
        destinationPort: dto.destinationPort,
        status: dto.status,
        notes: dto.notes,
      },
      include: {
        company: true,
      },
    });
  }

  async update(id: string, dto: UpdateLotDto, requestUser: AuthenticatedUser) {
    const existing = await this.prisma.lot.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Lot not found.');
    }

    this.assertCanAccessCompany(existing.companyId, requestUser);

    if (dto.batchCode && dto.batchCode !== existing.batchCode) {
      const duplicate = await this.prisma.lot.findUnique({
        where: { batchCode: dto.batchCode },
      });
      if (duplicate) {
        throw new ConflictException('Batch code already exists.');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const lot = await tx.lot.update({
        where: { id },
        data: {
          batchCode: dto.batchCode,
          species: dto.species,
          weightKg: dto.weightKg,
          originFarm: dto.originFarm,
          harvestDate: dto.harvestDate ? new Date(dto.harvestDate) : undefined,
          containerId: dto.containerId,
          destinationPort: dto.destinationPort,
          status: dto.status,
          notes: dto.notes,
        },
        include: { company: true },
      });
      await tx.report.updateMany({
        where: { lotId: id, supersededAt: null },
        data: { supersededAt: new Date() },
      });
      return lot;
    });
  }

  private resolveCompanyScope(
    companyId: string | undefined,
    requestUser: AuthenticatedUser,
  ) {
    if (requestUser.role === Role.ADMIN) {
      return companyId;
    }

    if (!requestUser.companyId) {
      throw new ForbiddenException('User does not belong to a company.');
    }

    if (companyId && companyId !== requestUser.companyId) {
      throw new ForbiddenException(
        'You cannot access lots from another company.',
      );
    }

    return requestUser.companyId;
  }

  private assertCanAccessCompany(
    companyId: string,
    requestUser: AuthenticatedUser,
  ) {
    if (requestUser.role === Role.ADMIN) {
      return;
    }

    if (!requestUser.companyId || requestUser.companyId !== companyId) {
      throw new ForbiddenException(
        'You cannot access lots from another company.',
      );
    }
  }
}
