/// <reference lib="webworker" />

import { openDB } from 'idb';

declare const self: ServiceWorkerGlobalScope;

const DB_NAME = 'realitycheck-offline';
const STORE_NAME = 'sync-queue';
const API_URL = 'http://localhost:3001';

interface QueuedItem {
  id: string;
  type: 'goal' | 'screen-time' | 'event';
  payload: unknown;
  retries: number;
  createdAt: string;
}

function getEndpoint(type: QueuedItem['type']): { url: string; method: string } {
  switch (type) {
    case 'goal':
      return { url: `${API_URL}/api/goals`, method: 'POST' };
    case 'screen-time':
      return { url: `${API_URL}/api/screen-time`, method: 'POST' };
    case 'event':
      return { url: `${API_URL}/api/sync`, method: 'POST' };
    default:
      return { url: `${API_URL}/api/sync`, method: 'POST' };
  }
}

// ── Background Sync ─────────────────────────────────────────────
async function syncOfflineDataFromSW(): Promise<void> {
  const db = await openDB(DB_NAME, 2, {
    upgrade(database) {
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    },
  });

  const items = (await db.getAll(STORE_NAME)) as QueuedItem[];

  for (const item of items) {
    const { url, method } = getEndpoint(item.type);

    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.payload),
      });

      if (res.ok) {
        await db.delete(STORE_NAME, item.id);
      }
    } catch {
      // Will retry on next sync event
    }
  }
}

self.addEventListener('sync', (event: any) => {
  if (event.tag === 'sync-offline-data') {
    event.waitUntil(syncOfflineDataFromSW());
  }
});

// ── Push Notifications ──────────────────────────────────────────
self.addEventListener('push', (event) => {
  const data = event.data?.json() || {};
  event.waitUntil(
    self.registration.showNotification(data.title || 'RealityCheck', {
      body: data.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: data.data,
      tag: data.tag || 'realitycheck',
      actions: data.actions || [{ action: 'open', title: 'Open Dashboard' }],
    } as NotificationOptions)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  
  const action = event.action;
  
  if (['yes', 'partial', 'no'].includes(action)) {
    // Background action without opening window
    event.waitUntil(
      fetch('/api/checkin/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, date: new Date().toISOString().split('T')[0] })
      }).catch(err => {
        console.error('Offline Action Failed, queuing skipped for MVP.', err);
      })
    );
  } else if (action === 'open' || !action) {
    event.waitUntil(
      (self as any).clients.openWindow('/dashboard?tab=report')
    );
  }
});
