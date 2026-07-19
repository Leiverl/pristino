import { PrismaClient, Role } from '@prisma/client';
import { hash as hashPassword } from 'bcryptjs';
import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  verify as verifySignature,
} from 'crypto';

const requiredEnvironment = [
  'SMOKE_API_BASE_URL',
  'DATABASE_URL',
  'LAB_WEBHOOK_SECRET',
  'LAB_ALLOWED_ACCREDITATIONS',
  'POESIG_PUBLIC_KEY_BASE64',
];
const missingEnvironment = requiredEnvironment.filter((name) => !process.env[name]);
if (missingEnvironment.length) {
  throw new Error(`Missing smoke environment variables: ${missingEnvironment.join(', ')}`);
}

const requiredConfirmation = 'WRITE_TO_CONFIGURED_PRODUCTION';
if (process.env.SMOKE_PRODUCTION_CONFIRMATION !== requiredConfirmation) {
  throw new Error(
    `Refusing to write production smoke data. Set SMOKE_PRODUCTION_CONFIRMATION=${requiredConfirmation} to confirm.`,
  );
}

const apiBaseUrl = validateApiBaseUrl(process.env.SMOKE_API_BASE_URL);
const [smokeAccreditationBody, ...smokeAccreditationNumberParts] =
  process.env.LAB_ALLOWED_ACCREDITATIONS.split(',')[0].trim().split(':');
const smokeAccreditationNumber = smokeAccreditationNumberParts.join(':');
if (!smokeAccreditationBody || !smokeAccreditationNumber) {
  throw new Error('LAB_ALLOWED_ACCREDITATIONS must contain BODY:NUMBER entries.');
}

const prisma = new PrismaClient();
const runId = randomUUID();
const marker = runId.replaceAll('-', '');
const email = `smoke+${marker}@example.invalid`;
const taxId = `SMOKE-${marker}`;
const batchCode = `SMOKE-${marker}`;
const password = randomBytes(24).toString('base64url');
const inspectionRequestId = randomUUID();
const webhookNonce = randomUUID();
const objectKeys = new Set();
const anchorIds = new Set();
let companyId;
let userId;
let lotId;
let failure;

