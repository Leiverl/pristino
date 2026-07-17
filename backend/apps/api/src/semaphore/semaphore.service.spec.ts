import {
  InspectionStatus,
  Market,
  ResultSource,
  TrafficLight,
  type Inspection,
  type MarketRule,
} from '@prisma/client';
import { SemaphoreService } from './semaphore.service';

const rule = {
  market: Market.USA,
  maxMetabisulfitePpm: 100,
  wssvRequired: true,
  regulatoryVersion: 'TEST-1',
} as MarketRule;

function inspection(overrides: Partial<Inspection> = {}): Inspection {
  return {
    source: ResultSource.MANUAL,
    status: InspectionStatus.COMPLETED,
    wssvDetected: false,
    metabisulfiteEstimated: 20,
    labConfirmed: false,
    labWssvResult: null,
    labMetabisulfite: null,
    ...overrides,
  } as Inspection;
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
      inspection: inspection({
        wssvDetected: true,
        metabisulfiteEstimated: 150,
        labConfirmed: true,
        labWssvResult: false,
        labMetabisulfite: 20,
      }),
      rules: [rule],
    });

    expect(status.trafficLight).toBe(TrafficLight.GREEN);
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
