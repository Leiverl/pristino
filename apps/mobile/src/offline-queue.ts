import * as SQLite from 'expo-sqlite';

export type PendingInspection = {
  id: number;
  lotId: string;
  photoUri: string;
  photoId: string | null;
  payload: {
    clientRequestId: string;
    source: 'MANUAL';
    metabisulfiteEstimated: number;
    metabisulfiteMin: number;
    metabisulfiteMax: number;
    wssvDetected: boolean;
    wssvConfidence: number;
    wssvLesionCount: number;
  };
};

const databasePromise = SQLite.openDatabaseAsync('pristino.db');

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
  if (!columns.some((column) => column.name === 'photo_id')) {
    await database.execAsync(
      'ALTER TABLE pending_inspections ADD COLUMN photo_id TEXT;',
    );
  }
}

export async function enqueueInspection(
  inspection: Omit<PendingInspection, 'id' | 'photoId'> & { photoId?: string | null },
) {
  const database = await databasePromise;
  await database.runAsync(
    'INSERT INTO pending_inspections (lot_id, photo_uri, photo_id, payload) VALUES (?, ?, ?, ?)',
    inspection.lotId,
    inspection.photoUri,
    inspection.photoId ?? null,
    JSON.stringify(inspection.payload),
  );
}

export async function getPendingInspections(): Promise<PendingInspection[]> {
  const database = await databasePromise;
  const rows = await database.getAllAsync<{
    id: number;
    lot_id: string;
    photo_uri: string;
    photo_id: string | null;
    payload: string;
  }>('SELECT id, lot_id, photo_uri, photo_id, payload FROM pending_inspections ORDER BY id ASC');

  return rows.map((row) => ({
    id: row.id,
    lotId: row.lot_id,
    photoUri: row.photo_uri,
    photoId: row.photo_id,
    payload: JSON.parse(row.payload) as PendingInspection['payload'],
  }));
}

export async function setPendingPhotoId(id: number, photoId: string) {
  const database = await databasePromise;
  await database.runAsync(
    'UPDATE pending_inspections SET photo_id = ? WHERE id = ?',
    photoId,
    id,
  );
}

export async function removePendingInspection(id: number) {
  const database = await databasePromise;
  await database.runAsync('DELETE FROM pending_inspections WHERE id = ?', id);
}
