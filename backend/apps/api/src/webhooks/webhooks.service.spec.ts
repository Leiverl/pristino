import { BadRequestException } from '@nestjs/common';
import {
  LaboratoryConcentrationBasis,
  LaboratoryConcentrationUnit,
  LaboratoryMethodType,
  LaboratorySamplePart,
  LaboratoryEnvironment,
  Role,
} from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import type { InspectionsService } from '../inspections/inspections.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { LabResultDto } from './dto/lab-result.dto';
import { WebhooksService } from './webhooks.service';

describe('WebhooksService laboratory evidence', () => {
  const applyLabResultInTransaction = jest.fn();
  const recalculateSemaphoreInTransaction = jest.fn();
  const findInspection = jest.fn();
  const findUnique = jest.fn();
  const createEvent = jest.fn();
  const updateEvent = jest.fn();
  const createEvidence = jest.fn();
  const bindingPreflight = jest.fn();
  const transaction = jest.fn((callback: (tx: unknown) => unknown) =>
    callback({
      $queryRaw: bindingPreflight,
      webhookEvent: {
        findUnique,
        create: createEvent,
        update: updateEvent,
      },
      laboratoryEvidence: { create: createEvidence },
    }),
  );
  const service = new WebhooksService(
    {
      applyLabResultInTransaction,
      recalculateSemaphoreInTransaction,
      findOne: findInspection,
    } as unknown as InspectionsService,
    { $transaction: transaction } as unknown as PrismaService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    findUnique.mockResolvedValue(null);
    createEvent.mockResolvedValue({ id: 'event-1' });
    updateEvent.mockResolvedValue({ id: 'event-1' });
    createEvidence.mockResolvedValue({ id: 'evidence-1' });
    bindingPreflight.mockResolvedValue([
      {
        eventExists: true,
        eventTypeMatches: true,
        eventPending: true,
        payloadMatches: true,
        inspectionExists: true,
        sourceMatches: true,
        webhookMatches: true,
        confirmed: true,
        confirmationAfterInspection: true,
        confirmationNotFuture: true,
        reportMatches: true,
        certificateAfterInspection: true,
        certificateNotFuture: true,
      },
    ]);
    applyLabResultInTransaction.mockResolvedValue({
      id: 'inspection-1',
      conductedAt: new Date('2026-07-17T07:00:00.000Z'),
    });
    recalculateSemaphoreInTransaction.mockResolvedValue([]);
    findInspection.mockResolvedValue({
      id: 'inspection-1',
      conductedAt: new Date('2026-07-17T07:00:00.000Z'),
    });
  });

  it('creates complete sandbox evidence without laboratory credentials', async () => {
    const user: AuthenticatedUser = {
      sub: 'user-1',
      sid: 'session-1',
      email: 'supervisor@example.com',
      name: 'Supervisor',
      role: Role.SUPERVISOR,
      companyId: 'company-1',
    };

    const response = await service.simulateLabResult(
      'inspection-1',
      { metabisulfitePpm: 18.5, wssvDetected: false },
      user,
    );

    expect(findInspection).toHaveBeenCalledWith('inspection-1', user);
    const simulationCalls = createEvidence.mock.calls as unknown as Array<
      [
        {
          data: {
            inspectionId: string;
            laboratoryName: string;
            environment: LaboratoryEnvironment;
          };
        },
      ]
    >;
    expect(simulationCalls[0]?.[0].data).toMatchObject({
      inspectionId: 'inspection-1',
      laboratoryName: 'Laboratorio Acuicola Pristino - FICTICIO',
      environment: LaboratoryEnvironment.SANDBOX,
    });
    expect(applyLabResultInTransaction).toHaveBeenCalledWith(
      'inspection-1',
      expect.objectContaining({
        labMetabisulfite: 18.5,
        labWssvResult: false,
      }),
      expect.anything(),
      expect.anything(),
    );
    expect(response).toEqual(expect.objectContaining({ received: true }));
  });

  it('persists the signed payload and structured analyses atomically', async () => {
    const dto = validDto();

    const response = await service.receiveLabResult(dto, 'nonce-1', 'hash-1');

    expect(applyLabResultInTransaction).toHaveBeenCalledWith(
      dto.inspectionId,
      {
        labConfirmed: true,
        labMetabisulfite: 12,
        labWssvResult: false,
        labReportRef: 'CERT-001',
      },
      expect.anything(),
      expect.objectContaining({
        preventOverwrite: true,
        deferSemaphoreRecalculation: true,
      }),
    );
    const evidenceCalls = createEvidence.mock.calls as unknown as Array<
      [unknown]
    >;
    const evidenceInput = evidenceCalls[0]?.[0] as {
      data: {
        inspectionId: string;
        webhookEventId: string;
        certificateSha256: string;
        analyses: { create: Array<Record<string, unknown>> };
      };
    };
    expect(evidenceInput.data).toMatchObject({
      inspectionId: dto.inspectionId,
      webhookEventId: 'event-1',
      certificateSha256: 'b'.repeat(64),
    });
    expect(evidenceInput.data.analyses.create).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          analyte: 'METABISULFITE',
          samplePart: LaboratorySamplePart.EDIBLE_MUSCLE,
          numericResult: 12,
        }),
        expect.objectContaining({
          analyte: 'WSSV',
          samplePart: LaboratorySamplePart.PLEOPOD,
          booleanResult: false,
        }),
      ]),
    );
    const eventUpdateCalls = updateEvent.mock.calls as unknown as Array<
      [unknown]
    >;
    const eventUpdateInput = eventUpdateCalls[0]?.[0] as {
      where: { id: string };
      data: { processedAt: Date };
    };
    expect(eventUpdateInput.where).toEqual({ id: 'event-1' });
    expect(eventUpdateInput.data.processedAt).toBeInstanceOf(Date);
    expect(recalculateSemaphoreInTransaction).toHaveBeenCalledWith(
      dto.inspectionId,
      expect.anything(),
    );
    expect(response).toEqual(
      expect.objectContaining({
        duplicate: false,
        eventId: 'event-1',
        evidenceId: 'evidence-1',
      }),
    );
  });

  it('rejects a certificate without any analytical result', async () => {
    const dto = validDto();
    delete dto.metabisulfite;
    delete dto.wssv;

    await expect(
      service.receiveLabResult(dto, 'nonce-1', 'hash-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('does not qualify a metabisulfite result on an incompatible basis', async () => {
    const dto = validDto();
    delete dto.wssv;
    dto.metabisulfite!.basis = LaboratoryConcentrationBasis.DRY_WEIGHT;

    await service.receiveLabResult(dto, 'nonce-1', 'hash-1');

    expect(applyLabResultInTransaction).toHaveBeenCalledWith(
      dto.inspectionId,
      expect.objectContaining({ labMetabisulfite: null }),
      expect.anything(),
      expect.anything(),
    );
  });

  it('rejects analysis performed before the sample was received', async () => {
    const dto = validDto();
    dto.wssv!.sample.receivedAt = '2026-07-17T11:30:00.000Z';

    await expect(
      service.receiveLabResult(dto, 'nonce-1', 'hash-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects future laboratory timestamps', async () => {
    const dto = validDto();
    dto.certificate.issuedAt = '2100-01-01T00:00:00.000Z';

    await expect(
      service.receiveLabResult(dto, 'nonce-1', 'hash-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects analyses that predate the inspection they confirm', async () => {
    const dto = validDto();
    applyLabResultInTransaction.mockResolvedValueOnce({
      id: 'inspection-1',
      conductedAt: new Date('2026-07-17T10:30:00.000Z'),
    });

    await expect(
      service.receiveLabResult(dto, 'nonce-1', 'hash-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(createEvidence).not.toHaveBeenCalled();
    expect(updateEvent).not.toHaveBeenCalled();
  });
});

function validDto(): LabResultDto {
  return {
    inspectionId: 'inspection-1',
    laboratory: {
      name: 'Laboratorio de ensayo',
      countryCode: 'EC',
      accreditation: {
        body: 'SAE',
        number: 'SAE-LEN-001',
        scope: 'Ensayos de productos acuicolas',
      },
    },
    certificate: {
      reference: 'CERT-001',
      sha256: 'b'.repeat(64),
      issuedAt: '2026-07-17T12:00:00.000Z',
    },
    metabisulfite: {
      value: 12,
      unit: LaboratoryConcentrationUnit.MG_KG,
      basis: LaboratoryConcentrationBasis.EDIBLE_PORTION,
      sample: {
        id: 'META-001',
        part: LaboratorySamplePart.EDIBLE_MUSCLE,
        collectedAt: '2026-07-17T08:00:00.000Z',
        receivedAt: '2026-07-17T09:00:00.000Z',
      },
      method: {
        type: LaboratoryMethodType.IODOMETRY,
        code: 'LAB-META-01',
        name: 'Iodometric sulfite determination',
      },
      analyzedAt: '2026-07-17T10:00:00.000Z',
      limitOfDetection: 1,
      limitOfQuantification: 3,
    },
    wssv: {
      detected: false,
      sample: {
        id: 'WSSV-001',
        part: LaboratorySamplePart.PLEOPOD,
        collectedAt: '2026-07-17T08:00:00.000Z',
        receivedAt: '2026-07-17T09:00:00.000Z',
      },
      method: {
        type: LaboratoryMethodType.QPCR,
        code: 'LAB-WSSV-01',
        name: 'WSSV real-time PCR',
      },
      analyzedAt: '2026-07-17T11:00:00.000Z',
      targetGene: 'VP28',
    },
  };
}
