import {
  BadRequestException,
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

    const healthRecord = this.validateHealthRecord(dto);

    const worker = await this.prisma.user.findUnique({
      where: { id: healthRecord.workerId },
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
          workerId: healthRecord.workerId,
          temperature: dto.temperature,
          hasSymptoms: dto.hasSymptoms,
          symptoms: healthRecord.symptoms,
          hasHandWounds: dto.hasHandWounds,
          handWoundsDesc: healthRecord.handWoundsDesc,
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
          include: {
            laboratoryEvidence: {
              include: {
                analyses: {
                  orderBy: [{ analyte: 'asc' }, { analyzedAt: 'asc' }],
                },
              },
            },
          },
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

  private validateHealthRecord(dto: CreateWorkerHealthRecordDto) {
    const workerId = dto.workerId.trim();
    const symptoms = dto.symptoms?.trim();
    const handWoundsDesc = dto.handWoundsDesc?.trim();

    if (!workerId) {
      throw new BadRequestException('Worker id is required.');
    }
    if (dto.hasSymptoms && !symptoms) {
      throw new BadRequestException(
        'Symptoms description is required when symptoms are present.',
      );
    }
    if (dto.hasHandWounds && !handWoundsDesc) {
      throw new BadRequestException(
        'Hand wounds description is required when hand wounds are present.',
      );
    }
    if (dto.isFitForWork && (dto.hasSymptoms || dto.hasHandWounds)) {
      throw new BadRequestException(
        'A worker with symptoms or hand wounds cannot be fit for work.',
      );
    }

    return { workerId, symptoms, handWoundsDesc };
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
