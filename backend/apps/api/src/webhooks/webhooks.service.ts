import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import {
  LabResultSource,
  LaboratoryEnvironment,
  LaboratoryAnalyte,
  LaboratoryConcentrationUnit,
  LaboratoryConcentrationBasis,
  LaboratoryMethodType,
  LaboratorySamplePart,
  Prisma,
} from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { createEvidenceTimestamp } from '../common/evidence-timestamp';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { InspectionsService } from '../inspections/inspections.service';
import { PrismaService } from '../prisma/prisma.service';
import { LabResultDto } from './dto/lab-result.dto';
import { SimulateLabResultDto } from './dto/simulate-lab-result.dto';

@Injectable()
export class WebhooksService {
  constructor(
    private readonly inspectionsService: InspectionsService,
    private readonly prisma: PrismaService,
  ) {}

  async simulateLabResult(
    inspectionId: string,
    input: SimulateLabResultDto,
    requestUser: AuthenticatedUser,
  ) {
    const inspection = await this.inspectionsService.findOne(
      inspectionId,
      requestUser,
    );
    const nonce = randomUUID();
    const now = (
      await createEvidenceTimestamp(inspection.conductedAt)
    ).toISOString();
    const certificateReference = `SANDBOX-${Date.now()}-${nonce.slice(0, 8)}`;
    const certificateDocument = JSON.stringify({
      sandbox: true,
      inspectionId,
      certificateReference,
      generatedBy: requestUser.sub,
      issuedAt: now,
    });
    const dto: LabResultDto = {
      inspectionId,
      laboratory: {
        name: 'Laboratorio Acuicola Pristino - FICTICIO',
        countryCode: 'EC',
        accreditation: {
          body: 'SANDBOX',
          number: 'NO-ACREDITADO-FICTICIO',
          scope: 'Simulacion interna sin validez regulatoria ni comercial',
        },
      },
      certificate: {
        reference: certificateReference,
        sha256: createHash('sha256').update(certificateDocument).digest('hex'),
        issuedAt: now,
      },
      metabisulfite: {
        value: input.metabisulfitePpm ?? 42.6,
        unit: LaboratoryConcentrationUnit.MG_KG,
        basis: LaboratoryConcentrationBasis.EDIBLE_PORTION,
        sample: {
          id: `META-${randomUUID()}`,
          part: LaboratorySamplePart.EDIBLE_MUSCLE,
          collectedAt: now,
          receivedAt: now,
        },
        method: {
          type: LaboratoryMethodType.IODOMETRY,
          code: 'SANDBOX-META-IOD-01',
          name: 'Determinacion yodometrica ficticia de sulfitos',
          version: 'SIM-2026.1',
        },
        analyzedAt: now,
        limitOfDetection: 1,
        limitOfQuantification: 3,
        uncertainty: 2.1,
      },
      wssv: {
        detected: input.wssvDetected ?? false,
        sample: {
          id: `WSSV-${randomUUID()}`,
          part: LaboratorySamplePart.PLEOPOD,
          collectedAt: now,
          receivedAt: now,
        },
        method: {
          type: LaboratoryMethodType.QPCR,
          code: 'SANDBOX-WSSV-QPCR-01',
          name: 'WSSV qPCR ficticio dirigido a VP28',
          version: 'SIM-2026.1',
        },
        analyzedAt: now,
        targetGene: 'VP28',
        ...(input.wssvDetected ? { cycleThreshold: 28.4 } : {}),
      },
    };
    const payloadHash = createHash('sha256')
      .update(JSON.stringify(dto))
      .digest('hex');

    // findOne above enforces company access before immutable evidence is created.
    return this.receiveLabResult(
      dto,
      nonce,
      payloadHash,
      LaboratoryEnvironment.SANDBOX,
    );
  }

