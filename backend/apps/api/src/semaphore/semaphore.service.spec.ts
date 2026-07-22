import {
  InspectionStatus,
  LabResultSource,
  LaboratoryAnalyte,
  LaboratoryConcentrationBasis,
  LaboratoryEnvironment,
  Market,
  RegulatoryApprovalStatus,
  ResultSource,
  TrafficLight,
  type MarketRule,
} from '@prisma/client';
import { SemaphoreService } from './semaphore.service';

const rule = {
  market: Market.USA,
  maxMetabisulfitePpm: 100,
  wssvRequired: true,
  regulatoryVersion: 'TEST-1',
  sourceUrl: 'https://regulator.example/rule',
  effectiveAt: new Date('2026-01-01T00:00:00.000Z'),
  approvalStatus: RegulatoryApprovalStatus.APPROVED,
  approvedAt: new Date('2026-07-01T00:00:00.000Z'),
} as MarketRule;

type InspectionInput = Parameters<
  SemaphoreService['calculateStatuses']
>[0]['inspection'];

function inspection(overrides: Partial<InspectionInput> = {}): InspectionInput {
  return {
    source: ResultSource.MANUAL,
    status: InspectionStatus.COMPLETED,
    wssvDetected: false,
    metabisulfiteEstimated: 20,
    labConfirmed: false,
    labWssvResult: null,
    labMetabisulfite: null,
    labReportRef: null,
    labWebhookEventId: null,
    laboratoryEvidence: null,
    ...overrides,
  } as InspectionInput;
}

function signedInspection(
  overrides: Partial<InspectionInput> = {},
): InspectionInput {
  return inspection({
    labConfirmed: true,
    labResultSource: LabResultSource.SIGNED_WEBHOOK,
    labWebhookEventId: 'event-1',
    labReportRef: 'CERT-001',
    labWssvResult: false,
    labMetabisulfite: 20,
    laboratoryEvidence: {
      id: 'evidence-1',
      webhookEventId: 'event-1',
      certificateRef: 'CERT-001',
      environment: LaboratoryEnvironment.PRODUCTION,
      accreditationBody: 'SAE',
      accreditationNumber: 'SAE-LEN-001',
      webhookEvent: {
        id: 'event-1',
        eventType: 'lab.result',
        processedAt: new Date('2026-07-17T12:00:00.000Z'),
      },
      analyses: [
        {
          analyte: LaboratoryAnalyte.WSSV,
          booleanResult: false,
        },
        {
          analyte: LaboratoryAnalyte.METABISULFITE,
          numericResult: 20,
          concentrationBasis: LaboratoryConcentrationBasis.EDIBLE_PORTION,
        },
      ],
    } as unknown as InspectionInput['laboratoryEvidence'],
    ...overrides,
  });
}

describe('SemaphoreService evidence policy', () => {
  const service = new SemaphoreService({} as never);

  it('does not certify clean manual screening as green', () => {
    const [status] = service.calculateStatuses({
      inspection: inspection(),
      rules: [rule],
    });

    expect(status.trafficLight).toBe(TrafficLight.YELLOW);
  });

  it('conservatively rejects an adverse manual screening', () => {
    const [status] = service.calculateStatuses({
      inspection: inspection({ wssvDetected: true }),
      rules: [rule],
    });

    expect(status.trafficLight).toBe(TrafficLight.RED);
  });

  it('uses complete laboratory evidence over manual screening', () => {
    const [status] = service.calculateStatuses({
      inspection: signedInspection({
        wssvDetected: true,
        metabisulfiteEstimated: 150,
      }),
      rules: [rule],
    });

    expect(status.trafficLight).toBe(TrafficLight.GREEN);
  });

  it('does not trust a manually entered laboratory result', () => {
    const [status] = service.calculateStatuses({
      inspection: inspection({
        labConfirmed: true,
        labResultSource: LabResultSource.UNVERIFIED_MANUAL,
        labWssvResult: false,
        labMetabisulfite: 20,
      }),
      rules: [rule],
    });

    expect(status.trafficLight).toBe(TrafficLight.YELLOW);
  });

  it('never treats signed sandbox evidence as analytical proof', () => {
    const base = signedInspection();
    const [status] = service.calculateStatuses({
      inspection: signedInspection({
        laboratoryEvidence: {
          ...base.laboratoryEvidence!,
          environment: LaboratoryEnvironment.SANDBOX,
        },
      }),
      rules: [rule],
    });

    expect(status.trafficLight).toBe(TrafficLight.YELLOW);
  });

  it('never certifies against an unverified market rule', () => {
    const [status] = service.calculateStatuses({
      inspection: signedInspection(),
      rules: [
        {
          ...rule,
          regulatoryVersion: 'UNVERIFIED_DEFAULT',
          sourceUrl: null,
        },
      ],
    });

    expect(status.trafficLight).toBe(TrafficLight.YELLOW);
    expect(status.reason).toContain('authoritative');
  });

  it('never certifies a rule that has complete metadata but is not approved', () => {
    const [status] = service.calculateStatuses({
      inspection: signedInspection(),
      rules: [
        {
          ...rule,
          approvalStatus: RegulatoryApprovalStatus.UNAPPROVED,
        },
      ],
    });

    expect(status.trafficLight).toBe(TrafficLight.YELLOW);
    expect(status.reason).toContain('authoritative');
  });

  it('does not trust historical signed scalars without their expediente', () => {
    const [status] = service.calculateStatuses({
      inspection: signedInspection({ laboratoryEvidence: null }),
      rules: [rule],
    });

    expect(status.trafficLight).toBe(TrafficLight.YELLOW);
  });

  it('does not trust signed scalars that disagree with structured analyses', () => {
    const [status] = service.calculateStatuses({
      inspection: signedInspection({ labWssvResult: true }),
      rules: [rule],
    });

    expect(status.trafficLight).toBe(TrafficLight.YELLOW);
  });

  it('does not treat a missing required WSSV result as clean', () => {
    const [status] = service.calculateStatuses({
      inspection: inspection({
        source: ResultSource.MODEL_VALIDATED,
        wssvDetected: null,
      }),
      rules: [rule],
    });

    expect(status.trafficLight).toBe(TrafficLight.YELLOW);
    expect(status.reason).toContain('missing');
  });
});
