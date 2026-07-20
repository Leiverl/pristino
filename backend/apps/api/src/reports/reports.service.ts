import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LabResultSource, LaboratoryEnvironment, Role } from '@prisma/client';
import { createHash, randomUUID, verify as verifySignature } from 'crypto';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { resolvePublicReportBaseUrl } from '../common/config/public-report-url';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { SemaphoreService } from '../semaphore/semaphore.service';
import { StorageService } from '../storage/storage.service';

type ReportSnapshot = {
  version: 3 | 4 | 5;
  generatedAt: string;
  disclaimer: {
    version: 'PRISTINO-SCI-1';
    es: string;
    en: string;
    ja: string;
    zh: string;
  };
  lot: {
    id: string;
    batchCode: string;
    species: string;
    weightKg: number;
    originFarm: string | null;
    destinationPort: string | null;
  };
  company: { id: string; name: string; taxId: string };
  inspection: {
    id: string;
    status: string;
    source: string;
    wssvDetected: boolean | null;
    wssvConfidence: number | null;
    wssvLesionCount: number | null;
    wssvModelVersion: string | null;
    metabisulfiteEstimated: number | null;
    metabisulfiteMin: number | null;
    metabisulfiteMax: number | null;
    metabisulfiteModelVersion: string | null;
    labConfirmed: boolean | null;
    labWssvResult: boolean | null;
    labMetabisulfite: number | null;
    labReportRef: string | null;
    labConfirmedAt: string | null;
    labResultSource: string | null;
    effectiveWssv: boolean | null;
    effectiveWssvSource: 'LABORATORY' | 'SCREENING';
    effectiveMetabisulfite: number | null;
    effectiveMetabisulfiteSource: 'LABORATORY' | 'SCREENING';
    laboratoryEvidence?: {
      laboratoryName: string;
      laboratoryCountryCode: string;
      accreditationBody: string | null;
      accreditationNumber: string | null;
      accreditationScope: string | null;
      certificateRef: string;
      certificateSha256: string;
      certificateIssuedAt: string;
      environment: string;
      analyses: Array<{
        analyte: string;
        sampleId: string;
        samplePart: string;
        samplePartDetail: string | null;
        sampleCollectedAt: string;
        sampleReceivedAt: string | null;
        analyzedAt: string;
        methodType: string;
        methodCode: string;
        methodName: string;
        methodVersion: string | null;
        numericResult: number | null;
        booleanResult: boolean | null;
        concentrationUnit: string | null;
        concentrationBasis: string | null;
        limitOfDetection: number | null;
        limitOfQuantification: number | null;
        uncertainty: number | null;
        targetGene: string | null;
        cycleThreshold: number | null;
      }>;
    } | null;
  };
  markets: Array<{
    market: string;
    trafficLight: string;
    reason: string | null;
    rule: {
      regulatoryVersion: string;
      sourceUrl: string | null;
      effectiveAt: string | null;
      maxMetabisulfitePpm: number | null;
      wssvRequired: boolean;
      approvalStatus: string;
      approvalSnapshotHash: string | null;
    } | null;
  }>;
  workerHealthRecords: Array<{
    id: string;
    isFitForWork: boolean;
    recordedAt: string;
  }>;
};

