import { Directory, File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';

export const offlineQueueSchemaVersion = 3;

export type InspectionPayload = {
  clientRequestId: string;
  source: 'MANUAL' | 'MODEL_UNVALIDATED';
  metabisulfiteEstimated?: number;
  metabisulfiteMin?: number;
  metabisulfiteMax?: number;
  wssvDetected?: boolean;
  wssvConfidence?: number;
  wssvLesionCount?: number;
  wssvModelVersion?: string;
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

const databasePromise = SQLite.openDatabaseAsync('pristino.db');
const photoDirectory = new Directory(Paths.document, 'pristino-pending-inspections');

export async function initializeOfflineQueue() {
  const database = await databasePromise;
  await database.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS pending_inspections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lot_id TEXT NOT NULL,
      photo_uri TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const columns = await database.getAllAsync<{ name: string }>(
    'PRAGMA table_info(pending_inspections)',
  );
  const migrations: Array<[string, string]> = [
    ['photo_id', 'TEXT'],
    ['api_origin', 'TEXT'],
    ['user_id', 'TEXT'],
    ['company_id', 'TEXT'],
    ['schema_version', 'INTEGER NOT NULL DEFAULT 1'],
    ['attempts', 'INTEGER NOT NULL DEFAULT 0'],
    ['last_error', 'TEXT'],
    ['status', "TEXT NOT NULL DEFAULT 'PENDING'"],
  ];

  for (const [name, definition] of migrations) {
    if (!columns.some((column) => column.name === name)) {
      await database.execAsync(
        `ALTER TABLE pending_inspections ADD COLUMN ${name} ${definition};`,
      );
    }
  }

  await database.execAsync(`
    UPDATE pending_inspections
    SET status = 'FAILED',
        last_error = COALESCE(last_error, 'Sincronización interrumpida; puede reintentarse.')
    WHERE status = 'SYNCING';

    UPDATE pending_inspections
    SET status = 'FAILED',
        last_error = COALESCE(
          last_error,
          'Elemento legado sin origen o identidad verificable; se conserva sin atribuirlo a otra sesión.'
        )
    WHERE api_origin IS NULL OR user_id IS NULL;
  `);
}

export async function enqueueInspection(inspection: EnqueuedInspection) {
  const database = await databasePromise;
  const persistentPhotoUri = await persistPendingPhoto(
    inspection.photoUri,
    inspection.payload.clientRequestId,
  );

  try {
    await database.runAsync(
      `INSERT INTO pending_inspections (
        lot_id,
        photo_uri,
        photo_id,
        payload,
        api_origin,
        user_id,
        company_id,
        schema_version,
        attempts,
        last_error,
        status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 'PENDING')`,
      inspection.lotId,
      persistentPhotoUri,
      inspection.photoId ?? null,
      JSON.stringify(inspection.payload),
      inspection.apiOrigin,
      inspection.userId,
      inspection.companyId,
      offlineQueueSchemaVersion,
    );
  } catch (error) {
    deleteManagedPhoto(persistentPhotoUri);
    throw error;
  }
}

export async function getPendingInspections(
  scope: QueueScope,
): Promise<PendingInspection[]> {
  const database = await databasePromise;
  const rows = await database.getAllAsync<{
    id: number;
    lot_id: string;
    photo_uri: string;
    photo_id: string | null;
    payload: string;
    api_origin: string;
    user_id: string;
    company_id: string | null;
    schema_version: number;
    attempts: number;
    last_error: string | null;
    status: PendingInspectionStatus;
  }>(
    `SELECT
      id,
      lot_id,
      photo_uri,
      photo_id,
      payload,
      api_origin,
      user_id,
      company_id,
      schema_version,
      attempts,
      last_error,
      status
    FROM pending_inspections
    WHERE api_origin = ?
      AND user_id = ?
      AND ((company_id = ?) OR (company_id IS NULL AND ? IS NULL))
      AND status IN ('PENDING', 'FAILED')
    ORDER BY id ASC`,
    scope.apiOrigin,
    scope.userId,
    scope.companyId,
    scope.companyId,
  );

  return rows.map((row) => ({
    id: row.id,
    lotId: row.lot_id,
    photoUri: row.photo_uri,
    photoId: row.photo_id,
    payloadJson: row.payload,
    apiOrigin: row.api_origin,
    userId: row.user_id,
    companyId: row.company_id,
    schemaVersion: row.schema_version,
    attempts: row.attempts,
    lastError: row.last_error,
    status: row.status,
  }));
}

export function parseInspectionPayload(payloadJson: string): InspectionPayload {
  const payload = JSON.parse(payloadJson) as Partial<InspectionPayload> | null;
  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof payload.clientRequestId !== 'string' ||
    payload.clientRequestId.length === 0 ||
    (payload.source !== 'MANUAL' && payload.source !== 'MODEL_UNVALIDATED')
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

  if (
    payload.source === 'MODEL_UNVALIDATED' &&
    (typeof payload.wssvModelVersion !== 'string' || payload.wssvModelVersion.length === 0)
  ) {
    throw new Error('El elemento en cola no identifica la versión del modelo WSSV.');
  }

  if (payload.source === 'MANUAL' && payload.wssvModelVersion !== undefined) {
    throw new Error('El elemento manual en cola no puede declarar una versión de modelo.');
  }

  return payload as InspectionPayload;
}

export async function markPendingAttempt(id: number, scope: QueueScope) {
  const database = await databasePromise;
  await database.runAsync(
    `UPDATE pending_inspections
    SET attempts = attempts + 1, status = 'SYNCING', last_error = NULL
    WHERE id = ?
      AND api_origin = ?
      AND user_id = ?
      AND ((company_id = ?) OR (company_id IS NULL AND ? IS NULL))`,
    id,
    ...scopeParameters(scope),
  );
}

export async function markPendingFailure(
  id: number,
  scope: QueueScope,
  lastError: string,
) {
  const database = await databasePromise;
  await database.runAsync(
    `UPDATE pending_inspections
    SET status = 'FAILED', last_error = ?
    WHERE id = ?
      AND api_origin = ?
      AND user_id = ?
      AND ((company_id = ?) OR (company_id IS NULL AND ? IS NULL))`,
    lastError,
    id,
    ...scopeParameters(scope),
  );
}

export async function setPendingPhotoId(
  id: number,
  scope: QueueScope,
  photoId: string,
) {
  const database = await databasePromise;
  await database.runAsync(
    `UPDATE pending_inspections
    SET photo_id = ?
    WHERE id = ?
      AND api_origin = ?
      AND user_id = ?
      AND ((company_id = ?) OR (company_id IS NULL AND ? IS NULL))`,
    photoId,
    id,
    ...scopeParameters(scope),
  );
}

export async function removePendingInspection(id: number, scope: QueueScope) {
  const database = await databasePromise;
  const row = await database.getFirstAsync<{ photo_uri: string }>(
    `SELECT photo_uri
    FROM pending_inspections
    WHERE id = ?
      AND api_origin = ?
      AND user_id = ?
      AND ((company_id = ?) OR (company_id IS NULL AND ? IS NULL))`,
    id,
    ...scopeParameters(scope),
  );
  if (!row) return;

  const result = await database.runAsync(
    `DELETE FROM pending_inspections
    WHERE id = ?
      AND api_origin = ?
      AND user_id = ?
      AND ((company_id = ?) OR (company_id IS NULL AND ? IS NULL))`,
    id,
    ...scopeParameters(scope),
  );

  if (result.changes > 0) {
    deleteManagedPhoto(row.photo_uri);
  }
}

function scopeParameters(scope: QueueScope) {
  return [
    scope.apiOrigin,
    scope.userId,
    scope.companyId,
    scope.companyId,
  ] as const;
}

async function persistPendingPhoto(sourceUri: string, clientRequestId: string) {
  photoDirectory.create({ idempotent: true, intermediates: true });
  const source = new File(sourceUri);
  if (!source.exists) {
    throw new Error('La foto temporal ya no está disponible y no puede encolarse.');
  }

  const extension = source.extension || '.jpg';
  const destination = new File(
    photoDirectory,
    `${clientRequestId}-${Date.now()}${extension}`,
  );
  await source.copy(destination);
  return destination.uri;
}

function deleteManagedPhoto(uri: string) {
  if (!uri.startsWith(photoDirectory.uri)) return;

  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // The confirmed queue row must stay deleted even if orphan cleanup fails.
  }
}
