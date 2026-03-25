import { openDB, type IDBPDatabase } from 'idb';

const DB_NAME = 'realitycheck-offline';
const STORE_NAME = 'sync-queue';
const DB_VERSION = 2;

export interface QueuedItem {
  id: string;
  type: 'goal' | 'screen-time' | 'event';
  payload: unknown;
  retries: number;
  createdAt: string;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // Clean up old store if exists
        if (db.objectStoreNames.contains('pending-requests')) {
          db.deleteObjectStore('pending-requests');
        }
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

/** Add an item to the offline sync queue */
export async function enqueueItem(
  type: QueuedItem['type'],
  payload: unknown
): Promise<void> {
  const db = await getDB();
  const item: QueuedItem = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type,
    payload,
    retries: 0,
    createdAt: new Date().toISOString(),
  };
  await db.put(STORE_NAME, item);
}

/** Fetch all pending items from the queue */
export async function getQueuedItems(): Promise<QueuedItem[]> {
  const db = await getDB();
  return (await db.getAll(STORE_NAME)) as QueuedItem[];
}

/** Remove an item after successful sync */
export async function removeItem(id: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORE_NAME, id);
}

/** Clear the entire queue */
export async function clearQueue(): Promise<void> {
  const db = await getDB();
  await db.clear(STORE_NAME);
}

/** Update retries count for an item */
export async function updateItemRetries(id: string, retries: number): Promise<void> {
  const db = await getDB();
  const item = (await db.get(STORE_NAME, id)) as QueuedItem | undefined;
  if (item) {
    item.retries = retries;
    await db.put(STORE_NAME, item);
  }
}

/** Get count of pending items */
export async function getQueueCount(): Promise<number> {
  const db = await getDB();
  return db.count(STORE_NAME);
}
