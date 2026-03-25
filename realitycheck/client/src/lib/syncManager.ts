import { getQueuedItems, removeItem, updateItemRetries, type QueuedItem } from './offlineQueue';
import toast from 'react-hot-toast';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const MAX_RETRIES = 3;

/**
 * Determine the API endpoint and method for a queued item type.
 */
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

/**
 * Process all queued offline items.
 * Called when the app comes back online.
 */
export async function syncOfflineQueue(token?: string): Promise<void> {
  const items = await getQueuedItems();

  if (items.length === 0) return;

  toast(`Syncing ${items.length} offline action${items.length > 1 ? 's' : ''}...`, {
    icon: '🔄',
    duration: 3000,
  });

  let successCount = 0;
  let failCount = 0;

  for (const item of items) {
    const { url, method } = getEndpoint(item.type);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(url, {
        method,
        headers,
        body: JSON.stringify(item.payload),
      });

      if (res.ok) {
        await removeItem(item.id);
        successCount++;
      } else {
        // Increment retries
        const newRetries = item.retries + 1;
        if (newRetries >= MAX_RETRIES) {
          console.error(`[SyncManager] Item ${item.id} failed after ${MAX_RETRIES} retries — removing`);
          await removeItem(item.id);
          failCount++;
        } else {
          await updateItemRetries(item.id, newRetries);
          failCount++;
        }
      }
    } catch {
      const newRetries = item.retries + 1;
      if (newRetries >= MAX_RETRIES) {
        console.error(`[SyncManager] Item ${item.id} failed after ${MAX_RETRIES} retries — removing`);
        await removeItem(item.id);
        failCount++;
      } else {
        await updateItemRetries(item.id, newRetries);
        failCount++;
      }
    }
  }

  if (successCount > 0 && failCount === 0) {
    toast.success('All offline data synced!');
  } else if (successCount > 0) {
    toast.success(`Synced ${successCount} items, ${failCount} failed`);
  } else if (failCount > 0) {
    toast.error(`Failed to sync ${failCount} items`);
  }
}

/**
 * Request Background Sync registration.
 * Only works if service worker supports it.
 */
export async function requestBackgroundSync(): Promise<void> {
  if ('serviceWorker' in navigator && 'SyncManager' in window) {
    try {
      const registration = await navigator.serviceWorker.ready;
      await (registration as any).sync.register('sync-offline-data');
    } catch {
      console.warn('[SyncManager] Background sync registration failed');
    }
  }
}
