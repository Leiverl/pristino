import { createHash, createHmac, randomUUID } from 'node:crypto';

const apiBaseUrl = normalizeApiBaseUrl(
  process.env.LAB_SANDBOX_API_BASE_URL ?? 'http://localhost:3001',
);
const secret = requireValue('LAB_SANDBOX_WEBHOOK_SECRET');
const inspectionId = requireValue('LAB_SANDBOX_INSPECTION_ID');

if (secret.length < 32) {
  throw new Error('LAB_SANDBOX_WEBHOOK_SECRET must contain at least 32 characters.');
}

assertRemoteTargetIsExplicit(apiBaseUrl);

const now = Date.now();
const collectedAt = new Date(now - 4 * 60_000).toISOString();
const receivedAt = new Date(now - 3 * 60_000).toISOString();
const metabisulfiteAnalyzedAt = new Date(now - 2 * 60_000).toISOString();
const wssvAnalyzedAt = new Date(now - 60_000).toISOString();
const issuedAt = new Date(now - 10_000).toISOString();
const certificateReference = `SANDBOX-CERT-${new Date(now).toISOString().replace(/\D/g, '').slice(0, 14)}`;
const certificateDocument = JSON.stringify({
  sandbox: true,
  laboratory: 'Laboratorio Acuicola del Pacifico - FICTICIO',
  inspectionId,
  certificateReference,
  issuedAt,
});

const payload = {
  inspectionId,
  laboratory: {
    name: 'Laboratorio Acuicola del Pacifico - SANDBOX FICTICIO',
    countryCode: 'EC',
    accreditation: {
      body: 'SAE-SANDBOX',
      number: 'SAE-LEN-FICTICIO-001',
      scope: 'SIMULACION: ensayos quimicos y diagnostico molecular de productos acuicolas',
    },
  },
  certificate: {
    reference: certificateReference,
    sha256: createHash('sha256').update(certificateDocument).digest('hex'),
    issuedAt,
  },
  metabisulfite: {
    value: Number(process.env.LAB_SANDBOX_METABISULFITE_PPM ?? 42.6),
    unit: 'MG_KG',
    basis: 'EDIBLE_PORTION',
    sample: {
      id: `META-${randomUUID()}`,
      part: 'EDIBLE_MUSCLE',
      collectedAt,
      receivedAt,
    },
    method: {
      type: 'IODOMETRY',
      code: 'SANDBOX-META-IOD-01',
      name: 'Determinacion yodometrica de sulfitos expresados como SO2',
      version: 'SIM-2026.1',
    },
    analyzedAt: metabisulfiteAnalyzedAt,
    limitOfDetection: 1,
    limitOfQuantification: 3,
    uncertainty: 2.1,
  },
  wssv: {
    detected: process.env.LAB_SANDBOX_WSSV_DETECTED === 'true',
    sample: {
      id: `WSSV-${randomUUID()}`,
      part: 'PLEOPOD',
      collectedAt,
      receivedAt,
    },
    method: {
      type: 'QPCR',
      code: 'SANDBOX-WSSV-QPCR-01',
      name: 'WSSV real-time PCR targeting VP28',
      version: 'SIM-2026.1',
    },
    analyzedAt: wssvAnalyzedAt,
    targetGene: 'VP28',
    ...(process.env.LAB_SANDBOX_WSSV_DETECTED === 'true'
      ? { cycleThreshold: 28.4 }
      : {}),
  },
};

const body = JSON.stringify(payload);
const timestamp = String(Math.floor(Date.now() / 1000));
const nonce = randomUUID();
const signature = createHmac('sha256', secret)
  .update(`${timestamp}.${nonce}.${body}`)
  .digest('hex');

const response = await fetch(`${apiBaseUrl}/webhooks/lab-result/sandbox`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'x-webhook-timestamp': timestamp,
    'x-webhook-nonce': nonce,
    'x-webhook-signature': `sha256=${signature}`,
  },
  body,
});
const responseText = await response.text();
let responseBody;
try {
  responseBody = responseText ? JSON.parse(responseText) : null;
} catch {
  responseBody = responseText;
}

if (!response.ok) {
  throw new Error(
    `Sandbox laboratory webhook failed (${response.status}): ${JSON.stringify(responseBody)}`,
  );
}

console.log(
  JSON.stringify(
    {
      warning: 'FICTITIOUS SANDBOX EVIDENCE - NEVER VALID FOR EXPORT',
      apiBaseUrl,
      inspectionId,
      nonce,
      certificateReference,
      response: responseBody,
    },
    null,
    2,
  ),
);

function requireValue(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

function normalizeApiBaseUrl(value) {
  const url = new URL(value);
  return url.toString().replace(/\/$/, '');
}

function assertRemoteTargetIsExplicit(value) {
  const url = new URL(value);
  if (['localhost', '127.0.0.1', '::1'].includes(url.hostname)) return;
  if (
    process.env.LAB_SANDBOX_REMOTE_CONFIRMATION !==
    'I_UNDERSTAND_SANDBOX_DATA_WILL_BE_CREATED'
  ) {
    throw new Error(
      'Remote sandbox targets require LAB_SANDBOX_REMOTE_CONFIRMATION=I_UNDERSTAND_SANDBOX_DATA_WILL_BE_CREATED.',
    );
  }
}
