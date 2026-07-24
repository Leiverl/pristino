import { ConflictException } from '@nestjs/common';
import { LaboratoryEnvironment } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { StorageService } from '../storage/storage.service';
import { DemoService } from './demo.service';
import { DEMO_RESET_CONFIRMATION } from './dto/reset-demo.dto';

describe('DemoService', () => {
  const tx = {
    $executeRaw: jest.fn(),
    lotMarketStatus: { deleteMany: jest.fn() },
    workerHealthRecord: { deleteMany: jest.fn() },
    report: { deleteMany: jest.fn() },
    blockchainAnchor: { deleteMany: jest.fn() },
    laboratoryAnalysis: { deleteMany: jest.fn() },
    laboratoryEvidence: { deleteMany: jest.fn() },
    inspection: { deleteMany: jest.fn() },
    photo: { deleteMany: jest.fn() },
    lot: { deleteMany: jest.fn() },
    webhookEvent: { deleteMany: jest.fn() },
  };
  const prisma = {
    lot: { findMany: jest.fn() },
    $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    ),
  };
  const storage = { remove: jest.fn() };
  let service: DemoService;

  beforeEach(() => {
    jest.clearAllMocks();
    for (const model of [
      tx.lotMarketStatus,
      tx.workerHealthRecord,
      tx.report,
      tx.blockchainAnchor,
      tx.laboratoryAnalysis,
      tx.laboratoryEvidence,
      tx.inspection,
      tx.photo,
      tx.lot,
      tx.webhookEvent,
    ]) {
      model.deleteMany.mockResolvedValue({ count: 1 });
    }
    tx.$executeRaw.mockResolvedValue(1);
    storage.remove.mockResolvedValue(undefined);
    service = new DemoService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
    );
  });

  it('deletes only scoped sandbox demo data and its stored objects', async () => {
    prisma.lot.findMany.mockResolvedValue([
      {
        id: 'lot-demo-1',
        photos: [{ filePath: 'lots/demo/photo.png', thumbnailPath: null }],
        reports: [
          {
            reportUrl: 'reports/demo/report.pdf',
            blockchainAnchorId: 'anchor-1',
          },
        ],
        inspections: [
          {
            laboratoryEvidence: {
              id: 'evidence-1',
              environment: LaboratoryEnvironment.SANDBOX,
              webhookEventId: 'event-1',
            },
          },
        ],
      },
    ]);

    const result = await service.reset(DEMO_RESET_CONFIRMATION);

    expect(prisma.lot.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          company: { taxId: 'DEMO-PRISTINO-001' },
        },
      }),
    );
    expect(tx.inspection.deleteMany).toHaveBeenCalledWith({
      where: { lotId: { in: ['lot-demo-1'] } },
    });
    expect(tx.laboratoryAnalysis.deleteMany).toHaveBeenCalledWith({
      where: { evidenceId: { in: ['evidence-1'] } },
    });
    expect(tx.laboratoryEvidence.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['evidence-1'] } },
    });
    expect(tx.webhookEvent.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['event-1'] } },
    });
    expect(storage.remove).toHaveBeenCalledTimes(2);
    expect(result.deleted.lots).toBe(1);
    expect(result.storedObjects.failures).toBe(0);
  });

  it('refuses to delete production laboratory evidence', async () => {
    prisma.lot.findMany.mockResolvedValue([
      {
        id: 'lot-demo-1',
        photos: [],
        reports: [],
        inspections: [
          {
            laboratoryEvidence: {
              id: 'evidence-1',
              environment: LaboratoryEnvironment.PRODUCTION,
              webhookEventId: 'event-1',
            },
          },
        ],
      },
    ]);

    await expect(service.reset(DEMO_RESET_CONFIRMATION)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });
});
