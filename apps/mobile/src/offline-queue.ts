import * as SQLite from 'expo-sqlite';

export type PendingInspection = {
  id: number;
  lotId: string;
  photoUri: string;
  payload: {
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
}

export async function enqueueInspection(
  inspection: Omit<PendingInspection, 'id'>,
) {
  const database = await databasePromise;
  await database.runAsync(
    'INSERT INTO pending_inspections (lot_id, photo_uri, payload) VALUES (?, ?, ?)',
    inspection.lotId,
    inspection.photoUri,
    JSON.stringify(inspection.payload),
  );
}

export async function getPendingInspections(): Promise<PendingInspection[]> {
  const database = await databasePromise;
  const rows = await database.getAllAsync<{
    id: number;
    lot_id: string;
    photo_uri: string;
    payload: string;
  }>('SELECT id, lot_id, photo_uri, payload FROM pending_inspections ORDER BY id ASC');

  return rows.map((row) => ({
    id: row.id,
    lotId: row.lot_id,
    photoUri: row.photo_uri,
    payload: JSON.parse(row.payload) as PendingInspection['payload'],
  }));
}

export async function removePendingInspection(id: number) {
  const database = await databasePromise;
  await database.runAsync('DELETE FROM pending_inspections WHERE id = ?', id);
}
