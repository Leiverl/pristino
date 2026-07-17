import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'crypto';
import { WebhooksController } from './webhooks.controller';
import type { WebhooksService } from './webhooks.service';

describe('WebhooksController', () => {
  const secret = 'a'.repeat(32);
  const service = {
    receiveLabResult: jest.fn().mockResolvedValue({ received: true }),
  };
  const controller = new WebhooksController(
    service as unknown as WebhooksService,
    { get: jest.fn().mockReturnValue(secret) } as unknown as ConfigService,
  );
  const dto = { inspectionId: 'inspection-1', labWssvResult: false };
  const rawBody = Buffer.from(JSON.stringify(dto));
  const nonce = '86c0f79e-6daa-4e61-a6b5-34de65fbbb96';

  beforeEach(() => service.receiveLabResult.mockClear());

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
