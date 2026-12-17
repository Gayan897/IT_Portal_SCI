import * as net from 'net';
import * as crypto from 'crypto';
import {
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
  BadRequestException,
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
export type RmmMonitorType = 'AGENT' | 'HTTP' | 'TCP' | 'LAN_PING';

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

@Injectable()
export class RmmService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RmmService.name);
  private readonly DEVICES_COL = 'rmm_devices';
  private readonly ALERTS_COL = 'rmm_alerts';
  private readonly COMMANDS_COL = 'rmm_commands';
  private readonly SETTINGS_DOC = 'rmm_settings';

  private monitorInterval: NodeJS.Timeout | null = null;
  private cachedSettings: RmmSettings | null = null;

  constructor(
    private readonly firebaseService: FirebaseService,
    @Inject(forwardRef(() => TicketsService))
    private readonly ticketsService: TicketsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  onModuleInit() {
    // Evaluate offline heartbeats and cloud HTTP/TCP probes every 2 minutes
    this.monitorInterval = setInterval(() => {
      void this.runScheduledChecks().catch((err) => {
        this.logger.warn(`RMM scheduled check skipped: ${err?.message || err}`);
      });
    }, 120_000);
  }

  onModuleDestroy() {
    if (this.monitorInterval) {
      clearInterval(this.monitorInterval);
      this.monitorInterval = null;
    }
  }

  private getDefaultSettings(): RmmSettings {
    return {
      enrollmentKey:
        process.env.RMM_AGENT_KEY ||
        `sci-rmm-${crypto.randomBytes(12).toString('hex')}`,
      offlineThresholdMinutes: 5,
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
      const fallback = this.getDefaultSettings();
      this.cachedSettings = fallback;
      return fallback;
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

  private computeHeartbeatStatus(
    device: any,
    settings: RmmSettings,
  ): { status: RmmDeviceStatus; reason?: string } {
    const nowMs = Date.now();
    const lastSeenMs = device.lastSeenAt ? new Date(device.lastSeenAt).getTime() : 0;
    const thresholdMs = settings.offlineThresholdMinutes * 60_000;

    if (device.monitorType === 'AGENT') {
      if (!lastSeenMs) return { status: 'UNKNOWN' };
      if (nowMs - lastSeenMs > thresholdMs) {
        return {
          status: 'OFFLINE',
          reason: `No agent heartbeat for > ${settings.offlineThresholdMinutes} min`,
        };
      }
    }

    if (device.monitorType === 'HTTP' || device.monitorType === 'TCP' || device.monitorType === 'LAN_PING') {
      if (device.lastProbeStatus === 'DOWN') {
        return {
          status: 'CRITICAL',
          reason: device.lastProbeError || 'Connectivity probe failed',
        };
      }
      if (device.monitorType === 'LAN_PING' && lastSeenMs && nowMs - lastSeenMs > thresholdMs * 3) {
        return {
          status: 'OFFLINE',
          reason: 'LAN scanner has not reported this host recently',
        };
      }
    }

    const m = device.metrics || {};
    const cpu = Number(m.cpuPercent ?? 0);
    const ram = Number(m.ramUsedPercent ?? 0);
    const disk = Number(m.diskUsedPercent ?? 0);

    if (disk >= settings.diskAlertThreshold) {
      return { status: 'CRITICAL', reason: `Disk usage critical (${disk}%)` };
    }
    if (cpu >= settings.cpuAlertThreshold || ram >= settings.ramAlertThreshold) {
      return {
        status: 'WARNING',
        reason: `High utilization (CPU ${cpu}%, RAM ${ram}%)`,
      };
    }

    if (device.lastSeenAt || device.lastProbedAt) {
      return { status: 'ONLINE' };
    }
    return { status: device.status || 'UNKNOWN' };
  }

  async listDevices(): Promise<any[]> {
    const [snap, settings] = await Promise.all([
      this.firebaseService.collection(this.DEVICES_COL).get(),
      this.getSettings(),
    ]);

    const devices = snap.docs.map((d) => {
      const raw = { id: d.id, ...(d.data() as any) };
      const computed = this.computeHeartbeatStatus(raw, settings);
      return {
        ...raw,
        status: computed.status,
        statusReason: computed.reason || raw.statusReason || '',
      };
    });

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
    const snap = await this.firebaseService.collection(this.ALERTS_COL).get();
    const alerts = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    alerts.sort(
      (a, b) =>
        new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
    );
    return alerts.slice(0, 200);
  }

  async getOverview(userRole?: string) {
    const [devices, alerts, settings, cmdsSnap] = await Promise.all([
      this.listDevices(),
      this.listAlerts(),
      this.getSettings(),
      this.firebaseService.collection(this.COMMANDS_COL).get(),
    ]);

    const commands = cmdsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as any) }))
      .sort(
        (a, b) =>
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
      )
      .slice(0, 40);

    const openAlerts = alerts.filter((a) => a.status !== 'RESOLVED');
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
      settings: safeSettings,
    };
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

    await this.firebaseService.doc(this.DEVICES_COL, id).set(device);

    if (monitorType === 'HTTP' || monitorType === 'TCP') {
      return this.probeDevice(id);
    }

    return device;
  }

  async updateDevice(id: string, data: any) {
    const docRef = this.firebaseService.doc(this.DEVICES_COL, id);
    const snap = await docRef.get();
    if (!snap.exists) {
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

    await docRef.set(updates, { merge: true });
    const updated = await docRef.get();
    return { id: updated.id, ...(updated.data() as any) };
  }

  async deleteDevice(id: string) {
    const docRef = this.firebaseService.doc(this.DEVICES_COL, id);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new NotFoundException('Monitored device not found');
    }
    await docRef.delete();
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
    const docRef = this.firebaseService.doc(this.DEVICES_COL, id);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new NotFoundException('Monitored device not found');
    }

    const device: any = { id: snap.id, ...(snap.data() as any) };
    const settings = await this.getSettings();
    const now = new Date().toISOString();

    if (device.monitorType === 'AGENT' || device.monitorType === 'LAN_PING') {
      const computed = this.computeHeartbeatStatus(device, settings);
      await docRef.set(
        {
          status: computed.status,
          statusReason: computed.reason || '',
          lastProbedAt: now,
          updatedAt: now,
        },
        { merge: true },
      );
      if (computed.status === 'OFFLINE' || computed.status === 'CRITICAL') {
        await this.ensureAlert(device, 'OFFLINE', 'CRITICAL', computed.reason || 'Device offline');
      }
      const refreshed = await docRef.get();
      return { id: refreshed.id, ...(refreshed.data() as any) };
    }

    const target = device.probeTarget || device.ipAddress || device.hostname;
    const probeResult =
      device.monitorType === 'TCP'
        ? await this.runTcpProbe(target)
        : await this.runHttpProbe(target);

    const status: RmmDeviceStatus = probeResult.ok ? 'ONLINE' : 'CRITICAL';
    const updates = {
      status,
      statusReason: probeResult.ok ? `Healthy (${probeResult.latencyMs}ms)` : probeResult.error || 'Probe failed',
      lastProbeStatus: probeResult.ok ? 'UP' : 'DOWN',
      lastProbeError: probeResult.error || null,
      lastProbedAt: now,
      lastSeenAt: probeResult.ok ? now : device.lastSeenAt || null,
      metrics: {
        ...(device.metrics || {}),
        latencyMs: probeResult.latencyMs,
        statusCode: probeResult.statusCode ?? null,
      },
      updatedAt: now,
    };

    await docRef.set(updates, { merge: true });

    if (probeResult.ok) {
      await this.resolveDeviceAlerts(id, ['PROBE_DOWN', 'OFFLINE']);
    } else {
      await this.ensureAlert(
        { ...device, ...updates },
        'PROBE_DOWN',
        'CRITICAL',
        `${device.displayName || device.hostname} unreachable (${target}): ${probeResult.error}`,
      );
    }

    return { ...device, ...updates };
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
    const devices = await this.listDevices();
    const settings = await this.getSettings();

    for (const d of devices) {
      if (d.monitorType === 'HTTP' || d.monitorType === 'TCP') {
        await this.probeDevice(d.id).catch(() => {});
      } else if (d.monitorType === 'AGENT' && d.lastSeenAt) {
        const computed = this.computeHeartbeatStatus(d, settings);
        if (computed.status === 'OFFLINE') {
          await this.firebaseService
            .doc(this.DEVICES_COL, d.id)
            .set({ status: 'OFFLINE', statusReason: computed.reason || '' }, { merge: true })
            .catch(() => {});
          await this.ensureAlert(
            d,
            'OFFLINE',
            'CRITICAL',
            `${d.displayName || d.hostname} went offline (${computed.reason})`,
          );
        }
      }
    }
  }

  private async ensureAlert(
    device: any,
    metricKey: string,
    severity: 'CRITICAL' | 'WARNING' | 'INFO',
    message: string,
  ) {
    const existingSnap = await this.firebaseService
      .collection(this.ALERTS_COL)
      .where('deviceId', '==', device.id)
      .where('metricKey', '==', metricKey)
      .get();

    const active = existingSnap.docs.find((d) => d.data()?.status !== 'RESOLVED');
    if (active) {
      return { id: active.id, ...(active.data() as any) };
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
      assignedToName: device.assignedToName || '',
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

    // Notify IT Staff over real-time WebSocket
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

  private async resolveDeviceAlerts(deviceId: string, metricKeys: string[]) {
    const snap = await this.firebaseService
      .collection(this.ALERTS_COL)
      .where('deviceId', '==', deviceId)
      .get();

    const now = new Date().toISOString();
    await Promise.all(
      snap.docs
        .filter((d) => {
          const data = d.data() as any;
          return data.status !== 'RESOLVED' && metricKeys.includes(data.metricKey);
        })
        .map((d) =>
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
    const updated = await ref.get();
    return { id: updated.id, ...(updated.data() as any) };
  }

  async resolveAlert(id: string, user: any) {
    const ref = this.firebaseService.doc(this.ALERTS_COL, id);
    const snap = await ref.get();
    if (!snap.exists) throw new NotFoundException('Alert not found');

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
    const updated = await ref.get();
    return { id: updated.id, ...(updated.data() as any) };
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
    body: { command: string; presetName?: string },
    user: any,
  ) {
    const devSnap = await this.firebaseService.doc(this.DEVICES_COL, deviceId).get();
    if (!devSnap.exists) throw new NotFoundException('Monitored device not found');

    const commandText = String(body?.command || '').trim();
    if (!commandText) {
      throw new BadRequestException('Command script cannot be empty');
    }

    const dev: any = devSnap.data();
    const id = `rmm-cmd-${uuidv4().slice(0, 8)}`;
    const now = new Date().toISOString();
    const record = {
      id,
      deviceId,
      hostname: dev.hostname || dev.displayName,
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
    return record;
  }

  async syncDeviceToAsset(deviceId: string) {
    const devRef = this.firebaseService.doc(this.DEVICES_COL, deviceId);
    const devSnap = await devRef.get();
    if (!devSnap.exists) throw new NotFoundException('Monitored device not found');

    const dev: any = { id: devSnap.id, ...(devSnap.data() as any) };
    const assetsSnap = await this.firebaseService.collection('assets').get();
    const norm = (v?: string) => String(v || '').trim().toLowerCase();

    let matchedDoc: FirebaseFirestore.QueryDocumentSnapshot | undefined;
    if (dev.assetId) {
      matchedDoc = assetsSnap.docs.find((a) => a.id === dev.assetId);
    }
    if (!matchedDoc && dev.serialNumber) {
      const targetSerial = norm(dev.serialNumber);
      matchedDoc = assetsSnap.docs.find(
        (a) => norm(a.data()?.serialNumber) === targetSerial && targetSerial.length > 2,
      );
    }
    if (!matchedDoc && dev.hostname) {
      const targetHost = norm(dev.hostname);
      matchedDoc = assetsSnap.docs.find(
        (a) => norm(a.data()?.computerName) === targetHost && targetHost.length > 2,
      );
    }

    const now = new Date().toISOString();
    if (matchedDoc) {
      const assetData: any = matchedDoc.data();
      const updates: any = {
        computerName: dev.hostname || assetData.computerName || '',
        processor: dev.processor || assetData.processor || '',
        ram: dev.ramTotalGb ? `${dev.ramTotalGb} GB` : assetData.ram || '',
        ssd: dev.diskTotalGb ? `${dev.diskTotalGb} GB` : assetData.ssd || '',
        model: dev.model || assetData.model || '',
        serialNumber: dev.serialNumber || assetData.serialNumber || '',
        osName: dev.osName || assetData.osName || '',
        ipAddress: dev.ipAddress || assetData.ipAddress || '',
        macAddress: dev.macAddress || assetData.macAddress || '',
        rmmDeviceId: dev.id,
        rmmLastSeenAt: dev.lastSeenAt || now,
        updatedAt: now,
      };
      await matchedDoc.ref.set(updates, { merge: true });
      await devRef.set(
        {
          assetId: matchedDoc.id,
          assetTag: assetData.assetCode || assetData.assetTag || '',
          updatedAt: now,
        },
        { merge: true },
      );
      return {
        synced: true,
        action: 'UPDATED_EXISTING_ASSET',
        assetId: matchedDoc.id,
        assetTag: assetData.assetCode || assetData.assetTag || matchedDoc.id,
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
      type: dev.deviceType === 'LAPTOP' ? 'LAPTOP' : dev.deviceType === 'SERVER' ? 'SERVER' : 'DESKTOP',
      computerName: dev.hostname || '',
      model: dev.model || dev.displayName || '',
      serialNumber: dev.serialNumber || '',
      processor: dev.processor || '',
      ram: dev.ramTotalGb ? `${dev.ramTotalGb} GB` : '',
      ssd: dev.diskTotalGb ? `${dev.diskTotalGb} GB` : '',
      osName: dev.osName || '',
      ipAddress: dev.ipAddress || '',
      macAddress: dev.macAddress || '',
      company: dev.company || 'SCI',
      departmentName: dev.department || '',
      department: dev.department || '',
      assignedToName: dev.assignedToName || null,
      assignedToEmail: dev.assignedToEmail || null,
      status: dev.assignedToName ? 'IN_USE' : 'AVAILABLE',
      rmmDeviceId: dev.id,
      rmmLastSeenAt: dev.lastSeenAt || now,
      createdAt: now,
      updatedAt: now,
    };

    await this.firebaseService.doc('assets', newAssetId).set(newAsset);
    await devRef.set(
      {
        assetId: newAssetId,
        assetTag,
        updatedAt: now,
      },
      { merge: true },
    );

    return {
      synced: true,
      action: 'CREATED_NEW_ASSET',
      assetId: newAssetId,
      assetTag,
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
    const snap = await this.firebaseService.collection(this.DEVICES_COL).get();
    const norm = (v?: string) => String(v || '').trim().toLowerCase();

    const existingDoc = snap.docs.find((d) => {
      const data: any = d.data();
      if (payload?.deviceId && d.id === payload.deviceId) return true;
      if (payload?.serialNumber && data.serialNumber && norm(data.serialNumber) === norm(payload.serialNumber)) {
        return true;
      }
      if (payload?.macAddress && data.macAddress && norm(data.macAddress) === norm(payload.macAddress)) {
        return true;
      }
      return norm(data.hostname) === norm(hostname);
    });

    const id = existingDoc ? existingDoc.id : `rmm-${uuidv4().slice(0, 10)}`;
    const prev: any = existingDoc ? existingDoc.data() : {};

    const metrics = {
      cpuPercent: payload?.cpuPercent !== undefined ? Number(payload.cpuPercent) : prev.metrics?.cpuPercent ?? 0,
      ramUsedPercent:
        payload?.ramUsedPercent !== undefined ? Number(payload.ramUsedPercent) : prev.metrics?.ramUsedPercent ?? 0,
      diskUsedPercent:
        payload?.diskUsedPercent !== undefined ? Number(payload.diskUsedPercent) : prev.metrics?.diskUsedPercent ?? 0,
      uptimeSeconds:
        payload?.uptimeSeconds !== undefined ? Number(payload.uptimeSeconds) : prev.metrics?.uptimeSeconds ?? 0,
      pendingUpdates:
        payload?.pendingUpdates !== undefined ? Number(payload.pendingUpdates) : prev.metrics?.pendingUpdates ?? 0,
      latencyMs: payload?.latencyMs !== undefined ? Number(payload.latencyMs) : prev.metrics?.latencyMs ?? null,
    };

    const nextDevice: any = {
      ...prev,
      id,
      hostname,
      displayName: String(payload?.displayName || prev.displayName || hostname).trim(),
      deviceType: payload?.deviceType || prev.deviceType || 'WORKSTATION',
      monitorType: 'AGENT',
      company: String(payload?.company || prev.company || 'SCI').trim(),
      department: String(payload?.department || prev.department || '').trim(),
      assignedToName: String(payload?.assignedToName || prev.assignedToName || '').trim(),
      assignedToEmail: String(payload?.assignedToEmail || prev.assignedToEmail || '').trim().toLowerCase(),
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
      softwareInventory: Array.isArray(payload?.softwareInventory)
        ? payload.softwareInventory.slice(0, 40)
        : prev.softwareInventory || [],
      agentVersion: String(payload?.agentVersion || prev.agentVersion || '1.0.0'),
      metrics,
      lastSeenAt: now,
      updatedAt: now,
      createdAt: prev.createdAt || now,
    };

    const computed = this.computeHeartbeatStatus(nextDevice, settings);
    nextDevice.status = computed.status;
    nextDevice.statusReason = computed.reason || 'Healthy';

    await this.firebaseService.doc(this.DEVICES_COL, id).set(nextDevice, { merge: true });

    // Clear offline alerts since device just checked in
    await this.resolveDeviceAlerts(id, ['OFFLINE', 'PROBE_DOWN']);

    // Evaluate threshold alerts
    if (metrics.diskUsedPercent >= settings.diskAlertThreshold) {
      await this.ensureAlert(
        nextDevice,
        'HIGH_DISK',
        'CRITICAL',
        `Disk usage on ${nextDevice.displayName} reached ${metrics.diskUsedPercent}% (threshold ${settings.diskAlertThreshold}%)`,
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

    // Record results of any previously dispatched remote commands
    if (Array.isArray(payload?.commandResults)) {
      for (const res of payload.commandResults) {
        if (!res?.commandId) continue;
        await this.firebaseService
          .doc(this.COMMANDS_COL, String(res.commandId))
          .set(
            {
              status: Number(res.exitCode ?? 0) === 0 ? 'COMPLETED' : 'FAILED',
              stdout: String(res.stdout || '').slice(0, 10000),
              stderr: String(res.stderr || '').slice(0, 5000),
              exitCode: Number(res.exitCode ?? 0),
              completedAt: now,
            },
            { merge: true },
          )
          .catch(() => {});
      }
    }

    // Return any pending commands for this agent to run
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

    if (settings.syncToAssets && nextDevice.assetId) {
      await this.syncDeviceToAsset(id).catch(() => {});
    }

    return {
      ok: true,
      deviceId: id,
      status: nextDevice.status,
      pendingCommands: pendingCommands.map((c) => ({
        commandId: c.id,
        command: c.command,
        presetName: c.presetName,
      })),
    };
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

    const snap = await this.firebaseService.collection(this.DEVICES_COL).get();
    const existingByIpOrMac = new Map<string, { id: string; data: any }>();
    for (const doc of snap.docs) {
      const data: any = doc.data();
      if (data.ipAddress) existingByIpOrMac.set(`ip:${data.ipAddress.trim()}`, { id: doc.id, data });
      if (data.macAddress) {
        existingByIpOrMac.set(`mac:${data.macAddress.trim().toLowerCase()}`, { id: doc.id, data });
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

      await this.firebaseService.doc(this.DEVICES_COL, id).set(docData, { merge: true });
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

  async getAgentScripts(serverOrigin: string) {
    const settings = await this.getSettings();
    const base = serverOrigin.replace(/\/+$/, '');
    const key = settings.enrollmentKey;

    const windowsPs1 = `# Steradian Capital RMM Endpoint Agent (Windows PowerShell)
# Run once to push live telemetry & execute queued commands, or register as a 1-minute Scheduled Task.
$ServerUrl = "${base}/api/rmm/agent/checkin"
$AgentKey  = "${key}"
$Company   = "SCI"

$cs   = Get-CimInstance Win32_ComputerSystem
$os   = Get-CimInstance Win32_OperatingSystem
$cpu  = Get-CimInstance Win32_Processor | Select-Object -First 1
$bios = Get-CimInstance Win32_BIOS
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
$net  = Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "127.*" -and $_.PrefixOrigin -ne "WellKnown" } | Select-Object -First 1
$mac  = (Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1).MacAddress

$ramTotal = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
$ramUsed  = [math]::Round((($cs.TotalPhysicalMemory - ($os.FreePhysicalMemory * 1KB)) / $cs.TotalPhysicalMemory) * 100, 1)
$diskTotal = if ($disk) { [math]::Round($disk.Size / 1GB, 1) } else { 0 }
$diskUsed  = if ($disk -and $disk.Size -gt 0) { [math]::Round((($disk.Size - $disk.FreeSpace) / $disk.Size) * 100, 1) } else { 0 }
$uptimeSec = [int]((Get-Date) - $os.LastBootUpTime).TotalSeconds

$body = @{
  hostname       = $env:COMPUTERNAME
  deviceType     = if ($cs.PCSystemType -eq 2) { "LAPTOP" } elseif ($os.ProductType -ne 1) { "SERVER" } else { "WORKSTATION" }
  company        = $Company
  loggedInUser   = $cs.UserName
  ipAddress      = $net.IPAddress
  macAddress     = $mac
  osName         = $os.Caption
  osVersion      = $os.Version
  manufacturer   = $cs.Manufacturer
  model          = $cs.Model
  serialNumber   = $bios.SerialNumber
  processor      = $cpu.Name
  ramTotalGb     = $ramTotal
  diskTotalGb    = $diskTotal
  cpuPercent     = [math]::Round(($cpu.LoadPercentage | Measure-Object -Average).Average, 1)
  ramUsedPercent = $ramUsed
  diskUsedPercent= $diskUsed
  uptimeSeconds  = $uptimeSec
  agentVersion   = "1.0.0"
} | ConvertTo-Json -Depth 4

$headers = @{ "x-rmm-key" = $AgentKey; "Content-Type" = "application/json" }
$resp = Invoke-RestMethod -Uri $ServerUrl -Method Post -Headers $headers -Body $body

# Execute any queued remote commands from IT Portal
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
    $ackBody = @{ hostname = $env:COMPUTERNAME; commandResults = $cmdResults } | ConvertTo-Json -Depth 4
    Invoke-RestMethod -Uri $ServerUrl -Method Post -Headers $headers -Body $ackBody | Out-Null
  }
}
Write-Host "RMM Check-in OK ($($env:COMPUTERNAME)) -> Status: $($resp.data.status)"`;

    const lanScannerPs1 = `# Steradian Capital Spiceworks-Style LAN Subnet Scanner (PowerShell)
# Run on one IT workstation or server in each office subnet to discover & monitor LAN devices.
$ScanUrl  = "${base}/api/rmm/agent/network-scan"
$AgentKey = "${key}"
$Company  = "SCI"
$Subnet   = "192.168.1"   # Change to your office subnet prefix (e.g. 192.168.10)
$Range    = 1..50         # Adjust IP range (1..254)

$hosts = @()
foreach ($i in $Range) {
  $ip = "$Subnet.$i"
  $ping = Test-Connection -ComputerName $ip -Count 1 -Quiet -ErrorAction SilentlyContinue
  if ($ping) {
    $dns = try { ([System.Net.Dns]::GetHostEntry($ip)).HostName } catch { $ip }
    $hosts += @{ ipAddress = $ip; hostname = $dns; online = $true; deviceType = "NETWORK" }
  }
}

$payload = @{ company = $Company; scannerHost = $env:COMPUTERNAME; hosts = $hosts } | ConvertTo-Json -Depth 4
$headers = @{ "x-rmm-key" = $AgentKey; "Content-Type" = "application/json" }
$resp = Invoke-RestMethod -Uri $ScanUrl -Method Post -Headers $headers -Body $payload
Write-Host "LAN Scan pushed $($resp.data.processed) active hosts to RMM Console."`;

    const linuxBash = `#!/usr/bin/env bash
# Steradian Capital RMM Agent (Linux / macOS)
SERVER_URL="${base}/api/rmm/agent/checkin"
AGENT_KEY="${key}"
HOSTNAME=$(hostname)
IP_ADDR=$(hostname -I 2>/dev/null | awk '{print $1}')
OS_NAME=$(uname -s)
OS_VER=$(uname -r)
DISK_PCT=$(df -P / | awk 'NR==2 {gsub("%",""); print $5}')
MEM_PCT=$(free 2>/dev/null | awk '/Mem:/ {printf "%.1f", $3/$2 * 100.0}')
CPU_PCT=$(top -bn1 2>/dev/null | awk '/Cpu\\(s\\)/ {print 100 - $8}')

curl -sS -X POST "$SERVER_URL" \\
  -H "Content-Type: application/json" \\
  -H "x-rmm-key: $AGENT_KEY" \\
  -d "{\\"hostname\\":\\"$HOSTNAME\\",\\"deviceType\\":\\"SERVER\\",\\"ipAddress\\":\\"$IP_ADDR\\",\\"osName\\":\\"$OS_NAME\\",\\"osVersion\\":\\"$OS_VER\\",\\"cpuPercent\\":\${CPU_PCT:-0},\\"ramUsedPercent\\":\${MEM_PCT:-0},\\"diskUsedPercent\\":\${DISK_PCT:-0}}"`;

    return {
      enrollmentKey: key,
      checkinUrl: `${base}/api/rmm/agent/checkin`,
      networkScanUrl: `${base}/api/rmm/agent/network-scan`,
      windowsPs1,
      lanScannerPs1,
      linuxBash,
    };
  }
}