const SCIENTIFIC_DISCLAIMER = {
  version: 'PRISTINO-SCI-1',
  es: 'El cribado visual de metabisulfito no es una medicion quimica. Solo un resultado de laboratorio firmado constituye evidencia analitica; el estado por mercado depende ademas de reglas regulatorias verificadas.',
  en: 'Visual metabisulfite screening is not a chemical measurement. Only a signed laboratory result constitutes analytical evidence, and market status also depends on verified regulatory rules.',
  ja: 'メタ重亜硫酸塩の目視スクリーニングは化学測定ではありません。署名済みの検査機関結果のみが分析証拠となり、市場判定には検証済みの規制ルールも必要です。',
  zh: '焦亚硫酸盐目视筛查并非化学测量。只有经签名的实验室结果才构成分析证据，市场判定还必须依据经核验的监管规则。',
} as const;

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly storage: StorageService,
    private readonly semaphoreService: SemaphoreService,
  ) {}

  async createForLot(lotId: string, requestUser: AuthenticatedUser) {
    const accessLot = await this.prisma.lot.findUnique({
      where: { id: lotId },
      include: {
        inspections: {
          orderBy: [{ conductedAt: 'desc' }, { createdAt: 'desc' }],
          take: 1,
        },
      },
    });
    if (!accessLot) {
      throw new NotFoundException('Lot not found.');
    }
    this.assertCanAccessCompany(accessLot.companyId, requestUser);

    const latestInspection = accessLot.inspections[0];
    if (!latestInspection) {
      throw new NotFoundException('Lot does not have inspections yet.');
    }
    await this.semaphoreService.recalculateForInspection(latestInspection.id);

    const [lot, rules] = await Promise.all([
      this.prisma.lot.findUnique({
        where: { id: lotId },
        include: {
          company: true,
          inspections: {
            orderBy: [{ conductedAt: 'desc' }, { createdAt: 'desc' }],
            take: 1,
            include: {
              laboratoryEvidence: {
                include: { analyses: { orderBy: { analyte: 'asc' } } },
              },
            },
          },
          lotMarketStatuses: { orderBy: { market: 'asc' } },
          workerHealthRecords: { orderBy: { recordedAt: 'asc' } },
        },
      }),
      this.prisma.marketRule.findMany(),
    ]);
    if (!lot || !lot.inspections[0]) {
      throw new NotFoundException('Lot inspection data is unavailable.');
    }

    const inspection = lot.inspections[0];
    const laboratoryEvidenceIsTrusted =
      inspection.labConfirmed === true &&
      inspection.labResultSource === LabResultSource.SIGNED_WEBHOOK &&
      inspection.laboratoryEvidence?.environment ===
        LaboratoryEnvironment.PRODUCTION &&
      inspection.laboratoryEvidence.accreditationBody !== null &&
      inspection.laboratoryEvidence.accreditationNumber !== null;
    const hasLabWssv =
      laboratoryEvidenceIsTrusted && inspection.labWssvResult !== null;
    const hasLabMetabisulfite =
      laboratoryEvidenceIsTrusted && inspection.labMetabisulfite !== null;
    const generatedAt = new Date();
    const snapshot: ReportSnapshot = {
      version: 5,
      generatedAt: generatedAt.toISOString(),
      disclaimer: SCIENTIFIC_DISCLAIMER,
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
        id: inspection.id,
        status: inspection.status,
        source: inspection.source,
        wssvDetected: inspection.wssvDetected,
        wssvConfidence: inspection.wssvConfidence,
        wssvLesionCount: inspection.wssvLesionCount,
        wssvModelVersion: inspection.wssvModelVersion,
        metabisulfiteEstimated: inspection.metabisulfiteEstimated,
        metabisulfiteMin: inspection.metabisulfiteMin,
        metabisulfiteMax: inspection.metabisulfiteMax,
        metabisulfiteModelVersion: inspection.metabisulfiteModelVersion,
        labConfirmed: inspection.labConfirmed,
        labWssvResult: inspection.labWssvResult,
        labMetabisulfite: inspection.labMetabisulfite,
        labReportRef: inspection.labReportRef,
        labConfirmedAt: inspection.labConfirmedAt?.toISOString() ?? null,
        labResultSource: inspection.labResultSource,
        effectiveWssv: hasLabWssv
          ? inspection.labWssvResult
          : inspection.wssvDetected,
        effectiveWssvSource: hasLabWssv ? 'LABORATORY' : 'SCREENING',
        effectiveMetabisulfite: hasLabMetabisulfite
          ? inspection.labMetabisulfite
          : (inspection.metabisulfiteMax ?? inspection.metabisulfiteEstimated),
        effectiveMetabisulfiteSource: hasLabMetabisulfite
          ? 'LABORATORY'
          : 'SCREENING',
        laboratoryEvidence: inspection.laboratoryEvidence
          ? {
              laboratoryName: inspection.laboratoryEvidence.laboratoryName,
              laboratoryCountryCode:
                inspection.laboratoryEvidence.laboratoryCountryCode,
              accreditationBody:
                inspection.laboratoryEvidence.accreditationBody,
              accreditationNumber:
                inspection.laboratoryEvidence.accreditationNumber,
              accreditationScope:
                inspection.laboratoryEvidence.accreditationScope,
              certificateRef: inspection.laboratoryEvidence.certificateRef,
              certificateSha256:
                inspection.laboratoryEvidence.certificateSha256,
              certificateIssuedAt:
                inspection.laboratoryEvidence.certificateIssuedAt.toISOString(),
              environment: inspection.laboratoryEvidence.environment,
              analyses: inspection.laboratoryEvidence.analyses.map(
                (analysis) => ({
                  analyte: analysis.analyte,
                  sampleId: analysis.sampleId,
                  samplePart: analysis.samplePart,
                  samplePartDetail: analysis.samplePartDetail,
                  sampleCollectedAt: analysis.sampleCollectedAt.toISOString(),
                  sampleReceivedAt:
                    analysis.sampleReceivedAt?.toISOString() ?? null,
                  analyzedAt: analysis.analyzedAt.toISOString(),
                  methodType: analysis.methodType,
                  methodCode: analysis.methodCode,
                  methodName: analysis.methodName,
                  methodVersion: analysis.methodVersion,
                  numericResult: analysis.numericResult,
                  booleanResult: analysis.booleanResult,
                  concentrationUnit: analysis.concentrationUnit,
                  concentrationBasis: analysis.concentrationBasis,
                  limitOfDetection: analysis.limitOfDetection,
                  limitOfQuantification: analysis.limitOfQuantification,
                  uncertainty: analysis.uncertainty,
                  targetGene: analysis.targetGene,
                  cycleThreshold: analysis.cycleThreshold,
                }),
              ),
            }
          : null,
      },
      markets: lot.lotMarketStatuses.map((status) => {
        const rule = rules.find(
          (candidate) => candidate.market === status.market,
        );
        return {
          market: status.market,
          trafficLight: status.trafficLight,
          reason: status.reason,
          rule: rule
            ? {
                regulatoryVersion: rule.regulatoryVersion,
                sourceUrl: rule.sourceUrl,
                effectiveAt: rule.effectiveAt?.toISOString() ?? null,
                maxMetabisulfitePpm: rule.maxMetabisulfitePpm,
                wssvRequired: rule.wssvRequired,
                approvalStatus: rule.approvalStatus,
                approvalSnapshotHash: rule.approvalSnapshotHash,
              }
            : null,
        };
      }),
      workerHealthRecords: lot.workerHealthRecords.map((record) => ({
        id: record.id,
        isFitForWork: record.isFitForWork,
        recordedAt: record.recordedAt.toISOString(),
      })),
    };

    const hash = sha256(JSON.stringify(snapshot));
    const publicReportBaseUrl = resolvePublicReportBaseUrl(
      this.configService.get<string>('PUBLIC_REPORT_BASE_URL'),
      process.env.NODE_ENV,
    );
    const publicReportUrl = `${publicReportBaseUrl}/${hash}`;
    const qrData = JSON.stringify({
      v: 2,
      hash,
      generatedAt: snapshot.generatedAt,
      url: publicReportUrl,
    });
    const qrImageUrl = await QRCode.toDataURL(qrData);
    const pdf = await this.createPdf(snapshot, qrImageUrl, hash);
    const pdfHash = sha256(pdf);
    const reportId = randomUUID();
    const objectKey = `reports/${lot.id}/${reportId}.pdf`;
    const reportUrl = await this.storage.upload(
      objectKey,
      pdf,
      'application/pdf',
    );

    try {
      const report = await this.prisma.$transaction(async (tx) => {
        await tx.report.updateMany({
          where: { lotId, supersededAt: null },
          data: { supersededAt: generatedAt },
        });
        const created = await tx.report.create({
          data: {
            id: reportId,
            lotId,
            generatedById: requestUser.sub,
            generatedAt,
            hash,
            pdfHash,
            snapshot: snapshot,
            qrData,
            qrImageUrl,
            reportUrl,
          },
        });
        await tx.lot.update({
          where: { id: lotId },
          data: { status: 'REPORTED' },
        });
        return created;
      });

      return {
        ...report,
        reportUrl: await this.storage.createSignedUrl(reportUrl),
        publicReportUrl,
        summary: snapshot,
      };
    } catch (error) {
      await this.storage.remove(reportUrl).catch(() => undefined);
      throw error;
    }
  }

  async findOne(id: string, requestUser: AuthenticatedUser) {
    const report = await this.prisma.report.findUnique({
      where: { id },
      include: { blockchainAnchor: true, lot: { select: { companyId: true } } },
    });
    if (!report) {
      throw new NotFoundException('Report not found.');
    }
    this.assertCanAccessCompany(report.lot.companyId, requestUser);

    return {
      id: report.id,
      hash: report.hash,
      pdfHash: report.pdfHash,
      generatedAt: report.generatedAt,
      supersededAt: report.supersededAt,
      snapshot: report.snapshot,
      qrData: report.qrData,
      qrImageUrl: report.qrImageUrl,
      publicReportUrl: `${resolvePublicReportBaseUrl(
        this.configService.get<string>('PUBLIC_REPORT_BASE_URL'),
        process.env.NODE_ENV,
      )}/${report.hash}`,
      reportUrl:
        report.snapshot && report.reportUrl
          ? await this.storage.createSignedUrl(report.reportUrl)
          : null,
      blockchainAnchor: report.blockchainAnchor,
      blockchainVerification: this.verifyAnchor(
        report.blockchainAnchor,
        report.hash,
        report.pdfHash,
      ),
      legacyUnverifiable: !report.snapshot || !report.pdfHash,
    };
  }

  async findPublicByHash(hash: string) {
    const report = await this.prisma.report.findUnique({
      where: { hash },
      include: { blockchainAnchor: true },
    });
    if (!report) {
      throw new NotFoundException('Public report not found.');
    }
    if (!report.snapshot || !report.pdfHash) {
      throw new ConflictException(
        'This legacy report does not contain an immutable snapshot.',
      );
    }

    const snapshot = report.snapshot as unknown as ReportSnapshot;
    return {
      hash: report.hash,
      pdfHash: report.pdfHash,
      generatedAt: report.generatedAt,
      supersededAt: report.supersededAt,
      qrImageUrl: report.qrImageUrl,
      disclaimer: snapshot.disclaimer,
      lot: {
        batchCode: snapshot.lot.batchCode,
        species: snapshot.lot.species,
        weightKg: snapshot.lot.weightKg,
        originFarm: snapshot.lot.originFarm,
        destinationPort: snapshot.lot.destinationPort,
        company: {
          name: snapshot.company.name,
          taxId: snapshot.company.taxId,
        },
        workerHealthRecords: snapshot.workerHealthRecords.map((record) => ({
          isFitForWork: record.isFitForWork,
          recordedAt: record.recordedAt,
        })),
        lotMarketStatuses: snapshot.markets,
        inspections: [
          {
            source: snapshot.inspection.source,
            wssvDetected: snapshot.inspection.wssvDetected,
            wssvConfidence: snapshot.inspection.wssvConfidence,
            wssvLesionCount: snapshot.inspection.wssvLesionCount,
            metabisulfiteEstimated: snapshot.inspection.metabisulfiteEstimated,
            metabisulfiteMin: snapshot.inspection.metabisulfiteMin,
            metabisulfiteMax: snapshot.inspection.metabisulfiteMax,
            labConfirmed: snapshot.inspection.labConfirmed,
            labResultSource: snapshot.inspection.labResultSource,
            labWssvResult: snapshot.inspection.labWssvResult,
            labMetabisulfite: snapshot.inspection.labMetabisulfite,
            labReportRef: snapshot.inspection.labReportRef,
            laboratoryEvidence: snapshot.inspection.laboratoryEvidence ?? null,
            effectiveWssv: snapshot.inspection.effectiveWssv,
            effectiveWssvSource: snapshot.inspection.effectiveWssvSource,
            effectiveMetabisulfite: snapshot.inspection.effectiveMetabisulfite,
            effectiveMetabisulfiteSource:
              snapshot.inspection.effectiveMetabisulfiteSource,
          },
        ],
      },
      blockchainAnchor: report.blockchainAnchor
        ? {
            id: report.blockchainAnchor.id,
            method: report.blockchainAnchor.method,
            signature: report.blockchainAnchor.signature,
            publicKey: report.blockchainAnchor.publicKey,
            txHash: report.blockchainAnchor.txHash,
            anchoredAt: report.blockchainAnchor.anchoredAt,
          }
        : null,
      blockchainVerification: this.verifyAnchor(
        report.blockchainAnchor,
        report.hash,
        report.pdfHash,
      ),
    };
  }

  private verifyAnchor(
    anchor: {
      contentHash: string;
      method: string;
      signature: string | null;
      signedData: string | null;
      publicKey: string | null;
      txHash: string | null;
      confirmedAt: Date | null;
    } | null,
    snapshotHash: string,
    pdfHash: string | null,
  ) {
    if (!anchor || !pdfHash) return false;
    const expectedContentHash = integrityHash(snapshotHash, pdfHash);
    if (anchor.contentHash !== expectedContentHash) return false;
    if (anchor.method === 'POLYGON') {
      return Boolean(anchor.txHash && anchor.confirmedAt);
    }
    if (!anchor.signature || !anchor.signedData || !anchor.publicKey) {
      return false;
    }
    try {
      if (!signedDataMatches(anchor.signedData, expectedContentHash)) {
        return false;
      }
      return verifySignature(
        null,
        Buffer.from(anchor.signedData),
        Buffer.from(anchor.publicKey, 'base64').toString('utf8'),
        Buffer.from(anchor.signature, 'base64'),
      );
    } catch {
      return false;
    }
  }

  private createPdf(payload: ReportSnapshot, qrImageUrl: string, hash: string) {
    return new Promise<Buffer>((resolve, reject) => {
      const document = new PDFDocument({ margin: 48, size: 'A4' });
      const chunks: Buffer[] = [];
      document.on('data', (chunk: Buffer) => chunks.push(chunk));
      document.on('end', () => resolve(Buffer.concat(chunks)));
      document.on('error', reject);

      document.fontSize(24).text('PRISTINO');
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
      document.fontSize(14).text('Inspeccion y procedencia');
      document.fontSize(10).text(`Fuente: ${payload.inspection.source}`);
      document.text(
        `WSSV efectivo: ${formatBoolean(payload.inspection.effectiveWssv)} (${payload.inspection.effectiveWssvSource})`,
      );
      document.text(
        `Metabisulfito efectivo: ${payload.inspection.effectiveMetabisulfite ?? 'N/A'} ppm (${payload.inspection.effectiveMetabisulfiteSource})`,
      );
      document.text(
        `Laboratorio confirmado: ${payload.inspection.labConfirmed ? 'Si' : 'No'}`,
      );
      const evidence = payload.inspection.laboratoryEvidence;
      if (evidence) {
        document.text(
          `Laboratorio: ${evidence.laboratoryName} (${evidence.laboratoryCountryCode})`,
        );
        document.text(
          `Entorno de evidencia: ${evidence.environment ?? 'LEGACY_UNCLASSIFIED'}`,
        );
        if (evidence.environment === LaboratoryEnvironment.SANDBOX) {
          document
            .fillColor('#b91c1c')
            .text(
              'ADVERTENCIA: EVIDENCIA FICTICIA DE SANDBOX, NO VALIDA PARA EXPORTACION.',
            )
            .fillColor('#0f172a');
        }
        document.text(`Certificado: ${evidence.certificateRef}`);
        document.text(`Hash del certificado: ${evidence.certificateSha256}`);
        for (const analysis of evidence.analyses) {
          document.text(
            `${analysis.analyte}: resultado ${formatAnalysisResult(analysis)}, muestra ${analysis.sampleId}, parte ${analysis.samplePart}, metodo ${analysis.methodCode} - ${analysis.methodName}`,
          );
        }
      }
      document.moveDown();
      document.fontSize(10).fillColor('#92400e').text(payload.disclaimer.es);
      document.moveDown();
      document.fillColor('#0f172a');
      document.fontSize(14).text('Semaforo por mercado');
      for (const status of payload.markets) {
        document
          .fontSize(10)
          .text(
            `${status.market}: ${status.trafficLight} - ${status.reason ?? 'Sin observaciones'} [${status.rule?.regulatoryVersion ?? 'SIN_REGLA'}]`,
          );
      }
      document.moveDown();
      document
        .fontSize(8)
        .fillColor('#64748b')
        .text(`Snapshot SHA-256: ${hash}`);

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
    if (requestUser.role === Role.ADMIN) return;
    if (!requestUser.companyId || requestUser.companyId !== companyId) {
      throw new ForbiddenException(
        'You cannot access reports from another company.',
      );
    }
  }
}

function sha256(value: string | Buffer) {
  return createHash('sha256').update(value).digest('hex');
}

function integrityHash(snapshotHash: string, pdfHash: string) {
  return sha256(`${snapshotHash}:${pdfHash}`);
}

function formatBoolean(value: boolean | null) {
  if (value === null) return 'N/A';
  return value ? 'Detectado' : 'No detectado';
}

function formatAnalysisResult(
  analysis: NonNullable<
    ReportSnapshot['inspection']['laboratoryEvidence']
  >['analyses'][number],
) {
  if (analysis.numericResult !== null) {
    return `${analysis.numericResult} ${analysis.concentrationUnit ?? ''}`.trim();
  }
  return formatBoolean(analysis.booleanResult);
}

function signedDataMatches(signedData: string, expectedHash: string) {
  try {
    const payload = JSON.parse(signedData) as {
      method?: unknown;
      hash?: unknown;
      signedAt?: unknown;
    };
    return (
      payload.method === 'POESIG' &&
      payload.hash === expectedHash &&
      typeof payload.signedAt === 'string' &&
      !Number.isNaN(Date.parse(payload.signedAt))
    );
  } catch {
    return false;
  }
}
