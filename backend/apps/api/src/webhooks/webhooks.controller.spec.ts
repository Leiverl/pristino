import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  LaboratoryEnvironment,
  LaboratoryMethodType,
  LaboratorySamplePart,
  Role,
} from '@prisma/client';
import { createHmac } from 'crypto';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { WebhooksController } from './webhooks.controller';
import type { WebhooksService } from './webhooks.service';

describe('WebhooksController', () => {
  const secret = 'a'.repeat(32);
  const service = {
    receiveLabResult: jest.fn().mockResolvedValue({ received: true }),
    simulateLabResult: jest.fn().mockResolvedValue({ received: true }),
  };
  const controller = new WebhooksController(
    service as unknown as WebhooksService,
    {
      get: jest.fn(
        (name: string) =>
          ({
            LAB_WEBHOOK_SECRET: secret,
            LAB_ALLOWED_ACCREDITATIONS: 'SAE:SAE-LEN-001',
          })[name],
      ),
    } as unknown as ConfigService,
  );
  const dto = {
    inspectionId: 'inspection-1',
    laboratory: {
      name: 'Laboratorio de ensayo',
      countryCode: 'EC',
      accreditation: {
        body: 'SAE',
        number: 'SAE-LEN-001',
        scope: 'Diagnostico molecular de crustaceos',
      },
    },
    certificate: {
      reference: 'CERT-001',
      sha256: 'b'.repeat(64),
      issuedAt: '2026-07-17T12:00:00.000Z',
    },
    wssv: {
      detected: false,
      sample: {
        id: 'SAMPLE-001',
        part: LaboratorySamplePart.PLEOPOD,
        collectedAt: '2026-07-17T08:00:00.000Z',
        receivedAt: '2026-07-17T09:00:00.000Z',
      },
      method: {
        type: LaboratoryMethodType.QPCR,
        code: 'OIE-WSSV-QPCR',
        name: 'WSSV real-time PCR',
        version: '2025',
      },
      analyzedAt: '2026-07-17T11:00:00.000Z',
      targetGene: 'VP28',
    },
  };
  const rawBody = Buffer.from(JSON.stringify(dto));
  const nonce = '86c0f79e-6daa-4e61-a6b5-34de65fbbb96';

  beforeEach(() => jest.clearAllMocks());

  it('accepts an authentic fresh request', async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = sign(timestamp, nonce, rawBody, secret);

    await controller.receiveLabResult(
      dto,
      { rawBody } as never,
      timestamp,
      nonce,
      signature,
    );

    expect(service.receiveLabResult).toHaveBeenCalledWith(
      dto,
      nonce,
      expect.stringMatching(/^[a-f0-9]{64}$/),
      LaboratoryEnvironment.PRODUCTION,
    );
  });

  it('routes authenticated internal simulations without a laboratory key', async () => {
    const user: AuthenticatedUser = {
      sub: 'user-1',
      sid: 'session-1',
      email: 'supervisor@example.com',
      name: 'Supervisor',
      role: Role.SUPERVISOR,
      companyId: 'company-1',
    };

    await controller.simulateSandboxLabResult(
      'inspection-1',
      { metabisulfitePpm: 25, wssvDetected: false },
      user,
    );

    expect(service.simulateLabResult).toHaveBeenCalledWith(
      'inspection-1',
      { metabisulfitePpm: 25, wssvDetected: false },
      user,
    );
  });

  it('rejects a modified body', () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = sign(timestamp, nonce, rawBody, secret);

    expect(() =>
      controller.receiveLabResult(
        dto,
        { rawBody: Buffer.from('{}') } as never,
        timestamp,
        nonce,
        signature,
      ),
    ).toThrow(UnauthorizedException);
  });

  it('rejects stale requests', () => {
    const timestamp = String(Math.floor(Date.now() / 1000) - 301);

    expect(() =>
      controller.receiveLabResult(
        dto,
        { rawBody } as never,
        timestamp,
        nonce,
        sign(timestamp, nonce, rawBody, secret),
      ),
    ).toThrow(UnauthorizedException);
  });
});

function sign(timestamp: string, nonce: string, body: Buffer, secret: string) {
  const message = Buffer.concat([Buffer.from(`${timestamp}.${nonce}.`), body]);
  return `sha256=${createHmac('sha256', secret).update(message).digest('hex')}`;
}
