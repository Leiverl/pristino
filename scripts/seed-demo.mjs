import { randomUUID } from 'crypto';

const apiBaseUrl = validateLocalApi(process.env.DEMO_API_BASE_URL);
const bootstrapSecret = process.env.DEMO_BOOTSTRAP_SECRET;
const resetRequested =
  process.argv.includes('--reset') ||
  ['1', 'true', 'yes'].includes((process.env.DEMO_RESET ?? '').toLowerCase());

const users = {
  admin: {
    email: 'administrador@gmail.com',
    name: 'Administrador Demo',
    password: 'Admin123!',
    role: 'ADMIN',
  },
  supervisor: {
    email: 'supervisor@gmail.com',
    name: 'Supervisor Demo',
    password: 'Supervisor123!',
    role: 'SUPERVISOR',
  },
  importer: {
    email: 'importador@gmail.com',
    name: 'Importador Demo',
    password: 'Importador123!',
    role: 'IMPORTER',
  },
};

const lotDefinitions = [
  {
    batchCode: 'DEMO-LOTE-001',
    weightKg: 12500,
    originFarm: 'Camaronera Demo Norte',
    harvestDate: '2026-07-15T08:00:00.000Z',
    containerId: 'DEMO-CONT-001',
    destinationPort: 'Rotterdam',
    notes: 'DEMO: escenario favorable para recorrer evidencia, laboratorio y reporte.',
    inspection: {
      clientRequestId: '00000000-0000-4000-8000-000000000001',
      source: 'MANUAL',
      status: 'COMPLETED',
      wssvDetected: false,
      wssvConfidence: 0.82,
      wssvLesionCount: 0,
      metabisulfiteEstimated: 45,
      metabisulfiteMin: 40,
      metabisulfiteMax: 50,
    },
    health: {
      temperature: 36.6,
      hasSymptoms: false,
      hasHandWounds: false,
      isFitForWork: true,
    },
    laboratory: {
      metabisulfitePpm: 42.6,
      wssvDetected: false,
    },
  },
  {
    batchCode: 'DEMO-LOTE-002',
    weightKg: 9800,
    originFarm: 'Camaronera Demo Sur',
    harvestDate: '2026-07-16T09:30:00.000Z',
    containerId: 'DEMO-CONT-002',
    destinationPort: 'Los Angeles',
    notes: 'DEMO: escenario adverso para comprobar semaforo RED.',
    inspection: {
      clientRequestId: '00000000-0000-4000-8000-000000000002',
      source: 'MANUAL',
      status: 'COMPLETED',
      wssvDetected: true,
      wssvConfidence: 0.91,
      wssvLesionCount: 12,
      metabisulfiteEstimated: 180,
      metabisulfiteMin: 170,
      metabisulfiteMax: 190,
    },
    health: {
      temperature: 38.1,
      hasSymptoms: true,
      symptoms: 'DEMO: fiebre declarada durante el control sanitario.',
      hasHandWounds: false,
      isFitForWork: false,
    },
    laboratory: {
      metabisulfitePpm: 180,
      wssvDetected: true,
    },
  },
  {
    batchCode: 'DEMO-LOTE-003',
    weightKg: 15000,
    originFarm: 'Camaronera Demo Centro',
    harvestDate: '2026-07-17T07:15:00.000Z',
    containerId: 'DEMO-CONT-003',
    destinationPort: 'Yokohama',
    notes: 'DEMO: lote pendiente, sin inspeccion ni reporte.',
  },
];

const token = await getAdminToken();
if (resetRequested) {
  const reset = await request('/demo/reset', {
    token,
    method: 'POST',
    body: { confirmation: 'RESET_PRISTINO_DEMO' },
  });
  console.log(`Demo reset completed: ${reset.deleted.lots} lot(s) removed.`);
}
const company = await ensureCompany(token);
const existingUsers = await request('/users', { token });
const supervisor = await ensureUser(token, existingUsers, users.supervisor, company.id);
await ensureUser(token, existingUsers, users.importer, company.id);
await request('/market-rules', { token });

