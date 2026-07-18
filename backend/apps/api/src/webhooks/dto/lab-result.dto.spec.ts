import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LabResultDto } from './lab-result.dto';

describe('LabResultDto', () => {
  it('accepts a complete structured laboratory result', async () => {
    const errors = await validateDto(validPayload());

    expect(errors).toHaveLength(0);
  });

  it('rejects malformed certificate, country and nested method values', async () => {
    const payload = validPayload();
    payload.laboratory.name = '   ';
    payload.laboratory.countryCode = 'Ecuador';
    payload.certificate.sha256 = 'not-a-sha256';
    payload.wssv.method.type = 'VISUAL';

    const errors = await validateDto(payload);

    expect(errors.length).toBeGreaterThanOrEqual(3);
  });

  it('rejects unknown fields throughout the signed payload', async () => {
    const payload = validPayload() as Record<string, unknown>;
    payload.untrustedClaim = true;

    const errors = await validateDto(payload);

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ property: 'untrustedClaim' }),
      ]),
    );
  });

  it('requires laboratory, certificate, sample and method objects', async () => {
    const payload = validPayload() as Record<string, unknown>;
    delete payload.laboratory;
    delete payload.certificate;
    const wssv = payload.wssv as Record<string, unknown>;
    delete wssv.sample;
    delete wssv.method;

    const errors = await validateDto(payload);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['laboratory', 'certificate', 'wssv']),
    );
  });

  it('rejects null optional analyses instead of treating them as present', async () => {
    const payload = validPayload() as Record<string, unknown>;
    payload.metabisulfite = null;

    const errors = await validateDto(payload);

    expect(errors.map((error) => error.property)).toContain('metabisulfite');
  });
});

function validateDto(payload: object) {
  return validate(plainToInstance(LabResultDto, payload), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
}

function validPayload() {
  return {
    inspectionId: 'inspection-1',
    laboratory: {
      name: 'Laboratorio de ensayo',
      countryCode: 'EC',
    },
    certificate: {
      reference: 'CERT-001',
      sha256: 'b'.repeat(64),
      issuedAt: '2026-07-17T12:00:00.000Z',
    },
    wssv: {
      detected: false,
      sample: {
        id: 'WSSV-001',
        part: 'PLEOPOD',
        collectedAt: '2026-07-17T08:00:00.000Z',
        receivedAt: '2026-07-17T09:00:00.000Z',
      },
      method: {
        type: 'QPCR',
        code: 'LAB-WSSV-01',
        name: 'WSSV real-time PCR',
      },
      analyzedAt: '2026-07-17T11:00:00.000Z',
      targetGene: 'VP28',
    },
  };
}