  async receiveLabResult(
    dto: LabResultDto,
    nonce: string,
    payloadHash: string,
    environment: LaboratoryEnvironment = LaboratoryEnvironment.PRODUCTION,
  ) {
    validateLaboratoryEvidence(dto, environment);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.webhookEvent.findUnique({
          where: { nonce },
        });
        if (existing) {
          return this.resolveDuplicate(existing, payloadHash);
        }

        const event = await tx.webhookEvent.create({
          data: {
            nonce,
            eventType: 'lab.result',
            payloadHash,
            payload: dto as unknown as Prisma.InputJsonValue,
          },
        });
        const appliedResult =
          await this.inspectionsService.applyLabResultInTransaction(
            dto.inspectionId,
            {
              labConfirmed: true,
              labMetabisulfite:
                dto.metabisulfite?.basis ===
                LaboratoryConcentrationBasis.EDIBLE_PORTION
                  ? dto.metabisulfite.value
                  : null,
              labWssvResult: dto.wssv?.detected ?? null,
              labReportRef: dto.certificate.reference,
            },
            tx,
            {
              source: LabResultSource.SIGNED_WEBHOOK,
              preventOverwrite: true,
              deferSemaphoreRecalculation: true,
              webhookEventId: event.id,
            },
          );
        validateAgainstInspectionDate(dto, appliedResult.conductedAt);

        if (environment === LaboratoryEnvironment.SANDBOX) {
          await assertSandboxBindingReady(tx, dto, event.id);
        }

        let evidence;
        try {
          evidence = await tx.laboratoryEvidence.create({
            data: {
              inspectionId: dto.inspectionId,
              webhookEventId: event.id,
              laboratoryName: dto.laboratory.name,
              laboratoryCountryCode: dto.laboratory.countryCode,
              accreditationBody: dto.laboratory.accreditation?.body,
              accreditationNumber: dto.laboratory.accreditation?.number,
              accreditationScope: dto.laboratory.accreditation?.scope,
              certificateRef: dto.certificate.reference,
              certificateSha256: dto.certificate.sha256,
              certificateIssuedAt: new Date(dto.certificate.issuedAt),
              environment,
              analyses: {
                create: [
                  ...(dto.metabisulfite
                    ? [
                        {
                          analyte: LaboratoryAnalyte.METABISULFITE,
                          sampleId: dto.metabisulfite.sample.id,
                          samplePart: dto.metabisulfite.sample.part,
                          samplePartDetail: dto.metabisulfite.sample.partDetail,
                          sampleCollectedAt: new Date(
                            dto.metabisulfite.sample.collectedAt,
                          ),
                          sampleReceivedAt: dto.metabisulfite.sample.receivedAt
                            ? new Date(dto.metabisulfite.sample.receivedAt)
                            : undefined,
                          analyzedAt: new Date(dto.metabisulfite.analyzedAt),
                          methodType: dto.metabisulfite.method.type,
                          methodCode: dto.metabisulfite.method.code,
                          methodName: dto.metabisulfite.method.name,
                          methodVersion: dto.metabisulfite.method.version,
                          numericResult: dto.metabisulfite.value,
                          concentrationUnit: dto.metabisulfite.unit,
                          concentrationBasis: dto.metabisulfite.basis,
                          limitOfDetection: dto.metabisulfite.limitOfDetection,
                          limitOfQuantification:
                            dto.metabisulfite.limitOfQuantification,
                          uncertainty: dto.metabisulfite.uncertainty,
                        },
                      ]
                    : []),
                  ...(dto.wssv
                    ? [
                        {
                          analyte: LaboratoryAnalyte.WSSV,
                          sampleId: dto.wssv.sample.id,
                          samplePart: dto.wssv.sample.part,
                          samplePartDetail: dto.wssv.sample.partDetail,
                          sampleCollectedAt: new Date(
                            dto.wssv.sample.collectedAt,
                          ),
                          sampleReceivedAt: dto.wssv.sample.receivedAt
                            ? new Date(dto.wssv.sample.receivedAt)
                            : undefined,
                          analyzedAt: new Date(dto.wssv.analyzedAt),
                          methodType: dto.wssv.method.type,
                          methodCode: dto.wssv.method.code,
                          methodName: dto.wssv.method.name,
                          methodVersion: dto.wssv.method.version,
                          booleanResult: dto.wssv.detected,
                          targetGene: dto.wssv.targetGene,
                          cycleThreshold: dto.wssv.cycleThreshold,
                        },
                      ]
                    : []),
                ],
              },
            },
          });
        } catch (error) {
          if (environment === LaboratoryEnvironment.SANDBOX) {
            throw new BadRequestException(
              `Sandbox laboratory persistence failed: ${classifyLaboratoryPersistenceError(error)}.`,
            );
          }
          throw error;
        }

        await tx.webhookEvent.update({
          where: { id: event.id },
          data: { processedAt: new Date() },
        });

        const marketStatuses =
          await this.inspectionsService.recalculateSemaphoreInTransaction(
            dto.inspectionId,
            tx,
          );

        return {
          received: true,
          duplicate: false,
          eventId: event.id,
          evidenceId: evidence.id,
          result: { ...appliedResult, marketStatuses },
        };
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const existing = await this.prisma.webhookEvent.findUnique({
          where: { nonce },
        });
        if (existing) {
          return this.resolveDuplicate(existing, payloadHash);
        }
      }
      throw error;
    }
  }

  private resolveDuplicate(
    event: { id: string; payloadHash: string; processedAt: Date | null },
    payloadHash: string,
  ) {
    if (event.payloadHash !== payloadHash || !event.processedAt) {
      throw new ConflictException('Webhook nonce has already been used.');
    }

    return { received: true, duplicate: true, eventId: event.id };
  }
}