try {
  const health = await request('/health');
  assert(health.status === 'healthy' && health.database === 'connected', 'API health is degraded');

  const company = await prisma.company.create({
    data: { name: `Pristino Smoke ${marker}`, taxId, country: 'EC' },
  });
  companyId = company.id;
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword(password, 12),
      name: 'Production Smoke',
      role: Role.SUPERVISOR,
      companyId,
    },
  });
  userId = user.id;

  const auth = await request('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  const token = auth.accessToken;
  assert(token, 'Login did not return an access token');

  const me = await request('/auth/me', { token });
  assert(me.id === userId && me.role === 'SUPERVISOR', 'Canonical user identity mismatch');

  const lot = await request('/lots', {
    method: 'POST',
    token,
    body: {
      batchCode,
      companyId,
      species: 'VANNAMEI',
      weightKg: 1,
      originFarm: `Smoke Farm ${marker}`,
      destinationPort: 'SMOKE',
      notes: `production-smoke:${runId}`,
    },
  });
  lotId = lot.id;

  const photoForm = new FormData();
  photoForm.append(
    'file',
    new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=', 'base64')], { type: 'image/png' }),
    'smoke.png',
  );
  const photo = await request(`/lots/${lotId}/photos/upload`, {
    method: 'POST',
    token,
    formData: photoForm,
  });
  const storedPhoto = await prisma.photo.findUniqueOrThrow({ where: { id: photo.id } });
  objectKeys.add(storedPhoto.filePath);
  const signedPhoto = await request(`/photos/${photo.id}`, { token });
  const photoResponse = await fetch(signedPhoto.filePath);
  assert(photoResponse.ok, 'Signed photo URL is not readable');
  assert((await photoResponse.arrayBuffer()).byteLength > 0, 'Stored photo is empty');

  await request('/inspections', {
    method: 'POST',
    token,
    expectedStatus: 400,
    body: {
      clientRequestId: randomUUID(),
      lotId,
      photoId: photo.id,
      source: 'MODEL_VALIDATED',
      wssvDetected: false,
      wssvModelVersion: 'spoofed-client-version',
    },
  });

  const inspectionBody = {
    clientRequestId: inspectionRequestId,
    lotId,
    photoId: photo.id,
    source: 'MANUAL',
    wssvDetected: false,
    metabisulfiteEstimated: 20,
  };
  const inspection = await request('/inspections', {
    method: 'POST',
    token,
    body: inspectionBody,
  });
  assert(inspection.source === 'MANUAL', 'Manual provenance was not persisted');
  assertNoGreen(inspection.marketStatuses, 'manual inspection');
  const repeatedInspection = await request('/inspections', {
    method: 'POST',
    token,
    body: inspectionBody,
  });
  assert(repeatedInspection.id === inspection.id, 'Inspection request is not idempotent');

  const report1 = await createAndVerifyReport(lotId, token, 'SCREENING');
  objectKeys.add(await storedReportKey(report1.id));
  const anchor1 = await anchorAndVerify(report1, token);
  anchorIds.add(anchor1.id);
  const public1 = await request(`/public/reports/${report1.hash}`);
  assert(public1.blockchainVerification === true, 'Public report 1 anchor is not verified');
  assert(public1.disclaimer?.version === 'PRISTINO-SCI-1', 'Scientific disclaimer is missing');

  const certificateIssuedAt = new Date();
  const analyzedAt = new Date(certificateIssuedAt.getTime() - 60_000);
  const receivedAt = new Date(analyzedAt.getTime() - 60_000);
  const collectedAt = new Date(receivedAt.getTime() - 60_000);
  const certificateRef = `SMOKE-LAB-${marker}`;
  const labBody = JSON.stringify({
    inspectionId: inspection.id,
    laboratory: {
      name: 'Pristino Smoke Laboratory',
      countryCode: 'EC',
      accreditation: {
        body: smokeAccreditationBody,
        number: smokeAccreditationNumber,
        scope: 'Production smoke test using an allowed laboratory identity',
      },
    },
    certificate: {
      reference: certificateRef,
      sha256: createHash('sha256').update(certificateRef).digest('hex'),
      issuedAt: certificateIssuedAt.toISOString(),
    },
    metabisulfite: {
      value: 10,
      unit: 'MG_KG',
      basis: 'EDIBLE_PORTION',
      sample: {
        id: `SMOKE-META-${marker}`,
        part: 'EDIBLE_MUSCLE',
        collectedAt: collectedAt.toISOString(),
        receivedAt: receivedAt.toISOString(),
      },
      method: {
        type: 'IODOMETRY',
        code: 'SMOKE-IODOMETRY',
        name: 'Iodometric sulfite determination',
      },
      analyzedAt: analyzedAt.toISOString(),
      limitOfDetection: 1,
      limitOfQuantification: 3,
    },
    wssv: {
      detected: false,
      sample: {
        id: `SMOKE-WSSV-${marker}`,
        part: 'PLEOPOD',
        collectedAt: collectedAt.toISOString(),
        receivedAt: receivedAt.toISOString(),
      },
      method: {
        type: 'QPCR',
        code: 'SMOKE-WSSV-QPCR',
        name: 'WSSV real-time PCR',
      },
      analyzedAt: analyzedAt.toISOString(),
      targetGene: 'VP28',
    },
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const webhookHeaders = signWebhook(timestamp, webhookNonce, labBody);
  const labResult = await request('/webhooks/lab-result', {
    method: 'POST',
    expectedStatus: 200,
    rawBody: labBody,
    headers: webhookHeaders,
  });
  assert(labResult.duplicate === false, 'First lab webhook was marked duplicate');
  const replay = await request('/webhooks/lab-result', {
    method: 'POST',
    expectedStatus: 200,
    rawBody: labBody,
    headers: webhookHeaders,
  });
  assert(replay.duplicate === true && replay.eventId === labResult.eventId, 'Webhook replay is not idempotent');

  const afterLab = await request(`/inspections/${inspection.id}`, { token });
  assert(afterLab.labResultSource === 'SIGNED_WEBHOOK', 'Signed lab provenance was not persisted');
  assert(afterLab.laboratoryEvidence?.analyses?.length === 2, 'Structured laboratory evidence was not persisted');
  assert(afterLab.laboratoryEvidence?.environment === 'PRODUCTION', 'Production laboratory environment was not persisted');
  const marketRules = await request('/market-rules', { token });
  const statusesAfterLab = await request(`/lots/${lotId}/market-status`, { token });
  assertLabRegulatoryOutcomes(statusesAfterLab, marketRules, 'post-lab statuses');
  const frozenReport1 = await request(`/reports/${report1.id}`, { token });
  assert(frozenReport1.supersededAt, 'Prior report was not superseded');
  assert(frozenReport1.snapshot.inspection.labConfirmed === false, 'Prior snapshot mutated after lab result');

  const report2 = await createAndVerifyReport(lotId, token, 'LABORATORY');
  objectKeys.add(await storedReportKey(report2.id));
  assertLabRegulatoryOutcomes(report2.summary.markets, marketRules, 'post-lab report');
  const anchor2 = await anchorAndVerify(report2, token);
  anchorIds.add(anchor2.id);
  const public2 = await request(`/public/reports/${report2.hash}`);
  assert(public2.blockchainVerification === true, 'Public report 2 anchor is not verified');
  assert(public2.lot.inspections[0].labResultSource === 'SIGNED_WEBHOOK', 'Public lab provenance is missing');

  await request('/auth/logout', {
    method: 'POST',
    body: { refreshToken: auth.refreshToken },
  });
  await request('/auth/me', { token, expectedStatus: 401 });

  console.log(JSON.stringify({
    ok: true,
    runId,
    checks: [
      'private-photo-storage',
      'model-provenance-boundary',
      'inspection-idempotency',
      'manual-no-green',
      'webhook-hmac-replay',
      'regulatory-approval-outcomes',
      'immutable-report-snapshot',
      'pdf-hash',
      'poesig-verification',
      'public-disclaimer',
      'immediate-access-revocation',
    ],
  }));
} catch (error) {
  failure = error;
} finally {
  const cleanupErrors = await cleanup();
  await prisma.$disconnect();
  if (failure || cleanupErrors.length) {
    throw new AggregateError(
      [failure, ...cleanupErrors].filter(Boolean),
      'Production smoke test or cleanup failed',
    );
  }
}

async function createAndVerifyReport(targetLotId, token, expectedEvidenceSource) {
  const report = await request(`/lots/${targetLotId}/report`, { method: 'POST', token });
  assert(report.summary.version === 4, 'Unexpected report snapshot version');
  assert(report.summary.disclaimer.version === 'PRISTINO-SCI-1', 'Snapshot disclaimer is missing');
  assert(report.summary.inspection.effectiveWssvSource === expectedEvidenceSource, 'Unexpected WSSV evidence source');
  assert(report.summary.inspection.effectiveMetabisulfiteSource === expectedEvidenceSource, 'Unexpected metabisulfite evidence source');
  assert(sha256(JSON.stringify(report.summary)) === report.hash, 'Snapshot hash mismatch');
  const qr = JSON.parse(report.qrData);
  assert(qr.hash === report.hash, 'QR does not bind the report hash');
  const pdfResponse = await fetch(report.reportUrl);
  assert(pdfResponse.ok, 'Signed report URL is not readable');
  const pdf = Buffer.from(await pdfResponse.arrayBuffer());
  assert(pdf.subarray(0, 5).toString() === '%PDF-', 'Report is not a PDF');
  assert(sha256(pdf) === report.pdfHash, 'PDF hash mismatch');
  return report;
}

async function anchorAndVerify(report, token) {
  const anchor = await request(`/reports/${report.id}/anchor`, { method: 'POST', token });
  const expectedContentHash = sha256(`${report.hash}:${report.pdfHash}`);
  assert(anchor.method === 'POESIG' && anchor.contentHash === expectedContentHash, 'Anchor content hash mismatch');
  assert(anchor.publicKey === process.env.POESIG_PUBLIC_KEY_BASE64, 'Anchor public key differs from configured trust root');
  const signedData = JSON.parse(anchor.signedData);
  assert(signedData.method === 'POESIG' && signedData.hash === expectedContentHash, 'Signed payload is not bound to report content');
  const valid = verifySignature(
    null,
    Buffer.from(anchor.signedData),
    Buffer.from(anchor.publicKey, 'base64').toString('utf8'),
    Buffer.from(anchor.signature, 'base64'),
  );
  assert(valid, 'PoESig signature verification failed');
  return anchor;
}

function signWebhook(timestamp, nonce, body) {
  const message = Buffer.concat([Buffer.from(`${timestamp}.${nonce}.`), Buffer.from(body)]);
  const signature = createHmac('sha256', process.env.LAB_WEBHOOK_SECRET).update(message).digest('hex');
  return {
    'content-type': 'application/json',
    'x-webhook-timestamp': timestamp,
    'x-webhook-nonce': nonce,
    'x-webhook-signature': `sha256=${signature}`,
  };
}

async function request(path, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  let body;
  if (options.formData) {
    body = options.formData;
  } else if (options.rawBody !== undefined) {
    body = options.rawBody;
  } else if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body,
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json().catch(() => null);
  const expectedStatus = options.expectedStatus ?? (options.method === 'POST' ? 201 : 200);
  if (response.status !== expectedStatus) {
    throw new Error(`${options.method ?? 'GET'} ${path} returned ${response.status}: ${JSON.stringify(payload)}`);
  }
  return payload;
}

async function storedReportKey(reportId) {
  const report = await prisma.report.findUniqueOrThrow({ where: { id: reportId }, select: { reportUrl: true } });
  return report.reportUrl;
}

async function cleanup() {
  const errors = [];
  try {
    const lot = lotId
      ? await prisma.lot.findUnique({ where: { id: lotId }, include: { photos: true, reports: true } })
      : await prisma.lot.findUnique({ where: { batchCode }, include: { photos: true, reports: true } });
    if (lot) {
      lotId = lot.id;
      for (const photo of lot.photos) {
        objectKeys.add(photo.filePath);
        if (photo.thumbnailPath) objectKeys.add(photo.thumbnailPath);
      }
      for (const report of lot.reports) {
        if (report.reportUrl) objectKeys.add(report.reportUrl);
        if (report.blockchainAnchorId) anchorIds.add(report.blockchainAnchorId);
      }
    }
  } catch (error) {
    errors.push(error);
  }

  try {
    if (objectKeys.size) {
      const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
      const apiKey = process.env.CLOUDINARY_API_KEY;
      const apiSecret = process.env.CLOUDINARY_API_SECRET;
      const supabaseUrl = process.env.SUPABASE_URL;
      const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      const supabaseBucket = process.env.SUPABASE_STORAGE_BUCKET;

      if (cloudName && apiKey && apiSecret) {
        const auth = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
        for (const key of [...objectKeys].filter(Boolean)) {
          const publicId = key.replace(/\.[^/.]+$/, '');
          try {
            await fetch(
              `https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Basic ${auth}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({ public_id: publicId, type: 'authenticated' }),
              },
            );
          } catch {
            // Ignore per-object cleanup errors
          }
        }
      } else if (supabaseUrl && supabaseKey && supabaseBucket) {
        const response = await fetch(
          `${new URL(supabaseUrl).origin}/storage/v1/object/${encodeURIComponent(supabaseBucket)}`,
          {
            method: 'DELETE',
            headers: {
              apikey: supabaseKey,
              authorization: `Bearer ${supabaseKey}`,
              'content-type': 'application/json',
            },
            body: JSON.stringify({ prefixes: [...objectKeys].filter(Boolean) }),
          },
        );
        if (!response.ok) throw new Error(`Supabase storage cleanup returned ${response.status}`);
      }
    }
  } catch (error) {
    errors.push(error);
  }

  try {
    const discoveredUser = userId ? { id: userId } : await prisma.user.findUnique({ where: { email }, select: { id: true } });
    const discoveredCompany = companyId ? { id: companyId } : await prisma.company.findUnique({ where: { taxId }, select: { id: true } });
    await prisma.$transaction(async (tx) => {
      if (lotId) {
        await tx.lotMarketStatus.deleteMany({ where: { lotId } });
        await tx.workerHealthRecord.deleteMany({ where: { lotId } });
        await tx.report.deleteMany({ where: { lotId } });
        if (anchorIds.size) await tx.blockchainAnchor.deleteMany({ where: { id: { in: [...anchorIds] } } });
        await tx.inspection.deleteMany({ where: { lotId } });
        await tx.photo.deleteMany({ where: { lotId } });
        await tx.lot.deleteMany({ where: { id: lotId } });
      }
      await tx.webhookEvent.deleteMany({ where: { nonce: webhookNonce } });
      if (discoveredUser) {
        await tx.authSession.deleteMany({ where: { userId: discoveredUser.id } });
        await tx.user.deleteMany({ where: { id: discoveredUser.id } });
      }
      if (discoveredCompany) await tx.company.deleteMany({ where: { id: discoveredCompany.id } });
    });
  } catch (error) {
    errors.push(error);
  }
  return errors;
}

function assertNoGreen(statuses, context) {
  assert(Array.isArray(statuses) && statuses.length > 0, `No market statuses for ${context}`);
  assert(statuses.every((status) => status.trafficLight !== 'GREEN'), `Unexpected GREEN status for ${context}`);
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertLabRegulatoryOutcomes(statuses, rules, context) {
  assert(Array.isArray(statuses) && statuses.length > 0, `No market statuses for ${context}`);
  for (const status of statuses) {
    const rule = rules.find((candidate) => candidate.market === status.market);
    assert(rule, `Missing rule for ${status.market} in ${context}`);
    const canBeGreen =
      rule.approvalStatus === 'APPROVED' &&
      rule.regulatoryVersion !== 'UNVERIFIED_DEFAULT' &&
      rule.sourceUrl &&
      rule.effectiveAt &&
      (rule.maxMetabisulfitePpm === null || 10 < rule.maxMetabisulfitePpm * 0.85);
    if (canBeGreen) {
      assert(status.trafficLight === 'GREEN', `Expected GREEN for approved ${status.market} in ${context}`);
    } else {
      assert(status.trafficLight !== 'GREEN', `Unexpected GREEN for ${status.market} in ${context}`);
    }
  }
}

function validateApiBaseUrl(value) {
  try {
    const url = new URL(value);
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new Error();
    }

    return url.toString().replace(/\/+$/, '');
  } catch {
    throw new Error('SMOKE_API_BASE_URL must be an explicit valid HTTP(S) URL without credentials, query, or fragment.');
  }
}