const existingLots = await request('/lots', { token });
const results = [];
for (const definition of lotDefinitions) {
  const lot =
    existingLots.find((item) => item.batchCode === definition.batchCode) ??
    (await request('/lots', {
      token,
      method: 'POST',
      body: {
        batchCode: definition.batchCode,
        companyId: company.id,
        species: 'VANNAMEI',
        weightKg: definition.weightKg,
        originFarm: definition.originFarm,
        harvestDate: definition.harvestDate,
        containerId: definition.containerId,
        destinationPort: definition.destinationPort,
        notes: definition.notes,
      },
    }));

  if (definition.inspection) {
    let trace = await request(`/lots/${lot.id}/trace`, { token });
    if (trace.inspections.length === 0) {
      const photo = await uploadDemoPhoto(lot.id, token, definition.batchCode);
      await request('/inspections', {
        token,
        method: 'POST',
        body: { lotId: lot.id, photoId: photo.id, ...definition.inspection },
      });
      trace = await request(`/lots/${lot.id}/trace`, { token });
    }

    if (definition.health && trace.workerHealthRecords.length === 0) {
      await request(`/lots/${lot.id}/health-records`, {
        token,
        method: 'POST',
        body: { workerId: supervisor.id, ...definition.health },
      });
      trace = await request(`/lots/${lot.id}/trace`, { token });
    }

    const firstInspection = trace.inspections[0];
    if (definition.laboratory && firstInspection && !firstInspection.laboratoryEvidence) {
      await request(
        `/webhooks/lab-result/sandbox/${firstInspection.id}/simulate`,
        {
          token,
          method: 'POST',
          body: definition.laboratory,
        },
      );
      trace = await request(`/lots/${lot.id}/trace`, { token });
    }

    let report = trace.reports.find((item) => item.supersededAt === null);
    if (!report) {
      report = await request(`/lots/${lot.id}/report`, {
        token,
        method: 'POST',
      });
    }

    if (!report.blockchainAnchorId && !report.blockchainAnchor) {
      try {
        await request(`/reports/${report.id}/anchor`, {
          token,
          method: 'POST',
        });
      } catch (error) {
        console.warn(`Anchor skipped for ${definition.batchCode}: ${error.message}`);
      }
    }
  }

  const trace = await request(`/lots/${lot.id}/trace`, { token });
  results.push({
    batchCode: lot.batchCode,
    inspections: trace.inspections.length,
    healthRecords: trace.workerHealthRecords.length,
    reports: trace.reports.length,
    marketStatuses: trace.lotMarketStatuses.map((status) => ({
      market: status.market,
      trafficLight: status.trafficLight,
    })),
  });
}

console.log(
  JSON.stringify(
    {
      apiBaseUrl,
      company: company.name,
      users: Object.values(users).map(({ email, role }) => ({ email, role })),
      lots: results,
    },
    null,
    2,
  ),
);

async function getAdminToken() {
  try {
    const login = await request('/auth/login', {
      method: 'POST',
      body: { email: users.admin.email, password: users.admin.password },
    });
    return login.accessToken;
  } catch (loginError) {
    if (!bootstrapSecret) throw loginError;
    const registration = await request('/auth/register', {
      method: 'POST',
      headers: { 'x-bootstrap-secret': bootstrapSecret },
      body: users.admin,
    });
    return registration.accessToken;
  }
}

async function ensureCompany(token) {
  const companies = await request('/companies', { token });
  return (
    companies.find((company) => company.taxId === 'DEMO-PRISTINO-001') ??
    request('/companies', {
      token,
      method: 'POST',
      body: {
        name: 'Exportadora Pristino Demo',
        taxId: 'DEMO-PRISTINO-001',
        country: 'EC',
      },
    })
  );
}

async function ensureUser(token, existingUsers, definition, companyId) {
  return (
    existingUsers.find((user) => user.email === definition.email) ??
    request('/users', {
      token,
      method: 'POST',
      body: { ...definition, companyId },
    })
  );
}

async function request(path, options = {}) {
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...options.headers,
  };
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  return readResponse(response);
}

async function readResponse(response) {
  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const message = Array.isArray(payload?.message)
      ? payload.message.join('; ')
      : payload?.message ?? `HTTP ${response.status}`;
    throw new Error(message);
  }
  return payload;
}

function validateLocalApi(value) {
  if (!value) throw new Error('DEMO_API_BASE_URL is required.');
  return new URL(value).toString().replace(/\/$/, '');
}

function requireValue(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

function getDemoPng() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZhlcAAAAASUVORK5CYII=',
    'base64',
  );
}

async function uploadDemoPhoto(lotId, token, batchCode) {
  const form = new FormData();
  form.append(
    'file',
    new Blob([getDemoPng()], { type: 'image/png' }),
    `${batchCode.toLowerCase()}.png`,
  );

  const response = await fetch(`${apiBaseUrl}/lots/${lotId}/photos/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  return readResponse(response);
}
