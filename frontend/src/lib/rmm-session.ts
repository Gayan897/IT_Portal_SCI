import { api } from './api';

const DEVICE_UID_KEY = 'sci_rmm_device_uid';

export function getOrCreateRmmSessionUid(): string {
  try {
    let uid = localStorage.getItem(DEVICE_UID_KEY);
    if (!uid) {
      uid =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `web-${crypto.randomUUID()}`
          : `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_UID_KEY, uid);
    }
    return uid;
  } catch {
    return `web-${Date.now()}`;
  }
}

async function collectBrowserTelemetry() {
  const nav = typeof navigator !== 'undefined' ? (navigator as any) : {};
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;

  let storageQuotaGb: number | undefined;
  let storageUsageGb: number | undefined;
  try {
    if (nav.storage?.estimate) {
      const est = await nav.storage.estimate();
      if (est?.quota) storageQuotaGb = Math.round((est.quota / 1024 ** 3) * 100) / 100;
      if (est?.usage) storageUsageGb = Math.round((est.usage / 1024 ** 3) * 1000) / 1000;
    }
  } catch {
    // ignore
  }

  let batteryLevelPct: number | undefined;
  let batteryCharging: boolean | undefined;
  let batteryPresent = false;
  try {
    if (typeof nav.getBattery === 'function') {
      const batt = await nav.getBattery();
      if (batt) {
        batteryPresent = true;
        if (typeof batt.level === 'number') {
          batteryLevelPct = Math.round(batt.level * 100);
        }
        if (typeof batt.charging === 'boolean') {
          batteryCharging = batt.charging;
        }
      }
    }
  } catch {
    // ignore
  }

  let timezone = '';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    // ignore
  }

  return {
    sessionUid: getOrCreateRmmSessionUid(),
    userAgent: nav.userAgent || '',
    platform: nav.platform || '',
    hardwareConcurrency:
      typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined,
    deviceMemoryGb:
      typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    screenResolution:
      typeof window !== 'undefined' && window.screen
        ? `${window.screen.width}x${window.screen.height}`
        : '',
    timezone,
    networkType: conn?.effectiveType || conn?.type || '',
    downlinkMbps: typeof conn?.downlink === 'number' ? conn.downlink : undefined,
    rttMs: typeof conn?.rtt === 'number' ? conn.rtt : undefined,
    storageQuotaGb,
    storageUsageGb,
    batteryPresent,
    batteryLevelPct,
    batteryCharging,
    online: typeof nav.onLine === 'boolean' ? nav.onLine : true,
  };
}

export async function sendRmmSessionCheckin(): Promise<void> {
  const token = localStorage.getItem('itsm_access_token');
  if (!token) return;
  try {
    const telemetry = await collectBrowserTelemetry();
    await api.post('/rmm/session-checkin', telemetry);
  } catch {
    // Silent non-blocking RMM check-in
  }
}

export async function sendRmmSessionOffline(
  reason = 'User signed out of IT Portal',
  triggerAlert = false,
): Promise<void> {
  const token = localStorage.getItem('itsm_access_token');
  if (!token) return;

  const sessionUid = getOrCreateRmmSessionUid();
  const baseUrl = String(api.defaults.baseURL || '/api').replace(/\/+$/, '');

  try {
    await fetch(`${baseUrl}/rmm/session-offline`, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        sessionUid,
        reason,
        triggerAlert,
      }),
    });
  } catch {
    // ignore network outage errors
  }
}

let lastRuntimeErrAt = 0;

export async function reportRmmRuntimeError(
  title: string,
  message: string,
  category = 'SOFTWARE_ERROR',
): Promise<void> {
  const token = localStorage.getItem('itsm_access_token');
  if (!token || !message) return;

  const now = Date.now();
  if (now - lastRuntimeErrAt < 60_000) return;
  lastRuntimeErrAt = now;

  try {
    await api.post('/rmm/report-error', {
      title,
      message,
      category,
      severity: 'WARNING',
    });
  } catch {
    // ignore
  }
}