type SandboxBindingChecks = {
  eventExists: boolean;
  eventTypeMatches: boolean;
  eventPending: boolean;
  payloadMatches: boolean;
  inspectionExists: boolean;
  sourceMatches: boolean;
  webhookMatches: boolean;
  confirmed: boolean;
  confirmationAfterInspection: boolean;
  confirmationNotFuture: boolean;
  reportMatches: boolean;
  certificateAfterInspection: boolean;
  certificateNotFuture: boolean;
};

async function assertSandboxBindingReady(
  tx: Prisma.TransactionClient,
  dto: LabResultDto,
  eventId: string,
) {
  const certificateIssuedAt = new Date(dto.certificate.issuedAt);
  const rows = await tx.$queryRaw<SandboxBindingChecks[]>`
    SELECT
      event."id" IS NOT NULL AS "eventExists",
      event."eventType" = 'lab.result' AS "eventTypeMatches",
      event."processedAt" IS NULL AS "eventPending",
      event."payload" ->> 'inspectionId' = ${dto.inspectionId} AS "payloadMatches",
      inspection."id" IS NOT NULL AS "inspectionExists",
      inspection."labResultSource" = 'SIGNED_WEBHOOK' AS "sourceMatches",
      inspection."labWebhookEventId" = ${eventId} AS "webhookMatches",
      inspection."labConfirmed" IS TRUE AS "confirmed",
      inspection."labConfirmedAt"
        >= inspection."conductedAt" - INTERVAL '1 millisecond'
        AS "confirmationAfterInspection",
      inspection."labConfirmedAt"
        <= (clock_timestamp() AT TIME ZONE 'UTC')
        AS "confirmationNotFuture",
      inspection."labReportRef" = ${dto.certificate.reference}
        AS "reportMatches",
      ${certificateIssuedAt}
        >= inspection."conductedAt" - INTERVAL '1 millisecond'
        AS "certificateAfterInspection",
      ${certificateIssuedAt}
        <= (clock_timestamp() AT TIME ZONE 'UTC')
        AS "certificateNotFuture"
    FROM (SELECT 1) seed
    LEFT JOIN "WebhookEvent" event ON event."id" = ${eventId}
    LEFT JOIN "Inspection" inspection
      ON inspection."id" = ${dto.inspectionId}
  `;
  const checks = rows[0];
  const failed = checks
    ? Object.entries(checks)
        .filter(([, passed]) => !passed)
        .map(([name]) => name)
    : ['preflightUnavailable'];

  if (failed.length > 0) {
    throw new BadRequestException(
      `Sandbox laboratory binding preflight failed: ${failed.join(', ')}.`,
    );
  }
}

