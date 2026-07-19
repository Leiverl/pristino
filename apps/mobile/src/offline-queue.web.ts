export const offlineQueueSchemaVersion = 2;

export type InspectionPayload = {
  clientRequestId: string;
  source: 'MANUAL';
  metabisulfiteEstimated?: number;
  metabisulfiteMin?: number;
  metabisulfiteMax?: number;
  wssvDetected?: boolean;
  wssvConfidence?: number;
  wssvLesionCount?: number;
};

export type QueueScope = {
  apiOrigin: string;
  userId: string;
  companyId: string | null;
};

export type PendingInspectionStatus = 'PENDING' | 'SYNCING' | 'FAILED';

export type PendingInspection = QueueScope & {
  id: number;
  lotId: string;
  photoUri: string;
  photoId: string | null;
  payloadJson: string;
  schemaVersion: number;
  attempts: number;
  lastError: string | null;
  status: PendingInspectionStatus;
};

type EnqueuedInspection = QueueScope & {
  lotId: string;
  photoUri: string;
  photoId?: string | null;
  payload: InspectionPayload;
};

type StoredInspection = PendingInspection & { createdAt: string };

const storageKey = 'pristino_pending_inspections_v2';

export async function initializeOfflineQueue() {
  const queue = readQueue().map((item) =>
    item.status === 'SYNCING'
      ? {
          ...item,
          status: 'FAILED' as const,
          lastError: item.lastError ?? 'Sincronización interrumpida; puede reintentarse.',
        }
      : item,
  );
  writeQueue(queue);
}

export async function enqueueInspection(inspection: EnqueuedInspection) {
  const queue = readQueue();
  const photoUri = await persistPhoto(inspection.photoUri);
  queue.push({
    id: queue.reduce((highest, item) => Math.max(highest, item.id), 0) + 1,
    lotId: inspection.lotId,
    photoUri,
    photoId: inspection.photoId ?? null,
    payloadJson: JSON.stringify(inspection.payload),
    apiOrigin: inspection.apiOrigin,
    userId: inspection.userId,
    companyId: inspection.companyId,
    schemaVersion: offlineQueueSchemaVersion,
    attempts: 0,
    lastError: null,
    status: 'PENDING',
    createdAt: new Date().toISOString(),
  });
  writeQueue(queue);
}

export async function getPendingInspections(scope: QueueScope): Promise<PendingInspection[]> {
  return readQueue()
    .filter(
      (item) =>
        matchesScope(item, scope) &&
        (item.status === 'PENDING' || item.status === 'FAILED'),
    )
    .sort((left, right) => left.id - right.id);
}

export function parseInspectionPayload(payloadJson: string): InspectionPayload {
  const payload = JSON.parse(payloadJson) as Partial<InspectionPayload> | null;
  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof payload.clientRequestId !== 'string' ||
    payload.clientRequestId.length === 0 ||
    payload.source !== 'MANUAL'
  ) {
    throw new Error('El elemento en cola tiene un payload incompatible.');
  }

  const numericFields: Array<keyof InspectionPayload> = [
    'metabisulfiteEstimated',
    'metabisulfiteMin',
    'metabisulfiteMax',
    'wssvConfidence',
    'wssvLesionCount',
  ];
  if (
    numericFields.some((field) => {
      const value = payload[field];
      return value !== undefined && (typeof value !== 'number' || !Number.isFinite(value));
    }) ||
    (payload.wssvDetected !== undefined && typeof payload.wssvDetected !== 'boolean')
  ) {
    throw new Error('El elemento en cola contiene hallazgos inválidos.');
  }

  return payload as InspectionPayload;
}

export async function markPendingAttempt(id: number, scope: QueueScope) {
  updateInspection(id, scope, (item) => ({
    ...item,
    attempts: item.attempts + 1,
    status: 'SYNCING',
    lastError: null,
  }));
}

export async function markPendingFailure(
  id: number,
  scope: QueueScope,
  lastError: string,
) {
  updateInspection(id, scope, (item) => ({ ...item, status: 'FAILED', lastError }));
}

export async function setPendingPhotoId(id: number, scope: QueueScope, photoId: string) {
  updateInspection(id, scope, (item) => ({ ...item, photoId }));
}

export async function removePendingInspection(id: number, scope: QueueScope) {
  writeQueue(readQueue().filter((item) => item.id !== id || !matchesScope(item, scope)));
}

function updateInspection(
  id: number,
  scope: QueueScope,
  update: (item: StoredInspection) => StoredInspection,
) {
  writeQueue(
    readQueue().map((item) => (item.id === id && matchesScope(item, scope) ? update(item) : item)),
  );
}

function matchesScope(item: QueueScope, scope: QueueScope) {
  return (
    item.apiOrigin === scope.apiOrigin &&
    item.userId === scope.userId &&
    item.companyId === scope.companyId
  );
}

function readQueue(): StoredInspection[] {
  try {
    const value = globalThis.localStorage.getItem(storageKey);
    if (!value) return [];
    const queue = JSON.parse(value) as unknown;
    return Array.isArray(queue) ? (queue as StoredInspection[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: StoredInspection[]) {
  globalThis.localStorage.setItem(storageKey, JSON.stringify(queue));
}

async function persistPhoto(uri: string) {
  if (uri.startsWith('data:')) return uri;

  const response = await fetch(uri);
  if (!response.ok) {
    throw new Error('La foto temporal ya no está disponible y no puede encolarse.');
  }
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo conservar la fotografía sin conexión.'));
    reader.readAsDataURL(blob);
  });
}
