import { BadRequestException, ConflictException } from '@nestjs/common';
import { LabResultSource, ResultSource, Role } from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import type { PrismaService } from '../prisma/prisma.service';
import type { SemaphoreService } from '../semaphore/semaphore.service';
import { InspectionsService } from './inspections.service';

describe('InspectionsService provenance', () => {
  const service = new InspectionsService(
    {} as PrismaService,
    {} as SemaphoreService,
  );
  const user: AuthenticatedUser = {
    sub: 'user-1',
    sid: 'session-1',
    email: 'supervisor@example.com',
    name: 'Supervisor',
    role: Role.SUPERVISOR,
    companyId: 'company-1',
  };

  it('rejects client-declared validated model provenance', async () => {
    await expect(
      service.create(
        {
          lotId: 'lot-1',
          photoId: 'photo-1',
          source: ResultSource.MODEL_VALIDATED,
          wssvDetected: false,
          wssvModelVersion: 'spoofed-version',
        },
        user,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects inconsistent metabisulfite ranges', async () => {
    await expect(
      service.create(
        {
          lotId: 'lot-1',
          photoId: 'photo-1',
          source: ResultSource.MANUAL,
          metabisulfiteEstimated: 20,
          metabisulfiteMin: 30,
          metabisulfiteMax: 10,
        },
        user,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts WSSV model screening together with a manual metabisulfite result', () => {
    const provenanceValidator = service as unknown as {
      validateSource(dto: {
        source: ResultSource;
        wssvDetected: boolean;
        wssvConfidence: number;
        wssvLesionCount: number;
        wssvModelVersion: string;
        metabisulfiteEstimated: number;
        metabisulfiteMin: number;
        metabisulfiteMax: number;
      }): void;
    };

    expect(() =>
      provenanceValidator.validateSource({
        source: ResultSource.MODEL_UNVALIDATED,
        wssvDetected: false,
        wssvConfidence: 0.91,
        wssvLesionCount: 0,
        wssvModelVersion: 'wssv-yolo11n-512-fp32-2026-07-20',
        metabisulfiteEstimated: 42,
        metabisulfiteMin: 40,
        metabisulfiteMax: 44,
      }),
    ).not.toThrow();
  });

  it('rejects unvalidated model provenance without an identified model', async () => {
    await expect(
      service.create(
        {
          lotId: 'lot-1',
          photoId: 'photo-1',
          source: ResultSource.MODEL_UNVALIDATED,
          wssvDetected: true,
          wssvConfidence: 0.8,
          wssvLesionCount: 1,
        },
        user,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('recalculates semaphore state for an exact idempotent retry', async () => {
    const existing = existingInspection();
    const recalculateForInspection = jest
      .fn()
      .mockResolvedValue([{ market: 'USA', trafficLight: 'YELLOW' }]);
    const idempotentService = new InspectionsService(
      {
        inspection: { findUnique: jest.fn().mockResolvedValue(existing) },
      } as unknown as PrismaService,
      { recalculateForInspection } as unknown as SemaphoreService,
    );

    const result = await idempotentService.create(
      {
        clientRequestId: existing.clientRequestId,
        lotId: existing.lotId,
        photoId: existing.photoId,
        wssvDetected: false,
      },
      user,
    );

    expect(recalculateForInspection).toHaveBeenCalledWith(existing.id);
    expect(result.marketStatuses).toHaveLength(1);
  });

  it('rejects reuse of clientRequestId with a different result payload', async () => {
    const existing = existingInspection();
    const idempotentService = new InspectionsService(
      {
        inspection: { findUnique: jest.fn().mockResolvedValue(existing) },
      } as unknown as PrismaService,
      {} as SemaphoreService,
    );

    await expect(
      idempotentService.create(
        {
          clientRequestId: existing.clientRequestId,
          lotId: existing.lotId,
          photoId: existing.photoId,
          wssvDetected: true,
        },
        user,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('lets signed evidence replace manual values and clears absent analytes', async () => {
    const update = jest.fn().mockResolvedValue({ id: 'inspection-1' });
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'inspection-1' }]),
      inspection: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'inspection-1',
          lotId: 'lot-1',
          conductedAt: new Date('2026-07-17T07:00:00.000Z'),
          labConfirmed: true,
          labResultSource: LabResultSource.UNVERIFIED_MANUAL,
        }),
        update,
      },
      report: { updateMany: jest.fn() },
    };
    const semaphore = {
      recalculateForInspectionInTransaction: jest.fn().mockResolvedValue([]),
    };
    const transactionalService = new InspectionsService(
      {} as PrismaService,
      semaphore as unknown as SemaphoreService,
    );

    await transactionalService.applyLabResultInTransaction(
      'inspection-1',
      {
        labConfirmed: true,
        labMetabisulfite: null,
        labWssvResult: false,
        labReportRef: 'CERT-001',
      },
      tx as never,
      {
        source: LabResultSource.SIGNED_WEBHOOK,
        preventOverwrite: true,
        webhookEventId: 'event-1',
      },
    );

    const updateCalls = update.mock.calls as unknown as Array<[unknown]>;
    const updateInput = updateCalls[0]?.[0] as {
      where: { id: string };
      data: Record<string, unknown>;
    };
    expect(updateInput.where).toEqual({ id: 'inspection-1' });
    expect(updateInput.data).toMatchObject({
      labMetabisulfite: null,
      labWssvResult: false,
      labResultSource: LabResultSource.SIGNED_WEBHOOK,
      labVerifiedById: null,
    });
    expect(updateInput.data.labConfirmedAt).toEqual(expect.any(Date));
    expect(
      (updateInput.data.labConfirmedAt as Date).getTime(),
    ).toBeGreaterThan(new Date('2026-07-17T07:00:00.000Z').getTime());
    expect(
      (updateInput.data.labConfirmedAt as Date).getTime(),
    ).toBeLessThanOrEqual(Date.now());
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('does not replace existing signed laboratory evidence', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'inspection-1' }]),
      inspection: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'inspection-1',
          lotId: 'lot-1',
          labConfirmed: true,
          labResultSource: LabResultSource.SIGNED_WEBHOOK,
        }),
      },
    };

    await expect(
      service.applyLabResultInTransaction(
        'inspection-1',
        { labWssvResult: false },
        tx as never,
        {
          source: LabResultSource.SIGNED_WEBHOOK,
          preventOverwrite: true,
        },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

function existingInspection() {
  return {
    id: 'inspection-1',
    clientRequestId: '9c51dc0a-7f89-4e3d-82a3-f42f9ddc158d',
    lotId: 'lot-1',
    photoId: 'photo-1',
    conductedById: 'user-1',
    status: 'COMPLETED',
    source: ResultSource.MANUAL,
    wssvDetected: false,
    wssvConfidence: null,
    wssvLesionCount: null,
    wssvModelVersion: null,
    metabisulfiteEstimated: null,
    metabisulfiteMin: null,
    metabisulfiteMax: null,
    metabisulfiteModelVersion: null,
    lot: { companyId: 'company-1' },
    photo: { id: 'photo-1' },
  };
}
