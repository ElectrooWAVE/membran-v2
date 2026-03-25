import { useEffect, useRef } from 'react';
import { captureTelemetry } from '../lib/telemetry';
import { useAuth } from '../contexts/AuthContext';
import { enqueueItem } from '../lib/offlineQueue';
import { syncOfflineQueue } from '../lib/syncManager';

const TELEMETRY_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

export function useTelemetry() {
  const { session } = useAuth();
  const token = session?.access_token;
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!token) return;

    const runTelemetry = async () => {
      try {
        const data = await captureTelemetry();
        
        if (navigator.onLine) {
          const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
          await fetch(`${API_URL}/api/telemetry`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify(data)
          });
        } else {
          // Fallback to offline queue
          await enqueueItem('event', {
            event_type: 'system-telemetry',
            data
          });
          // Attempt sync if it magically reconnected
          syncOfflineQueue(token).catch(() => {});
        }
      } catch (err) {
        console.error('[Telemetry] Capture failed:', err);
      }
    };

    // Run immediately on mount
    runTelemetry();

    // Schedule periodic capture
    timeoutRef.current = setInterval(runTelemetry, TELEMETRY_INTERVAL_MS);

    return () => {
      if (timeoutRef.current) clearInterval(timeoutRef.current);
    };
  }, [token]);
}
