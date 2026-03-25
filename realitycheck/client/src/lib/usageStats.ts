import { registerPlugin } from '@capacitor/core';
import { Capacitor } from '@capacitor/core';

export interface AppUsageStat {
  package: string;
  foregroundTimeMs: number;
  appName?: string;
}

export interface ApiResponse<T> {
  data: T | null;
  error: string | null;
}

export interface UsageStatsPluginInterface {
  getDailyUsage(): Promise<{ apps: AppUsageStat[] }>;
  requestPermission(): Promise<{ granted: boolean; opened?: boolean }>;
}

export const UsageStats = registerPlugin<UsageStatsPluginInterface>('UsageStats');

/**
 * Get screen time data from the native plugin.
 * On web (development), returns mock data.
 */
export async function getScreenTimeData(): Promise<ApiResponse<AppUsageStat[]>> {
  // On web/non-Android, return mock data for development
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return {
      data: [
        { package: 'com.instagram.android', foregroundTimeMs: 3_600_000, appName: 'Instagram' },
        { package: 'com.whatsapp', foregroundTimeMs: 2_400_000, appName: 'WhatsApp' },
        { package: 'com.google.android.youtube', foregroundTimeMs: 1_800_000, appName: 'YouTube' },
        { package: 'com.twitter.android', foregroundTimeMs: 900_000, appName: 'Twitter' },
        { package: 'com.spotify.music', foregroundTimeMs: 600_000, appName: 'Spotify' },
      ],
      error: null,
    };
  }

  try {
    const result = await UsageStats.getDailyUsage();
    return { data: result.apps, error: null };
  } catch (err: unknown) {
    const error = err as { code?: string; message?: string };

    if (error.code === 'PERMISSION_DENIED' || error.message?.includes('PERMISSION_DENIED')) {
      // Try opening the permission settings
      try {
        await UsageStats.requestPermission();
      } catch {
        // Ignore if settings can't be opened
      }
      return {
        data: null,
        error: 'Usage access permission required. Please enable it in Settings and retry.',
      };
    }

    return {
      data: null,
      error: error.message ?? 'Failed to get screen time data.',
    };
  }
}
