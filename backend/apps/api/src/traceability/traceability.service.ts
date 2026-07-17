import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { CreateWorkerHealthRecordDto } from './dto/create-worker-health-record.dto';

@Injectable()
export class TraceabilityService {
  constructor(private readonly prisma: PrismaService) {}

  async createHealthRecord(
    lotId: string,
    dto: CreateWorkerHealthRecordDto,
    requestUser: AuthenticatedUser,
  ) {
    const lot = await this.prisma.lot.findUnique({ where: { id: lotId } });
    if (!lot) {
      throw new NotFoundException('Lot not found.');
    }

    this.assertCanAccessCompany(lot.companyId, requestUser);

    const worker = await this.prisma.user.findUnique({
      where: { id: dto.workerId },
    });
    if (!worker) {
      throw new NotFoundException('Worker not found.');
    }

    if (!worker.companyId || worker.companyId !== lot.companyId) {
      throw new ForbiddenException('Worker belongs to another company.');
    }

    return this.prisma.$transaction(async (tx) => {
      const record = await tx.workerHealthRecord.create({
        data: {
          lotId,
          workerId: dto.workerId,
          temperature: dto.temperature,
          hasSymptoms: dto.hasSymptoms,
          symptoms: dto.symptoms,
          hasHandWounds: dto.hasHandWounds,
          handWoundsDesc: dto.handWoundsDesc,
          isFitForWork: dto.isFitForWork,
          recordedById: requestUser.sub,
        },
        include: {
          worker: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          recordedBy: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      });
      await tx.report.updateMany({
        where: { lotId, supersededAt: null },
        data: { supersededAt: new Date() },
      });
      return record;
    });
  }

  async getLotTrace(lotId: string, requestUser: AuthenticatedUser) {
    const lot = await this.prisma.lot.findUnique({
      where: { id: lotId },
      include: {
        company: true,
        photos: true,
        inspections: {
          orderBy: { createdAt: 'desc' },
        },
        lotMarketStatuses: {
          orderBy: { market: 'asc' },
        },
        reports: {
          orderBy: { generatedAt: 'desc' },
          include: {
            blockchainAnchor: true,
          },
        },
        workerHealthRecords: {
          orderBy: { recordedAt: 'desc' },
          include: {
            worker: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
            recordedBy: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
      },
    });

    if (!lot) {
      throw new NotFoundException('Lot not found.');
    }

    this.assertCanAccessCompany(lot.companyId, requestUser);
    return lot;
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
        'You cannot access traceability from another company.',
      );
    }
  }
}