function classifyLaboratoryPersistenceError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/Laboratory evidence is not bound/i.test(message)) {
    return 'evidenceBindingTrigger';
  }
  if (/Analyses can only be added/i.test(message)) {
    return 'analysisBindingTrigger';
  }
  return 'databasePersistence';
}

function validateAgainstInspectionDate(dto: LabResultDto, conductedAt: Date) {
  const inspectionTime = conductedAt.getTime();
  if (
    Date.parse(dto.certificate.issuedAt) < inspectionTime ||
    [dto.metabisulfite, dto.wssv].some(
      (analysis) =>
        analysis && Date.parse(analysis.analyzedAt) < inspectionTime,
    )
  ) {
    throw new BadRequestException(
      'Laboratory analysis and certificate cannot predate the inspection.',
    );
  }
}

function validateLaboratoryEvidence(
  dto: LabResultDto,
  environment: LaboratoryEnvironment,
) {
  if (!dto.metabisulfite && !dto.wssv) {
    throw new BadRequestException(
      'At least one structured laboratory analysis is required.',
    );
  }

  if (
    environment === LaboratoryEnvironment.PRODUCTION &&
    !dto.laboratory.accreditation
  ) {
    throw new BadRequestException(
      'Production laboratory evidence requires accreditation metadata.',
    );
  }

  if (
    dto.metabisulfite &&
    (dto.metabisulfite.method.type === LaboratoryMethodType.PCR ||
      dto.metabisulfite.method.type === LaboratoryMethodType.QPCR)
  ) {
    throw new BadRequestException(
      'Metabisulfite analysis must use a chemical analytical method.',
    );
  }

  if (
    dto.wssv &&
    dto.wssv.method.type !== LaboratoryMethodType.PCR &&
    dto.wssv.method.type !== LaboratoryMethodType.QPCR
  ) {
    throw new BadRequestException('WSSV analysis must use PCR or qPCR.');
  }

  const now = Date.now();
  const issuedAt = Date.parse(dto.certificate.issuedAt);
  if (issuedAt > now) {
    throw new BadRequestException(
      'Laboratory evidence timestamps cannot be in the future.',
    );
  }

  for (const analysis of [dto.metabisulfite, dto.wssv]) {
    if (!analysis) continue;

    const collectedAt = Date.parse(analysis.sample.collectedAt);
    const receivedAt = analysis.sample.receivedAt
      ? Date.parse(analysis.sample.receivedAt)
      : null;
    const analyzedAt = Date.parse(analysis.analyzedAt);

    if (
      collectedAt > now ||
      (receivedAt !== null && receivedAt > now) ||
      analyzedAt > now
    ) {
      throw new BadRequestException(
        'Laboratory evidence timestamps cannot be in the future.',
      );
    }

    if (
      (receivedAt !== null && receivedAt < collectedAt) ||
      analyzedAt < (receivedAt ?? collectedAt) ||
      issuedAt < analyzedAt
    ) {
      throw new BadRequestException(
        'Laboratory evidence timestamps are not chronologically consistent.',
      );
    }

    if (
      (analysis.sample.part === 'OTHER' ||
        analysis.sample.part === 'MULTIPLE') &&
      !analysis.sample.partDetail?.trim()
    ) {
      throw new BadRequestException(
        'A sample part description is required for OTHER or MULTIPLE parts.',
      );
    }
  }

  if (
    dto.metabisulfite?.limitOfDetection !== undefined &&
    dto.metabisulfite.limitOfQuantification !== undefined &&
    dto.metabisulfite.limitOfDetection > dto.metabisulfite.limitOfQuantification
  ) {
    throw new BadRequestException(
      'The limit of detection cannot exceed the limit of quantification.',
    );
  }
}

function isUniqueConstraintError(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
