import { Device, type DeviceInfo, type BatteryInfo } from '@capacitor/device';
import { Network, type ConnectionStatus } from '@capacitor/network';
import { Geolocation } from '@capacitor/geolocation';
import { App, type AppInfo } from '@capacitor/app';

export interface TelemetryData {
  device: DeviceInfo | null;
  battery: BatteryInfo | null;
  network: ConnectionStatus | null;
  location: {
    lat: number;
    lng: number;
    accuracy: number;
    speed: number | null;
  } | null;
  app: AppInfo | null;
  timestamp: string;
}

export async function captureTelemetry(): Promise<TelemetryData> {
  // Device / OS info
  let device: DeviceInfo | null = null;
  try {
    device = await Device.getInfo();
  } catch { /* ignore */ }

  // Battery info
  let battery: BatteryInfo | null = null;
  try {
    battery = await Device.getBatteryInfo();
  } catch { /* ignore */ }

  // Network info
  let network: ConnectionStatus | null = null;
  try {
    network = await Network.getStatus();
  } catch { /* ignore */ }

  // Location info (only capture if permission already granted to avoid annoying prompts unprompted)
  let location = null;
  try {
    const hasPerm = await Geolocation.checkPermissions();
    if (hasPerm.location === 'granted' || hasPerm.coarseLocation === 'granted') {
      const pos = await Geolocation.getCurrentPosition({
        timeout: 10000,
        maximumAge: 60000,
      });
      location = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        speed: pos.coords.speed,
      };
    }
  } catch { /* ignore */ }

  // App info (version, build)
  let app: AppInfo | null = null;
  try {
    app = await App.getInfo();
  } catch { /* ignore on web */ }

  return {
    device,
    battery,
    network,
    location,
    app,
    timestamp: new Date().toISOString(),
  };
}
