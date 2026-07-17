import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { createHash, createHmac } from 'crypto';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly storage: StorageService,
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
        workerHealthRecords: true,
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
      workerHealthRecords: lot.workerHealthRecords.map((record) => ({
        temperature: record.temperature,
        hasSymptoms: record.hasSymptoms,
        hasHandWounds: record.hasHandWounds,
        isFitForWork: record.isFitForWork,
        recordedAt: record.recordedAt,
      })),
      generatedAt: new Date().toISOString(),
    };

    const hash = createHash('sha256')
      .update(JSON.stringify(reportPayload))
      .digest('hex');

    const publicReportBaseUrl = (
      this.configService.get<string>('PUBLIC_REPORT_BASE_URL') ??
      'http://localhost:3000/public/report'
    ).replace(/\/+$/, '');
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

    let report = await this.prisma.report.create({
      data: {
        lotId,
        generatedById: requestUser.sub,
        hash,
        qrData,
        qrImageUrl,
      },
    });

    const pdf = await this.createPdf(reportPayload, qrImageUrl, hash);
    const reportUrl = await this.storage.upload(
      `reports/${lot.id}/${report.id}.pdf`,
      pdf,
      'application/pdf',
    );
    report = await this.prisma.report.update({
      where: { id: report.id },
      data: { reportUrl },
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
            workerHealthRecords: {
              include: {
                worker: {
                  select: { id: true, name: true, email: true },
                },
              },
            },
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
    return {
      ...report,
      blockchainVerification: this.verifyAnchor(report.blockchainAnchor),
    };
  }

  private verifyAnchor(
    anchor: {
      method: string;
      signature: string | null;
      signedData: string | null;
      txHash: string | null;
      confirmedAt: Date | null;
    } | null,
  ) {
    if (!anchor) return false;
    if (anchor.method === 'POLYGON')
      return Boolean(anchor.txHash && anchor.confirmedAt);
    if (!anchor.signature || !anchor.signedData) return false;

    const secret =
      this.configService.get<string>('BLOCKCHAIN_PRIVATE_KEY') ??
      this.configService.get<string>('JWT_SECRET') ??
      'pristino-local-poesig';
    const expected = createHmac('sha256', secret)
      .update(anchor.signedData)
      .digest('hex');
    return expected === anchor.signature;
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
            workerHealthRecords: {
              select: {
                id: true,
                isFitForWork: true,
                recordedAt: true,
              },
            },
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

    return {
      ...report,
      blockchainVerification: this.verifyAnchor(report.blockchainAnchor),
    };
  }

  private createPdf(
    payload: {
      lot: { batchCode: string; species: string; weightKg: number };
      company: { name: string; taxId: string };
      inspection: {
        wssvDetected: boolean | null;
        metabisulfiteEstimated: number | null;
        metabisulfiteMin: number | null;
        metabisulfiteMax: number | null;
      };
      markets: Array<{
        market: string;
        trafficLight: string;
        reason: string | null;
      }>;
      generatedAt: string;
    },
    qrImageUrl: string,
    hash: string,
  ) {
    return new Promise<Buffer>((resolve, reject) => {
      const document = new PDFDocument({ margin: 48, size: 'A4' });
      const chunks: Buffer[] = [];
      document.on('data', (chunk: Buffer) => chunks.push(chunk));
      document.on('end', () => resolve(Buffer.concat(chunks)));
      document.on('error', reject);

      document.fontSize(24).text('PRISTINO', { continued: false });
      document
        .fontSize(11)
        .fillColor('#475569')
        .text('Reporte pre-exportacion');
      document.moveDown();
      document
        .fillColor('#0f172a')
        .fontSize(14)
        .text(`Lote: ${payload.lot.batchCode}`);
      document.fontSize(10).text(`Empresa: ${payload.company.name}`);
      document.text(`RUC: ${payload.company.taxId}`);
      document.text(`Especie: ${payload.lot.species}`);
      document.text(`Peso: ${payload.lot.weightKg} kg`);
      document.text(`Generado: ${payload.generatedAt}`);
      document.moveDown();
      document.fontSize(14).text('Inspeccion');
      document
        .fontSize(10)
        .text(
          `WSSV: ${payload.inspection.wssvDetected ? 'Detectado' : 'No detectado'}`,
        );
      document.text(
        `Metabisulfito: ${payload.inspection.metabisulfiteEstimated ?? 'N/A'} ppm (${payload.inspection.metabisulfiteMin ?? 'N/A'} - ${payload.inspection.metabisulfiteMax ?? 'N/A'})`,
      );
      document.moveDown();
      document.fontSize(14).text('Semaforo por mercado');
      for (const status of payload.markets) {
        document
          .fontSize(10)
          .text(
            `${status.market}: ${status.trafficLight} - ${status.reason ?? 'Sin observaciones'}`,
          );
      }
      document.moveDown();
      document.fontSize(8).fillColor('#64748b').text(`SHA-256: ${hash}`);

      const qrBase64 = qrImageUrl.split(',')[1];
      if (qrBase64) {
        document.image(Buffer.from(qrBase64, 'base64'), 390, 45, {
          width: 150,
        });
      }

      document.end();
    });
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
