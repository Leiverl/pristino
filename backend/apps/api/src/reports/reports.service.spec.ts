import { ConflictException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service';
import type { SemaphoreService } from '../semaphore/semaphore.service';
import type { StorageService } from '../storage/storage.service';
import { ReportsService } from './reports.service';

describe('ReportsService public snapshots', () => {
  const findUnique = jest.fn();
  const service = new ReportsService(
    { report: { findUnique } } as unknown as PrismaService,
    { get: jest.fn() } as unknown as ConfigService,
    {} as StorageService,
    {} as SemaphoreService,
  );

  beforeEach(() => findUnique.mockReset());

  it('returns only immutable snapshot data', async () => {
    findUnique.mockResolvedValue({
      hash: 'snapshot-hash',
      pdfHash: 'pdf-hash',
      generatedAt: new Date('2026-07-17T12:00:00.000Z'),
      supersededAt: null,
      qrImageUrl: null,
      snapshot: {
        version: 4,
        generatedAt: '2026-07-17T12:00:00.000Z',
        disclaimer: {
          version: 'PRISTINO-SCI-1',
          es: 'Limitacion cientifica',
          en: 'Scientific limitation',
          ja: 'Scientific limitation',
          zh: 'Scientific limitation',
        },
        lot: {
          id: 'lot-1',
          batchCode: 'FROZEN-LOT',
          species: 'VANNAMEI',
          weightKg: 100,
          originFarm: null,
          destinationPort: null,
        },
        company: { id: 'company-1', name: 'Frozen Co', taxId: '123' },
        inspection: {
          id: 'inspection-1',
          effectiveWssv: false,
          labReportRef: 'CERT-001',
          laboratoryEvidence: {
            laboratoryName: 'Frozen Lab',
            laboratoryCountryCode: 'EC',
            accreditationBody: null,
            accreditationNumber: null,
            accreditationScope: null,
            certificateRef: 'CERT-001',
            certificateSha256: 'b'.repeat(64),
            certificateIssuedAt: '2026-07-17T11:00:00.000Z',
            analyses: [
              {
                analyte: 'WSSV',
                sampleId: 'SAMPLE-001',
                samplePart: 'PLEOPOD',
                samplePartDetail: null,
                sampleCollectedAt: '2026-07-17T08:00:00.000Z',
                sampleReceivedAt: '2026-07-17T09:00:00.000Z',
                analyzedAt: '2026-07-17T10:00:00.000Z',
                methodType: 'QPCR',
                methodCode: 'WSSV-QPCR',
                methodName: 'WSSV real-time PCR',
                methodVersion: null,
                numericResult: null,
                booleanResult: false,
                concentrationUnit: null,
                concentrationBasis: null,
                limitOfDetection: null,
                limitOfQuantification: null,
                uncertainty: null,
                targetGene: 'VP28',
                cycleThreshold: null,
              },
            ],
          },
        },
        markets: [{ market: 'USA', trafficLight: 'YELLOW', reason: 'Frozen' }],
        workerHealthRecords: [],
      },
      blockchainAnchor: null,
    });

    const result = await service.findPublicByHash('snapshot-hash');

    expect(result.lot.batchCode).toBe('FROZEN-LOT');
    expect(result.lot.lotMarketStatuses[0]?.reason).toBe('Frozen');
    expect(result.disclaimer.version).toBe('PRISTINO-SCI-1');
    expect(result.lot.inspections[0]?.laboratoryEvidence).toEqual(
      expect.objectContaining({ laboratoryName: 'Frozen Lab' }),
    );
    expect(
      result.lot.inspections[0]?.laboratoryEvidence?.analyses[0]?.booleanResult,
    ).toBe(false);
    expect(findUnique).toHaveBeenCalledTimes(1);
  });

  it('keeps version 3 snapshots publicly readable without live evidence', async () => {
    findUnique.mockResolvedValue({
      hash: 'v3-hash',
      pdfHash: 'v3-pdf-hash',
      generatedAt: new Date('2026-07-16T12:00:00.000Z'),
      supersededAt: null,
      qrImageUrl: null,
      snapshot: {
        version: 3,
        generatedAt: '2026-07-16T12:00:00.000Z',
        disclaimer: { version: 'PRISTINO-SCI-1' },
        lot: { batchCode: 'LEGACY-V3' },
        company: { name: 'Legacy Co', taxId: '123' },
        inspection: { source: 'MANUAL' },
        markets: [],
        workerHealthRecords: [],
      },
      blockchainAnchor: null,
    });

    const result = await service.findPublicByHash('v3-hash');

    expect(result.lot.batchCode).toBe('LEGACY-V3');
    expect(result.lot.inspections[0]?.laboratoryEvidence).toBeNull();
  });

  it('does not present legacy live data as immutable', async () => {
    findUnique.mockResolvedValue({
      hash: 'legacy-hash',
      pdfHash: null,
      snapshot: null,
      blockchainAnchor: null,
    });

    await expect(
      service.findPublicByHash('legacy-hash'),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
