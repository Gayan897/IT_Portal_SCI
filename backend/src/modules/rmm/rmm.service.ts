import * as net from 'net';
import * as crypto from 'crypto';
import {
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  OnModuleInit,
  OnModuleDestroy,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { FirebaseService } from '../../firebase/firebase.service';
import { TicketsService } from '../tickets/tickets.service';
import { NotificationsService } from '../notifications/notifications.service';
import { Impact, Role, TicketPriority, Urgency } from '../../common/interfaces/types';

export type RmmDeviceType =
  | 'SERVER'
  | 'WORKSTATION'
  | 'LAPTOP'
  | 'NETWORK'
  | 'PRINTER'
  | 'SERVICE';

export type RmmDeviceStatus = 'ONLINE' | 'WARNING' | 'CRITICAL' | 'OFFLINE' | 'UNKNOWN';
export type RmmMonitorType = 'AGENT' | 'WEB_SESSION' | 'HTTP' | 'TCP' | 'LAN_PING';
export type CleanupScope =
  | 'SAFE_SYSTEM_CACHE'
  | 'DEEP_USER_TEMP_AND_CACHE'
  | 'WINDOWS_UPDATE_CACHE';

export interface RmmDriveInfo {
  drive: string;
  label?: string;
  totalGb: number;
  freeGb: number;
  usedPercent: number;
}

export interface RmmSettings {
  enrollmentKey: string;
  offlineThresholdMinutes: number;
  cpuAlertThreshold: number;
  ramAlertThreshold: number;
  diskAlertThreshold: number;
  autoCreateTickets: boolean;
  syncToAssets: boolean;
  updatedAt?: string;
}

const CLEANUP_SCRIPTS: Record<
  CleanupScope,
  { title: string; description: string; command: string }
> = {
  SAFE_SYSTEM_CACHE: {
    title: 'Authorized Safe Temp & Recycle Bin Cleanup',
    description:
      'Clears C:\\Windows\\Temp, User %TEMP% files older than 3 days, and empties the Recycle Bin. User documents are never touched.',
    command: `$before = [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 2)
$removedBytes = 0
$cutoff = (Get-Date).AddDays(-3)
foreach ($p in @("$env:SystemRoot\\Temp", $env:TEMP)) {
  if (Test-Path $p) {
    Get-ChildItem -Path $p -Recurse -Force -ErrorAction SilentlyContinue | Where-Object { -not $_.PSIsContainer -and $_.LastWriteTime -lt $cutoff } | ForEach-Object {
      $removedBytes += $_.Length
      Remove-Item $_.FullName -Force -ErrorAction SilentlyContinue
    }
  }
}
try { Clear-RecycleBin -Force -ErrorAction SilentlyContinue } catch {}
$after = [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 2)
$reclaimed = [math]::Round(($after - $before), 2)
Write-Output "[CLEANUP_SUMMARY] beforeFreeGb=$before afterFreeGb=$after reclaimedGb=$reclaimed"
Write-Output "Authorized Safe Temp & Recycle Bin Cleanup complete."
Write-Output "Drive C: Free Before: $before GB | After: $after GB | Reclaimed: $reclaimed GB"`,
  },
  DEEP_USER_TEMP_AND_CACHE: {
    title: 'Authorized Deep Cache & Browser/Teams Cleanup',
    description:
      'Clears Windows Temp, all User %TEMP%, Recycle Bin, Delivery Optimization cache, and Edge/Chrome/Teams cache folders. User personal files stay intact.',
    command: `$before = [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 2)
foreach ($p in @("$env:SystemRoot\\Temp", $env:TEMP, "$env:SystemRoot\\SoftwareDistribution\\DeliveryOptimization\\Cache")) {
  if (Test-Path $p) {
    Get-ChildItem -Path $p -Recurse -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
  }
}
Get-ChildItem "C:\\Users" -Directory -ErrorAction SilentlyContinue | ForEach-Object {
  $u = $_.FullName
  foreach ($sub in @(
    "$u\\AppData\\Local\\Temp",
    "$u\\AppData\\Local\\Microsoft\\Edge\\User Data\\Default\\Cache",
    "$u\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cache",
    "$u\\AppData\\Roaming\\Microsoft\\Teams\\Cache"
  )) {
    if (Test-Path $sub) {
      Get-ChildItem -Path $sub -Recurse -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}
try { Clear-RecycleBin -Force -ErrorAction SilentlyContinue } catch {}
$after = [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 2)
$reclaimed = [math]::Round(($after - $before), 2)
Write-Output "[CLEANUP_SUMMARY] beforeFreeGb=$before afterFreeGb=$after reclaimedGb=$reclaimed"
Write-Output "Authorized Deep Cache Cleanup complete."
Write-Output "Drive C: Free Before: $before GB | After: $after GB | Reclaimed: $reclaimed GB"`,
  },
  WINDOWS_UPDATE_CACHE: {
    title: 'Authorized Windows Update & Installer Cache Cleanup',
    description:
      'Stops wuauserv, clears C:\\Windows\\SoftwareDistribution\\Download, restarts wuauserv, and clears Windows Temp & Recycle Bin.',
    command: `$before = [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 2)
try { Stop-Service -Name wuauserv -Force -ErrorAction SilentlyContinue } catch {}
if (Test-Path "$env:SystemRoot\\SoftwareDistribution\\Download") {
  Get-ChildItem "$env:SystemRoot\\SoftwareDistribution\\Download" -Recurse -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
}
try { Start-Service -Name wuauserv -ErrorAction SilentlyContinue } catch {}
if (Test-Path "$env:SystemRoot\\Temp") {
  Get-ChildItem "$env:SystemRoot\\Temp" -Recurse -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
}
try { Clear-RecycleBin -Force -ErrorAction SilentlyContinue } catch {}
$after = [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 2)
$reclaimed = [math]::Round(($after - $before), 2)
Write-Output "[CLEANUP_SUMMARY] beforeFreeGb=$before afterFreeGb=$after reclaimedGb=$reclaimed"
Write-Output "Authorized Windows Update Cache Cleanup complete."
Write-Output "Drive C: Free Before: $before GB | After: $after GB | Reclaimed: $reclaimed GB"`,
  },
};

const INVESTIGATION_SCRIPT = `$drives = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object {
  $t = [math]::Round($_.Size / 1GB, 2)
  $f = [math]::Round($_.FreeSpace / 1GB, 2)
  $u = if ($_.Size -gt 0) { [math]::Round((($_.Size - $_.FreeSpace) / $_.Size) * 100, 1) } else { 0 }
  "$($_.DeviceID) ($($_.VolumeName)) -> $f GB free / $t GB total ($u% used)"
}
function Get-FolderSizeMB($path) {
  if (-not (Test-Path $path)) { return 0 }
  $b = (Get-ChildItem -Path $path -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
  return [math]::Round(($b / 1MB), 1)
}
$winTempMb = Get-FolderSizeMB "$env:SystemRoot\\Temp"
$usrTempMb = Get-FolderSizeMB "$env:TEMP"
$wuCacheMb = Get-FolderSizeMB "$env:SystemRoot\\SoftwareDistribution\\Download"
$topDirs = Get-ChildItem "C:\\Users" -Directory -ErrorAction SilentlyContinue | ForEach-Object {
  $sz = Get-FolderSizeMB $_.FullName
  [PSCustomObject]@{ User = $_.Name; SizeMB = $sz }
} | Sort-Object SizeMB -Descending | Select-Object -First 5
$topProcs = Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 6 Name,Id,@{N="RAM_MB";E={[math]::Round($_.WorkingSet64/1MB,1)}}

Write-Output "=== DRIVE SPACE BREAKDOWN ==="
$drives | ForEach-Object { Write-Output $_ }
Write-Output ""
Write-Output "=== RECLAIMABLE CACHE & TEMP ==="
Write-Output "Windows Temp (C:\\Windows\\Temp): $winTempMb MB"
Write-Output "Current User Temp (%TEMP%): $usrTempMb MB"
Write-Output "Windows Update Download Cache: $wuCacheMb MB"
Write-Output ""
Write-Output "=== TOP USER PROFILES BY SIZE ==="
($topDirs | Format-Table -AutoSize | Out-String).Trim() | Write-Output
Write-Output ""
Write-Output "=== TOP MEMORY PROCESSES ==="
($topProcs | Format-Table -AutoSize | Out-String).Trim() | Write-Output`;

@Injectable()
export class RmmService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RmmService.name);
  private readonly DEVICES_COL = 'rmm_devices';
  private readonly ALERTS_COL = 'rmm_alerts';
  private readonly COMMANDS_COL = 'rmm_commands';
  private readonly SETTINGS_DOC = 'rmm_settings';

  // Firestore Spark-plan friendly persistence settings. Live status is kept in
  // memory; unchanged telemetry is flushed in batches every 15 minutes and
  // important state changes (online/offline/alerts/commands) are written immediately.
  private readonly DEVICE_PERSIST_INTERVAL_MS = 15 * 60_000;
  private readonly ALERT_ENSURE_COOLDOWN_MS = 15 * 60_000;
  private readonly DIRECTORY_CACHE_TTL_MS = 6 * 60 * 60_000;
  private readonly OVERVIEW_CACHE_TTL_MS = 4 * 60_000;
  private readonly PROBE_INTERVAL_MS = 5 * 60_000;
  private readonly ASSET_SYNC_INTERVAL_MS = 6 * 60 * 60_000;

  private monitorInterval: NodeJS.Timeout | null = null;
  private cachedSettings: RmmSettings | null = null;

  private deviceCache = new Map<string, any>();
  private devicesLoaded = false;
  private devicesLoadPromise: Promise<void> | null = null;
  private dirtyDeviceIds = new Set<string>();
  private devicePersistedAt = new Map<string, number>();
  private alertEnsureCache = new Map<string, { at: number; alert: any }>();
  private alertResolveCheckedAt = new Map<string, number>();
  private readonly ALERT_RESOLVE_RECHECK_MS = 15 * 60_000;
  private directoryCache: {
    assets?: { at: number; items: any[] };
    users?: { at: number; items: any[] };
  } = {};
  private directoryFailedAt = new Map<'assets' | 'users', number>();
  private assetSyncAt = new Map<string, number>();
  private overviewDataCache: { at: number; alerts: any[]; commands: any[] } | null = null;
  private lastProbeRunAt = 0;

  constructor(
    private readonly firebaseService: FirebaseService,
    @Inject(forwardRef(() => TicketsService))
    private readonly ticketsService: TicketsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  onModuleInit() {
    // Load once; afterwards all heartbeat/check-in handling is served from
    // memory and persisted with throttling instead of scanning Firestore.
    void this.ensureDevicesLoaded().catch((err) => {
      this.logger.warn(`RMM device cache warm-up skipped: ${err?.message || err}`);
    });
    this.monitorInterval = setInterval(() => {
      void this.runScheduledChecks().catch((err) => {
        this.logger.warn(`RMM scheduled check skipped: ${err?.message || err}`);
      });
    }, 60_000);
  }

  onModuleDestroy() {
    if (this.monitorInterval) {
      clearInterval(this.monitorInterval);
      this.monitorInterval = null;
    }
    void this.flushDirtyDevices(true);
  }

  private async ensureDevicesLoaded(): Promise<void> {
    if (this.devicesLoaded) return;
    if (this.devicesLoadPromise) return this.devicesLoadPromise;
    this.devicesLoadPromise = (async () => {
      const snap = await this.firebaseService.collection(this.DEVICES_COL).get();
      for (const docSnap of snap.docs) {
        if (!this.deviceCache.has(docSnap.id)) {
          const data = { id: docSnap.id, ...(docSnap.data() as any) };
          this.deviceCache.set(docSnap.id, data);
          if (!this.devicePersistedAt.has(docSnap.id)) {
            this.devicePersistedAt.set(docSnap.id, Date.now());
          }
        }
      }
      this.devicesLoaded = true;
    })().finally(() => {
      this.devicesLoadPromise = null;
    });
    return this.devicesLoadPromise;
  }

  private async getDeviceFromCache(id: string): Promise<any | null> {
    await this.ensureDevicesLoaded();
    return this.deviceCache.get(id) || null;
  }

  private cachePatchDevice(id: string, patch: any): any {
    const current = this.deviceCache.get(id) || { id };
    const next = { ...current, ...patch };
    this.deviceCache.set(id, next);
    return next;
  }

  private async persistDeviceNow(id: string): Promise<void> {
    const device = this.deviceCache.get(id);
    if (!device) return;
    await this.firebaseService.doc(this.DEVICES_COL, id).set(device, { merge: true });
    this.dirtyDeviceIds.delete(id);
    this.devicePersistedAt.set(id, Date.now());
  }

  private async persistDeviceSafely(id: string): Promise<void> {
    try {
      await this.persistDeviceNow(id);
    } catch (err: any) {
      this.dirtyDeviceIds.add(id);
      this.logger.warn(`RMM device persist failed for ${id}: ${err?.message || err}`);
    }
  }

  private async flushDirtyDevices(force = false): Promise<void> {
    if (this.dirtyDeviceIds.size === 0) return;
    const nowMs = Date.now();
    for (const id of Array.from(this.dirtyDeviceIds)) {
      const lastPersist = this.devicePersistedAt.get(id) || 0;
      if (!force && nowMs - lastPersist < this.DEVICE_PERSIST_INTERVAL_MS) continue;
      try {
        await this.persistDeviceNow(id);
      } catch (err: any) {
        this.logger.warn(`RMM dirty flush skipped for ${id}: ${err?.message || err}`);
      }
    }
  }

  private invalidateOverviewCache() {
    this.overviewDataCache = null;
  }

  private async getDirectory(name: 'assets' | 'users'): Promise<any[]> {
    const nowMs = Date.now();
    const cached = this.directoryCache[name];
    if (cached && nowMs - cached.at < this.DIRECTORY_CACHE_TTL_MS) {
      return cached.items;
    }
    if (nowMs - (this.directoryFailedAt.get(name) || 0) < 60_000) {
      return cached?.items || [];
    }
    try {
      const snap = await this.firebaseService.collection(name).get();
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
      this.directoryCache[name] = { at: nowMs, items };
      this.directoryFailedAt.delete(name);
      return items;
    } catch (err: any) {
      this.directoryFailedAt.set(name, nowMs);
      this.logger.warn(`RMM directory cache (${name}) skipped: ${err?.message || err}`);
      return cached?.items || [];
    }
  }

  private updateDirectoryItem(
    name: 'assets' | 'users',
    id: string,
    patch: any,
    isNew = false,
  ) {
    const entry = this.directoryCache[name];
    if (!entry) return;
    const index = entry.items.findIndex((item) => item.id === id);
    if (index >= 0) {
      entry.items[index] = { ...entry.items[index], ...patch };
    } else if (isNew) {
      entry.items.push({ id, ...patch });
    }
  }

  private getDefaultSettings(): RmmSettings {
    return {
      enrollmentKey:
        process.env.RMM_AGENT_KEY ||
        `sci-rmm-${crypto.randomBytes(12).toString('hex')}`,
      offlineThresholdMinutes: 3,
      cpuAlertThreshold: 90,
      ramAlertThreshold: 90,
      diskAlertThreshold: 90,
      autoCreateTickets: false,
      syncToAssets: true,
    };
  }

  async getSettings(): Promise<RmmSettings> {
    if (this.cachedSettings) return this.cachedSettings;

    try {
      const ref = this.firebaseService.doc('system_config', this.SETTINGS_DOC);
      const snap = await ref.get();
      if (snap.exists) {
        const data = snap.data() as Partial<RmmSettings>;
        const merged: RmmSettings = {
          ...this.getDefaultSettings(),
          ...data,
          enrollmentKey:
            process.env.RMM_AGENT_KEY ||
            data.enrollmentKey ||
            this.getDefaultSettings().enrollmentKey,
        };
        this.cachedSettings = merged;
        return merged;
      }

      const initial = {
        ...this.getDefaultSettings(),
        updatedAt: new Date().toISOString(),
      };
      await ref.set(initial, { merge: true }).catch(() => {});
      this.cachedSettings = initial;
      return initial;
    } catch {
      // Do not cache a failed read: a cached random fallback enrollment key
      // would lock agents out until the backend restarts.
      return this.cachedSettings || this.getDefaultSettings();
    }
  }

  async updateSettings(updates: Partial<RmmSettings>): Promise<RmmSettings> {
    const current = await this.getSettings();
    const next: RmmSettings = {
      ...current,
      offlineThresholdMinutes:
        updates.offlineThresholdMinutes !== undefined
          ? Math.max(1, Math.min(1440, Number(updates.offlineThresholdMinutes) || 5))
          : current.offlineThresholdMinutes,
      cpuAlertThreshold:
        updates.cpuAlertThreshold !== undefined
          ? Math.max(50, Math.min(100, Number(updates.cpuAlertThreshold) || 90))
          : current.cpuAlertThreshold,
      ramAlertThreshold:
        updates.ramAlertThreshold !== undefined
          ? Math.max(50, Math.min(100, Number(updates.ramAlertThreshold) || 90))
          : current.ramAlertThreshold,
      diskAlertThreshold:
        updates.diskAlertThreshold !== undefined
          ? Math.max(50, Math.min(100, Number(updates.diskAlertThreshold) || 90))
          : current.diskAlertThreshold,
      autoCreateTickets:
        updates.autoCreateTickets !== undefined
          ? Boolean(updates.autoCreateTickets)
          : current.autoCreateTickets,
      syncToAssets:
        updates.syncToAssets !== undefined
          ? Boolean(updates.syncToAssets)
          : current.syncToAssets,
      updatedAt: new Date().toISOString(),
    };

    await this.firebaseService
      .doc('system_config', this.SETTINGS_DOC)
      .set(next, { merge: true });
    this.cachedSettings = next;
    return next;
  }

  async regenerateEnrollmentKey(): Promise<RmmSettings> {
    const current = await this.getSettings();
    const next: RmmSettings = {
      ...current,
      enrollmentKey: `sci-rmm-${crypto.randomBytes(12).toString('hex')}`,
      updatedAt: new Date().toISOString(),
    };
    await this.firebaseService
      .doc('system_config', this.SETTINGS_DOC)
      .set(next, { merge: true });
    this.cachedSettings = next;
    return next;
  }

  async validateAgentKey(providedKey?: string) {
    if (!providedKey) {
      throw new UnauthorizedException('Missing x-rmm-key header');
    }
    const settings = await this.getSettings();
    if (providedKey.trim() !== settings.enrollmentKey) {
      throw new UnauthorizedException('Invalid RMM agent enrollment key');
    }
  }

  private hasUsageTelemetry(device: any): boolean {
    const metrics = device?.metrics || {};
    return [metrics.cpuPercent, metrics.ramUsedPercent, metrics.diskUsedPercent].some(
      (value) =>
        value !== undefined &&
        value !== null &&
        value !== '' &&
        Number.isFinite(Number(value)),
    );
  }

  private computeHeartbeatStatus(
    device: any,
    settings: RmmSettings,
  ): { status: RmmDeviceStatus; reason?: string } {
    const nowMs = Date.now();
    const lastSeenMs = device.lastSeenAt ? new Date(device.lastSeenAt).getTime() : 0;
    const sessionLastSeenMs = device.sessionLastSeenAt
      ? new Date(device.sessionLastSeenAt).getTime()
      : 0;
    const sessionOfflineAtMs = device.sessionOfflineAt
      ? new Date(device.sessionOfflineAt).getTime()
      : 0;
    const thresholdMs = settings.offlineThresholdMinutes * 60_000;
    const hasActivePortalSession =
      device.sessionOnline === true &&
      sessionLastSeenMs > 0 &&
      nowMs - sessionLastSeenMs <= thresholdMs &&
      (!sessionOfflineAtMs || sessionOfflineAtMs < sessionLastSeenMs);

    if (device.monitorType === 'AGENT') {
      if (!lastSeenMs) {
        if (hasActivePortalSession) {
          return {
            status: 'ONLINE',
            reason: 'Online via active IT Portal session — waiting for agent heartbeat',
          };
        }
        return { status: 'UNKNOWN' };
      }
      if (nowMs - lastSeenMs > thresholdMs) {
        if (hasActivePortalSession) {
          return {
            status: 'ONLINE',
            reason: 'Online via active IT Portal session — agent heartbeat pending',
          };
        }
        return {
          status: 'OFFLINE',
          reason: `No agent heartbeat for > ${settings.offlineThresholdMinutes} min`,
        };
      }
    }

    if (device.monitorType === 'WEB_SESSION') {
      const offlineAtMs = device.sessionOfflineAt
        ? new Date(device.sessionOfflineAt).getTime()
        : 0;
      if (
        device.lastProbeStatus === 'DOWN' ||
        (offlineAtMs && offlineAtMs >= lastSeenMs)
      ) {
        return {
          status: 'OFFLINE',
          reason:
            device.lastProbeError ||
            device.statusReason ||
            'User session offline / disconnected',
        };
      }
      if (!lastSeenMs) return { status: 'UNKNOWN' };
      if (nowMs - lastSeenMs > thresholdMs) {
        return {
          status: 'OFFLINE',
          reason: `No active portal heartbeat for > ${settings.offlineThresholdMinutes} min`,
        };
      }
    }

    if (
      device.monitorType === 'HTTP' ||
      device.monitorType === 'TCP' ||
      device.monitorType === 'LAN_PING'
    ) {
      if (device.lastProbeStatus === 'DOWN') {
        return {
          status: device.monitorType === 'LAN_PING' ? 'OFFLINE' : 'CRITICAL',
          reason: device.lastProbeError || 'Connectivity probe failed',
        };
      }
      // LAN_PING hosts stay ONLINE once reported UP unless a scan finds them DOWN
      // or no LAN scan has checked them for > 24 hours.
      const lanStaleMs = Math.max(24 * 60 * 60_000, thresholdMs * 12);
      if (device.monitorType === 'LAN_PING' && lastSeenMs && nowMs - lastSeenMs > lanStaleMs) {
        return {
          status: 'OFFLINE',
          reason: 'No LAN scan update in > 24 hours (re-run LAN Subnet Scanner)',
        };
      }
    }

    const m = device.metrics || {};
    const cpu = Number(m.cpuPercent ?? 0);
    const ram = Number(m.ramUsedPercent ?? 0);
    const disk = Number(m.diskUsedPercent ?? 0);

    if (disk >= settings.diskAlertThreshold) {
      const freeLabel = m.diskFreeGb !== undefined && m.diskFreeGb !== null ? ` (${m.diskFreeGb} GB free)` : '';
      return { status: 'CRITICAL', reason: `Low disk space — ${disk}% used${freeLabel}` };
    }
    if (Number(device.activeCriticalErrorCount || 0) > 0) {
      return {
        status: 'CRITICAL',
        reason: device.lastErrorMessage || 'Critical hardware / OS defect detected',
      };
    }
    if (cpu >= settings.cpuAlertThreshold || ram >= settings.ramAlertThreshold) {
      return {
        status: 'WARNING',
        reason: `High utilization (CPU ${cpu}%, RAM ${ram}%)`,
      };
    }
    if (Number(device.activeWarningErrorCount || 0) > 0) {
      return {
        status: 'WARNING',
        reason: device.lastErrorMessage || 'Device / application error reported',
      };
    }

    if (device.lastSeenAt || device.lastProbedAt) {
      if (device.monitorType === 'WEB_SESSION' && !this.hasUsageTelemetry(device)) {
        return {
          status: 'ONLINE',
          reason: 'Online via IT Portal session — agent telemetry pending',
        };
      }
      return { status: 'ONLINE', reason: 'Healthy' };
    }
    return { status: device.status || 'UNKNOWN' };
  }

  async listDevices(): Promise<any[]> {
    await this.ensureDevicesLoaded();
    const settings = await this.getSettings();

    const newlyOffline: Array<{ raw: any; reason: string }> = [];
    const devices = Array.from(this.deviceCache.values()).map((cached) => {
      const raw = { ...cached };
      const computed = this.computeHeartbeatStatus(raw, settings);
      if (computed.status === 'OFFLINE' && raw.status !== 'OFFLINE' && raw.lastSeenAt) {
        const offlineDevice = {
          ...raw,
          status: 'OFFLINE',
          statusReason: computed.reason || '',
          updatedAt: new Date().toISOString(),
        };
        this.deviceCache.set(raw.id, offlineDevice);
        raw.status = 'OFFLINE';
        raw.statusReason = computed.reason || '';
        newlyOffline.push({
          raw: offlineDevice,
          reason: computed.reason || 'Agent heartbeat timed out',
        });
      }
      return {
        ...raw,
        status: computed.status,
        statusReason: computed.reason || raw.statusReason || '',
        hasUsageTelemetry: this.hasUsageTelemetry(raw),
      };
    });

    if (newlyOffline.length > 0) {
      void Promise.all(
        newlyOffline.map(async ({ raw, reason }) => {
          await this.persistDeviceNow(raw.id).catch(() => {});
          await this.ensureAlert(
            raw,
            'OFFLINE',
            'CRITICAL',
            `${raw.displayName || raw.hostname} went offline (${reason})`,
          ).catch(() => {});
        }),
      );
    }

    const weight: Record<string, number> = {
      CRITICAL: 4,
      OFFLINE: 3,
      WARNING: 2,
      UNKNOWN: 1,
      ONLINE: 0,
    };

    devices.sort((a, b) => {
      const wDiff = (weight[b.status] || 0) - (weight[a.status] || 0);
      if (wDiff !== 0) return wDiff;
      return String(a.displayName || a.hostname || '').localeCompare(
        String(b.displayName || b.hostname || ''),
      );
    });

    return devices;
  }

  async listAlerts(): Promise<any[]> {
    let snap: FirebaseFirestore.QuerySnapshot;
    try {
      snap = await this.firebaseService
        .collection(this.ALERTS_COL)
        .orderBy('createdAt', 'desc')
        .limit(200)
        .get();
    } catch {
      snap = await this.firebaseService.collection(this.ALERTS_COL).limit(200).get();
    }
    const alerts = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    alerts.sort(
      (a, b) =>
        new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
    );
    return alerts.slice(0, 200);
  }

  async getOverview(userRole?: string, forceRefresh = false) {
    await this.ensureDevicesLoaded();
    const [devices, settings] = await Promise.all([
      this.listDevices(),
      this.getSettings(),
    ]);

    const cached = this.overviewDataCache;
    const cacheFresh =
      !forceRefresh &&
      cached &&
      Date.now() - cached.at < this.overviewCacheTtl();
    let alerts: any[] = [];
    let commands: any[] = [];

    if (cacheFresh && cached) {
      alerts = cached.alerts;
      commands = cached.commands;
    } else {
      try {
        const [alertsSnap, cmdsSnap] = await Promise.all([
          this.firebaseService
            .collection(this.ALERTS_COL)
            .orderBy('createdAt', 'desc')
            .limit(200)
            .get(),
          this.firebaseService
            .collection(this.COMMANDS_COL)
            .orderBy('createdAt', 'desc')
            .limit(60)
            .get(),
        ]);
        alerts = alertsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
        alerts.sort(
          (a, b) =>
            new Date(b.createdAt || 0).getTime() -
            new Date(a.createdAt || 0).getTime(),
        );
        commands = cmdsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
        commands.sort(
          (a, b) =>
            new Date(b.createdAt || 0).getTime() -
            new Date(a.createdAt || 0).getTime(),
        );
        this.overviewDataCache = { at: Date.now(), alerts, commands };
      } catch (err) {
        if (cached) {
          alerts = cached.alerts;
          commands = cached.commands;
        } else {
          throw err;
        }
      }
    }

    const openAlerts = alerts.filter((a) => a.status !== 'RESOLVED');
    const pendingAuthorizations = commands.filter(
      (c) => c.status === 'PENDING_AUTHORIZATION',
    );
    const summary = {
      totalDevices: devices.length,
      onlineCount: devices.filter((d) => d.status === 'ONLINE').length,
      warningCount: devices.filter((d) => d.status === 'WARNING').length,
      criticalCount: devices.filter((d) => d.status === 'CRITICAL').length,
      offlineCount: devices.filter((d) => d.status === 'OFFLINE').length,
      openAlertsCount: openAlerts.length,
      pendingCommandsCount: commands.filter(
        (c) => c.status === 'PENDING' || c.status === 'RUNNING',
      ).length,
      pendingAuthorizationsCount: pendingAuthorizations.length,
    };

    const safeSettings =
      userRole === Role.SYSTEM_ADMIN || userRole === Role.IT_MANAGER
        ? settings
        : { ...settings, enrollmentKey: '********' };

    return {
      summary,
      devices,
      alerts,
      recentCommands: commands,
      pendingAuthorizations,
      settings: safeSettings,
    };
  }

  private overviewCacheTtl(): number {
    return this.OVERVIEW_CACHE_TTL_MS;
  }

  async createDevice(data: any) {
    const hostname = String(data?.hostname || data?.displayName || '').trim();
    const displayName = String(data?.displayName || hostname).trim();
    if (!hostname) {
      throw new BadRequestException('Hostname or Service Name is required.');
    }

    const monitorType: RmmMonitorType = data?.monitorType || 'AGENT';
    const probeTarget = String(data?.probeTarget || '').trim();
    if ((monitorType === 'HTTP' || monitorType === 'TCP') && !probeTarget) {
      throw new BadRequestException(
        'Probe target (URL or host:port) is required for HTTP/TCP monitoring.',
      );
    }

    const id = `rmm-${uuidv4().slice(0, 10)}`;
    const now = new Date().toISOString();

    const device: any = {
      id,
      hostname,
      displayName,
      deviceType: (data?.deviceType || 'WORKSTATION') as RmmDeviceType,
      monitorType,
      probeTarget,
      company: String(data?.company || 'SCI').trim(),
      department: String(data?.department || '').trim(),
      ownerRole: String(data?.ownerRole || '').trim(),
      assignedToName: String(data?.assignedToName || '').trim(),
      assignedToEmail: String(data?.assignedToEmail || '').trim().toLowerCase(),
      ipAddress: String(data?.ipAddress || '').trim(),
      macAddress: String(data?.macAddress || '').trim(),
      osName: String(data?.osName || '').trim(),
      osVersion: String(data?.osVersion || '').trim(),
      manufacturer: String(data?.manufacturer || '').trim(),
      model: String(data?.model || '').trim(),
      serialNumber: String(data?.serialNumber || '').trim(),
      processor: String(data?.processor || '').trim(),
      ramTotalGb: data?.ramTotalGb ? Number(data.ramTotalGb) : null,
      diskTotalGb: data?.diskTotalGb ? Number(data.diskTotalGb) : null,
      drives: [],
      assetId: String(data?.assetId || '').trim(),
      assetTag: String(data?.assetTag || '').trim(),
      status: 'UNKNOWN' as RmmDeviceStatus,
      metrics: {},
      softwareInventory: [],
      notes: String(data?.notes || '').trim(),
      lastSeenAt: null,
      lastProbedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    this.deviceCache.set(id, device);
    await this.persistDeviceNow(id)

    if (monitorType === 'HTTP' || monitorType === 'TCP') {
      return this.probeDevice(id);
    }

    return device;
  }

  async updateDevice(id: string, data: any) {
    const existing = await this.getDeviceFromCache(id);
    if (!existing) {
      throw new NotFoundException('Monitored device not found');
    }

    const allowedFields = [
      'hostname',
      'displayName',
      'deviceType',
      'monitorType',
      'probeTarget',
      'company',
      'department',
      'ownerRole',
      'assignedToName',
      'assignedToEmail',
      'ipAddress',
      'macAddress',
      'osName',
      'model',
      'serialNumber',
      'assetId',
      'assetTag',
      'notes',
    ];

    const updates: any = { updatedAt: new Date().toISOString() };
    for (const key of allowedFields) {
      if (data[key] !== undefined) {
        updates[key] = data[key];
      }
    }

    await this.ensureDevicesLoaded();
    this.cachePatchDevice(id, updates);
    await this.persistDeviceNow(id);
    return { ...(this.deviceCache.get(id) || { id }) };
  }

  async deleteDevice(id: string) {
    const existing = await this.getDeviceFromCache(id);
    if (!existing) {
      throw new NotFoundException('Monitored device not found');
    }
    await this.firebaseService.doc(this.DEVICES_COL, id).delete();
    this.deviceCache.delete(id);
    this.dirtyDeviceIds.delete(id);
    this.devicePersistedAt.delete(id);
    this.alertEnsureCache.forEach((_value, key) => {
      if (key.startsWith(`${id}:`)) this.alertEnsureCache.delete(key);
    });
    this.invalidateOverviewCache();
    return { success: true };
  }

  private async runHttpProbe(targetUrl: string): Promise<{
    ok: boolean;
    latencyMs: number;
    statusCode?: number;
    error?: string;
  }> {
    const url = /^https?:\/\//i.test(targetUrl) ? targetUrl : `https://${targetUrl}`;
    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
      });
      const latencyMs = Date.now() - start;
      if (res.ok || (res.status >= 200 && res.status < 400)) {
        return { ok: true, latencyMs, statusCode: res.status };
      }
      return {
        ok: false,
        latencyMs,
        statusCode: res.status,
        error: `HTTP ${res.status} ${res.statusText}`,
      };
    } catch (err: any) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        error: err?.name === 'AbortError' ? 'Probe timed out (8s)' : err?.message || 'Fetch failed',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private runTcpProbe(target: string): Promise<{
    ok: boolean;
    latencyMs: number;
    statusCode?: number;
    error?: string;
  }> {
    return new Promise((resolve) => {
      const [hostPart, portPart] = target.split(':');
      const host = (hostPart || '').trim();
      const port = parseInt(portPart || '443', 10);
      if (!host || Number.isNaN(port)) {
        resolve({ ok: false, latencyMs: 0, error: 'Invalid host:port format' });
        return;
      }

      const start = Date.now();
      const socket = new net.Socket();
      let settled = false;

      const finish = (ok: boolean, error?: string) => {
        if (settled) return;
        settled = true;
        try {
          socket.destroy();
        } catch {
          // ignore
        }
        resolve({ ok, latencyMs: Date.now() - start, error });
      };

      socket.setTimeout(5000);
      socket.once('connect', () => finish(true));
      socket.once('timeout', () => finish(false, `TCP ${host}:${port} timed out (5s)`));
      socket.once('error', (err) => finish(false, err.message));
      socket.connect(port, host);
    });
  }

  async probeDevice(id: string) {
    const existing = await this.getDeviceFromCache(id);
    if (!existing) {
      throw new NotFoundException('Monitored device not found');
    }

    const device: any = { ...existing };
    const settings = await this.getSettings();
    const now = new Date().toISOString();

    if (device.monitorType === 'AGENT' || device.monitorType === 'WEB_SESSION' || device.monitorType === 'LAN_PING') {
      const computed = this.computeHeartbeatStatus(device, settings);
      const patch = {
        status: computed.status,
        statusReason: computed.reason || '',
        lastProbedAt: now,
        updatedAt: now,
      };
      this.cachePatchDevice(id, patch);
      await this.persistDeviceSafely(id);
      if (computed.status === 'OFFLINE' || computed.status === 'CRITICAL') {
        await this.ensureAlert({ ...device, ...patch }, 'OFFLINE', 'CRITICAL', computed.reason || 'Device offline');
      }
      return { ...(this.deviceCache.get(id) || { id, ...patch }) };
    }

    const host = (device.probeTarget || device.ipAddress || device.hostname || '').trim();
    const isPrivateLanTarget =
      /^(https?:\/\/)?(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|localhost)/i.test(host);

    const target = device.probeTarget || device.ipAddress || device.hostname;
    const probeResult =
      device.monitorType === 'TCP'
        ? await this.runTcpProbe(target)
        : await this.runHttpProbe(target);

    const status: RmmDeviceStatus = probeResult.ok ? 'ONLINE' : 'CRITICAL';
    const failReason = !probeResult.ok && isPrivateLanTarget
      ? 'Private LAN IP cannot be reached directly from cloud — install Windows Agent or run LAN Scanner'
      : probeResult.error || 'Probe failed';
    const updates = {
      status,
      statusReason: probeResult.ok
        ? `Healthy (${probeResult.latencyMs}ms)`
        : failReason,
      lastProbeStatus: probeResult.ok ? 'UP' : 'DOWN',
      lastProbeError: probeResult.ok ? null : failReason,
      lastProbedAt: now,
      lastSeenAt: probeResult.ok ? now : device.lastSeenAt || null,
      metrics: {
        ...(device.metrics || {}),
        latencyMs: probeResult.latencyMs,
        statusCode: probeResult.statusCode ?? null,
      },
      updatedAt: now,
    };

    const statusChanged = device.status !== updates.status || device.lastProbeStatus !== updates.lastProbeStatus;
    const nextDevice = { ...device, ...updates };
    this.cachePatchDevice(id, updates);

    // Persist only meaningful state changes immediately; normal probe telemetry
    // is flushed on the throttled batch schedule.
    if (statusChanged) {
      await this.persistDeviceSafely(id);
      this.invalidateOverviewCache();
    } else {
      this.dirtyDeviceIds.add(id);
    }

    if (probeResult.ok) {
      if (device.lastProbeStatus === 'DOWN' || device.status === 'CRITICAL') {
        await this.resolveDeviceAlerts(id, ['PROBE_DOWN', 'OFFLINE']);
      }
    } else {
      await this.ensureAlert(
        nextDevice,
        'PROBE_DOWN',
        'CRITICAL',
        `${device.displayName || device.hostname} unreachable (${target}): ${probeResult.error}`,
      );
    }

    return nextDevice;
  }

  async probeAll() {
    const devices = await this.listDevices();
    const results = await Promise.all(
      devices.map((d) =>
        this.probeDevice(d.id).catch((err) => ({
          id: d.id,
          error: err?.message || 'Probe error',
        })),
      ),
    );
    return { checked: results.length, results };
  }

  private async runScheduledChecks() {
    await this.ensureDevicesLoaded();
    const settings = await this.getSettings();
    const nowMs = Date.now();
    const shouldProbe = nowMs - this.lastProbeRunAt >= this.PROBE_INTERVAL_MS;
    if (shouldProbe) this.lastProbeRunAt = nowMs;

    for (const cached of Array.from(this.deviceCache.values())) {
      const d: any = { ...cached };
      if (d.monitorType === 'HTTP' || d.monitorType === 'TCP') {
        if (shouldProbe) {
          await this.probeDevice(d.id).catch(() => {});
        }
        continue;
      }

      if (
        (d.monitorType === 'AGENT' || d.monitorType === 'WEB_SESSION') &&
        d.lastSeenAt
      ) {
        const computed = this.computeHeartbeatStatus(d, settings);
        if (computed.status === 'OFFLINE' && d.status !== 'OFFLINE') {
          const offlineDevice = {
            ...d,
            status: 'OFFLINE' as RmmDeviceStatus,
            statusReason: computed.reason || '',
            updatedAt: new Date().toISOString(),
          };
          this.deviceCache.set(d.id, offlineDevice);
          await this.persistDeviceSafely(d.id);
          await this.ensureAlert(
            offlineDevice,
            'OFFLINE',
            'CRITICAL',
            `${d.displayName || d.hostname} went offline (${computed.reason})`,
          ).catch(() => {});
        }
      }
    }

    await this.flushDirtyDevices();
  }

  private async ensureAlert(
    device: any,
    metricKey: string,
    severity: 'CRITICAL' | 'WARNING' | 'INFO',
    message: string,
  ) {
    const cacheKey = `${device.id}:${metricKey}`;
    const cachedAlert = this.alertEnsureCache.get(cacheKey);
    if (cachedAlert && Date.now() - cachedAlert.at < this.ALERT_ENSURE_COOLDOWN_MS) {
      return cachedAlert.alert;
    }

    const existingSnap = await this.firebaseService
      .collection(this.ALERTS_COL)
      .where('deviceId', '==', device.id)
      .where('metricKey', '==', metricKey)
      .limit(10)
      .get();

    const active = existingSnap.docs.find((d) => d.data()?.status !== 'RESOLVED');
    if (active) {
      const alert = { id: active.id, ...(active.data() as any) };
      this.alertEnsureCache.set(cacheKey, { at: Date.now(), alert });
      this.clearDeviceResolveMarkers(device.id);
      return alert;
    }

    const id = `rmm-alt-${uuidv4().slice(0, 8)}`;
    const now = new Date().toISOString();
    const alert: any = {
      id,
      deviceId: device.id,
      hostname: device.hostname || device.displayName,
      displayName: device.displayName || device.hostname,
      company: device.company || 'SCI',
      department: device.department || '',
      ownerRole: device.ownerRole || '',
      assignedToName: device.assignedToName || device.loggedInUser || '',
      assignedToEmail: device.assignedToEmail || '',
      metricKey,
      severity,
      message,
      status: 'OPEN',
      linkedTicketId: null,
      linkedTicketNumber: null,
      createdAt: now,
      updatedAt: now,
    };

    await this.firebaseService.doc(this.ALERTS_COL, id).set(alert);
    this.alertEnsureCache.set(cacheKey, { at: Date.now(), alert });
    this.clearDeviceResolveMarkers(device.id);
    this.invalidateOverviewCache();

    await this.notificationsService
      .notifyRoles([Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT], {
        title: `RMM ${severity}: ${alert.displayName}`,
        message,
        type: 'RMM_ALERT',
        referenceId: id,
        referenceType: 'rmm',
      })
      .catch(() => {});

    const settings = await this.getSettings();
    if (settings.autoCreateTickets && severity === 'CRITICAL') {
      await this.createTicketFromAlert(id, {
        sub: 'system-rmm',
        displayName: 'RMM Auto-Monitor',
        email: 'rmm-monitor@steradiancapital.com',
        company: device.company || 'SCI',
        role: Role.SYSTEM_ADMIN,
      }).catch((err) => {
        this.logger.warn(`Auto-ticket from RMM alert ${id} failed: ${err?.message}`);
      });
    }

    return alert;
  }

  private clearDeviceResolveMarkers(deviceId: string) {
    for (const key of this.alertResolveCheckedAt.keys()) {
      if (key.startsWith(`${deviceId}:`)) {
        this.alertResolveCheckedAt.delete(key);
      }
    }
  }

  private async resolveDeviceAlerts(deviceId: string, metricKeys: string[]) {
    if (!metricKeys || metricKeys.length === 0) return;
    const sortedKeys = Array.from(new Set(metricKeys)).sort();
    const checkKey = `${deviceId}:${sortedKeys.join(',')}`;
    if (Date.now() - (this.alertResolveCheckedAt.get(checkKey) || 0) < this.ALERT_RESOLVE_RECHECK_MS) {
      return;
    }

    let snap: FirebaseFirestore.QuerySnapshot;
    try {
      snap = await this.firebaseService
        .collection(this.ALERTS_COL)
        .where('deviceId', '==', deviceId)
        .where('metricKey', 'in', sortedKeys)
        .limit(50)
        .get();
    } catch {
      snap = await this.firebaseService
        .collection(this.ALERTS_COL)
        .where('deviceId', '==', deviceId)
        .limit(100)
        .get();
    }

    const now = new Date().toISOString();
    const toResolve = snap.docs.filter((d) => {
      const data = d.data() as any;
      return data.status !== 'RESOLVED' && sortedKeys.includes(data.metricKey);
    });

    if (toResolve.length === 0) {
      this.alertResolveCheckedAt.set(checkKey, Date.now());
      return;
    }

    await Promise.all(
      toResolve.map((d) =>
        d.ref.set(
          {
            status: 'RESOLVED',
            resolvedByName: 'Auto-Recovered',
            resolvedAt: now,
            updatedAt: now,
          },
          { merge: true },
        ),
      ),
    );
    this.alertResolveCheckedAt.set(checkKey, Date.now());
    for (const key of sortedKeys) {
      this.alertEnsureCache.delete(`${deviceId}:${key}`);
    }
    this.invalidateOverviewCache();
  }

  async acknowledgeAlert(id: string, user: any) {
    const ref = this.firebaseService.doc(this.ALERTS_COL, id);
    const snap = await ref.get();
    if (!snap.exists) throw new NotFoundException('Alert not found');

    const now = new Date().toISOString();
    await ref.set(
      {
        status: 'ACKNOWLEDGED',
        acknowledgedByName: user?.displayName || user?.email || 'IT Staff',
        acknowledgedAt: now,
        updatedAt: now,
      },
      { merge: true },
    );
    this.invalidateOverviewCache();
    const updated = await ref.get();
    return { id: updated.id, ...(updated.data() as any) };
  }

  async resolveAlert(id: string, user: any) {
    const ref = this.firebaseService.doc(this.ALERTS_COL, id);
    const snap = await ref.get();
    if (!snap.exists) throw new NotFoundException('Alert not found');

    const alertData: any = snap.data();
    const now = new Date().toISOString();
    await ref.set(
      {
        status: 'RESOLVED',
        resolvedByName: user?.displayName || user?.email || 'IT Staff',
        resolvedAt: now,
        updatedAt: now,
      },
      { merge: true },
    );
    if (alertData?.deviceId && alertData?.metricKey) {
      this.alertEnsureCache.delete(`${alertData.deviceId}:${alertData.metricKey}`);
    }
    this.invalidateOverviewCache();

    // If this was a device defect/error alert, clear active error count if no error alerts remain open
    if (alertData?.deviceId) {
      const remaining = await this.firebaseService
        .collection(this.ALERTS_COL)
        .where('deviceId', '==', alertData.deviceId)
        .get();
      const nonThresholdOpen = remaining.docs.filter((d) => {
        const x: any = d.data();
        return (
          x.status !== 'RESOLVED' &&
          !['OFFLINE', 'PROBE_DOWN', 'HIGH_DISK', 'HIGH_CPU', 'HIGH_RAM'].includes(x.metricKey)
        );
      });
      if (nonThresholdOpen.length === 0) {
        const resetPatch = {
          activeCriticalErrorCount: 0,
          activeWarningErrorCount: 0,
          lastErrorMessage: '',
          updatedAt: now,
        };
        await this.firebaseService
          .doc(this.DEVICES_COL, alertData.deviceId)
          .set(resetPatch, { merge: true })
          .catch(() => {});
        if (this.deviceCache.has(alertData.deviceId)) {
          this.cachePatchDevice(alertData.deviceId, resetPatch);
        }
      }
    }

    const updated = await ref.get();
    return { id: updated.id, ...(updated.data() as any) };
  }

  async clearDeviceErrors(deviceId: string, user: any) {
    const devRef = this.firebaseService.doc(this.DEVICES_COL, deviceId);
    const snap = await devRef.get();
    if (!snap.exists) throw new NotFoundException('Monitored device not found');

    const now = new Date().toISOString();
    const errorResetPatch = {
      activeCriticalErrorCount: 0,
      activeWarningErrorCount: 0,
      lastErrorMessage: '',
      updatedAt: now,
    };
    await devRef.set(errorResetPatch, { merge: true });
    if (this.deviceCache.has(deviceId)) {
      this.cachePatchDevice(deviceId, errorResetPatch);
    }

    const alertSnap = await this.firebaseService
      .collection(this.ALERTS_COL)
      .where('deviceId', '==', deviceId)
      .get();

    const actor = user?.displayName || user?.email || 'IT Admin';
    await Promise.all(
      alertSnap.docs
        .filter((d) => {
          const x: any = d.data();
          return (
            x.status !== 'RESOLVED' &&
            !['OFFLINE', 'PROBE_DOWN', 'HIGH_DISK', 'HIGH_CPU', 'HIGH_RAM'].includes(x.metricKey)
          );
        })
        .map((d) =>
          d.ref.set(
            {
              status: 'RESOLVED',
              resolvedByName: actor,
              resolvedAt: now,
              updatedAt: now,
            },
            { merge: true },
          ),
        ),
    );

    if (this.deviceCache.has(deviceId)) {
      return { ...(this.deviceCache.get(deviceId) as any) };
    }
    const updated = await devRef.get();
    return { id: updated.id, ...(updated.data() as any) };
  }

  async reportUserDeviceError(
    body: {
      title?: string;
      message?: string;
      category?: string;
      severity?: 'CRITICAL' | 'WARNING';
      hostname?: string;
    },
    user: any,
  ) {
    const message = String(body?.message || body?.title || '').trim();
    if (!message) {
      throw new BadRequestException('Error description message is required');
    }

    const now = new Date().toISOString();
    const actorName =
      user?.displayName ||
      `${user?.firstName || ''} ${user?.lastName || ''}`.trim() ||
      user?.email ||
      'Portal User';
    const actorEmail = String(user?.email || '').trim().toLowerCase();
    const category = String(body?.category || 'USER_DEVICE_ERROR').trim().toUpperCase();
    const severity =
      String(body?.severity || '').toUpperCase() === 'CRITICAL' ? 'CRITICAL' : 'WARNING';

    // Find matching RMM device for this Employee / HOD from the in-memory cache
    await this.ensureDevicesLoaded();
    const norm = (v?: string) => String(v || '').trim().toLowerCase();
    const matched = Array.from(this.deviceCache.values()).find((x: any) => {
      if (body?.hostname && norm(x.hostname) === norm(body.hostname)) return true;
      if (actorEmail && norm(x.assignedToEmail) === actorEmail) return true;
      if (actorName && norm(x.assignedToName) === norm(actorName)) return true;
      return false;
    });

    let device: any;
    if (matched) {
      device = { ...matched };
    } else {
      const id = `rmm-${uuidv4().slice(0, 10)}`;
      device = {
        id,
        hostname: body?.hostname || `${user?.company || 'SCI'}-${actorName.replace(/\s+/g, '-')}`,
        displayName: body?.hostname || `${actorName}'s Endpoint`,
        deviceType: 'WORKSTATION',
        monitorType: 'AGENT',
        company: user?.company || 'SCI',
        department: user?.departmentName || user?.department || '',
        ownerRole: user?.role || '',
        assignedToName: actorName,
        assignedToEmail: actorEmail,
        status: severity,
        metrics: {},
        recentErrors: [],
        createdAt: now,
        updatedAt: now,
      };
      this.deviceCache.set(id, device);
      await this.persistDeviceSafely(id);
      this.invalidateOverviewCache();
    }

    const errEntry = {
      id: `rmm-err-${uuidv4().slice(0, 8)}`,
      code: category,
      category,
      severity,
      source: `Reported by ${actorName} (${user?.role || 'User'})`,
      message: body?.title ? `${body.title}: ${message}` : message,
      occurredAt: now,
    };

    const nextErrors = [errEntry, ...(Array.isArray(device.recentErrors) ? device.recentErrors : [])].slice(0, 30);
    const critDelta = severity === 'CRITICAL' ? 1 : 0;
    const warnDelta = severity === 'CRITICAL' ? 0 : 1;
    const devicePatch = {
      recentErrors: nextErrors,
      activeCriticalErrorCount: Number(device.activeCriticalErrorCount || 0) + critDelta,
      activeWarningErrorCount: Number(device.activeWarningErrorCount || 0) + warnDelta,
      lastErrorAt: now,
      lastErrorMessage: `[${category}] ${errEntry.message}`,
      updatedAt: now,
    };
    this.cachePatchDevice(device.id, devicePatch);
    await this.persistDeviceSafely(device.id);

    const uniqueKey = `USR_ERR_${uuidv4().slice(0, 6)}`;
    const alert = await this.ensureAlert(
      device,
      uniqueKey,
      severity,
      `[${category}] ${device.displayName} (${actorName} • ${device.company || 'SCI'}): ${errEntry.message}`,
    );

    return { ok: true, deviceId: device.id, alert, error: errEntry };
  }

  async createTicketFromAlert(alertId: string, user: any) {
    const ref = this.firebaseService.doc(this.ALERTS_COL, alertId);
    const snap = await ref.get();
    if (!snap.exists) throw new NotFoundException('RMM Alert not found');

    const alert: any = { id: snap.id, ...(snap.data() as any) };
    if (alert.linkedTicketId) {
      return {
        alreadyLinked: true,
        ticketId: alert.linkedTicketId,
        ticketNumber: alert.linkedTicketNumber,
        alert,
      };
    }

    const deviceSnap = alert.deviceId
      ? await this.firebaseService.doc(this.DEVICES_COL, alert.deviceId).get()
      : null;
    const device = deviceSnap?.exists ? (deviceSnap.data() as any) : null;

    const isCritical = alert.severity === 'CRITICAL';
    const ticket = await this.ticketsService.create(
      {
        title: `[RMM ${alert.severity}] ${alert.displayName}: ${alert.metricKey}`,
        description:
          `Automated RMM Monitoring Alert\n` +
          `----------------------------------------\n` +
          `Device / Host : ${alert.displayName} (${alert.hostname})\n` +
          `User / Owner  : ${alert.assignedToName || device?.loggedInUser || 'N/A'}\n` +
          `Company/Dept  : ${alert.company || 'SCI'}${alert.department ? ` • ${alert.department}` : ''}\n` +
          `IP Address    : ${device?.ipAddress || 'N/A'}\n` +
          `OS / Model    : ${device?.osName || 'N/A'} ${device?.model ? `(${device.model})` : ''}\n` +
          `Alert Details : ${alert.message}\n` +
          `Detected At   : ${alert.createdAt}`,
        categoryId: device?.deviceType === 'NETWORK' ? 'cat-net' : 'cat-hw',
        categoryName: device?.deviceType === 'NETWORK' ? 'Network / VPN' : 'Hardware',
        company: alert.company || 'SCI',
        departmentName: alert.department || 'IT',
        requesterName: alert.assignedToName || user?.displayName || 'RMM Monitor',
        requesterEmail: alert.assignedToEmail || user?.email || '',
        impact: isCritical ? Impact.HIGH : Impact.MEDIUM,
        urgency: isCritical ? Urgency.HIGH : Urgency.MEDIUM,
        priority: isCritical ? TicketPriority.P2 : TicketPriority.P3,
        channel: 'rmm',
        assetIds: device?.assetId ? [device.assetId] : [],
        tags: ['rmm-alert', String(alert.metricKey || '').toLowerCase()],
      },
      user,
    );

    const now = new Date().toISOString();
    await ref.set(
      {
        linkedTicketId: ticket.id,
        linkedTicketNumber: ticket.ticketNumber,
        status: alert.status === 'OPEN' ? 'ACKNOWLEDGED' : alert.status,
        updatedAt: now,
      },
      { merge: true },
    );

    const updatedAlert = {
      ...alert,
      linkedTicketId: ticket.id,
      linkedTicketNumber: ticket.ticketNumber,
      status: alert.status === 'OPEN' ? 'ACKNOWLEDGED' : alert.status,
      updatedAt: now,
    };

    return {
      alreadyLinked: false,
      ticket,
      alert: updatedAlert,
    };
  }

  async listDeviceCommands(deviceId: string) {
    const snap = await this.firebaseService
      .collection(this.COMMANDS_COL)
      .where('deviceId', '==', deviceId)
      .get();

    const cmds = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    cmds.sort(
      (a, b) =>
        new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
    );
    return cmds.slice(0, 50);
  }

  async queueCommand(
    deviceId: string,
    body: { command: string; presetName?: string; kind?: string },
    user: any,
  ) {
    const cachedDev = await this.getDeviceFromCache(deviceId);
    if (!cachedDev) throw new NotFoundException('Monitored device not found');

    const commandText = String(body?.command || '').trim();
    if (!commandText) {
      throw new BadRequestException('Command script cannot be empty');
    }

    const dev: any = cachedDev;
    const id = `rmm-cmd-${uuidv4().slice(0, 8)}`;
    const now = new Date().toISOString();
    const record = {
      id,
      deviceId,
      hostname: dev.hostname || dev.displayName,
      displayName: dev.displayName || dev.hostname,
      kind: body?.kind || 'COMMAND',
      presetName: String(body?.presetName || 'Custom Command').trim(),
      command: commandText,
      status: 'PENDING',
      stdout: '',
      stderr: '',
      exitCode: null,
      createdById: user?.sub || '',
      createdByName: user?.displayName || user?.email || 'IT Admin',
      createdAt: now,
      completedAt: null,
    };

    await this.firebaseService.doc(this.COMMANDS_COL, id).set(record);
    this.invalidateOverviewCache();
    return record;
  }

  // Phase 1 of Real-World Workflow: Technician runs safe read-only remote investigation
  async queueInvestigation(deviceId: string, user: any) {
    return this.queueCommand(
      deviceId,
      {
        command: INVESTIGATION_SCRIPT,
        presetName: 'Remote Disk & System Investigation',
        kind: 'INVESTIGATION',
      },
      user,
    );
  }

  // Phase 2 of Real-World Workflow: Authorized Cleanup (Direct for IT_MANAGER/SYSTEM_ADMIN, or Approval Request for IT_ASSISTANT)
  async requestOrRunAuthorizedCleanup(
    deviceId: string,
    body: {
      scope?: CleanupScope;
      reason?: string;
      alertId?: string;
      ticketId?: string;
    },
    user: any,
  ) {
    const cachedDev = await this.getDeviceFromCache(deviceId);
    if (!cachedDev) throw new NotFoundException('Monitored device not found');

    const scope: CleanupScope =
      body?.scope && CLEANUP_SCRIPTS[body.scope]
        ? body.scope
        : 'SAFE_SYSTEM_CACHE';
    const reason = String(body?.reason || '').trim();
    if (!reason) {
      throw new BadRequestException(
        'Authorization reason is required before running or requesting remote cleanup.',
      );
    }

    const template = CLEANUP_SCRIPTS[scope];
    const dev: any = cachedDev;
    const isApprover =
      user?.role === Role.SYSTEM_ADMIN || user?.role === Role.IT_MANAGER;

    const id = `rmm-cmd-${uuidv4().slice(0, 8)}`;
    const now = new Date().toISOString();
    const actorName = user?.displayName || user?.email || 'IT Technician';

    const record: any = {
      id,
      deviceId,
      hostname: dev.hostname || dev.displayName,
      displayName: dev.displayName || dev.hostname,
      kind: 'AUTHORIZED_CLEANUP',
      cleanupScope: scope,
      presetName: template.title,
      command: template.command,
      authorizationReason: reason,
      alertId: body?.alertId || null,
      ticketId: body?.ticketId || null,
      status: isApprover ? 'PENDING' : 'PENDING_AUTHORIZATION',
      requestedById: user?.sub || '',
      requestedByName: actorName,
      requestedByRole: user?.role || '',
      authorizedById: isApprover ? user?.sub || '' : null,
      authorizedByName: isApprover ? actorName : null,
      authorizedByRole: isApprover ? user?.role : null,
      authorizedAt: isApprover ? now : null,
      stdout: '',
      stderr: '',
      exitCode: null,
      createdById: user?.sub || '',
      createdByName: actorName,
      createdAt: now,
      completedAt: null,
    };

    await this.firebaseService.doc(this.COMMANDS_COL, id).set(record);
    this.invalidateOverviewCache();

    if (!isApprover) {
      await this.notificationsService
        .notifyRoles([Role.SYSTEM_ADMIN, Role.IT_MANAGER], {
          title: `RMM Cleanup Authorization Needed: ${dev.displayName || dev.hostname}`,
          message: `${actorName} requested authorized cleanup (${template.title}) on ${dev.displayName || dev.hostname}. Reason: ${reason}`,
          type: 'RMM_CLEANUP_APPROVAL',
          referenceId: id,
          referenceType: 'rmm',
        })
        .catch(() => {});
    }

    return record;
  }

  async authorizeCleanupCommand(cmdId: string, user: any) {
    if (user?.role !== Role.SYSTEM_ADMIN && user?.role !== Role.IT_MANAGER) {
      throw new ForbiddenException(
        'Only IT Manager or System Admin can authorize remote cleanup commands.',
      );
    }

    const ref = this.firebaseService.doc(this.COMMANDS_COL, cmdId);
    const snap = await ref.get();
    if (!snap.exists) throw new NotFoundException('RMM command not found');

    const cmd: any = snap.data();
    if (cmd.status !== 'PENDING_AUTHORIZATION') {
      throw new BadRequestException(
        `Command is in status "${cmd.status}", not waiting for authorization.`,
      );
    }

    const now = new Date().toISOString();
    const approverName = user?.displayName || user?.email || 'IT Manager';
    const updates = {
      status: 'PENDING',
      authorizedById: user?.sub || '',
      authorizedByName: approverName,
      authorizedByRole: user?.role || '',
      authorizedAt: now,
    };

    await ref.set(updates, { merge: true });
    this.invalidateOverviewCache();

    if (cmd.requestedById && cmd.requestedById !== user?.sub) {
      await this.notificationsService
        .sendNotification({
          userId: cmd.requestedById,
          title: `Cleanup Authorized: ${cmd.displayName || cmd.hostname}`,
          message: `${approverName} authorized your cleanup (${cmd.presetName}). It will execute on next agent check-in.`,
          type: 'RMM_ALERT',
          referenceId: cmd.deviceId,
          referenceType: 'rmm',
        })
        .catch(() => {});
    }

    return { id: cmdId, ...cmd, ...updates };
  }

  async rejectCleanupCommand(cmdId: string, user: any, note?: string) {
    if (user?.role !== Role.SYSTEM_ADMIN && user?.role !== Role.IT_MANAGER) {
      throw new ForbiddenException(
        'Only IT Manager or System Admin can reject cleanup requests.',
      );
    }

    const ref = this.firebaseService.doc(this.COMMANDS_COL, cmdId);
    const snap = await ref.get();
    if (!snap.exists) throw new NotFoundException('RMM command not found');

    const cmd: any = snap.data();
    if (cmd.status !== 'PENDING_AUTHORIZATION') {
      throw new BadRequestException('Only pending authorization requests can be rejected.');
    }

    const now = new Date().toISOString();
    const updates = {
      status: 'REJECTED',
      rejectedByName: user?.displayName || user?.email || 'IT Manager',
      rejectionReason: String(note || 'Declined by IT Manager').trim(),
      completedAt: now,
    };

    await ref.set(updates, { merge: true });
    return { id: cmdId, ...cmd, ...updates };
  }

  private formatCapacityLabel(gb?: number | null): string {
    const n = Number(gb || 0);
    if (!Number.isFinite(n) || n <= 0) return '';
    if (n >= 900) {
      const tb = Math.round((n / 1000) * 100) / 100;
      const cleanTb = tb >= 0.9 && tb <= 1.05 ? '1 TB' : tb >= 1.8 && tb <= 2.1 ? '2 TB' : `${tb} TB`;
      return `${cleanTb} (${n} GB)`;
    }
    return `${n} GB`;
  }

  private buildRmmAssetFields(dev: any, existingAsset?: any) {
    const drives: RmmDriveInfo[] = Array.isArray(dev.drives) ? dev.drives : [];
    const physicalDisks: any[] = Array.isArray(dev.physicalDisks) ? dev.physicalDisks : [];
    const swCount =
      dev.softwareCount ??
      (Array.isArray(dev.softwareInventory) ? dev.softwareInventory.length : 0);

    const isSsdDisk = (d: any) => {
      const media = String(d?.mediaType || '').toUpperCase();
      const bus = String(d?.busType || '').toUpperCase();
      const name = String(d?.friendlyName || '').toUpperCase();
      return media === 'SSD' || bus === 'NVME' || name.includes('SSD') || name.includes('NVME');
    };
    const isHddDisk = (d: any) => {
      const media = String(d?.mediaType || '').toUpperCase();
      return media === 'HDD';
    };

    const ssdDisks = physicalDisks.filter(isSsdDisk);
    const hddDisks = physicalDisks.filter(isHddDisk);
    const otherPhysicalDisks = physicalDisks.filter((d) => !isSsdDisk(d) && !isHddDisk(d));

    const formatPhysicalList = (list: any[], fallbackType: string) =>
      list
        .map((d) => {
          const cap = this.formatCapacityLabel(d.sizeGb);
          const bus = d.busType && d.busType !== 'Unknown' ? ` ${d.busType}` : '';
          const typeTag =
            d.mediaType && d.mediaType !== 'Unspecified' ? ` ${d.mediaType}` : ` ${fallbackType}`;
          const namePart = d.friendlyName ? ` - ${d.friendlyName}` : '';
          return `${cap}${bus}${typeTag}${namePart}`.trim();
        })
        .filter(Boolean)
        .join(' + ');

    const drivePartitionsSummary = drives
      .map((dr) => `${dr.drive} ${dr.freeGb} GB free / ${dr.totalGb} GB`)
      .join(' | ');

    let ssd = '';
    if (ssdDisks.length > 0) {
      ssd = formatPhysicalList(ssdDisks, 'SSD');
    } else if (otherPhysicalDisks.length > 0 && hddDisks.length === 0) {
      ssd = formatPhysicalList(otherPhysicalDisks, 'Drive');
    } else if (drives.length > 0) {
      const sysDrive = drives.find((d) => d.drive.toUpperCase() === 'C:') || drives[0];
      ssd = `${this.formatCapacityLabel(sysDrive.totalGb)} (${sysDrive.drive})`;
    } else if (dev.diskTotalGb) {
      ssd = this.formatCapacityLabel(dev.diskTotalGb);
    } else {
      ssd = existingAsset?.ssd || '';
    }

    let hdd = '';
    if (hddDisks.length > 0) {
      hdd = formatPhysicalList(hddDisks, 'HDD');
    } else if (otherPhysicalDisks.length > 0 && ssdDisks.length > 0) {
      hdd = formatPhysicalList(otherPhysicalDisks, 'Disk');
    } else if (drives.length > 1) {
      const dataDrives = drives.filter((d) => d.drive.toUpperCase() !== 'C:');
      hdd = dataDrives
        .map((d) => `${d.drive} ${this.formatCapacityLabel(d.totalGb)}`)
        .join(', ');
    } else if (ssdDisks.length > 0) {
      hdd = 'N/A (SSD Only)';
    } else if (dev.diskTotalGb) {
      hdd = this.formatCapacityLabel(dev.diskTotalGb);
    } else {
      hdd = existingAsset?.hdd || '';
    }

    const storageParts = [ssd ? `SSD: ${ssd}` : '', hdd ? `HDD: ${hdd}` : ''].filter(Boolean);
    const storage = storageParts.join(' / ');

    const detailsParts = [
      [dev.manufacturer, dev.model].filter(Boolean).join(' '),
      dev.osName ? `OS: ${dev.osName}${dev.osVersion ? ` (${dev.osVersion})` : ''}` : '',
      drivePartitionsSummary ? `Drives: ${drivePartitionsSummary}` : '',
      dev.ipAddress ? `IP: ${dev.ipAddress}` : '',
      dev.macAddress ? `MAC: ${dev.macAddress}` : '',
      swCount > 0 ? `${swCount} Installed Apps` : '',
    ].filter(Boolean);
    const details = detailsParts.join(' • ') || existingAsset?.details || '';

    const rmmSyncBlock = [
      `[RMM Sync • ${dev.hostname || dev.displayName || 'Endpoint'}]`,
      `Hardware: ${[dev.manufacturer, dev.model].filter(Boolean).join(' ') || 'N/A'}`,
      `OS: ${dev.osName || 'N/A'}${dev.osVersion ? ` (${dev.osVersion})` : ''}`,
      `CPU: ${dev.processor || 'N/A'}`,
      `RAM: ${dev.ramTotalGb ? `${dev.ramTotalGb} GB` : 'N/A'}`,
      `SSD: ${ssd || 'N/A'} | HDD: ${hdd || 'N/A'}`,
      drivePartitionsSummary ? `Partitions: ${drivePartitionsSummary}` : '',
      `Network: IP ${dev.ipAddress || 'N/A'} | MAC ${dev.macAddress || 'N/A'}`,
      `Logged User: ${dev.loggedInUser || dev.assignedToName || 'N/A'}`,
      `Installed Software: ${swCount} apps`,
    ]
      .filter(Boolean)
      .join(' | ');

    const prevDesc = String(existingAsset?.description || existingAsset?.notes || '').trim();
    const syncMarkerIdx = prevDesc.indexOf('[RMM Sync');
    let description = rmmSyncBlock;
    if (prevDesc) {
      const manualPrefix = (syncMarkerIdx >= 0 ? prevDesc.slice(0, syncMarkerIdx) : prevDesc).trim();
      description = manualPrefix ? `${manualPrefix}\n\n${rmmSyncBlock}` : rmmSyncBlock;
    }

    return {
      computerName: dev.hostname || existingAsset?.computerName || '',
      manufacturer: dev.manufacturer || existingAsset?.manufacturer || '',
      model: dev.model || existingAsset?.model || '',
      serialNumber: dev.serialNumber || existingAsset?.serialNumber || '',
      processor: dev.processor || existingAsset?.processor || '',
      ram: dev.ramTotalGb ? `${dev.ramTotalGb} GB` : existingAsset?.ram || '',
      hdd,
      ssd,
      storage,
      details,
      description,
      notes: description,
      osName: dev.osName || existingAsset?.osName || '',
      osVersion: dev.osVersion || existingAsset?.osVersion || '',
      ipAddress: dev.ipAddress || existingAsset?.ipAddress || '',
      macAddress: dev.macAddress || existingAsset?.macAddress || '',
      drives,
      physicalDisks,
      softwareCount: swCount,
      softwareInventory:
        Array.isArray(dev.softwareInventory) && dev.softwareInventory.length > 0
          ? dev.softwareInventory
          : existingAsset?.softwareInventory || [],
    };
  }

  async syncDeviceToAsset(deviceId: string) {
    const devRef = this.firebaseService.doc(this.DEVICES_COL, deviceId);
    const cachedDev = await this.getDeviceFromCache(deviceId);
    if (!cachedDev) throw new NotFoundException('Monitored device not found');

    const dev: any = { ...cachedDev };
    const assets = await this.getDirectory('assets');
    const norm = (v?: string) => String(v || '').trim().toLowerCase();

    let matchedAsset: any | undefined;
    if (dev.assetId) {
      matchedAsset = assets.find((a: any) => a.id === dev.assetId);
    }
    if (!matchedAsset && dev.serialNumber) {
      const targetSerial = norm(dev.serialNumber);
      matchedAsset = assets.find(
        (a: any) => norm(a.serialNumber) === targetSerial && targetSerial.length > 2,
      );
    }
    if (!matchedAsset && dev.hostname) {
      const targetHost = norm(dev.hostname);
      matchedAsset = assets.find(
        (a: any) => norm(a.computerName) === targetHost && targetHost.length > 2,
      );
    }

    // Resolve matching portal user (Employee / HOD) so My IT Assets always lists synced devices
    let resolvedUser: any = null;
    try {
      const targetEmail = norm(dev.assignedToEmail);
      const targetName = norm(dev.assignedToName);
      const rawLogin = String(dev.loggedInUser || '').trim();
      const shortLogin = norm(rawLogin.includes('\\') ? rawLogin.split('\\').pop() : rawLogin);

      if (targetEmail || targetName || shortLogin.length >= 3) {
        const users = await this.getDirectory('users');
        resolvedUser =
          users.find((u: any) => {
              const uEmail = norm(u.email);
              const uName = norm(
                u.displayName || `${u.firstName || ''} ${u.lastName || ''}`.trim(),
              );
              if (targetEmail && uEmail === targetEmail) return true;
              if (targetName && uName && (uName === targetName || uName.includes(targetName) || targetName.includes(uName))) return true;
              if (shortLogin.length >= 3) {
                const emailPrefix = uEmail.split('@')[0];
                if (emailPrefix === shortLogin || (uName && uName.includes(shortLogin))) return true;
              }
              return false;
            }) || null;
      }
    } catch {
      resolvedUser = null;
    }

    const effectiveAssignedToId = resolvedUser?.id || dev.assignedToId || null;
    const effectiveAssignedToName = String(
      dev.assignedToName ||
        resolvedUser?.displayName ||
        `${resolvedUser?.firstName || ''} ${resolvedUser?.lastName || ''}`.trim() ||
        '',
    ).trim();
    const effectiveAssignedToEmail = String(
      dev.assignedToEmail || resolvedUser?.email || '',
    )
      .trim()
      .toLowerCase();
    const effectiveCompany =
      dev.company || resolvedUser?.company || 'SCI';
    const effectiveDepartment =
      dev.department || resolvedUser?.departmentName || resolvedUser?.department || '';

    const now = new Date().toISOString();
    if (matchedAsset) {
      const assetData: any = matchedAsset;
      const syncedFields = this.buildRmmAssetFields(dev, assetData);
      const nextAssignedName = assetData.assignedToName || effectiveAssignedToName || null;
      const nextAssignedEmail =
        assetData.assignedToEmail || effectiveAssignedToEmail || null;
      const nextAssignedId =
        assetData.assignedToId || (nextAssignedName ? effectiveAssignedToId : null);
      const hasOwner = Boolean(nextAssignedName || nextAssignedEmail || nextAssignedId);

      const updates: any = {
        ...syncedFields,
        ...(!assetData.company && effectiveCompany ? { company: effectiveCompany } : {}),
        ...(!(assetData.department || assetData.departmentName) && effectiveDepartment
          ? { department: effectiveDepartment, departmentName: effectiveDepartment }
          : {}),
        ...(hasOwner
          ? {
              assignedToId: nextAssignedId || null,
              assignedToName: nextAssignedName || null,
              assignedToEmail: nextAssignedEmail || null,
              allocationStatus: 'ASSIGNED_ACTIVE',
              status: 'IN_USE',
            }
          : {}),
        rmmDeviceId: dev.id,
        rmmLastSeenAt: dev.lastSeenAt || now,
        updatedAt: now,
      };
      await this.firebaseService
        .doc('assets', matchedAsset.id)
        .set(updates, { merge: true });
      this.updateDirectoryItem('assets', matchedAsset.id, { ...assetData, ...updates });
      const deviceAssetPatch = {
        assetId: matchedAsset.id,
        assetTag: assetData.assetCode || assetData.assetTag || '',
        ...(nextAssignedName && !dev.assignedToName ? { assignedToName: nextAssignedName } : {}),
        ...(nextAssignedEmail && !dev.assignedToEmail ? { assignedToEmail: nextAssignedEmail } : {}),
        updatedAt: now,
      };
      await devRef.set(deviceAssetPatch, { merge: true });
      this.cachePatchDevice(deviceId, deviceAssetPatch);
      return {
        synced: true,
        action: 'UPDATED_EXISTING_ASSET',
        assetId: matchedAsset.id,
        assetTag: assetData.assetCode || assetData.assetTag || matchedAsset.id,
        asset: { id: matchedAsset.id, ...assetData, ...updates },
      };
    }

    const counterRef = this.firebaseService.doc('counters', 'assets');
    const assetTag = await this.firebaseService.runTransaction(async (tx) => {
      const cSnap = await tx.get(counterRef);
      const next = (cSnap.exists ? cSnap.data()?.count || 0 : 0) + 1;
      tx.set(counterRef, { count: next }, { merge: true });
      return `AST-${String(next).padStart(5, '0')}`;
    });

    const newAssetId = this.firebaseService.generateId('assets');
    const syncedFields = this.buildRmmAssetFields(dev);
    const hasNewOwner = Boolean(
      effectiveAssignedToName || effectiveAssignedToEmail || effectiveAssignedToId,
    );
    const newAsset = {
      id: newAssetId,
      assetCode: assetTag,
      assetTag,
      name: dev.model || dev.displayName || dev.hostname,
      deviceType:
        dev.deviceType === 'LAPTOP'
          ? 'Laptop'
          : dev.deviceType === 'SERVER'
          ? 'Server'
          : dev.deviceType === 'PRINTER'
          ? 'Printer'
          : dev.deviceType === 'NETWORK'
          ? 'Switch'
          : 'Desktop',
      type:
        dev.deviceType === 'LAPTOP'
          ? 'LAPTOP'
          : dev.deviceType === 'SERVER'
          ? 'SERVER'
          : 'DESKTOP',
      ...syncedFields,
      company: effectiveCompany,
      departmentName: effectiveDepartment,
      department: effectiveDepartment,
      designation: resolvedUser?.designation || '',
      assignedToId: hasNewOwner ? effectiveAssignedToId : null,
      assignedToName: effectiveAssignedToName || null,
      assignedToEmail: effectiveAssignedToEmail || null,
      allocationStatus: hasNewOwner ? 'ASSIGNED_ACTIVE' : 'IT_POOL',
      status: hasNewOwner ? 'IN_USE' : 'AVAILABLE',
      rmmDeviceId: dev.id,
      rmmLastSeenAt: dev.lastSeenAt || now,
      createdAt: now,
      updatedAt: now,
    };

    await this.firebaseService.doc('assets', newAssetId).set(newAsset);
    this.updateDirectoryItem('assets', newAssetId, newAsset, true);
    const newAssetDevicePatch = {
      assetId: newAssetId,
      assetTag,
      updatedAt: now,
    };
    await devRef.set(newAssetDevicePatch, { merge: true });
    this.cachePatchDevice(deviceId, newAssetDevicePatch);

    return {
      synced: true,
      action: 'CREATED_NEW_ASSET',
      assetId: newAssetId,
      assetTag,
      asset: newAsset,
    };
  }

  private async resolveOwnerAndAssetContext(payload: any, prev: any) {
    const norm = (v?: string) => String(v || '').trim().toLowerCase();
    let assetId = prev.assetId || '';
    let assetTag = prev.assetTag || '';
    let assignedToName = String(payload?.assignedToName || prev.assignedToName || '').trim();
    let assignedToEmail = String(payload?.assignedToEmail || prev.assignedToEmail || '')
      .trim()
      .toLowerCase();
    let company = String(payload?.company || prev.company || '').trim();
    let department = String(payload?.department || prev.department || '').trim();
    let ownerRole = String(payload?.ownerRole || prev.ownerRole || '').trim();

    try {
      // 1. Try matching existing IT asset by serialNumber, hostname, or macAddress
      if (!assetId || !assignedToName) {
        const assets = await this.getDirectory('assets');
        const serial = norm(payload?.serialNumber || prev.serialNumber);
        const host = norm(payload?.hostname || prev.hostname);
        const mac = norm(payload?.macAddress || prev.macAddress);

        const matchedAsset = assets.find((a: any) => {
          if (serial && serial.length > 2 && norm(a.serialNumber) === serial) return true;
          if (host && host.length > 2 && norm(a.computerName) === host) return true;
          if (mac && mac.length > 5 && norm(a.macAddress) === mac) return true;
          return false;
        });

        if (matchedAsset) {
          assetId = matchedAsset.id;
          assetTag = matchedAsset.assetCode || matchedAsset.assetTag || assetTag;
          if (!assignedToName && matchedAsset.assignedToName) assignedToName = matchedAsset.assignedToName;
          if (!assignedToEmail && matchedAsset.assignedToEmail) {
            assignedToEmail = String(matchedAsset.assignedToEmail).toLowerCase();
          }
          if (!company && matchedAsset.company) company = matchedAsset.company;
          if (!department && (matchedAsset.departmentName || matchedAsset.department)) {
            department = matchedAsset.departmentName || matchedAsset.department;
          }
        }
      }

      // 2. Try matching User account (Employee or HOD) by email or Windows loggedInUser prefix
      const rawLogin = String(payload?.loggedInUser || prev.loggedInUser || '').trim();
      const shortUser = rawLogin.includes('\\') ? rawLogin.split('\\').pop() || '' : rawLogin;
      if (assignedToEmail || shortUser) {
        const users = await this.getDirectory('users');
        const matchedUser = users.find((u: any) => {
          if (assignedToEmail && norm(u.email) === assignedToEmail) return true;
          if (shortUser && shortUser.length >= 3) {
            const uEmailPrefix = norm(u.email).split('@')[0];
            const uDisplay = norm(u.displayName);
            if (uEmailPrefix === norm(shortUser) || uDisplay.includes(norm(shortUser))) {
              return true;
            }
          }
          return false;
        });

        if (matchedUser) {
          if (!assignedToName) assignedToName = matchedUser.displayName || '';
          if (!assignedToEmail) assignedToEmail = String(matchedUser.email || '').toLowerCase();
          if (!company && matchedUser.company) company = matchedUser.company;
          if (!department && (matchedUser.departmentName || matchedUser.department)) {
            department = matchedUser.departmentName || matchedUser.department;
          }
          if (!ownerRole && matchedUser.role) ownerRole = matchedUser.role;
        }
      }
    } catch (err) {
      this.logger.warn(`Owner/asset matching skipped: ${err}`);
    }

    return {
      assetId,
      assetTag,
      assignedToName,
      assignedToEmail,
      company: company || 'SCI',
      department,
      ownerRole,
    };
  }

  // Public Agent Endpoint Handler: Endpoint checks in with telemetry & receives pending commands
  async handleAgentCheckin(payload: any) {
    const hostname = String(payload?.hostname || '').trim();
    if (!hostname) {
      throw new BadRequestException('hostname is required');
    }

    const settings = await this.getSettings();
    const now = new Date().toISOString();
    await this.ensureDevicesLoaded();
    const norm = (v?: string) => String(v || '').trim().toLowerCase();

    const targeted = payload?.deviceId ? this.deviceCache.get(String(payload.deviceId)) : null;
    const existing = targeted || Array.from(this.deviceCache.values()).find((data: any) => {
      if (
        payload?.serialNumber &&
        data.serialNumber &&
        norm(data.serialNumber) === norm(payload.serialNumber)
      ) {
        return true;
      }
      if (
        payload?.macAddress &&
        data.macAddress &&
        norm(data.macAddress) === norm(payload.macAddress)
      ) {
        return true;
      }
      return norm(data.hostname) === norm(hostname);
    });

    const id = existing ? existing.id : `rmm-${uuidv4().slice(0, 10)}`;
    const prev: any = existing || {};
    const isNewDevice = !existing;

    const drives: RmmDriveInfo[] = Array.isArray(payload?.drives)
      ? payload.drives
          .filter((dr: any) => dr && dr.drive)
          .map((dr: any) => ({
            drive: String(dr.drive),
            label: String(dr.label || ''),
            totalGb: Number(dr.totalGb || 0),
            freeGb: Number(dr.freeGb || 0),
            usedPercent: Number(dr.usedPercent || 0),
          }))
      : prev.drives || [];

    const highestDrive = drives.reduce<RmmDriveInfo | null>(
      (max, d) => (!max || d.usedPercent > max.usedPercent ? d : max),
      null,
    );

    const metrics = {
      cpuPercent:
        payload?.cpuPercent !== undefined
          ? Number(payload.cpuPercent)
          : prev.metrics?.cpuPercent ?? 0,
      ramUsedPercent:
        payload?.ramUsedPercent !== undefined
          ? Number(payload.ramUsedPercent)
          : prev.metrics?.ramUsedPercent ?? 0,
      diskUsedPercent:
        payload?.diskUsedPercent !== undefined
          ? Number(payload.diskUsedPercent)
          : highestDrive
          ? highestDrive.usedPercent
          : prev.metrics?.diskUsedPercent ?? 0,
      diskFreeGb:
        payload?.diskFreeGb !== undefined
          ? Number(payload.diskFreeGb)
          : highestDrive
          ? highestDrive.freeGb
          : prev.metrics?.diskFreeGb ?? null,
      uptimeSeconds:
        payload?.uptimeSeconds !== undefined
          ? Number(payload.uptimeSeconds)
          : prev.metrics?.uptimeSeconds ?? 0,
      pendingUpdates:
        payload?.pendingUpdates !== undefined
          ? Number(payload.pendingUpdates)
          : prev.metrics?.pendingUpdates ?? 0,
      latencyMs:
        payload?.latencyMs !== undefined
          ? Number(payload.latencyMs)
          : prev.metrics?.latencyMs ?? null,
    };

    const ownerContext = await this.resolveOwnerAndAssetContext(payload, prev);

    const incomingErrors: any[] = Array.isArray(payload?.deviceErrors)
      ? payload.deviceErrors
          .filter((er: any) => er && (er.message || er.code))
          .slice(0, 20)
          .map((er: any) => ({
            id: `rmm-err-${uuidv4().slice(0, 8)}`,
            code: String(er.code || 'SYSTEM_ERROR').trim().toUpperCase(),
            category: String(er.category || 'SYSTEM').trim().toUpperCase(),
            severity:
              String(er.severity || '').toUpperCase() === 'CRITICAL'
                ? 'CRITICAL'
                : 'WARNING',
            source: String(er.source || 'Endpoint Agent').trim(),
            message: String(er.message || '').trim().slice(0, 500),
            eventId: er.eventId ? String(er.eventId) : undefined,
            occurredAt: er.occurredAt || now,
          }))
      : [];

    const prevErrors: any[] = Array.isArray(prev.recentErrors) ? prev.recentErrors : [];
    const existingFingerprints = new Set(
      prevErrors.map((e: any) => `${e.code}|${String(e.message || '').slice(0, 120)}`),
    );
    const freshErrors = incomingErrors.filter(
      (e) => !existingFingerprints.has(`${e.code}|${String(e.message || '').slice(0, 120)}`),
    );
    const mergedErrors = [...freshErrors, ...prevErrors].slice(0, 30);

    const activeCriticalCount =
      Number(prev.activeCriticalErrorCount || 0) +
      freshErrors.filter((e) => e.severity === 'CRITICAL').length;
    const activeWarningCount =
      Number(prev.activeWarningErrorCount || 0) +
      freshErrors.filter((e) => e.severity !== 'CRITICAL').length;

    const nextDevice: any = {
      ...prev,
      id,
      hostname,
      displayName: String(payload?.displayName || prev.displayName || hostname).trim(),
      deviceType: payload?.deviceType || prev.deviceType || 'WORKSTATION',
      monitorType: 'AGENT',
      company: ownerContext.company,
      department: ownerContext.department,
      ownerRole: ownerContext.ownerRole,
      assignedToName: ownerContext.assignedToName,
      assignedToEmail: ownerContext.assignedToEmail,
      assetId: ownerContext.assetId,
      assetTag: ownerContext.assetTag,
      loggedInUser: String(payload?.loggedInUser || prev.loggedInUser || '').trim(),
      ipAddress: String(payload?.ipAddress || prev.ipAddress || '').trim(),
      macAddress: String(payload?.macAddress || prev.macAddress || '').trim(),
      osName: String(payload?.osName || prev.osName || '').trim(),
      osVersion: String(payload?.osVersion || prev.osVersion || '').trim(),
      manufacturer: String(payload?.manufacturer || prev.manufacturer || '').trim(),
      model: String(payload?.model || prev.model || '').trim(),
      serialNumber: String(payload?.serialNumber || prev.serialNumber || '').trim(),
      processor: String(payload?.processor || prev.processor || '').trim(),
      ramTotalGb: payload?.ramTotalGb ? Number(payload.ramTotalGb) : prev.ramTotalGb ?? null,
      diskTotalGb: payload?.diskTotalGb ? Number(payload.diskTotalGb) : prev.diskTotalGb ?? null,
      drives,
      physicalDisks: Array.isArray(payload?.physicalDisks)
        ? payload.physicalDisks
            .filter((pd: any) => pd && (pd.friendlyName || pd.sizeGb))
            .slice(0, 16)
            .map((pd: any) => ({
              friendlyName: String(pd.friendlyName || '').trim(),
              mediaType: String(pd.mediaType || 'Unspecified').trim(),
              busType: String(pd.busType || 'Unknown').trim(),
              sizeGb: Number(pd.sizeGb || 0),
            }))
        : prev.physicalDisks || [],
      softwareInventory: Array.isArray(payload?.softwareInventory)
        ? payload.softwareInventory
            .filter((sw: any) => sw && String(sw.name || '').trim())
            .slice(0, 500)
            .map((sw: any) => ({
              name: String(sw.name || '').trim(),
              version: String(sw.version || '').trim(),
              publisher: String(sw.publisher || '').trim(),
              installDate: String(sw.installDate || '').trim(),
            }))
        : prev.softwareInventory || [],
      softwareCount: Array.isArray(payload?.softwareInventory)
        ? payload.softwareInventory.filter((sw: any) => sw && String(sw.name || '').trim())
            .length
        : prev.softwareCount ?? (Array.isArray(prev.softwareInventory) ? prev.softwareInventory.length : 0),
      recentErrors: mergedErrors,
      activeCriticalErrorCount: activeCriticalCount,
      activeWarningErrorCount: activeWarningCount,
      lastErrorAt: freshErrors.length > 0 ? now : prev.lastErrorAt || null,
      lastErrorMessage:
        freshErrors.length > 0
          ? `[${freshErrors[0].code}] ${freshErrors[0].message}`
          : prev.lastErrorMessage || '',
      agentVersion: String(payload?.agentVersion || prev.agentVersion || '1.1.0'),
      metrics,
      lastSeenAt: now,
      updatedAt: now,
      createdAt: prev.createdAt || now,
    };

    const computed = this.computeHeartbeatStatus(nextDevice, settings);
    nextDevice.status = computed.status;
    nextDevice.statusReason = computed.reason || 'Healthy';

    const prevStatus = prev.status;
    const prevStatusReason = prev.statusReason;
    this.deviceCache.set(id, nextDevice);
    const nowMs = Date.now();
    const lastPersist = this.devicePersistedAt.get(id) || 0;
    const shouldPersist =
      isNewDevice ||
      prevStatus !== nextDevice.status ||
      prevStatusReason !== nextDevice.statusReason ||
      freshErrors.length > 0 ||
      nowMs - lastPersist >= this.DEVICE_PERSIST_INTERVAL_MS;
    this.dirtyDeviceIds.add(id);
    if (shouldPersist) {
      await this.persistDeviceSafely(id);
    }
    if (isNewDevice) {
      this.invalidateOverviewCache();
    }

    // Clear offline alerts since device just checked in
    await this.resolveDeviceAlerts(id, ['OFFLINE', 'PROBE_DOWN']);

    // Evaluate low disk space (per-drive or overall)
    const lowDrive = drives.find((dr) => dr.usedPercent >= settings.diskAlertThreshold);
    if (metrics.diskUsedPercent >= settings.diskAlertThreshold || lowDrive) {
      const targetDriveName = lowDrive?.drive || 'System Drive';
      const targetPct = lowDrive?.usedPercent ?? metrics.diskUsedPercent;
      const freeText =
        lowDrive !== undefined
          ? `${lowDrive.freeGb} GB free of ${lowDrive.totalGb} GB`
          : metrics.diskFreeGb !== null
          ? `${metrics.diskFreeGb} GB free`
          : '';
      await this.ensureAlert(
        nextDevice,
        'HIGH_DISK',
        'CRITICAL',
        `Low Disk Space on ${nextDevice.displayName} (${targetDriveName}): ${targetPct}% used${freeText ? ` — ${freeText}` : ''}. Remote investigation & authorized cleanup recommended.`,
      );
    } else {
      await this.resolveDeviceAlerts(id, ['HIGH_DISK']);
    }

    if (metrics.cpuPercent >= settings.cpuAlertThreshold) {
      await this.ensureAlert(
        nextDevice,
        'HIGH_CPU',
        'WARNING',
        `CPU usage on ${nextDevice.displayName} is ${metrics.cpuPercent}% (threshold ${settings.cpuAlertThreshold}%)`,
      );
    } else {
      await this.resolveDeviceAlerts(id, ['HIGH_CPU']);
    }

    if (metrics.ramUsedPercent >= settings.ramAlertThreshold) {
      await this.ensureAlert(
        nextDevice,
        'HIGH_RAM',
        'WARNING',
        `Memory usage on ${nextDevice.displayName} is ${metrics.ramUsedPercent}% (threshold ${settings.ramAlertThreshold}%)`,
      );
    } else {
      await this.resolveDeviceAlerts(id, ['HIGH_RAM']);
    }

    // Trigger immediate Admin alerts & notifications for any detected hardware defect or OS/app error
    for (const errItem of freshErrors.slice(0, 5)) {
      const msgHash = crypto
        .createHash('md5')
        .update(`${errItem.code}|${errItem.message}`)
        .digest('hex')
        .slice(0, 6);
      const metricKey = `${errItem.code}_${msgHash}`;
      const sev = errItem.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING';
      const userTag = nextDevice.assignedToName || nextDevice.loggedInUser || 'Unassigned User';
      await this.ensureAlert(
        nextDevice,
        metricKey,
        sev,
        `[${errItem.category}: ${errItem.source}] ${nextDevice.displayName} (${userTag}) — ${errItem.message}`,
      );
    }

    // Record results of any previously dispatched remote commands
    if (Array.isArray(payload?.commandResults)) {
      for (const res of payload.commandResults) {
        if (!res?.commandId) continue;
        const stdout = String(res.stdout || '').slice(0, 12000);
        const stderr = String(res.stderr || '').slice(0, 5000);
        const exitCode = Number(res.exitCode ?? 0);

        const summaryMatch = stdout.match(
          /\[CLEANUP_SUMMARY\]\s+beforeFreeGb=([\d.]+)\s+afterFreeGb=([\d.]+)\s+reclaimedGb=([-\d.]+)/,
        );
        const cleanupSummary = summaryMatch
          ? {
              beforeFreeGb: Number(summaryMatch[1]),
              afterFreeGb: Number(summaryMatch[2]),
              reclaimedGb: Number(summaryMatch[3]),
            }
          : null;

        await this.firebaseService
          .doc(this.COMMANDS_COL, String(res.commandId))
          .set(
            {
              status: exitCode === 0 ? 'COMPLETED' : 'FAILED',
              stdout,
              stderr,
              exitCode,
              ...(cleanupSummary ? { cleanupSummary } : {}),
              completedAt: now,
            },
            { merge: true },
          )
          .catch(() => {});

        if (exitCode !== 0 || stderr.trim()) {
          await this.ensureAlert(
            nextDevice,
            `CMD_ERR_${String(res.commandId).slice(-6)}`,
            'WARNING',
            `Remote command failed on ${nextDevice.displayName}: ${stderr.trim() || 'Non-zero exit code'}`,
          );
        }
      }
    }

    // Return any PENDING (already authorized) commands for this agent to run
    const cmdSnap = await this.firebaseService
      .collection(this.COMMANDS_COL)
      .where('deviceId', '==', id)
      .get();

    const pendingCommands = cmdSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as any) }))
      .filter((c) => c.status === 'PENDING');

    for (const cmd of pendingCommands) {
      await this.firebaseService
        .doc(this.COMMANDS_COL, cmd.id)
        .set({ status: 'RUNNING', dispatchedAt: now }, { merge: true })
        .catch(() => {});
    }

    const prevVersion = String(payload?.agentVersion || prev.agentVersion || '');
    const needsSilentTaskUpgrade =
      nextDevice.monitorType === 'AGENT' &&
      prevVersion !== '1.4.0' &&
      !prev.trayMigratedV140At;

    if (needsSilentTaskUpgrade) {
      this.cachePatchDevice(id, { silentLauncherMigratedAt: now, trayMigratedV140At: now });
      await this.persistDeviceSafely(id);
    }

    if (settings.syncToAssets && nextDevice.assetId) {
      const lastAssetSync = this.assetSyncAt.get(id) || 0;
      if (Date.now() - lastAssetSync >= this.ASSET_SYNC_INTERVAL_MS) {
        this.assetSyncAt.set(id, Date.now());
        await this.syncDeviceToAsset(id).catch(() => {});
      }
    }

    const trayOrigin = String(
      payload?.portalOrigin ||
        prev.portalOrigin ||
        process.env.PUBLIC_PORTAL_URL ||
        'https://itsm-sci.up.railway.app',
    );
    const trayScript = this.buildWindowsTrayScript(trayOrigin);
    const silentFixScript = `$TaskName = "SCI-RMM-Agent"
$AgentFile = $null
foreach ($cand in @("C:\\ProgramData\\SCI-RMM\\sci-rmm-agent.ps1", (Join-Path $env:LOCALAPPDATA "SCI-RMM\\sci-rmm-agent.ps1"))) {
  if (Test-Path $cand) { $AgentFile = $cand; break }
}
if ($AgentFile) {
  $InstallDir = Split-Path $AgentFile -Parent
  $VbsFile = Join-Path $InstallDir "sci-rmm-launcher.vbs"
  $TrayFile = Join-Path $InstallDir "sci-rmm-tray.ps1"
  $TrayVbsFile = Join-Path $InstallDir "sci-rmm-tray-launcher.vbs"
  $PsExe = Join-Path $PSHOME "powershell.exe"
  if (-not (Test-Path $PsExe)) { $PsExe = "$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" }
  $WscriptExe = "$env:SystemRoot\\System32\\wscript.exe"
  $VbsContent = 'Set shell = CreateObject("WScript.Shell")' + "\`r\`n" + ('shell.Run """{0}"" -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{1}""", 0, True' -f $PsExe, $AgentFile)
  [System.IO.File]::WriteAllText($VbsFile, $VbsContent, [System.Text.Encoding]::Default)
  try {
    $TrayB64 = "${Buffer.from(trayScript, 'utf8').toString('base64')}"
    $TrayDecoded = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($TrayB64))
    [System.IO.File]::WriteAllText($TrayFile, $TrayDecoded, [System.Text.Encoding]::UTF8)
    $TrayVbs = 'Set shell = CreateObject("WScript.Shell")' + "\`r\`n" + ('shell.Run """{0}"" -STA -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{1}""", 0, False' -f $PsExe, $TrayFile)
    [System.IO.File]::WriteAllText($TrayVbsFile, $TrayVbs, [System.Text.Encoding]::Default)
    $IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    $runPath = if ($IsAdmin) { "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" } else { "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" }
    Set-ItemProperty -Path $runPath -Name "SCI-RMM-Tray" -Value ('"{0}" //B //Nologo "{1}"' -f $WscriptExe, $TrayVbsFile) -ErrorAction SilentlyContinue
  } catch {}
  try { (Get-Content -Path $AgentFile -Raw -Encoding UTF8) -replace 'agentVersion\\s*=\\s*"[^"]+"', 'agentVersion      = "1.4.0"' | Set-Content -Path $AgentFile -Encoding UTF8 } catch {}
  $IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  try { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue } catch {}
  cmd.exe /c "schtasks /Delete /TN \`"$TaskName\`" /F >nul 2>&1" | Out-Null
  $RegOk = $false
  try {
    $Action = New-ScheduledTaskAction -Execute $WscriptExe -Argument "//B //Nologo \`"$VbsFile\`""
    $TriggerRepeat = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
    $Settings = New-ScheduledTaskSettingsSet -Hidden -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
    if ($IsAdmin) {
      $TriggerBoot = New-ScheduledTaskTrigger -AtStartup
      $Principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
      Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger @($TriggerRepeat, $TriggerBoot) -Principal $Principal -Settings $Settings -Force | Out-Null
    } else {
      Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $TriggerRepeat -Settings $Settings -Force | Out-Null
    }
    $RegOk = $true
  } catch { $RegOk = $false }
  if (-not $RegOk) {
    $TaskTr = "\`"$WscriptExe\`" //B //Nologo \`"$VbsFile\`""
    if ($IsAdmin) {
      cmd.exe /c "schtasks /Create /TN \`"$TaskName\`" /TR \`"$($TaskTr -replace '"','\\"')\`" /SC MINUTE /MO 1 /RU SYSTEM /RL HIGHEST /F"
    } else {
      cmd.exe /c "schtasks /Create /TN \`"$TaskName\`" /TR \`"$($TaskTr -replace '"','\\"')\`" /SC MINUTE /MO 1 /F"
    }
  }
  Write-Output "Upgraded SCI-RMM-Agent to v1.4.0 (zero-popup wscript launcher + hidden taskbar tray)."
}`;

    const dispatched = pendingCommands.map((c) => ({
      commandId: c.id,
      command: c.command,
      presetName: c.presetName,
    }));

    if (needsSilentTaskUpgrade) {
      const fixCmdId = `rmm-cmd-fix-${uuidv4().slice(0, 8)}`;
      await this.firebaseService
        .doc(this.COMMANDS_COL, fixCmdId)
        .set({
          id: fixCmdId,
          deviceId: id,
          hostname: nextDevice.hostname,
          displayName: nextDevice.displayName,
          kind: 'SYSTEM_UPGRADE',
          presetName: 'Auto-Upgrade to Silent Background Launcher (v1.3.2)',
          command: silentFixScript,
          status: 'RUNNING',
          createdById: 'system-rmm',
          createdByName: 'RMM Auto-Updater',
          createdAt: now,
          dispatchedAt: now,
          completedAt: null,
        })
        .catch(() => {});
      dispatched.unshift({
        commandId: fixCmdId,
        command: silentFixScript,
        presetName: 'Auto-Upgrade to Silent Background Launcher (v1.3.2)',
      });
    }

    return {
      ok: true,
      deviceId: id,
      status: nextDevice.status,
      pendingCommands: dispatched,
    };
  }

  private parseUserAgentSummary(uaRaw?: string): {
    osName: string;
    browserName: string;
    isMobile: boolean;
  } {
    const ua = String(uaRaw || '');
    let osName = 'Desktop OS';
    let isMobile = false;

    if (/Windows NT 10\.0/i.test(ua)) osName = 'Windows 10/11';
    else if (/Windows NT 6\.3/i.test(ua)) osName = 'Windows 8.1';
    else if (/Windows NT 6\.1/i.test(ua)) osName = 'Windows 7';
    else if (/Windows/i.test(ua)) osName = 'Windows';
    else if (/Android/i.test(ua)) {
      osName = 'Android';
      isMobile = true;
    } else if (/iPhone|iPad|iPod/i.test(ua)) {
      osName = /iPad/i.test(ua) ? 'iPadOS' : 'iOS';
      isMobile = true;
    } else if (/Mac OS X|Macintosh/i.test(ua)) osName = 'macOS';
    else if (/Linux/i.test(ua)) osName = 'Linux';

    let browserName = 'Browser';
    if (/Edg\//i.test(ua)) browserName = 'Microsoft Edge';
    else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browserName = 'Google Chrome';
    else if (/Firefox\//i.test(ua)) browserName = 'Mozilla Firefox';
    else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browserName = 'Safari';

    return { osName, browserName, isMobile };
  }

  // Zero-script RMM enrollment & heartbeat on portal login
  async handleSessionCheckin(payload: any, user: any, clientIp?: string) {
    const userId = String(user?.sub || user?.id || '').trim();
    const email = String(user?.email || '').trim().toLowerCase();
    const displayName = String(
      user?.displayName ||
        `${user?.firstName || ''} ${user?.lastName || ''}`.trim() ||
        email ||
        'Portal User',
    ).trim();
    const company = String(user?.company || 'SCI').trim();
    const department = String(user?.departmentName || user?.department || '').trim();
    const ownerRole = String(user?.role || '').trim();
    const sessionUid = String(payload?.sessionUid || '').trim();

    if (!userId && !email) {
      throw new BadRequestException('Authenticated user identity is required');
    }

    const now = new Date().toISOString();
    const { osName, browserName, isMobile } = this.parseUserAgentSummary(
      payload?.userAgent,
    );
    const norm = (v?: string) => String(v || '').trim().toLowerCase();

    // Find any IT Asset assigned to this user in IT Inventory (cached directory)
    let linkedAsset: any = null;
    try {
      const assets = await this.getDirectory('assets');
      const userAssets = assets.filter((a: any) => {
        if (userId && a.assignedToId === userId) return true;
        if (email && norm(a.assignedToEmail) === email) return true;
        if (displayName && norm(a.assignedToName) === norm(displayName)) return true;
        return false;
      });

      linkedAsset =
        userAssets.find((a: any) => {
          const dt = norm(a.deviceType || a.type);
          return dt.includes('laptop') || dt.includes('desktop') || dt.includes('workstation');
        }) ||
        userAssets[0] ||
        null;
    } catch {
      // ignore lookup error
    }

    await this.ensureDevicesLoaded();
    const cachedDevices = Array.from(this.deviceCache.values());
    const existing = cachedDevices.find((d: any) =>
      sessionUid ? d.sessionUid === sessionUid : false,
    ) ||
      cachedDevices.find((data: any) => {
        if (data.monitorType !== 'AGENT') return false;
        if (email && norm(data.assignedToEmail) === email) return true;
        if (linkedAsset?.id && data.assetId === linkedAsset.id) return true;
        if (
          linkedAsset?.computerName &&
          norm(data.hostname) === norm(linkedAsset.computerName)
        ) {
          return true;
        }
        return false;
      }) ||
      cachedDevices.find((data: any) => {
        return (
          data.monitorType === 'WEB_SESSION' &&
          email &&
          norm(data.assignedToEmail) === email &&
          norm(data.osName) === norm(osName)
        );
      });

    const isNativeAgent = existing?.monitorType === 'AGENT';
    const id = existing ? existing.id : `rmm-web-${uuidv4().slice(0, 10)}`;
    const prev: any = existing || {};
    const isNewDevice = !existing;

    if (isNativeAgent) {
      const sessionPatch: any = {
        sessionUid: sessionUid || prev.sessionUid || '',
        sessionOnline: true,
        sessionLastSeenAt: now,
        sessionOfflineAt: null,
        browserName,
        assignedToName: prev.assignedToName || displayName,
        assignedToEmail: prev.assignedToEmail || email,
        ownerRole: prev.ownerRole || ownerRole,
        company: prev.company || company,
        department: prev.department || department,
        updatedAt: now,
      };
      const rmmSettings = await this.getSettings();
      const computed = this.computeHeartbeatStatus(
        { ...prev, ...sessionPatch },
        rmmSettings,
      );
      sessionPatch.status = computed.status;
      sessionPatch.statusReason = computed.reason || 'Healthy';

      const merged = { ...prev, ...sessionPatch };
      this.deviceCache.set(id, merged);
      this.dirtyDeviceIds.add(id);
      const prevStatus = prev.status;
      const prevStatusReason = prev.statusReason;
      const nowMs = Date.now();
      const lastPersist = this.devicePersistedAt.get(id) || 0;
      if (
        prevStatus !== merged.status ||
        prevStatusReason !== merged.statusReason ||
        nowMs - lastPersist >= this.DEVICE_PERSIST_INTERVAL_MS
      ) {
        await this.persistDeviceSafely(id);
      }
      if (computed.status !== 'OFFLINE') {
        await this.resolveDeviceAlerts(id, ['OFFLINE', 'PROBE_DOWN']);
      }

      return {
        ok: true,
        mode: 'LINKED_NATIVE_AGENT',
        deviceId: id,
        status: computed.status,
      };
    }

    const deviceType: RmmDeviceType =
      linkedAsset && norm(linkedAsset.deviceType || linkedAsset.type).includes('laptop')
        ? 'LAPTOP'
        : isMobile || payload?.batteryPresent || payload?.batteryLevelPct !== undefined
        ? 'LAPTOP'
        : 'WORKSTATION';

    const assetRamNum = linkedAsset?.ram
      ? parseFloat(String(linkedAsset.ram).replace(/[^\d.]/g, '')) || null
      : null;
    const assetDiskStr = String(linkedAsset?.ssd || linkedAsset?.hdd || '').trim();
    const assetDiskNum = assetDiskStr
      ? parseFloat(assetDiskStr.replace(/[^\d.]/g, '')) || null
      : null;

    const hostname =
      String(linkedAsset?.computerName || '').trim() ||
      prev.hostname ||
      `${displayName.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ENDPOINT'}-WEB`;

    const displayDeviceName =
      String(linkedAsset?.computerName || '').trim() ||
      `${displayName} (${osName})`;

    const cleanClientIp = String(clientIp || '').replace(/^::ffff:/, '').trim();
    const metrics: any = {
      ...(prev.metrics || {}),
      latencyMs:
        payload?.rttMs !== undefined && payload?.rttMs !== null
          ? Number(payload.rttMs)
          : prev.metrics?.latencyMs ?? null,
      hardwareConcurrency:
        payload?.hardwareConcurrency !== undefined
          ? Number(payload.hardwareConcurrency)
          : prev.metrics?.hardwareConcurrency ?? null,
      deviceMemoryGb:
        payload?.deviceMemoryGb !== undefined
          ? Number(payload.deviceMemoryGb)
          : prev.metrics?.deviceMemoryGb ?? null,
      downlinkMbps:
        payload?.downlinkMbps !== undefined
          ? Number(payload.downlinkMbps)
          : prev.metrics?.downlinkMbps ?? null,
      networkType: payload?.networkType || prev.metrics?.networkType || '',
      batteryLevelPct:
        payload?.batteryLevelPct !== undefined && payload?.batteryLevelPct !== null
          ? Number(payload.batteryLevelPct)
          : prev.metrics?.batteryLevelPct ?? null,
      batteryCharging:
        payload?.batteryCharging !== undefined
          ? Boolean(payload.batteryCharging)
          : prev.metrics?.batteryCharging ?? null,
      storageQuotaGb:
        payload?.storageQuotaGb !== undefined && payload?.storageQuotaGb !== null
          ? Number(payload.storageQuotaGb)
          : prev.metrics?.storageQuotaGb ?? null,
      storageUsageGb:
        payload?.storageUsageGb !== undefined && payload?.storageUsageGb !== null
          ? Number(payload.storageUsageGb)
          : prev.metrics?.storageUsageGb ?? null,
    };

    const nextDevice: any = {
      ...prev,
      id,
      sessionUid: sessionUid || prev.sessionUid || '',
      hostname,
      displayName: displayDeviceName,
      deviceType,
      monitorType: 'WEB_SESSION' as RmmMonitorType,
      company: linkedAsset?.company || company || 'SCI',
      department: linkedAsset?.department || linkedAsset?.departmentName || department,
      ownerRole,
      assignedToName: displayName,
      assignedToEmail: email,
      loggedInUser: displayName,
      assetId: linkedAsset?.id || prev.assetId || '',
      assetTag: linkedAsset?.assetCode || linkedAsset?.assetTag || prev.assetTag || '',
      ipAddress: cleanClientIp || prev.ipAddress || '',
      osName: String(linkedAsset?.osName || osName).trim(),
      osVersion: String(payload?.platform || prev.osVersion || browserName).trim(),
      browserName,
      screenResolution: String(payload?.screenResolution || prev.screenResolution || '').trim(),
      timezone: String(payload?.timezone || prev.timezone || '').trim(),
      manufacturer: String(linkedAsset?.manufacturer || prev.manufacturer || '').trim(),
      model: String(linkedAsset?.model || prev.model || `${browserName} on ${osName}`).trim(),
      serialNumber: String(linkedAsset?.serialNumber || prev.serialNumber || '').trim(),
      processor: String(
        linkedAsset?.processor ||
          (payload?.hardwareConcurrency ? `${payload.hardwareConcurrency} Logical Cores` : '') ||
          prev.processor ||
          '',
      ).trim(),
      ramTotalGb:
        assetRamNum ||
        (payload?.deviceMemoryGb ? Number(payload.deviceMemoryGb) : null) ||
        prev.ramTotalGb ||
        null,
      diskTotalGb: assetDiskNum || prev.diskTotalGb || null,
      softwareInventory: Array.isArray(linkedAsset?.softwareInventory)
        ? linkedAsset.softwareInventory
        : prev.softwareInventory || [],
      softwareCount:
        linkedAsset?.softwareCount ??
        (Array.isArray(linkedAsset?.softwareInventory)
          ? linkedAsset.softwareInventory.length
          : prev.softwareCount ?? 0),
      agentVersion: 'Web-Login-1.0',
      sessionOnline: true,
      sessionLastSeenAt: now,
      sessionOfflineAt: null,
      lastProbeStatus: 'UP',
      lastProbeError: null,
      status: 'ONLINE' as RmmDeviceStatus,
      statusReason: `Logged in via ${browserName} (${osName})`,
      metrics,
      lastSeenAt: now,
      updatedAt: now,
      createdAt: prev.createdAt || now,
    };

    const settings = await this.getSettings();
    const computed = this.computeHeartbeatStatus(nextDevice, settings);
    nextDevice.status = computed.status;
    if (computed.reason && computed.reason !== 'Healthy') {
      nextDevice.statusReason = computed.reason;
    }

    const prevStatus = prev.status;
    const prevStatusReason = prev.statusReason;
    this.deviceCache.set(id, nextDevice);
    this.dirtyDeviceIds.add(id);
    const nowMs = Date.now();
    const lastPersist = this.devicePersistedAt.get(id) || 0;
    if (
      isNewDevice ||
      prevStatus !== nextDevice.status ||
      prevStatusReason !== nextDevice.statusReason ||
      nowMs - lastPersist >= this.DEVICE_PERSIST_INTERVAL_MS
    ) {
      await this.persistDeviceSafely(id);
    }
    if (isNewDevice) this.invalidateOverviewCache();
    await this.resolveDeviceAlerts(id, ['OFFLINE', 'PROBE_DOWN']);

    return {
      ok: true,
      mode: 'WEB_SESSION',
      deviceId: id,
      status: nextDevice.status,
    };
  }

  async handleSessionOffline(
    payload: { sessionUid?: string; reason?: string; triggerAlert?: boolean },
    user: any,
  ) {
    const email = String(user?.email || '').trim().toLowerCase();
    const sessionUid = String(payload?.sessionUid || '').trim();
    await this.ensureDevicesLoaded();
    const norm = (v?: string) => String(v || '').trim().toLowerCase();

    const targetDevices = Array.from(this.deviceCache.values()).filter((data: any) => {
      const isWebSession = data.monitorType === 'WEB_SESSION';
      const isAgent = data.monitorType === 'AGENT';
      if (!isWebSession && !isAgent) return false;
      if (sessionUid && data.sessionUid === sessionUid) return true;
      if (!sessionUid && isWebSession && email && norm(data.assignedToEmail) === email) {
        return true;
      }
      return false;
    });

    if (targetDevices.length === 0) {
      return { ok: true, updated: 0 };
    }

    const now = new Date().toISOString();
    const reason = String(payload?.reason || 'User signed out / session disconnected').trim();
    const settings = await this.getSettings();

    for (const cachedDev of targetDevices) {
      const dev: any = cachedDev;

      if (dev.monitorType === 'AGENT') {
        const sessionPatch: any = {
          sessionOnline: false,
          sessionOfflineAt: now,
          updatedAt: now,
        };
        const computed = this.computeHeartbeatStatus(
          { ...dev, ...sessionPatch },
          settings,
        );
        sessionPatch.status = computed.status;
        sessionPatch.statusReason =
          computed.reason || (computed.status === 'ONLINE' ? 'Healthy' : reason);
        this.cachePatchDevice(dev.id, sessionPatch);
        await this.persistDeviceSafely(dev.id);

        if (payload?.triggerAlert && computed.status === 'OFFLINE') {
          await this.ensureAlert(
            { ...dev, ...sessionPatch, status: 'OFFLINE' },
            'OFFLINE',
            'CRITICAL',
            `${dev.displayName || dev.hostname} went offline (${reason})`,
          );
        }
        continue;
      }

      const webPatch = {
        sessionOnline: false,
        sessionOfflineAt: now,
        lastProbeStatus: 'DOWN',
        lastProbeError: reason,
        status: 'OFFLINE',
        statusReason: reason,
        updatedAt: now,
      };
      this.cachePatchDevice(dev.id, webPatch);
      await this.persistDeviceSafely(dev.id);

      if (payload?.triggerAlert) {
        await this.ensureAlert(
          { ...dev, ...webPatch },
          'OFFLINE',
          'CRITICAL',
          `${dev.displayName || dev.hostname} went offline (${reason})`,
        );
      }
    }

    return { ok: true, updated: targetDevices.length };
  }

  // Public Spiceworks-style LAN Discovery Scanner push
  async handleNetworkScan(payload: {
    company?: string;
    department?: string;
    scannerHost?: string;
    hosts: Array<{
      ipAddress: string;
      hostname?: string;
      macAddress?: string;
      deviceType?: RmmDeviceType;
      online: boolean;
      latencyMs?: number;
      openPorts?: number[];
    }>;
  }) {
    const hosts = Array.isArray(payload?.hosts) ? payload.hosts : [];
    if (hosts.length === 0) {
      throw new BadRequestException('hosts array is required');
    }

    await this.ensureDevicesLoaded();
    const existingByIpOrMac = new Map<string, { id: string; data: any }>();
    for (const cached of Array.from(this.deviceCache.values())) {
      const data: any = cached;
      if (data.ipAddress) existingByIpOrMac.set(`ip:${data.ipAddress.trim()}`, { id: data.id, data });
      if (data.macAddress) {
        existingByIpOrMac.set(`mac:${data.macAddress.trim().toLowerCase()}`, { id: data.id, data });
      }
    }

    const now = new Date().toISOString();
    let updated = 0;

    for (const host of hosts.slice(0, 254)) {
      if (!host?.ipAddress) continue;
      const ip = host.ipAddress.trim();
      const mac = String(host.macAddress || '').trim();
      const match =
        (mac && existingByIpOrMac.get(`mac:${mac.toLowerCase()}`)) ||
        existingByIpOrMac.get(`ip:${ip}`);

      const id = match ? match.id : `rmm-${uuidv4().slice(0, 10)}`;
      const prev = match ? match.data : {};
      const status: RmmDeviceStatus = host.online ? 'ONLINE' : 'OFFLINE';

      const docData = {
        ...prev,
        id,
        hostname: host.hostname || prev.hostname || ip,
        displayName: prev.displayName || host.hostname || ip,
        deviceType: host.deviceType || prev.deviceType || 'NETWORK',
        monitorType: prev.monitorType === 'AGENT' ? 'AGENT' : 'LAN_PING',
        company: payload.company || prev.company || 'SCI',
        department: payload.department || prev.department || '',
        ipAddress: ip,
        macAddress: mac || prev.macAddress || '',
        status,
        statusReason: host.online
          ? `LAN ping ok${host.latencyMs !== undefined ? ` (${host.latencyMs}ms)` : ''}`
          : 'Unreachable on LAN scan',
        lastProbeStatus: host.online ? 'UP' : 'DOWN',
        lastSeenAt: host.online ? now : prev.lastSeenAt || null,
        lastProbedAt: now,
        metrics: {
          ...(prev.metrics || {}),
          latencyMs: host.latencyMs ?? prev.metrics?.latencyMs ?? null,
          openPorts: host.openPorts || prev.metrics?.openPorts || [],
        },
        updatedAt: now,
        createdAt: prev.createdAt || now,
      };

      this.deviceCache.set(id, docData);
      existingByIpOrMac.set(`ip:${ip}`, { id, data: docData });
      if (mac) existingByIpOrMac.set(`mac:${mac.toLowerCase()}`, { id, data: docData });
      const nowMs = Date.now();
      const isNew = !match;
      const meaningfulChange =
        isNew ||
        prev.status !== docData.status ||
        prev.ipAddress !== docData.ipAddress ||
        prev.hostname !== docData.hostname ||
        prev.macAddress !== docData.macAddress;
      const lastPersist = this.devicePersistedAt.get(id) || 0;
      if (meaningfulChange || nowMs - lastPersist >= this.DEVICE_PERSIST_INTERVAL_MS) {
        this.dirtyDeviceIds.add(id);
        await this.persistDeviceSafely(id);
      } else {
        this.dirtyDeviceIds.add(id);
      }
      if (isNew) this.invalidateOverviewCache();

      if (!host.online && prev.status === 'ONLINE') {
        await this.ensureAlert(
          docData,
          'OFFLINE',
          'CRITICAL',
          `LAN host ${docData.displayName} (${ip}) stopped responding to ping`,
        );
      } else if (host.online) {
        await this.resolveDeviceAlerts(id, ['OFFLINE', 'PROBE_DOWN']);
      }
      updated++;
    }

    return { ok: true, processed: updated };
  }

  private buildWindowsTrayScript(serverOrigin: string): string {
    const cleanOrigin = serverOrigin.replace(/\/+$/, '').replace(/["`$]/g, '');
    return `# Steradian Capital RMM — Windows Hidden Taskbar System Tray Monitor v1.4.0
$ErrorActionPreference = "SilentlyContinue"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$mutexName = "Local\\SCI_RMM_TRAY_" + ($env:USERNAME -replace '[^a-zA-Z0-9_]', '_')
$createdNew = $false
$script:TrayMutex = New-Object System.Threading.Mutex($true, $mutexName, [ref]$createdNew)
if (-not $createdNew) { exit 0 }

$ScriptDir   = Split-Path -Parent $MyInvocation.MyCommand.Path
$PortalUrl   = "${cleanOrigin}"
$WscriptExe  = "$env:SystemRoot\\System32\\wscript.exe"
if (-not (Test-Path $WscriptExe)) { $WscriptExe = "wscript.exe" }

function New-StatusIcon([System.Drawing.Color]$fillColor) {
  $bmp = New-Object System.Drawing.Bitmap(16, 16)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::Transparent)
  $bgBrush = New-Object System.Drawing.SolidBrush($fillColor)
  $g.FillEllipse($bgBrush, 1, 1, 14, 14)
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 1.5)
  $g.DrawEllipse($pen, 1, 1, 13, 13)
  $font = New-Object System.Drawing.Font("Segoe UI", 7, [System.Drawing.FontStyle]::Bold)
  $txtBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
  $g.DrawString("R", $font, $txtBrush, 3, 2)
  $hIcon = $bmp.GetHicon()
  $icon = [System.Drawing.Icon]::FromHandle($hIcon)
  $g.Dispose(); $bgBrush.Dispose(); $pen.Dispose(); $font.Dispose(); $txtBrush.Dispose(); $bmp.Dispose()
  return $icon
}

$script:Icons = @{
  ONLINE   = New-StatusIcon ([System.Drawing.Color]::FromArgb(16, 185, 129))
  WARNING  = New-StatusIcon ([System.Drawing.Color]::FromArgb(245, 158, 11))
  CRITICAL = New-StatusIcon ([System.Drawing.Color]::FromArgb(225, 29, 72))
  OFFLINE  = New-StatusIcon ([System.Drawing.Color]::FromArgb(100, 116, 139))
}

function Get-LatestRmmStatus {
  $candidates = @(
    "C:\\ProgramData\\SCI-RMM\\status.json",
    (Join-Path $env:LOCALAPPDATA "SCI-RMM\\status.json"),
    (Join-Path $ScriptDir "status.json")
  ) | Select-Object -Unique
  $bestFile = $null
  foreach ($c in $candidates) {
    if (Test-Path $c) {
      $f = Get-Item $c
      if (-not $bestFile -or $f.LastWriteTime -gt $bestFile.LastWriteTime) { $bestFile = $f }
    }
  }
  if ($bestFile) {
    try { return (Get-Content $bestFile.FullName -Raw -Encoding UTF8 | ConvertFrom-Json) } catch {}
  }
  return $null
}

function Find-AgentLauncher {
  foreach ($p in @(
    "C:\\ProgramData\\SCI-RMM\\sci-rmm-launcher.vbs",
    (Join-Path $env:LOCALAPPDATA "SCI-RMM\\sci-rmm-launcher.vbs"),
    (Join-Path $ScriptDir "sci-rmm-launcher.vbs")
  )) {
    if (Test-Path $p) { return $p }
  }
  return $null
}

$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Icon = $script:Icons.OFFLINE
$notify.Text = "SCI RMM Agent: Starting..."
$notify.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$miTitle = New-Object System.Windows.Forms.ToolStripMenuItem("SCI RMM Monitor (Checking...)")
$miTitle.Enabled = $false
$miMetrics = New-Object System.Windows.Forms.ToolStripMenuItem("CPU: -- | RAM: -- | Disk Free: --")
$miMetrics.Enabled = $false
$miSyncTime = New-Object System.Windows.Forms.ToolStripMenuItem("Last Check-in: Pending")
$miSyncTime.Enabled = $false

$miSyncNow = New-Object System.Windows.Forms.ToolStripMenuItem("Check In & Sync Now")
$miDetails = New-Object System.Windows.Forms.ToolStripMenuItem("View RMM Health & Diagnostics")
$miPortal = New-Object System.Windows.Forms.ToolStripMenuItem("Open SCI IT Portal")
$miExit = New-Object System.Windows.Forms.ToolStripMenuItem("Hide Tray Monitor")

$menu.Items.AddRange(@(
  $miTitle,
  $miMetrics,
  $miSyncTime,
  (New-Object System.Windows.Forms.ToolStripSeparator),
  $miSyncNow,
  $miDetails,
  $miPortal,
  (New-Object System.Windows.Forms.ToolStripSeparator),
  $miExit
))
$notify.ContextMenuStrip = $menu

function Update-TrayState {
  $st = Get-LatestRmmStatus
  if ($st) {
    $statName = if ($st.status) { "$($st.status)".ToUpper() } else { "ONLINE" }
    if ($script:Icons.ContainsKey($statName)) { $notify.Icon = $script:Icons[$statName] } else { $notify.Icon = $script:Icons.ONLINE }
    $miTitle.Text = "SCI RMM: $statName ($($st.hostname))"
    $miMetrics.Text = "CPU: $($st.cpuPercent)% | RAM: $($st.ramUsedPct)% | Free: $($st.diskFreeGb) GB"
    $miSyncTime.Text = "Last Sync: $($st.lastCheckin) (v$($st.agentVersion))"
    $tip = "SCI RMM: $statName | Disk Free: $($st.diskFreeGb)GB | $($st.lastCheckin)"
    if ($tip.Length -gt 63) { $tip = $tip.Substring(0, 63) }
    $notify.Text = $tip
  } else {
    $notify.Icon = $script:Icons.OFFLINE
    $miTitle.Text = "SCI RMM: Waiting for first check-in"
    $tip = "SCI RMM Agent: Waiting for check-in..."
    $notify.Text = $tip
  }
}

$showDetails = {
  $st = Get-LatestRmmStatus
  if ($st) {
    $msg = "SCI Endpoint RMM Agent Status\`n" +
           "----------------------------------------\`n" +
           "Agent Status : $($st.status)\`n" +
           "Hostname     : $($st.hostname)\`n" +
           "IP Address   : $($st.ipAddress)\`n" +
           "Last Check-In: $($st.lastCheckin)\`n" +
           "Server URL   : $($st.serverOrigin)\`n" +
           "CPU / RAM    : $($st.cpuPercent)% / $($st.ramUsedPct)%\`n" +
           "Disk Free    : $($st.diskFreeGb) GB ($($st.diskUsedPct)% used)\`n" +
           "Apps Tracked : $($st.softwareCount)\`n" +
           "Active Errors: $($st.errorsCount)\`n" +
           "Agent Version: v$($st.agentVersion)"
    [System.Windows.Forms.MessageBox]::Show($msg, "SCI RMM Health & Diagnostics", [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information) | Out-Null
  } else {
    [System.Windows.Forms.MessageBox]::Show("SCI RMM Agent is installed and waiting for its first check-in with $PortalUrl.", "SCI RMM Health & Diagnostics", [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information) | Out-Null
  }
}

$miSyncNow.Add_Click({
  $vbs = Find-AgentLauncher
  if ($vbs) {
    Start-Process -FilePath $WscriptExe -ArgumentList @("//B", "//Nologo", ('"' + $vbs + '"')) -WindowStyle Hidden -Wait
    Update-TrayState
    $st = Get-LatestRmmStatus
    if ($st) {
      $notify.ShowBalloonTip(4000, "SCI RMM Check-In Complete", "Status: $($st.status) | Free Disk: $($st.diskFreeGb) GB | $($st.lastCheckin)", [System.Windows.Forms.ToolTipIcon]::Info)
    }
  }
})

$miDetails.Add_Click($showDetails)
$notify.Add_DoubleClick($showDetails)

$miPortal.Add_Click({
  $st = Get-LatestRmmStatus
  $u = if ($st -and $st.serverOrigin) { $st.serverOrigin } else { $PortalUrl }
  Start-Process $u
})

$miExit.Add_Click({
  $script:Timer.Stop()
  $notify.Visible = $false
  $notify.Dispose()
  [System.Windows.Forms.Application]::Exit()
})

$script:Timer = New-Object System.Windows.Forms.Timer
$script:Timer.Interval = 10000
$script:Timer.Add_Tick({ Update-TrayState })
Update-TrayState
$script:Timer.Start()

$ctx = New-Object System.Windows.Forms.ApplicationContext
[System.Windows.Forms.Application]::Run($ctx)`;
  }

  private buildWindowsAgentScript(
    serverBase: string,
    key: string,
    opts?: {
      company?: string;
      department?: string;
      ownerRole?: string;
      assignedToName?: string;
      assignedToEmail?: string;
    },
  ): string {
    const clean = (v?: string) => String(v || '').replace(/["`$]/g, '').trim();
    const company = clean(opts?.company) || 'SCI';
    const department = clean(opts?.department);
    const ownerRole = clean(opts?.ownerRole);
    const assignedToName = clean(opts?.assignedToName);
    const assignedToEmail = clean(opts?.assignedToEmail).toLowerCase();

    return `# Steradian Capital Persistent RMM Endpoint Agent v1.4.0 (Employee & HOD Laptops/PCs)
$ErrorActionPreference = "Continue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$PortalOrigin    = "${serverBase}"
$ServerUrl       = "${serverBase}/api/rmm/agent/checkin"
$AgentKey        = "${key}"
$Company         = "${company}"
$Department      = "${department}"
$OwnerRole       = "${ownerRole}"
$AssignedToName  = "${assignedToName}"
$AssignedToEmail = "${assignedToEmail}"

$cs   = Get-CimInstance Win32_ComputerSystem
$os   = Get-CimInstance Win32_OperatingSystem
$cpu  = Get-CimInstance Win32_Processor | Select-Object -First 1
$bios = Get-CimInstance Win32_BIOS
$batt = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
$physRamBytes = (Get-CimInstance Win32_PhysicalMemory -ErrorAction SilentlyContinue | Measure-Object -Property Capacity -Sum).Sum
$net  = Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" -and $_.PrefixOrigin -ne "WellKnown" } | Select-Object -First 1
$mac  = (Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1).MacAddress

$drives = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object {
  $t = if ($_.Size -gt 0) { [math]::Round($_.Size / 1GB, 2) } else { 0 }
  $f = if ($_.FreeSpace -gt 0) { [math]::Round($_.FreeSpace / 1GB, 2) } else { 0 }
  $u = if ($_.Size -gt 0) { [math]::Round((($_.Size - $_.FreeSpace) / $_.Size) * 100, 1) } else { 0 }
  [PSCustomObject]@{ drive = $_.DeviceID; label = "$($_.VolumeName)"; totalGb = $t; freeGb = $f; usedPercent = $u }
})

$physicalDisks = @(try {
  Get-PhysicalDisk -ErrorAction Stop | ForEach-Object {
    [PSCustomObject]@{
      friendlyName = "$($_.FriendlyName)".Trim()
      mediaType    = "$($_.MediaType)".Trim()
      busType      = "$($_.BusType)".Trim()
      sizeGb       = if ($_.Size -gt 0) { [math]::Round($_.Size / 1GB, 1) } else { 0 }
    }
  }
} catch {
  @(Get-CimInstance Win32_DiskDrive -ErrorAction SilentlyContinue | ForEach-Object {
    [PSCustomObject]@{
      friendlyName = "$($_.Model)".Trim()
      mediaType    = if ("$($_.Model)" -match 'SSD|NVMe') { 'SSD' } elseif ("$($_.MediaType)" -match 'Fixed') { 'HDD' } else { 'Unspecified' }
      busType      = "$($_.InterfaceType)".Trim()
      sizeGb       = if ($_.Size -gt 0) { [math]::Round($_.Size / 1GB, 1) } else { 0 }
    }
  })
})

$sysDrive = $drives | Where-Object { $_.drive -eq "C:" } | Select-Object -First 1
if (-not $sysDrive -and $drives.Count -gt 0) { $sysDrive = $drives[0] }
$maxUsedDrive = $drives | Sort-Object usedPercent -Descending | Select-Object -First 1

$ramTotal = if ($physRamBytes -gt 0) { [math]::Round($physRamBytes / 1GB, 1) } else { [math]::Round($cs.TotalPhysicalMemory / 1GB, 1) }
$ramUsed  = [math]::Round((($cs.TotalPhysicalMemory - ($os.FreePhysicalMemory * 1KB)) / $cs.TotalPhysicalMemory) * 100, 1)
$diskTotal = if ($drives.Count -gt 0) { [math]::Round((($drives | Measure-Object -Property totalGb -Sum).Sum), 1) } elseif ($sysDrive) { $sysDrive.totalGb } else { 0 }
$diskFree  = if ($maxUsedDrive) { $maxUsedDrive.freeGb } else { 0 }
$diskUsed  = if ($maxUsedDrive) { $maxUsedDrive.usedPercent } else { 0 }
$uptimeSec = [int]((Get-Date) - $os.LastBootUpTime).TotalSeconds
$cpuLoad   = if ($cpu.LoadPercentage -ne $null) { [math]::Round(($cpu.LoadPercentage | Measure-Object -Average).Average, 1) } else { 0 }

# Collect installed Windows software inventory (64-bit, 32-bit & current user apps)
$regPaths = @(
  'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\Software\\Wow6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
$softwareList = @(Get-ItemProperty $regPaths -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -and $_.DisplayName.Trim() -ne '' -and -not $_.SystemComponent } |
  ForEach-Object {
    [PSCustomObject]@{
      name        = $_.DisplayName.Trim()
      version     = if ($_.DisplayVersion) { $_.DisplayVersion.ToString().Trim() } else { '' }
      publisher   = if ($_.Publisher) { $_.Publisher.ToString().Trim() } else { '' }
      installDate = if ($_.InstallDate) { $_.InstallDate.ToString().Trim() } else { '' }
    }
  } |
  Sort-Object name -Unique |
  Select-Object -First 400)

# Collect hardware defects & recent Windows Critical/Error system or app events (last 2 minutes)
$deviceErrors = @()
try {
  Get-PhysicalDisk -ErrorAction Stop | Where-Object { $_.HealthStatus -ne 'Healthy' -or ($_.OperationalStatus -notin @('OK', 'Healthy')) } | ForEach-Object {
    $deviceErrors += [PSCustomObject]@{
      code       = 'DISK_HEALTH_DEFECT'
      category   = 'HARDWARE'
      severity   = 'CRITICAL'
      source     = 'PhysicalDisk/SMART'
      message    = "Drive '$($_.FriendlyName)' health=$($_.HealthStatus), status=$($_.OperationalStatus)"
      occurredAt = (Get-Date).ToUniversalTime().ToString('o')
    }
  }
} catch {}

try {
  Get-CimInstance Win32_PnPEntity -Filter "ConfigManagerErrorCode <> 0 AND ConfigManagerErrorCode <> 22" -ErrorAction SilentlyContinue | Select-Object -First 3 | ForEach-Object {
    $deviceErrors += [PSCustomObject]@{
      code       = 'HARDWARE_DRIVER_ERROR'
      category   = 'HARDWARE'
      severity   = 'WARNING'
      source     = 'Device Manager'
      message    = "Device '$($_.Name)' error code $($_.ConfigManagerErrorCode)"
      occurredAt = (Get-Date).ToUniversalTime().ToString('o')
    }
  }
} catch {}

if ($batt -and $batt.Status -and $batt.Status -ne 'OK') {
  $deviceErrors += [PSCustomObject]@{
    code       = 'BATTERY_DEFECT'
    category   = 'HARDWARE'
    severity   = 'WARNING'
    source     = 'Battery'
    message    = "Battery health status is '$($batt.Status)'"
    occurredAt = (Get-Date).ToUniversalTime().ToString('o')
  }
}

try {
  $sinceTime = (Get-Date).AddMinutes(-2)
  $winEvents = Get-WinEvent -FilterHashtable @{ LogName = 'System','Application'; Level = 1,2; StartTime = $sinceTime } -MaxEvents 12 -ErrorAction SilentlyContinue |
    Where-Object { $_.Id -ne 10016 } |
    Select-Object -First 6
  foreach ($ev in $winEvents) {
    $critIds = @(41, 1001, 6008, 7, 11, 51, 55, 153, 7031, 7034, 1000, 1002)
    $sev = if ($ev.Level -eq 1 -or ($critIds -contains $ev.Id)) { 'CRITICAL' } else { 'WARNING' }
    $msgText = ("$($ev.Message)" -replace '\s+', ' ').Trim()
    if ($msgText.Length -gt 240) { $msgText = $msgText.Substring(0, 240) + '...' }
    $deviceErrors += [PSCustomObject]@{
      code       = "WIN_EVENT_$($ev.Id)"
      category   = if ($ev.LogName -eq 'Application') { 'APPLICATION' } else { 'SYSTEM' }
      severity   = $sev
      source     = "$($ev.LogName)/$($ev.ProviderName)"
      eventId    = "$($ev.Id)"
      message    = "Event $($ev.Id): $msgText"
      occurredAt = $ev.TimeCreated.ToUniversalTime().ToString('o')
    }
  }
} catch {}

$body = @{
  hostname          = $env:COMPUTERNAME
  deviceType        = if ($cs.PCSystemType -eq 2 -or $batt) { "LAPTOP" } elseif ($os.ProductType -ne 1) { "SERVER" } else { "WORKSTATION" }
  company           = $Company
  department        = $Department
  ownerRole         = $OwnerRole
  assignedToName    = $AssignedToName
  assignedToEmail   = $AssignedToEmail
  loggedInUser      = $cs.UserName
  ipAddress         = $net.IPAddress
  macAddress        = $mac
  osName            = $os.Caption
  osVersion         = $os.Version
  manufacturer      = $cs.Manufacturer
  model             = $cs.Model
  serialNumber      = $bios.SerialNumber
  processor         = if ($cpu.Name) { $cpu.Name.Trim() } else { '' }
  ramTotalGb        = $ramTotal
  diskTotalGb       = $diskTotal
  diskFreeGb        = $diskFree
  drives            = $drives
  physicalDisks     = $physicalDisks
  softwareInventory = $softwareList
  deviceErrors      = $deviceErrors
  cpuPercent        = $cpuLoad
  ramUsedPercent    = $ramUsed
  diskUsedPercent   = $diskUsed
  uptimeSeconds     = $uptimeSec
  agentVersion      = "1.4.0"
} | ConvertTo-Json -Depth 5

$headers = @{ "x-rmm-key" = $AgentKey }
$bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($body)
$resp = Invoke-RestMethod -Uri $ServerUrl -Method Post -Headers $headers -ContentType "application/json; charset=utf-8" -Body $bodyBytes -TimeoutSec 30

# Persist local status snapshot so the Windows System Tray hidden icon always displays live health
try {
  $statusSnapshot = [PSCustomObject]@{
    status        = if ($resp.data.status) { "$($resp.data.status)" } else { "ONLINE" }
    deviceId      = "$($resp.data.deviceId)"
    hostname      = $env:COMPUTERNAME
    serverOrigin  = $PortalOrigin
    lastCheckin   = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    cpuPercent    = $cpuLoad
    ramUsedPct    = $ramUsed
    diskUsedPct   = $diskUsed
    diskFreeGb    = $diskFree
    ipAddress     = "$($net.IPAddress)"
    softwareCount = $softwareList.Count
    errorsCount   = $deviceErrors.Count
    agentVersion  = "1.4.0"
  } | ConvertTo-Json -Depth 3
  foreach ($sDir in @("C:\\ProgramData\\SCI-RMM", (Join-Path $env:LOCALAPPDATA "SCI-RMM"))) {
    if (Test-Path $sDir) {
      [System.IO.File]::WriteAllText((Join-Path $sDir "status.json"), $statusSnapshot, [System.Text.Encoding]::UTF8)
    }
  }
} catch {}

# Execute any queued Investigation or Authorized Cleanup commands
if ($resp.data.pendingCommands) {
  $cmdResults = @()
  foreach ($cmd in $resp.data.pendingCommands) {
    try {
      $out = Invoke-Expression $cmd.command 2>&1 | Out-String
      $cmdResults += @{ commandId = $cmd.commandId; stdout = $out; stderr = ""; exitCode = 0 }
    } catch {
      $cmdResults += @{ commandId = $cmd.commandId; stdout = ""; stderr = $_.Exception.Message; exitCode = 1 }
    }
  }
  if ($cmdResults.Count -gt 0) {
    # Re-read disk stats right after cleanup/command
    $postDrives = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object {
      $t = if ($_.Size -gt 0) { [math]::Round($_.Size / 1GB, 2) } else { 0 }
      $f = if ($_.FreeSpace -gt 0) { [math]::Round($_.FreeSpace / 1GB, 2) } else { 0 }
      $u = if ($_.Size -gt 0) { [math]::Round((($_.Size - $_.FreeSpace) / $_.Size) * 100, 1) } else { 0 }
      @{ drive = $_.DeviceID; label = "$($_.VolumeName)"; totalGb = $t; freeGb = $f; usedPercent = $u }
    })
    $postMax = $postDrives | Sort-Object usedPercent -Descending | Select-Object -First 1
    $ackBody = @{
      hostname        = $env:COMPUTERNAME
      drives          = $postDrives
      diskFreeGb      = if ($postMax) { $postMax.freeGb } else { $diskFree }
      diskUsedPercent = if ($postMax) { $postMax.usedPercent } else { $diskUsed }
      commandResults  = $cmdResults
    } | ConvertTo-Json -Depth 5
    $ackBytes = [System.Text.Encoding]::UTF8.GetBytes($ackBody)
    Invoke-RestMethod -Uri $ServerUrl -Method Post -Headers $headers -ContentType "application/json; charset=utf-8" -Body $ackBytes -TimeoutSec 30 | Out-Null
  }
}
Write-Host "SCI RMM Check-in OK ($($env:COMPUTERNAME)) -> Status: $($resp.data.status)"`;
  }

  async buildWindowsInstallerScript(
    serverOrigin: string,
    opts?: {
      company?: string;
      department?: string;
      ownerRole?: string;
      assignedToName?: string;
      assignedToEmail?: string;
    },
  ): Promise<string> {
    const settings = await this.getSettings();
    const base = serverOrigin.replace(/\/+$/, '');
    const agentBody = this.buildWindowsAgentScript(base, settings.enrollmentKey, opts);
    const trayBodyB64 = Buffer.from(this.buildWindowsTrayScript(base), 'utf8').toString('base64');

    return `# Steradian Capital RMM — Silent Windows Installer v1.4.0 (Zero Popup + Hidden Taskbar Tray Icon)
# Installs background agent (1-min check-in) + System Tray hidden icon monitor (sci-rmm-tray.ps1).
$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$InstallDir  = if ($IsAdmin) { "C:\\ProgramData\\SCI-RMM" } else { Join-Path $env:LOCALAPPDATA "SCI-RMM" }
$AgentFile   = Join-Path $InstallDir "sci-rmm-agent.ps1"
$VbsFile     = Join-Path $InstallDir "sci-rmm-launcher.vbs"
$TrayFile    = Join-Path $InstallDir "sci-rmm-tray.ps1"
$TrayVbsFile = Join-Path $InstallDir "sci-rmm-tray-launcher.vbs"
$TaskName    = "SCI-RMM-Agent"
$TrayTask    = "SCI-RMM-Tray"
$PsExe       = Join-Path $PSHOME "powershell.exe"
if (-not (Test-Path $PsExe)) { $PsExe = "$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" }
$WscriptExe  = "$env:SystemRoot\\System32\\wscript.exe"
if (-not (Test-Path $WscriptExe)) { $WscriptExe = "wscript.exe" }

if (-not (Test-Path $InstallDir)) {
  New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
}

# Stop any previously running tray instance before updating files
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like '*sci-rmm-tray.ps1*' } |
  ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } catch {} }

@'
${agentBody}
'@ | Set-Content -Path $AgentFile -Encoding UTF8

# Write Windows Hidden Taskbar System Tray Monitor script cleanly without UTF-8 BOM
$TrayDecoded = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String("${trayBodyB64}"))
[System.IO.File]::WriteAllText($TrayFile, $TrayDecoded, [System.Text.Encoding]::UTF8)

# Create GUI-subsystem VBScript wrappers so zero console window ever appears
$VbsContent = 'Set shell = CreateObject("WScript.Shell")' + "\`r\`n" + ('shell.Run """{0}"" -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{1}""", 0, True' -f $PsExe, $AgentFile)
[System.IO.File]::WriteAllText($VbsFile, $VbsContent, [System.Text.Encoding]::Default)

$TrayVbsContent = 'Set shell = CreateObject("WScript.Shell")' + "\`r\`n" + ('shell.Run """{0}"" -STA -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{1}""", 0, False' -f $PsExe, $TrayFile)
[System.IO.File]::WriteAllText($TrayVbsFile, $TrayVbsContent, [System.Text.Encoding]::Default)

# Safely remove any prior scheduled tasks without failing if none exist
$prevEap = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue } catch {}
try { Unregister-ScheduledTask -TaskName $TrayTask -Confirm:$false -ErrorAction SilentlyContinue } catch {}
cmd.exe /c "schtasks /Delete /TN \`"$TaskName\`" /F >nul 2>&1" | Out-Null
cmd.exe /c "schtasks /Delete /TN \`"$TrayTask\`" /F >nul 2>&1" | Out-Null
$ErrorActionPreference = $prevEap

$Registered = $false
try {
  $Action = New-ScheduledTaskAction -Execute $WscriptExe -Argument "//B //Nologo \`"$VbsFile\`""
  $TriggerRepeat = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
  $Settings = New-ScheduledTaskSettingsSet -Hidden -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
  if ($IsAdmin) {
    $TriggerBoot = New-ScheduledTaskTrigger -AtStartup
    $Principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
    Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger @($TriggerRepeat, $TriggerBoot) -Principal $Principal -Settings $Settings -Force | Out-Null
  } else {
    Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $TriggerRepeat -Settings $Settings -Force | Out-Null
  }
  $Registered = $true
} catch {
  $Registered = $false
}

if (-not $Registered) {
  $TaskTr = "\`"$WscriptExe\`" //B //Nologo \`"$VbsFile\`""
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  if ($IsAdmin) {
    cmd.exe /c "schtasks /Create /TN \`"$TaskName\`" /TR \`"$($TaskTr -replace '"','\\"')\`" /SC MINUTE /MO 1 /RU SYSTEM /RL HIGHEST /F"
  } else {
    cmd.exe /c "schtasks /Create /TN \`"$TaskName\`" /TR \`"$($TaskTr -replace '"','\\"')\`" /SC MINUTE /MO 1 /F"
  }
  $ErrorActionPreference = $prevEap
}

# Register Hidden Taskbar Tray Icon auto-start at Windows sign-in
$TrayRunValue = '"{0}" //B //Nologo "{1}"' -f $WscriptExe, $TrayVbsFile
$RunKeyPath = if ($IsAdmin) { "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" } else { "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" }
try { Set-ItemProperty -Path $RunKeyPath -Name $TrayTask -Value $TrayRunValue -Force | Out-Null } catch {}
try {
  $TrayAction = New-ScheduledTaskAction -Execute $WscriptExe -Argument "//B //Nologo \`"$TrayVbsFile\`""
  $TrayTrigger = New-ScheduledTaskTrigger -AtLogOn
  $TraySettings = New-ScheduledTaskSettingsSet -Hidden -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
  if ($IsAdmin) {
    $TrayPrincipal = New-ScheduledTaskPrincipal -GroupId "BUILTIN\\Users" -RunLevel Limited
    Register-ScheduledTask -TaskName $TrayTask -Action $TrayAction -Trigger $TrayTrigger -Principal $TrayPrincipal -Settings $TraySettings -Force | Out-Null
  } else {
    Register-ScheduledTask -TaskName $TrayTask -Action $TrayAction -Trigger $TrayTrigger -Settings $TraySettings -Force | Out-Null
  }
} catch {}

# Execute immediate silent first check-in AND start the Hidden Taskbar Tray Icon now
Start-Process -FilePath $WscriptExe -ArgumentList @("//B", "//Nologo", "\`"$VbsFile\`"") -Wait -WindowStyle Hidden
Start-Process -FilePath $WscriptExe -ArgumentList @("//B", "//Nologo", "\`"$TrayVbsFile\`"") -WindowStyle Hidden
try { Start-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue } catch {}
Write-Host "SCI RMM Agent v1.4.0 installed silently! Check your taskbar hidden icons (^) for the 'SCI RMM' status icon."`;
  }

  private buildInstallerQueryString(
    key: string,
    opts?: {
      company?: string;
      department?: string;
      ownerRole?: string;
      assignedToName?: string;
      assignedToEmail?: string;
    },
  ): string {
    const params = new URLSearchParams();
    params.set('key', key);
    if (opts?.company) params.set('company', opts.company);
    if (opts?.department) params.set('department', opts.department);
    if (opts?.ownerRole) params.set('ownerRole', opts.ownerRole);
    if (opts?.assignedToName) params.set('assignedToName', opts.assignedToName);
    if (opts?.assignedToEmail) params.set('assignedToEmail', opts.assignedToEmail);
    return params.toString();
  }

  async buildWindowsAutoDeployScript(
    serverOrigin: string,
    opts?: {
      company?: string;
      department?: string;
      ownerRole?: string;
    },
  ): Promise<string> {
    const settings = await this.getSettings();
    const base = serverOrigin.replace(/\/+$/, '');
    const key = settings.enrollmentKey;
    const qs = this.buildInstallerQueryString(key, opts);
    const installerUrl = `${base}/api/rmm/agent/download/install-agent.ps1?${qs}`.replace(/'/g, "''");

    return `# Steradian Capital RMM - Zero-Touch Auto-Deploy on Windows Logon v1.4.0
# Deploy ONCE via Group Policy Startup/Logon Script, Intune, or a domain login script.
# Runs silently at every Windows logon and is fully idempotent:
#   - Installs the RMM agent automatically on first logon if missing
#   - Repairs the agent if the enrollment key changed or files are missing
#   - Refreshes the agent automatically when a newer version is required
$ErrorActionPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$RequiredAgentVersion = "1.4.0"
$EnrollmentKey        = "${key}"
$InstallerUrl         = "${installerUrl}"
$TaskName             = "SCI-RMM-Agent"

$Force     = ($args -contains "-Force" -or $args -contains "--force")
$CheckOnly = ($args -contains "-CheckOnly" -or $args -contains "--check")

$IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$MachineDir = "C:\\ProgramData\\SCI-RMM"
$UserDir    = Join-Path $env:LOCALAPPDATA "SCI-RMM"
$InstallDir = if ($IsAdmin) { $MachineDir } else { $UserDir }
$AgentFile  = Join-Path $InstallDir "sci-rmm-agent.ps1"
$LogFile    = Join-Path $InstallDir "auto-deploy.log"

function Write-RmmDeployLog {
  param([string]$Message)
  try {
    $dir = Split-Path -Parent $LogFile
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $line = "{0} [{1}] {2}" -f (Get-Date).ToString("yyyy-MM-dd HH:mm:ss"), $env:USERNAME, $Message
    Add-Content -Path $LogFile -Value $line -Encoding UTF8 -ErrorAction SilentlyContinue
  } catch {}
}

function Get-RmmAgentState {
  param([string]$Path)
  $state = @{ Exists = $false; Version = ""; KeyMatches = $false }
  if (-not (Test-Path $Path)) { return $state }
  try {
    $text = [System.IO.File]::ReadAllText($Path)
    $state.Exists = $true
    if ($text -match 'Agent v(\\d+\\.\\d+\\.\\d+)') { $state.Version = $Matches[1] }
    $state.KeyMatches = $text.Contains($EnrollmentKey)
  } catch {}
  return $state
}

function Test-RmmAgentTask {
  try {
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) { return $true }
  } catch {}
  try {
    & schtasks.exe /Query /TN $TaskName *> $null
    if ($LASTEXITCODE -eq 0) { return $true }
  } catch {}
  return $false
}

# 1) Machine-wide agent installed by SYSTEM/admin covers every user on the device.
$machineAgentPath = Join-Path $MachineDir "sci-rmm-agent.ps1"
$machineState     = Get-RmmAgentState -Path $machineAgentPath
$machineHealthy   = $machineState.Exists -and $machineState.KeyMatches -and ($machineState.Version -eq $RequiredAgentVersion) -and (Test-RmmAgentTask)

# 2) Current install scope (per-user for non-admin users).
$currentState   = Get-RmmAgentState -Path $AgentFile
$currentHealthy = $currentState.Exists -and $currentState.KeyMatches -and ($currentState.Version -eq $RequiredAgentVersion) -and (Test-RmmAgentTask)
$needsInstall   = (-not $currentHealthy) -and (-not $machineHealthy)

if ($CheckOnly) {
  [PSCustomObject]@{
    hostname        = $env:COMPUTERNAME
    username        = $env:USERNAME
    isAdmin         = $IsAdmin
    requiredVersion = $RequiredAgentVersion
    installDir      = $InstallDir
    agentInstalled  = $currentState.Exists
    agentVersion    = $currentState.Version
    keyMatches      = $currentState.KeyMatches
    taskRegistered  = (Test-RmmAgentTask)
    machineWide     = $machineHealthy
    needsInstall    = $needsInstall
  } | ConvertTo-Json -Compress
  exit 0
}

if (-not $Force -and -not $needsInstall) {
  exit 0
}

Write-RmmDeployLog ("Auto-deploy starting (admin=" + $IsAdmin + ", existingVersion=" + $currentState.Version + ", keyMatches=" + $currentState.KeyMatches + ")")

for ($attempt = 1; $attempt -le 3; $attempt++) {
  try {
    $web = Invoke-WebRequest -Uri $InstallerUrl -UseBasicParsing -TimeoutSec 60 -ErrorAction Stop
    $installer = [string]$web.Content
    if (-not $installer -or $installer.Length -lt 200) { throw "Installer download failed or empty" }
    Invoke-Expression $installer
    $after = Get-RmmAgentState -Path $AgentFile
    if (-not $after.Exists) { throw "Agent file was not installed at $AgentFile" }
    if (-not $after.KeyMatches) { throw "Installed agent does not contain the current enrollment key" }
    if ($after.Version -ne $RequiredAgentVersion) { throw "Installed agent version is '$($after.Version)', expected $RequiredAgentVersion" }
    if (-not (Test-RmmAgentTask)) { throw "Scheduled task $TaskName was not registered" }
    Write-RmmDeployLog ("SUCCESS: SCI RMM Agent v" + $after.Version + " installed for " + $env:USERNAME)
    exit 0
  } catch {
    Write-RmmDeployLog ("Attempt " + $attempt + " failed: " + $_.Exception.Message)
    Start-Sleep -Seconds (2 * $attempt)
  }
}

Write-RmmDeployLog "FAILED: unable to install RMM agent after 3 attempts"
exit 1`;
  }

  async buildWindowsAutoDeployCmdScript(
    serverOrigin: string,
    opts?: {
      company?: string;
      department?: string;
      ownerRole?: string;
    },
  ): Promise<string> {
    const settings = await this.getSettings();
    const base = serverOrigin.replace(/\/+$/, '');
    const qs = this.buildInstallerQueryString(settings.enrollmentKey, opts);
    const autoDeployUrl = `${base}/api/rmm/agent/download/auto-deploy.ps1?${qs}`.replace(/'/g, "''");

    return [
      '@echo off',
      'setlocal',
      'REM Steradian Capital RMM - Zero-Touch Auto-Deploy Launcher',
      'REM Attach this file as a Group Policy Startup/Logon Script or Intune script ONCE.',
      'REM It runs hidden, downloads the live auto-deploy script, and exits silently.',
      `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; $p = Join-Path $env:TEMP 'SCI-RMM-AutoDeploy.ps1'; Invoke-WebRequest -Uri '${autoDeployUrl}' -UseBasicParsing -OutFile $p; Invoke-Expression (Get-Content -Path $p -Raw -Encoding UTF8); Remove-Item $p -Force -ErrorAction SilentlyContinue } catch { }"`,
      'exit /b 0',
    ].join('\r\n');
  }

  async buildWindowsDomainGpoSetupScript(
    serverOrigin: string,
    opts?: {
      company?: string;
      department?: string;
      ownerRole?: string;
    },
  ): Promise<string> {
    const settings = await this.getSettings();
    const base = serverOrigin.replace(/\/+$/, '');
    const qs = this.buildInstallerQueryString(settings.enrollmentKey, opts);
    const autoDeployUrl = `${base}/api/rmm/agent/download/auto-deploy.ps1?${qs}`;
    const runCommand = `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; irm '${autoDeployUrl}' | iex } catch {}"`.replace(
      /'/g,
      "''",
    );

    return `# Steradian Capital RMM - One-Time Active Directory GPO Auto-Deploy Setup
# Run ONCE as Domain Admin on a domain controller or admin workstation with RSAT Group Policy tools.
# Creates/updates a GPO linked at the domain root so every domain computer automatically installs
# the RMM agent on the first Windows logon. No commands are needed on individual endpoints.
$ErrorActionPreference = "Stop"
$GpoName    = "SCI-RMM Zero-Touch Auto-Deploy"
$ValueName  = "SCI-RMM-AutoDeploy"
$RunCommand = '${runCommand}'

try {
  Import-Module GroupPolicy -ErrorAction Stop
} catch {
  Write-Error "Group Policy RSAT module (GroupPolicy) is not installed on this computer."
  exit 1
}

if (-not (Get-GPO -Name $GpoName -ErrorAction SilentlyContinue)) {
  New-GPO -Name $GpoName -Comment "Auto-installs and self-repairs the SCI RMM endpoint agent after Windows logon." | Out-Null
  Write-Host "[OK] Created GPO: $GpoName"
} else {
  Write-Host "[OK] Updating existing GPO: $GpoName"
}

Set-GPRegistryValue -Name $GpoName -Key "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" -ValueName $ValueName -Type String -Value $RunCommand | Out-Null
Write-Host "[OK] Configured silent logon auto-deploy bootstrap in the GPO."

try {
  Add-Type -AssemblyName System.DirectoryServices
  $domain = [System.DirectoryServices.ActiveDirectory.Domain]::GetCurrentDomain()
  $domainDn = ($domain.Name.Split(".") | ForEach-Object { "DC=$_" }) -join ","
  $existingLink = @(Get-GPInheritance -Target $domainDn).GpoLinks | Where-Object { $_.DisplayName -eq $GpoName } | Select-Object -First 1
  if (-not $existingLink) {
    New-GPLink -Name $GpoName -Target $domainDn -LinkEnabled Yes | Out-Null
    Write-Host "[OK] Linked GPO at domain root ($domainDn)."
  } else {
    Write-Host "[OK] GPO is already linked at domain root ($domainDn)."
  }
} catch {
  Write-Warning ("GPO saved, but automatic domain linking failed: " + $_.Exception.Message)
  Write-Warning "Open Group Policy Management Console and link '$GpoName' to your domain root."
}

Write-Host ""
Write-Host "DONE. Every domain computer will automatically install the SCI RMM agent on the next user logon."
Write-Host "It also re-checks on every logon and repairs/reinstalls the agent automatically if missing or outdated."
Write-Host "Verify on a test client by signing out/in, then open RMM Console -> Devices."`;
  }

  async buildWindowsBatInstaller(
    serverOrigin: string,
    opts?: {
      company?: string;
      department?: string;
      ownerRole?: string;
      assignedToName?: string;
      assignedToEmail?: string;
    },
  ): Promise<string> {
    const settings = await this.getSettings();
    const base = serverOrigin.replace(/\/+$/, '');
    const qs = this.buildInstallerQueryString(settings.enrollmentKey, opts);
    const ps1Url = `${base}/api/rmm/agent/download/install-agent.ps1?${qs}`;

    return [
      '@echo off',
      'title SCI IT Portal - RMM Endpoint Agent Installer',
      'echo ============================================================',
      'echo   Steradian Capital IT Portal - Endpoint Monitoring Agent',
      'echo ============================================================',
      'echo Installing background health, hardware ^& software monitor...',
      `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; irm '${ps1Url}' | iex"`,
      'if %ERRORLEVEL% NEQ 0 (',
      '  echo.',
      '  echo [!] Installation encountered an error. Try right-clicking and Run as Administrator.',
      '  pause',
      '  exit /b %ERRORLEVEL%',
      ')',
      'echo.',
      'echo [OK] SCI RMM Agent installed successfully and reporting to IT Portal.',
      'pause',
    ].join('\r\n');
  }

  async getSelfServiceInstaller(serverOrigin: string, user: any) {
    const settings = await this.getSettings();
    const base = serverOrigin.replace(/\/+$/, '');
    const company = String(user?.company || 'SCI').trim();
    const department = String(user?.departmentName || user?.department || '').trim();
    const ownerRole = String(user?.role || '').trim();
    const assignedToName = String(
      user?.displayName || `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || '',
    ).trim();
    const assignedToEmail = String(user?.email || '').trim().toLowerCase();

    const qs = this.buildInstallerQueryString(settings.enrollmentKey, {
      company,
      department,
      ownerRole,
      assignedToName,
      assignedToEmail,
    });

    const ps1Url = `${base}/api/rmm/agent/download/install-agent.ps1?${qs}`;
    const batUrl = `${base}/api/rmm/agent/download/install-agent.bat?${qs}`;
    const oneLineCmd = `powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; irm '${ps1Url}' | iex"`;

    return {
      ownerName: assignedToName,
      ownerEmail: assignedToEmail,
      ownerRole,
      company,
      department,
      ps1DownloadUrl: ps1Url,
      batDownloadUrl: batUrl,
      oneLineInstallCmd: oneLineCmd,
    };
  }

  async getAgentScripts(serverOrigin: string) {
    const settings = await this.getSettings();
    const base = serverOrigin.replace(/\/+$/, '');
    const key = settings.enrollmentKey;

    const windowsPs1 = this.buildWindowsAgentScript(base, key);
    const windowsInstallerPs1 = await this.buildWindowsInstallerScript(base);
    const oneLineInstallCmd = `powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; irm '${base}/api/rmm/agent/download/install-agent.ps1?key=${key}' | iex"`;
    const uninstallPs1 = `# Uninstall SCI RMM Agent & System Tray Monitor
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like '*sci-rmm-tray.ps1*' } |
  ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } catch {} }
Unregister-ScheduledTask -TaskName "SCI-RMM-Agent" -Confirm:$false -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName "SCI-RMM-Tray" -Confirm:$false -ErrorAction SilentlyContinue
Remove-ItemProperty -Path "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" -Name "SCI-RMM-Tray" -ErrorAction SilentlyContinue
Remove-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" -Name "SCI-RMM-Tray" -ErrorAction SilentlyContinue
Remove-Item -Path "C:\\ProgramData\\SCI-RMM" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path (Join-Path $env:LOCALAPPDATA "SCI-RMM") -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "SCI RMM Agent & Tray Icon removed."`;

    const lanScannerPs1 = `# Steradian Capital Spiceworks-Style LAN Subnet Scanner (PowerShell)
$ScanUrl  = "${base}/api/rmm/agent/network-scan"
$AgentKey = "${key}"
$Company  = "SCI"
$Subnet   = "192.168.1"   # Change to your office subnet prefix (e.g. 192.168.10)
$Range    = 1..254

$pinger = New-Object System.Net.NetworkInformation.Ping
$hosts = @()
foreach ($i in $Range) {
  $ip = "$Subnet.$i"
  try {
    $reply = $pinger.Send($ip, 350)
    if ($reply.Status -eq 'Success') {
      $dns = try { ([System.Net.Dns]::GetHostEntry($ip)).HostName } catch { $ip }
      $hosts += [PSCustomObject]@{
        ipAddress  = $ip
        hostname   = $dns
        online     = $true
        latencyMs  = [int]$reply.RoundtripTime
        deviceType = "NETWORK"
      }
    }
  } catch {}
}

if ($hosts.Count -gt 0) {
  $payload = @{ company = $Company; scannerHost = $env:COMPUTERNAME; hosts = $hosts } | ConvertTo-Json -Depth 4
  $headers = @{ "x-rmm-key" = $AgentKey }
  $bytes   = [System.Text.Encoding]::UTF8.GetBytes($payload)
  $resp    = Invoke-RestMethod -Uri $ScanUrl -Method Post -Headers $headers -ContentType "application/json; charset=utf-8" -Body $bytes -TimeoutSec 30
  Write-Host "LAN Scan pushed $($resp.data.processed) active hosts to RMM Console."
} else {
  Write-Host "No active hosts responded on $Subnet.1-254"
}`;

    const linuxBash = `#!/usr/bin/env bash
# Steradian Capital RMM Agent (Linux / macOS)
SERVER_URL="${base}/api/rmm/agent/checkin"
AGENT_KEY="${key}"
HOSTNAME=$(hostname)
IP_ADDR=$(hostname -I 2>/dev/null | awk '{print $1}')
OS_NAME=$(uname -s)
OS_VER=$(uname -r)
DISK_PCT=$(df -P / | awk 'NR==2 {gsub("%",""); print $5}')
DISK_FREE_GB=$(df -BG / | awk 'NR==2 {gsub("G",""); print $4}')
MEM_PCT=$(free 2>/dev/null | awk '/Mem:/ {printf "%.1f", $3/$2 * 100.0}')
CPU_PCT=$(top -bn1 2>/dev/null | awk '/Cpu\\(s\\)/ {print 100 - $8}')

curl -sS -X POST "$SERVER_URL" \\
  -H "Content-Type: application/json" \\
  -H "x-rmm-key: $AGENT_KEY" \\
  -d "{\\"hostname\\":\\"$HOSTNAME\\",\\"deviceType\\":\\"SERVER\\",\\"ipAddress\\":\\"$IP_ADDR\\",\\"osName\\":\\"$OS_NAME\\",\\"osVersion\\":\\"$OS_VER\\",\\"cpuPercent\\":\${CPU_PCT:-0},\\"ramUsedPercent\\":\${MEM_PCT:-0},\\"diskUsedPercent\\":\${DISK_PCT:-0},\\"diskFreeGb\\":\${DISK_FREE_GB:-0}}"`;

    return {
      enrollmentKey: key,
      checkinUrl: `${base}/api/rmm/agent/checkin`,
      networkScanUrl: `${base}/api/rmm/agent/network-scan`,
      installerDownloadUrl: `${base}/api/rmm/agent/download/install-agent.ps1?key=${key}`,
      batInstallerDownloadUrl: `${base}/api/rmm/agent/download/install-agent.bat?key=${key}`,
      autoDeployPs1DownloadUrl: `${base}/api/rmm/agent/download/auto-deploy.ps1?key=${key}`,
      autoDeployCmdDownloadUrl: `${base}/api/rmm/agent/download/auto-deploy.cmd?key=${key}`,
      domainGpoSetupDownloadUrl: `${base}/api/rmm/agent/download/setup-domain-gpo.ps1?key=${key}`,
      oneLineInstallCmd,
      windowsInstallerPs1,
      uninstallPs1,
      windowsPs1,
      lanScannerPs1,
      linuxBash,
      cleanupTemplates: Object.entries(CLEANUP_SCRIPTS).map(([scope, cfg]) => ({
        scope,
        title: cfg.title,
        description: cfg.description,
      })),
    };
  }
}
