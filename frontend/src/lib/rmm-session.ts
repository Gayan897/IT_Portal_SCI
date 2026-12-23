import { api } from './api';

const DEVICE_UID_KEY = 'sci_rmm_device_uid';
const DEVICE_ID_KEY = 'sci_rmm_device_id';

export function getLastRmmDeviceId(): string | null {
  try {
    return localStorage.getItem(DEVICE_ID_KEY);
  } catch {
    return null;
  }
}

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

export async function sendRmmSessionCheckin(): Promise<string | null> {
  const token = localStorage.getItem('itsm_access_token');
  if (!token) return null;
  try {
    const telemetry = await collectBrowserTelemetry();
    const res = await api.post('/rmm/session-checkin', telemetry);
    const deviceId = res.data?.deviceId || null;
    if (deviceId) {
      try {
        localStorage.setItem(DEVICE_ID_KEY, String(deviceId));
      } catch {
        // ignore storage quota errors
      }
    }
    return deviceId;
  } catch {
    // Silent non-blocking RMM check-in
    return null;
  }
}

export async function captureAndUploadScreenSnapshot(
  explicitDeviceId?: string,
  note = 'Shared from browser for IT remote troubleshooting',
): Promise<{ ok: boolean; message: string }> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
    return {
      ok: false,
      message: 'Screen sharing is not supported in this browser. Use Windows Quick Assist (Ctrl+Win+Q).',
    };
  }

  let deviceId = explicitDeviceId || getLastRmmDeviceId();
  if (!deviceId) {
    deviceId = await sendRmmSessionCheckin();
  }
  if (!deviceId) {
    return {
      ok: false,
      message: 'Could not identify this endpoint in RMM yet. Please try again in a few seconds.',
    };
  }

  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });

    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();

    // Wait briefly so the browser paints the captured frame
    await new Promise((r) => setTimeout(r, 250));

    const maxW = 1280;
    const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
    const width = Math.max(320, Math.round(video.videoWidth * scale));
    const height = Math.max(180, Math.round(video.videoHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to create image canvas');
    ctx.drawImage(video, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    if (dataUrl.length > 850_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.5);
    }

    await api.post(`/rmm/devices/${deviceId}/screen-snapshot`, {
      imageDataUrl: dataUrl,
      source: 'BROWSER_SHARE',
      note,
    });

    return {
      ok: true,
      message: 'Screen snapshot sent to IT Admin! IT Support can now inspect it inside RMM.',
    };
  } catch (err: any) {
    if (err?.name === 'NotAllowedError') {
      return { ok: false, message: 'Screen sharing cancelled by user.' };
    }
    return {
      ok: false,
      message: err?.response?.data?.message || err?.message || 'Failed to capture screen snapshot.',
    };
  } finally {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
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
