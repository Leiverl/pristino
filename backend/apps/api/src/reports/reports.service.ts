import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { createHash } from 'crypto';
import QRCode from 'qrcode';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async createForLot(lotId: string, requestUser: AuthenticatedUser) {
    const lot = await this.prisma.lot.findUnique({
      where: { id: lotId },
      include: {
        company: true,
        inspections: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        lotMarketStatuses: {
          orderBy: { market: 'asc' },
        },
      },
    });

    if (!lot) {
      throw new NotFoundException('Lot not found.');
    }

    this.assertCanAccessCompany(lot.companyId, requestUser);

    const latestInspection = lot.inspections[0];
    if (!latestInspection) {
      throw new NotFoundException('Lot does not have inspections yet.');
    }

    const reportPayload = {
      lot: {
        id: lot.id,
        batchCode: lot.batchCode,
        species: lot.species,
        weightKg: lot.weightKg,
        originFarm: lot.originFarm,
        destinationPort: lot.destinationPort,
      },
      company: {
        id: lot.company.id,
        name: lot.company.name,
        taxId: lot.company.taxId,
      },
      inspection: {
        id: latestInspection.id,
        status: latestInspection.status,
        wssvDetected: latestInspection.wssvDetected,
        wssvConfidence: latestInspection.wssvConfidence,
        wssvLesionCount: latestInspection.wssvLesionCount,
        metabisulfiteEstimated: latestInspection.metabisulfiteEstimated,
        metabisulfiteMin: latestInspection.metabisulfiteMin,
        metabisulfiteMax: latestInspection.metabisulfiteMax,
      },
      markets: lot.lotMarketStatuses,
      generatedAt: new Date().toISOString(),
    };

    const hash = createHash('sha256')
      .update(JSON.stringify(reportPayload))
      .digest('hex');

    const publicReportBaseUrl =
      this.configService.get<string>('PUBLIC_REPORT_BASE_URL') ??
      'http://localhost:3000/public/report';
    const publicReportUrl = `${publicReportBaseUrl}/${hash}`;

    const qrData = JSON.stringify({
      v: 1,
      lotId: lot.id,
      batchCode: lot.batchCode,
      company: lot.company.name,
      generatedAt: reportPayload.generatedAt,
      url: publicReportUrl,
    });

    const qrImageUrl = await QRCode.toDataURL(qrData);

    const report = await this.prisma.report.create({
      data: {
        lotId,
        generatedById: requestUser.sub,
        hash,
        qrData,
        qrImageUrl,
      },
    });

    await this.prisma.lot.update({
      where: { id: lotId },
      data: { status: 'REPORTED' },
    });

    return {
      ...report,
      publicReportUrl,
      summary: reportPayload,
    };
  }

  async findOne(id: string, requestUser: AuthenticatedUser) {
    const report = await this.prisma.report.findUnique({
      where: { id },
      include: {
        blockchainAnchor: true,
        lot: {
          include: {
            company: true,
            lotMarketStatuses: true,
            workerHealthRecords: true,
            inspections: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
      },
    });

    if (!report) {
      throw new NotFoundException('Report not found.');
    }

    this.assertCanAccessCompany(report.lot.companyId, requestUser);
    return report;
  }

  async findPublicByHash(hash: string) {
    const report = await this.prisma.report.findFirst({
      where: { hash },
      include: {
        blockchainAnchor: true,
        lot: {
          include: {
            company: true,
            lotMarketStatuses: true,
            workerHealthRecords: true,
            inspections: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
      },
    });

    if (!report) {
      throw new NotFoundException('Public report not found.');
    }

    return report;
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
        'You cannot access reports from another company.',
      );
    }
  }
}
