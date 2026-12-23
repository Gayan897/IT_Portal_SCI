import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Cpu,
  HardDrive,
  Laptop,
  Monitor,
  Network,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Terminal,
  Ticket as TicketIcon,
  Trash2,
  Wifi,
  WifiOff,
  X,
  Copy,
  Check,
  Boxes,
  Globe,
  Clock,
  Sparkles,
  ShieldAlert,
  Download,
  UserCheck,
  Package,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { api } from '../../lib/api';
import { getSocket } from '../../lib/socket';
import { cn, formatTimeAgo } from '../../lib/utils';
import { useAuthStore } from '../../stores/auth.store';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { COMPANY_DEPARTMENT_DATA } from '../../data/company-departments';
import { AnyDeskRdcModal, normalizeDeskId } from '../../components/rmm/anydesk-rdc-modal';

type RmmTab = 'devices' | 'software' | 'alerts' | 'deploy' | 'settings';

const QUICK_REMOTE_COMMANDS = [
  {
    label: 'System Health Snapshot',
    command: 'Get-ComputerInfo | Select-Object CsName,OsName,OsVersion,CsProcessors | Format-List',
  },
  {
    label: 'Flush DNS Cache',
    command: 'ipconfig /flushdns',
  },
  {
    label: 'Restart Print Spooler',
    command: 'Restart-Service -Name Spooler -Force; Get-Service Spooler',
  },
  {
    label: 'Top Memory Processes',
    command: 'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 10 Name,Id,@{N="MB";E={[math]::Round($_.WorkingSet64/1MB,1)}}',
  },
  {
    label: 'Pending Windows Updates',
    command: '$s = New-Object -ComObject Microsoft.Update.Session; $r = $s.CreateUpdateSearcher().Search("IsInstalled=0"); $r.Updates | Select-Object Title',
  },
];

function getDeviceIcon(type?: string) {
  switch (type) {
    case 'SERVER':
      return Server;
    case 'LAPTOP':
      return Laptop;
    case 'NETWORK':
      return Network;
    case 'PRINTER':
      return Printer;
    case 'SERVICE':
      return Globe;
    default:
      return Monitor;
  }
}

function getStatusBadge(status?: string) {
  switch (status) {
    case 'ONLINE':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Online
        </span>
      );
    case 'WARNING':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
          <AlertTriangle className="w-3 h-3 text-amber-600" />
          Warning
        </span>
      );
    case 'CRITICAL':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
          <AlertCircle className="w-3 h-3 text-rose-600" />
          Critical
        </span>
      );
    case 'OFFLINE':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700 border border-slate-300">
          <WifiOff className="w-3 h-3 text-slate-500" />
          Offline
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
          <Clock className="w-3 h-3 text-slate-400" />
          Awaiting Check-in
        </span>
      );
  }
}

function MetricBar({ label, value }: { label: string; value?: number | null }) {
  if (value === undefined || value === null || Number.isNaN(Number(value))) {
    return (
      <div className="text-[10px] text-slate-400">
        {label}: <span className="font-mono">—</span>
      </div>
    );
  }
  const pct = Math.max(0, Math.min(100, Math.round(Number(value))));
  const color =
    pct >= 90 ? 'bg-rose-500' : pct >= 75 ? 'bg-amber-500' : 'bg-emerald-500';
  return (
    <div className="space-y-0.5 min-w-[78px]">
      <div className="flex items-center justify-between text-[10px]">
        <span className="text-slate-500">{label}</span>
        <span className="font-mono font-bold text-slate-800">{pct}%</span>
      </div>
      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
        <div className={cn('h-full rounded-full transition-all', color)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function RmmPage() {
  const { user } = useAuthStore();
  const { openTab } = useWorkspaceStore();
  const isManagerOrAdmin = user?.role === 'SYSTEM_ADMIN' || user?.role === 'IT_MANAGER';

  const [activeTab, setActiveTab] = useState<RmmTab>('devices');
  const [loading, setLoading] = useState(true);
  const [probingAll, setProbingAll] = useState(false);
  const [probingId, setProbingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [summary, setSummary] = useState<any>({
    totalDevices: 0,
    onlineCount: 0,
    warningCount: 0,
    criticalCount: 0,
    offlineCount: 0,
    openAlertsCount: 0,
    pendingCommandsCount: 0,
    pendingAuthorizationsCount: 0,
  });
  const [devices, setDevices] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [pendingAuthorizations, setPendingAuthorizations] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [scripts, setScripts] = useState<any>(null);
  const [copiedScriptKey, setCopiedScriptKey] = useState<string | null>(null);

  // Fleet rollout installer options (Employee & HOD)
  const [deployCompany, setDeployCompany] = useState('SCI');
  const [deployDepartment, setDeployDepartment] = useState('');
  const [deployRole, setDeployRole] = useState<'EMPLOYEE' | 'HOD' | ''>('EMPLOYEE');

  // Investigation & Authorized Cleanup state
  const [investigatingId, setInvestigatingId] = useState<string | null>(null);
  const [cleanupScope, setCleanupScope] = useState('SAFE_SYSTEM_CACHE');
  const [cleanupReason, setCleanupReason] = useState('');
  const [cleanupAlertId, setCleanupAlertId] = useState<string | null>(null);
  const [runningCleanup, setRunningCleanup] = useState(false);
  const [authorizingCmdId, setAuthorizingCmdId] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');

  // Software Inventory Tab & Modal Filters
  const [softwareSearch, setSoftwareSearch] = useState('');
  const [softwareDeviceFilter, setSoftwareDeviceFilter] = useState('ALL');
  const [softwareViewMode, setSoftwareViewMode] = useState<'by-device' | 'by-app'>('by-device');
  const [modalSoftwareSearch, setModalSoftwareSearch] = useState('');

  // Add Device / Probe Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [creatingDevice, setCreatingDevice] = useState(false);
  const [newDevice, setNewDevice] = useState({
    displayName: '',
    hostname: '',
    deviceType: 'SERVER',
    monitorType: 'HTTP',
    probeTarget: '',
    company: 'SCI',
    department: 'IT',
    ipAddress: '',
    assignedToName: '',
    notes: '',
  });

  // Device Detail & Remote Shell Modal
  const [selectedDevice, setSelectedDevice] = useState<any | null>(null);
  const [deviceCommands, setDeviceCommands] = useState<any[]>([]);
  const [loadingCommands, setLoadingCommands] = useState(false);
  const [commandInput, setCommandInput] = useState('');
  const [presetName, setPresetName] = useState('Custom Command');
  const [queuingCommand, setQueuingCommand] = useState(false);

  // RDC & Troubleshooting state
  const [runningTroubleshoot, setRunningTroubleshoot] = useState<string | null>(null);
  const [requestingRemote, setRequestingRemote] = useState<string | null>(null);
  const [downloadingRdp, setDownloadingRdp] = useState(false);
  const [screenSnapshot, setScreenSnapshot] = useState<any | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [activeTechRdc, setActiveTechRdc] = useState<{
    sessionId: string;
    remoteLabel: string;
    deviceId?: string;
  } | null>(null);
  const [joinDeskIdInput, setJoinDeskIdInput] = useState('');

  // Settings draft
  const [settingsDraft, setSettingsDraft] = useState<any>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const fetchOverview = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await api.get('/rmm/overview');
      const data = res.data || {};
      setSummary(data.summary || {});
      const list = Array.isArray(data.devices) ? data.devices : [];
      setDevices(list);
      setAlerts(Array.isArray(data.alerts) ? data.alerts : []);
      setPendingAuthorizations(
        Array.isArray(data.pendingAuthorizations) ? data.pendingAuthorizations : [],
      );
      setSelectedDevice((prev: any) =>
        prev ? list.find((item: any) => item.id === prev.id) || prev : null,
      );
      if (data.settings) {
        setSettings(data.settings);
        setSettingsDraft((prev: any) => (silent && prev ? prev : data.settings));
      }
    } catch (err: any) {
      if (!silent) {
        setBanner({
          type: 'err',
          text: err?.response?.data?.message || 'Failed to load RMM console data.',
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const fetchScripts = async () => {
    try {
      const res = await api.get('/rmm/agent-script');
      setScripts(res.data || null);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchOverview();
    fetchScripts();

    const pollTimer = setInterval(() => {
      void fetchOverview(true);
    }, 30_000);

    const s = getSocket();
    const onNotif = (payload: any) => {
      if (payload?.type === 'RMM_ALERT' || payload?.type === 'RMM_CLEANUP_APPROVAL') {
        void fetchOverview(true);
      }
    };
    s.on('notification', onNotif);
    return () => {
      clearInterval(pollTimer);
      s.off('notification', onNotif);
    };
  }, []);

  const filteredDevices = useMemo(() => {
    return devices.filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (companyFilter !== 'ALL' && d.company !== companyFilter) return false;
      if (typeFilter !== 'ALL' && d.deviceType !== typeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          (d.displayName || '').toLowerCase().includes(q) ||
          (d.hostname || '').toLowerCase().includes(q) ||
          (d.ipAddress || '').toLowerCase().includes(q) ||
          (d.serialNumber || '').toLowerCase().includes(q) ||
          (d.assignedToName || '').toLowerCase().includes(q) ||
          (d.osName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [devices, statusFilter, companyFilter, typeFilter, searchQuery]);

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedScriptKey(key);
    setTimeout(() => setCopiedScriptKey(null), 2000);
  };

  const handleCreateDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setCreatingDevice(true);
      await api.post('/rmm/devices', {
        ...newDevice,
        hostname: newDevice.hostname.trim() || newDevice.displayName.trim(),
      });
      setShowAddModal(false);
      setNewDevice({
        displayName: '',
        hostname: '',
        deviceType: 'SERVER',
        monitorType: 'HTTP',
        probeTarget: '',
        company: 'SCI',
        department: 'IT',
        ipAddress: '',
        assignedToName: '',
        notes: '',
      });
      setBanner({ type: 'ok', text: 'Monitored device / probe added and checked.' });
      await fetchOverview();
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to add device.',
      });
    } finally {
      setCreatingDevice(false);
    }
  };

  const handleProbeDevice = async (id: string) => {
    try {
      setProbingId(id);
      await api.post(`/rmm/devices/${id}/probe`);
      await fetchOverview();
      setBanner({ type: 'ok', text: 'Connectivity & health check completed.' });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Probe failed.',
      });
    } finally {
      setProbingId(null);
    }
  };

  const handleProbeAll = async () => {
    try {
      setProbingAll(true);
      await api.post('/rmm/probe-all');
      await fetchOverview();
      setBanner({ type: 'ok', text: 'Checked connectivity across all monitored devices.' });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Bulk probe failed.',
      });
    } finally {
      setProbingAll(false);
    }
  };

  const handleSyncAsset = async (deviceId: string) => {
    try {
      setSyncingId(deviceId);
      const res = await api.post(`/rmm/devices/${deviceId}/sync-asset`);
      const info = res.data;
      setBanner({
        type: 'ok',
        text:
          info?.action === 'CREATED_NEW_ASSET'
            ? `Created new IT Asset ${info.assetTag} in Inventory.`
            : `Synced hardware specs to existing IT Asset ${info?.assetTag || ''}.`,
      });
      await fetchOverview();
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to sync device to IT Assets.',
      });
    } finally {
      setSyncingId(null);
    }
  };

  const handleDeleteDevice = async (id: string) => {
    if (!confirm('Remove this device from RMM monitoring?')) return;
    try {
      await api.delete(`/rmm/devices/${id}`);
      if (selectedDevice?.id === id) setSelectedDevice(null);
      await fetchOverview();
      setBanner({ type: 'ok', text: 'Device removed from monitoring.' });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to delete device.',
      });
    }
  };

  const fetchDeviceSnapshot = async (deviceId: string) => {
    try {
      setLoadingSnapshot(true);
      const res = await api.get(`/rmm/devices/${deviceId}/screen-snapshot`);
      setScreenSnapshot(res.data?.imageDataUrl ? res.data : null);
    } catch {
      setScreenSnapshot(null);
    } finally {
      setLoadingSnapshot(false);
    }
  };

  const openDeviceModal = async (device: any, cleanupPreset?: { alertId?: string; reason?: string }) => {
    setSelectedDevice(device);
    setCommandInput('');
    setPresetName('Custom Command');
    setModalSoftwareSearch('');
    setScreenSnapshot(null);
    setCleanupAlertId(cleanupPreset?.alertId || null);
    setCleanupReason(cleanupPreset?.reason || '');
    try {
      setLoadingCommands(true);
      const res = await api.get(`/rmm/devices/${device.id}/commands`);
      setDeviceCommands(Array.isArray(res.data) ? res.data : []);
    } catch {
      setDeviceCommands([]);
    } finally {
      setLoadingCommands(false);
    }
    void fetchDeviceSnapshot(device.id);
  };

  const handleTroubleshootAction = async (deviceId: string, actionKey: string, label: string) => {
    try {
      setRunningTroubleshoot(actionKey);
      const res = await api.post(`/rmm/devices/${deviceId}/troubleshoot`, {
        action: actionKey,
      });
      if (res.data?.id) {
        setDeviceCommands((prev) => [res.data, ...prev]);
        setBanner({
          type: 'ok',
          text: `"${label}" queued for endpoint execution on next check-in (~60s).`,
        });
      } else {
        setBanner({
          type: 'ok',
          text: `Remote assistance notification sent to user for "${label}".`,
        });
      }
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || `Failed to run "${label}".`,
      });
    } finally {
      setRunningTroubleshoot(null);
    }
  };

  const handleStartLiveAnyDesk = async (device: any) => {
    try {
      setRequestingRemote('LIVE_RDC');
      const res = await api.post(`/rmm/devices/${device.id}/request-remote-session`, {
        mode: 'LIVE_RDC',
      });
      const sessionId = res.data?.sessionId;
      if (sessionId) {
        setActiveTechRdc({
          sessionId,
          remoteLabel: device.displayName || device.hostname || 'Remote PC',
          deviceId: device.id,
        });
      }
      setBanner({
        type: 'ok',
        text: res.data?.notifiedUser
          ? `Live AnyDesk request sent to ${device.assignedToName || device.displayName}! Waiting for acceptance...`
          : `Session created (ID ${sessionId}). Ask the user to join via Desk ID.`,
      });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to initiate Live RDC session.',
      });
    } finally {
      setRequestingRemote(null);
    }
  };

  const handleJoinByDeskId = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeDeskId(joinDeskIdInput);
    if (cleaned.length < 6) {
      setBanner({ type: 'err', text: 'Enter a valid 9-digit Remote Desk ID.' });
      return;
    }
    setActiveTechRdc({
      sessionId: cleaned,
      remoteLabel: `Desk ${cleaned}`,
    });
    setJoinDeskIdInput('');
  };

  const handleRequestRemoteSession = async (
    deviceId: string,
    mode: 'SCREEN_SHARE' | 'QUICK_ASSIST' | 'INSTALL_AGENT',
  ) => {
    try {
      setRequestingRemote(mode);
      const res = await api.post(`/rmm/devices/${deviceId}/request-remote-session`, {
        mode,
      });
      const label =
        mode === 'QUICK_ASSIST'
          ? 'Windows Quick Assist'
          : mode === 'INSTALL_AGENT'
          ? 'RMM Agent Setup'
          : 'Screen Snapshot / Share';
      setBanner({
        type: 'ok',
        text: res.data?.notifiedUser
          ? `Sent ${label} notification directly to the logged-in user.`
          : `Queued ${label} request on the endpoint (no linked portal account email found).`,
      });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to send remote session request.',
      });
    } finally {
      setRequestingRemote(null);
    }
  };

  const handleDownloadRdp = async (device: any) => {
    try {
      setDownloadingRdp(true);
      const res = await api.get(`/rmm/devices/${device.id}/rdp-file`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'application/x-rdp' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const safeName = String(device.hostname || device.displayName || 'remote-pc').replace(
        /[^a-zA-Z0-9._-]/g,
        '_',
      );
      link.download = `${safeName}.rdp`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      setBanner({
        type: 'ok',
        text: `Downloaded ${safeName}.rdp — double-click it on Windows to connect via Remote Desktop (RDC).`,
      });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to generate .rdp file.',
      });
    } finally {
      setDownloadingRdp(false);
    }
  };

  const refreshSelectedCommands = async (deviceId: string) => {
    try {
      const res = await api.get(`/rmm/devices/${deviceId}/commands`);
      setDeviceCommands(Array.isArray(res.data) ? res.data : []);
    } catch {
      // ignore
    }
  };

  const handleInvestigateDevice = async (device: any, openModalFirst = false) => {
    if (!device?.id) return;
    try {
      setInvestigatingId(device.id);
      if (openModalFirst) {
        await openDeviceModal(device);
      }
      const res = await api.post(`/rmm/devices/${device.id}/investigate`);
      if (selectedDevice?.id === device.id || openModalFirst) {
        setDeviceCommands((prev) => [res.data, ...prev]);
      }
      setBanner({
        type: 'ok',
        text: `Remote Disk & Process Investigation queued for ${device.displayName || device.hostname}. Results will populate on next check-in (~60s).`,
      });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to queue remote investigation.',
      });
    } finally {
      setInvestigatingId(null);
    }
  };

  const handleAuthorizedCleanup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDevice) return;
    if (!cleanupReason.trim()) {
      setBanner({
        type: 'err',
        text: 'Please provide an authorization reason before running or requesting cleanup.',
      });
      return;
    }
    try {
      setRunningCleanup(true);
      const res = await api.post(`/rmm/devices/${selectedDevice.id}/authorized-cleanup`, {
        scope: cleanupScope,
        reason: cleanupReason.trim(),
        alertId: cleanupAlertId || undefined,
      });
      setDeviceCommands((prev) => [res.data, ...prev]);
      setCleanupReason('');
      setCleanupAlertId(null);
      await fetchOverview();
      setBanner({
        type: 'ok',
        text:
          res.data?.status === 'PENDING_AUTHORIZATION'
            ? `Cleanup authorization requested for ${selectedDevice.displayName}. IT Manager / System Admin notified.`
            : `Authorized cleanup queued for ${selectedDevice.displayName}. It will run silently on next check-in (~60s).`,
      });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to submit authorized cleanup.',
      });
    } finally {
      setRunningCleanup(false);
    }
  };

  const handleAuthorizeCommand = async (cmdId: string) => {
    try {
      setAuthorizingCmdId(cmdId);
      await api.post(`/rmm/commands/${cmdId}/authorize`);
      await fetchOverview();
      if (selectedDevice?.id) {
        await refreshSelectedCommands(selectedDevice.id);
      }
      setBanner({
        type: 'ok',
        text: 'Cleanup authorized and queued for endpoint execution on next check-in.',
      });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to authorize cleanup.',
      });
    } finally {
      setAuthorizingCmdId(null);
    }
  };

  const handleRejectCommand = async (cmdId: string) => {
    const reason = prompt('Optional rejection reason:') || '';
    try {
      setAuthorizingCmdId(cmdId);
      await api.post(`/rmm/commands/${cmdId}/reject`, { reason });
      await fetchOverview();
      if (selectedDevice?.id) {
        await refreshSelectedCommands(selectedDevice.id);
      }
      setBanner({ type: 'ok', text: 'Cleanup request declined.' });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to decline cleanup.',
      });
    } finally {
      setAuthorizingCmdId(null);
    }
  };

  const handleQueueCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDevice || !commandInput.trim()) return;
    try {
      setQueuingCommand(true);
      const res = await api.post(`/rmm/devices/${selectedDevice.id}/commands`, {
        command: commandInput.trim(),
        presetName,
      });
      setDeviceCommands((prev) => [res.data, ...prev]);
      setCommandInput('');
      setPresetName('Custom Command');
      setBanner({
        type: 'ok',
        text: `Command queued for ${selectedDevice.displayName}. It will execute on next agent check-in.`,
      });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to queue remote command.',
      });
    } finally {
      setQueuingCommand(false);
    }
  };

  const handleAlertAction = async (
    alertId: string,
    action: 'acknowledge' | 'resolve' | 'create-ticket',
  ) => {
    try {
      const res =
        action === 'create-ticket'
          ? await api.post(`/rmm/alerts/${alertId}/create-ticket`)
          : await api.patch(`/rmm/alerts/${alertId}/${action}`);

      await fetchOverview();
      if (action === 'create-ticket') {
        const ticketNum = res.data?.ticket?.ticketNumber || res.data?.ticketNumber;
        setBanner({
          type: 'ok',
          text: ticketNum
            ? `Help Desk Ticket ${ticketNum} created & linked to this RMM alert.`
            : 'Ticket linked to RMM alert.',
        });
      }
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Alert action failed.',
      });
    }
  };

  const handleClearDeviceErrors = async (deviceId: string) => {
    try {
      await api.post(`/rmm/devices/${deviceId}/clear-errors`);
      await fetchOverview(true);
      setBanner({
        type: 'ok',
        text: 'Cleared active device defect/error flags and resolved error alerts.',
      });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to clear device errors.',
      });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft) return;
    try {
      setSavingSettings(true);
      const res = await api.patch('/rmm/settings', settingsDraft);
      setSettings(res.data);
      setSettingsDraft(res.data);
      setBanner({ type: 'ok', text: 'RMM thresholds & alert settings updated.' });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to save settings.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRegenerateKey = async () => {
    if (!confirm('Regenerating the enrollment key will require updating existing agents. Continue?')) {
      return;
    }
    try {
      const res = await api.post('/rmm/settings/regenerate-key');
      setSettings(res.data);
      setSettingsDraft(res.data);
      await fetchScripts();
      setBanner({ type: 'ok', text: 'New RMM enrollment key generated.' });
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.message || 'Failed to regenerate key.',
      });
    }
  };

  const buildFleetInstallerUrls = () => {
    const baseUrl = scripts?.installerDownloadUrl || '';
    const batBaseUrl = scripts?.batInstallerDownloadUrl || '';
    if (!baseUrl) return { downloadUrl: '', batDownloadUrl: '', oneLineCmd: '' };
    const params = new URLSearchParams();
    if (deployCompany) params.set('company', deployCompany);
    if (deployDepartment.trim()) params.set('department', deployDepartment.trim());
    if (deployRole) params.set('ownerRole', deployRole);
    const qs = params.toString();
    const joinChar = baseUrl.includes('?') ? '&' : '?';
    const downloadUrl = qs ? `${baseUrl}${joinChar}${qs}` : baseUrl;
    const batDownloadUrl = batBaseUrl
      ? qs
        ? `${batBaseUrl}${batBaseUrl.includes('?') ? '&' : '?'}${qs}`
        : batBaseUrl
      : '';
    const oneLineCmd = `powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; irm '${downloadUrl}' | iex"`;
    return { downloadUrl, batDownloadUrl, oneLineCmd };
  };

  const {
    downloadUrl: fleetDownloadUrl,
    batDownloadUrl: fleetBatDownloadUrl,
    oneLineCmd: fleetOneLineCmd,
  } = buildFleetInstallerUrls();

  const softwareAnalytics = useMemo(() => {
    const q = softwareSearch.trim().toLowerCase();
    const agentDevices = devices.filter(
      (d) => (Array.isArray(d.softwareInventory) && d.softwareInventory.length > 0) || d.monitorType === 'AGENT',
    );
    const appMap = new Map<
      string,
      {
        name: string;
        publisher: string;
        versions: Set<string>;
        devices: Array<{ id: string; name: string; user: string; company: string; version: string }>;
      }
    >();
    let totalInstallations = 0;

    const perDeviceRows = agentDevices
      .filter((d) => softwareDeviceFilter === 'ALL' || d.id === softwareDeviceFilter)
      .map((d) => {
        const list = Array.isArray(d.softwareInventory) ? d.softwareInventory : [];
        totalInstallations += list.length;

        list.forEach((sw: any) => {
          const swName = String(sw?.name || '').trim();
          if (!swName) return;
          const key = swName.toLowerCase();
          if (!appMap.has(key)) {
            appMap.set(key, {
              name: swName,
              publisher: String(sw.publisher || '').trim(),
              versions: new Set<string>(),
              devices: [],
            });
          }
          const entry = appMap.get(key)!;
          if (!entry.publisher && sw.publisher) entry.publisher = String(sw.publisher).trim();
          if (sw.version) entry.versions.add(String(sw.version).trim());
          entry.devices.push({
            id: d.id,
            name: d.displayName || d.hostname,
            user: d.assignedToName || d.loggedInUser || d.department || '—',
            company: d.company || 'SCI',
            version: String(sw.version || '').trim(),
          });
        });

        const filteredList = q
          ? list.filter((sw: any) => {
              const hay = `${sw.name || ''} ${sw.publisher || ''} ${sw.version || ''} ${d.displayName || ''} ${d.hostname || ''} ${d.assignedToName || ''}`.toLowerCase();
              return hay.includes(q);
            })
          : list;

        return { device: d, software: filteredList, totalCount: list.length };
      })
      .filter((row) => !q || row.software.length > 0);

    const catalogRows = Array.from(appMap.values())
      .map((item) => ({
        ...item,
        versionsList: Array.from(item.versions),
      }))
      .filter((item) => {
        if (!q) return true;
        const hay = `${item.name} ${item.publisher} ${item.versionsList.join(' ')} ${item.devices.map((x) => `${x.name} ${x.user}`).join(' ')}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => b.devices.length - a.devices.length || a.name.localeCompare(b.name));

    return {
      agentDevices,
      devicesWithSoftwareCount: devices.filter(
        (d) => Array.isArray(d.softwareInventory) && d.softwareInventory.length > 0,
      ).length,
      totalInstallations,
      uniqueAppsCount: appMap.size,
      perDeviceRows,
      catalogRows,
    };
  }, [devices, softwareSearch, softwareDeviceFilter]);

  const handleExportSoftwareCsv = (targetDevices?: any[]) => {
    const source = targetDevices || devices;
    const esc = (v: any) => `"${String(v || '').replace(/"/g, '""')}"`;
    const headers = [
      'Device',
      'Hostname',
      'User / Owner',
      'Role',
      'Company',
      'Department',
      'OS',
      'Serial Number',
      'Software Name',
      'Version',
      'Publisher',
      'Install Date',
    ];
    const rows: string[] = [];
    source.forEach((d) => {
      const list = Array.isArray(d.softwareInventory) ? d.softwareInventory : [];
      list.forEach((sw: any) => {
        rows.push(
          [
            esc(d.displayName || d.hostname),
            esc(d.hostname),
            esc(d.assignedToName || d.loggedInUser || ''),
            esc(d.ownerRole || ''),
            esc(d.company || 'SCI'),
            esc(d.department || ''),
            esc(d.osName || ''),
            esc(d.serialNumber || ''),
            esc(sw.name),
            esc(sw.version),
            esc(sw.publisher),
            esc(sw.installDate),
          ].join(','),
        );
      });
    });
    const csv = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csv));
    link.setAttribute(
      'download',
      `SCI_RMM_Software_Inventory_${new Date().toISOString().split('T')[0]}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const selectedCompanyDepts = useMemo(() => {
    const match = COMPANY_DEPARTMENT_DATA.find((c) => c.name === deployCompany);
    return match?.departments || [];
  }, [deployCompany]);

  return (
    <div className="space-y-5 font-['Inter',sans-serif]">
      {/* 1. Spiceworks-Style RMM Header */}
      <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-orange-950/90 border border-slate-800 rounded-2xl p-4 sm:p-6 text-white shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F26522]/20 text-orange-300 border border-[#F26522]/40 text-[10px] font-bold uppercase tracking-wider">
                <Activity className="w-3.5 h-3.5 text-[#F26522]" />
                Spiceworks-Style RMM &amp; Network Monitor
              </span>
              <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Live Telemetry &amp; Auto-Ticketing
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Remote Monitoring, Connectivity &amp; Endpoint Management
            </h1>
            <p className="text-xs text-slate-300 mt-1 max-w-2xl">
              Monitor servers, workstations, network switches/firewalls, and web services. Collect live CPU/RAM/Disk telemetry, queue remote PowerShell commands, sync specs to IT Inventory, and convert alerts into Help Desk tickets.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <form onSubmit={handleJoinByDeskId} className="flex items-center gap-1.5">
              <input
                type="text"
                value={joinDeskIdInput}
                onChange={(e) => setJoinDeskIdInput(e.target.value)}
                placeholder="Join Desk ID..."
                className="w-32 sm:w-36 bg-slate-900/90 border border-rose-500/40 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white placeholder:text-slate-400"
              />
              <Button
                type="submit"
                size="sm"
                className="bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs"
              >
                <Monitor className="w-3.5 h-3.5 mr-1" /> Connect
              </Button>
            </form>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleProbeAll}
              isLoading={probingAll}
              className="bg-slate-900/80 border-slate-700 text-slate-200 hover:bg-slate-800 text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Probe All
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setActiveTab('deploy')}
              className="bg-slate-900/80 border-orange-500/40 text-orange-200 hover:bg-orange-950/60 text-xs"
            >
              <Terminal className="w-3.5 h-3.5 mr-1.5" /> Agent &amp; LAN Scanner
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setShowAddModal(true)}
              className="bg-[#F26522] hover:bg-[#d95314] text-white font-semibold text-xs shadow-sm"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Device / Probe
            </Button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 mt-4 pt-4 border-t border-white/10 text-xs">
          <div className="bg-slate-950/50 rounded-xl p-3 border border-white/10">
            <span className="text-[10px] text-slate-400 uppercase font-bold block">Total Monitored</span>
            <span className="text-xl font-bold text-white">{summary.totalDevices || 0}</span>
          </div>
          <div className="bg-slate-950/50 rounded-xl p-3 border border-emerald-500/20">
            <span className="text-[10px] text-emerald-300 uppercase font-bold block">Online</span>
            <span className="text-xl font-bold text-emerald-300">{summary.onlineCount || 0}</span>
          </div>
          <div className="bg-slate-950/50 rounded-xl p-3 border border-amber-500/20">
            <span className="text-[10px] text-amber-300 uppercase font-bold block">Warnings</span>
            <span className="text-xl font-bold text-amber-300">{summary.warningCount || 0}</span>
          </div>
          <div className="bg-slate-950/50 rounded-xl p-3 border border-rose-500/20">
            <span className="text-[10px] text-rose-300 uppercase font-bold block">Critical</span>
            <span className="text-xl font-bold text-rose-300">{summary.criticalCount || 0}</span>
          </div>
          <div className="bg-slate-950/50 rounded-xl p-3 border border-slate-500/30">
            <span className="text-[10px] text-slate-300 uppercase font-bold block">Offline</span>
            <span className="text-xl font-bold text-slate-200">{summary.offlineCount || 0}</span>
          </div>
          <div className="bg-slate-950/50 rounded-xl p-3 border border-orange-500/25">
            <span className="text-[10px] text-orange-300 uppercase font-bold block">Open Alerts</span>
            <span className="text-xl font-bold text-orange-300">{summary.openAlertsCount || 0}</span>
          </div>
          <div className="bg-slate-950/50 rounded-xl p-3 border border-purple-500/30 col-span-2 sm:col-span-1">
            <span className="text-[10px] text-purple-300 uppercase font-bold block">Cleanup Approvals</span>
            <span className="text-xl font-bold text-purple-300">{summary.pendingAuthorizationsCount || 0}</span>
          </div>
        </div>
      </div>

      {/* Pending Cleanup Authorizations Banner */}
      {pendingAuthorizations.length > 0 && (
        <Card className="border-amber-300 bg-amber-50/70 shadow-sm">
          <CardHeader className="py-3 border-b border-amber-200/80 flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-amber-950 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-700" />
              <span>
                Pending Cleanup Authorizations ({pendingAuthorizations.length})
              </span>
            </CardTitle>
            <span className="text-[10px] font-semibold text-amber-800">
              {isManagerOrAdmin
                ? 'Manager / System Admin Approval Required'
                : 'Waiting for IT Manager / System Admin Approval'}
            </span>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-amber-200/70">
            {pendingAuthorizations.map((cmd) => (
              <div
                key={cmd.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900">
                      {cmd.displayName || cmd.hostname}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-200/70 text-amber-950 text-[10px] font-bold">
                      {cmd.presetName}
                    </span>
                    <span className="text-[10px] text-slate-600">
                      Requested by <strong>{cmd.requestedByName}</strong> •{' '}
                      {formatTimeAgo(cmd.createdAt)}
                    </span>
                  </div>
                  <p className="text-slate-700">
                    <strong>Reason:</strong> {cmd.authorizationReason}
                  </p>
                </div>

                {isManagerOrAdmin ? (
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <Button
                      size="sm"
                      isLoading={authorizingCmdId === cmd.id}
                      onClick={() => handleAuthorizeCommand(cmd.id)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 mr-1" /> Authorize &amp; Execute
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      isLoading={authorizingCmdId === cmd.id}
                      onClick={() => handleRejectCommand(cmd.id)}
                      className="border-rose-300 text-rose-700 hover:bg-rose-50 text-xs"
                    >
                      Decline
                    </Button>
                  </div>
                ) : (
                  <span className="px-2.5 py-1 rounded-full bg-white border border-amber-300 text-amber-900 text-[10px] font-semibold shrink-0">
                    Awaiting Manager Authorization
                  </span>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Feedback Banner */}
      {banner && (
        <div
          className={cn(
            'p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2',
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900',
          )}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="p-0.5 hover:opacity-75">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-slate-200 pb-2 text-xs">
        {[
          { id: 'devices', label: `Monitored Devices (${devices.length})`, icon: Monitor },
          { id: 'software', label: `Installed Software (${softwareAnalytics.uniqueAppsCount})`, icon: Package },
          { id: 'alerts', label: `Alerts & Tickets (${summary.openAlertsCount || 0})`, icon: AlertTriangle },
          { id: 'deploy', label: 'Agent & LAN Scanner Setup', icon: Terminal },
          ...(isManagerOrAdmin ? [{ id: 'settings', label: 'Thresholds & Key', icon: Settings }] : []),
        ].map((tab) => {
          const TabIcon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as RmmTab)}
              className={cn(
                'px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors',
                active
                  ? 'bg-[#F26522] text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50',
              )}
            >
              <TabIcon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: DEVICES & CONNECTIVITY */}
      {activeTab === 'devices' && (
        <Card className="shadow-sm border-slate-200">
          <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/70">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search host, IP, user, serial, OS..."
                  className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">Status: All</option>
                <option value="ONLINE">Online</option>
                <option value="WARNING">Warning</option>
                <option value="CRITICAL">Critical</option>
                <option value="OFFLINE">Offline</option>
                <option value="UNKNOWN">Awaiting Check-in</option>
              </select>
              <select
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">Company: All</option>
                {COMPANY_DEPARTMENT_DATA.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">Type: All Devices</option>
                <option value="SERVER">Servers</option>
                <option value="WORKSTATION">Workstations</option>
                <option value="LAPTOP">Laptops</option>
                <option value="NETWORK">Network / Firewall / Switch</option>
                <option value="PRINTER">Printers</option>
                <option value="SERVICE">Cloud / HTTP / TCP Probes</option>
              </select>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {loading && devices.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-400">Loading RMM devices...</div>
            ) : filteredDevices.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Wifi className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-700">No Monitored Devices Yet</p>
                <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                  Add a web/TCP connectivity monitor (firewall, portal, VPN) or deploy the lightweight PowerShell RMM agent / LAN Scanner on your company PCs and servers.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                  <Button size="sm" onClick={() => setShowAddModal(true)} className="bg-[#F26522] text-white text-xs">
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add HTTP/TCP Probe or Device
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setActiveTab('deploy')} className="text-xs">
                    <Terminal className="w-3.5 h-3.5 mr-1" /> Get Agent Script
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {/* Mobile Card List (< md) */}
                <div className="md:hidden divide-y divide-slate-100">
                  {filteredDevices.map((d) => {
                    const DevIcon = getDeviceIcon(d.deviceType);
                    return (
                      <div key={d.id} className="p-3.5 space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                              <DevIcon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="font-bold text-slate-900 truncate">{d.displayName || d.hostname}</p>
                                {d.monitorType === 'WEB_SESSION' && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold">
                                    Auto-Login
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 font-mono truncate">
                                {d.ipAddress || d.probeTarget || d.hostname}
                              </p>
                            </div>
                          </div>
                          {getStatusBadge(d.status)}
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <MetricBar label="CPU" value={d.metrics?.cpuPercent} />
                          <MetricBar label="RAM" value={d.metrics?.ramUsedPercent} />
                          <MetricBar label="Disk" value={d.metrics?.diskUsedPercent} />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                          <span className="flex items-center gap-1.5 flex-wrap">
                            <strong>{d.company}</strong>
                            {d.ownerRole && (
                              <span
                                className={cn(
                                  'px-1.5 py-0.5 rounded font-bold text-[9px]',
                                  d.ownerRole === 'HOD'
                                    ? 'bg-purple-100 text-purple-800'
                                    : 'bg-blue-100 text-blue-800',
                                )}
                              >
                                {d.ownerRole}
                              </span>
                            )}
                            {d.assignedToName ? `• ${d.assignedToName}` : d.department ? `• ${d.department}` : ''}
                            {typeof d.metrics?.diskFreeGb === 'number'
                              ? ` • ${d.metrics.diskFreeGb} GB free`
                              : ''}
                            {(d.ramTotalGb || d.diskTotalGb) ? (
                              <span className="text-slate-600">
                                {' '}• {d.ramTotalGb ? `${d.ramTotalGb}GB RAM` : ''}{d.ramTotalGb && d.diskTotalGb ? ' / ' : ''}{d.diskTotalGb ? `${d.diskTotalGb}GB Disk` : ''}
                              </span>
                            ) : null}
                            {(d.softwareCount > 0 || (Array.isArray(d.softwareInventory) && d.softwareInventory.length > 0)) && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200">
                                {d.softwareCount || d.softwareInventory.length} Apps
                              </span>
                            )}
                            {((d.activeCriticalErrorCount || 0) + (d.activeWarningErrorCount || 0)) > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold border border-rose-200">
                                {(d.activeCriticalErrorCount || 0) + (d.activeWarningErrorCount || 0)} Errors
                              </span>
                            )}
                          </span>
                          <span>
                            {d.lastSeenAt ? `Seen ${formatTimeAgo(d.lastSeenAt)}` : 'Never checked in'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleProbeDevice(d.id)}
                            isLoading={probingId === d.id}
                            className="text-[11px] h-7 px-2"
                          >
                            <RefreshCw className="w-3 h-3 mr-1" /> Probe
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleInvestigateDevice(d, true)}
                            isLoading={investigatingId === d.id}
                            className="text-[11px] h-7 px-2 border-blue-200 text-blue-700"
                          >
                            <Search className="w-3 h-3 mr-1" /> Investigate
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openDeviceModal(d)}
                            className="text-[11px] h-7 px-2"
                          >
                            <Sparkles className="w-3 h-3 mr-1 text-[#F26522]" /> Cleanup / Details
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table (>= md) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                      <tr>
                        <th className="py-2.5 px-4">Device / Endpoint</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3">Company &amp; User</th>
                        <th className="py-2.5 px-3">OS / Hardware</th>
                        <th className="py-2.5 px-3">Telemetry (CPU / RAM / Disk)</th>
                        <th className="py-2.5 px-3">Last Seen</th>
                        <th className="py-2.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredDevices.map((d) => {
                        const DevIcon = getDeviceIcon(d.deviceType);
                        return (
                          <tr
                            key={d.id}
                            onClick={() => openDeviceModal(d)}
                            className="hover:bg-orange-50/30 cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                                  <DevIcon className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className="font-bold text-slate-900 truncate max-w-[180px]">
                                      {d.displayName || d.hostname}
                                    </p>
                                    {d.monitorType === 'WEB_SESSION' && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold">
                                        Auto-Login
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[10px] font-mono text-slate-500 truncate max-w-[210px]">
                                    {d.ipAddress || d.probeTarget || d.hostname}
                                    {d.metrics?.latencyMs ? ` • ${d.metrics.latencyMs}ms` : ''}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="space-y-0.5">
                                {getStatusBadge(d.status)}
                                {d.statusReason && (
                                  <p className="text-[10px] text-slate-500 truncate max-w-[160px]" title={d.statusReason}>
                                    {d.statusReason}
                                  </p>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="font-semibold text-slate-800">{d.company || 'SCI'}</p>
                                {d.ownerRole && (
                                  <span
                                    className={cn(
                                      'px-1.5 py-0.5 rounded font-bold text-[9px]',
                                      d.ownerRole === 'HOD'
                                        ? 'bg-purple-100 text-purple-800'
                                        : 'bg-blue-100 text-blue-800',
                                    )}
                                  >
                                    {d.ownerRole}
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-500 truncate max-w-[160px]">
                                {d.assignedToName || d.loggedInUser || '—'}
                                {d.department ? ` • ${d.department}` : ''}
                              </p>
                            </td>
                            <td className="py-3 px-3">
                              <p className="text-slate-800 truncate max-w-[190px]">{d.osName || d.monitorType}</p>
                              <p className="text-[10px] text-slate-500 truncate max-w-[190px]">
                                {[d.manufacturer, d.model].filter(Boolean).join(' ') || d.serialNumber || '—'}
                              </p>
                              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                {(d.ramTotalGb || d.diskTotalGb) && (
                                  <span className="text-[10px] font-mono text-slate-500">
                                    {d.ramTotalGb ? `${d.ramTotalGb}GB RAM` : ''}
                                    {d.ramTotalGb && d.diskTotalGb ? ' • ' : ''}
                                    {d.diskTotalGb ? `${d.diskTotalGb}GB SSD/HDD` : ''}
                                  </span>
                                )}
                                {(d.softwareCount > 0 || (Array.isArray(d.softwareInventory) && d.softwareInventory.length > 0)) && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-bold">
                                    {d.softwareCount || d.softwareInventory.length} Apps
                                  </span>
                                )}
                                {((d.activeCriticalErrorCount || 0) + (d.activeWarningErrorCount || 0)) > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 text-[9px] font-bold">
                                    {(d.activeCriticalErrorCount || 0) + (d.activeWarningErrorCount || 0)} Defects/Errors
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="grid grid-cols-3 gap-2 min-w-[240px]">
                                <MetricBar label="CPU" value={d.metrics?.cpuPercent} />
                                <MetricBar label="RAM" value={d.metrics?.ramUsedPercent} />
                                <MetricBar label="Disk" value={d.metrics?.diskUsedPercent} />
                              </div>
                              {typeof d.metrics?.diskFreeGb === 'number' && (
                                <p className="text-[10px] text-slate-500 mt-1">
                                  Free space: <strong>{d.metrics.diskFreeGb} GB</strong>
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-3 text-[11px] text-slate-500 whitespace-nowrap">
                              {d.lastSeenAt ? formatTimeAgo(d.lastSeenAt) : 'Never'}
                            </td>
                            <td
                              className="py-3 px-4 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={probingId === d.id}
                                  onClick={() => handleProbeDevice(d.id)}
                                  title="Probe Connectivity Now"
                                  className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:text-blue-700 hover:bg-blue-50"
                                >
                                  <RefreshCw className={cn('w-3.5 h-3.5', probingId === d.id && 'animate-spin')} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openDeviceModal(d)}
                                  title="Remote Commands & Telemetry"
                                  className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:text-[#d95314] hover:bg-orange-50"
                                >
                                  <Terminal className="w-3.5 h-3.5" />
                                </button>
                                {isManagerOrAdmin && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={syncingId === d.id}
                                      onClick={() => handleSyncAsset(d.id)}
                                      title="Sync to IT Assets Inventory"
                                      className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50"
                                    >
                                      <Boxes className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteDevice(d.id)}
                                      title="Remove Device"
                                      className="p-1.5 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 2: INSTALLED SOFTWARE INVENTORY ACROSS EVERY DEVICE */}
      {activeTab === 'software' && (
        <div className="space-y-4">
          {/* Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <Card className="border-slate-200 shadow-xs">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 block">
                    Unique Applications
                  </span>
                  <span className="text-2xl font-bold text-slate-900">
                    {softwareAnalytics.uniqueAppsCount}
                  </span>
                </div>
                <Package className="w-7 h-7 text-indigo-500/70" />
              </CardContent>
            </Card>
            <Card className="border-slate-200 shadow-xs">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block">
                    Total Software Installs
                  </span>
                  <span className="text-2xl font-bold text-slate-900">
                    {softwareAnalytics.totalInstallations}
                  </span>
                </div>
                <Boxes className="w-7 h-7 text-emerald-500/70" />
              </CardContent>
            </Card>
            <Card className="border-slate-200 shadow-xs">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#F26522] block">
                    Endpoints Reporting Apps
                  </span>
                  <span className="text-2xl font-bold text-slate-900">
                    {softwareAnalytics.devicesWithSoftwareCount} / {softwareAnalytics.agentDevices.length}
                  </span>
                </div>
                <Monitor className="w-7 h-7 text-orange-500/70" />
              </CardContent>
            </Card>
          </div>

          <Card className="shadow-sm border-slate-200">
            <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/70 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <Package className="w-4 h-4 text-indigo-600" />
                  <span>Installed Software Directory (Every Endpoint Device)</span>
                </CardTitle>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-lg text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSoftwareViewMode('by-device')}
                      className={cn(
                        'px-2.5 py-1 rounded-md font-semibold transition-colors',
                        softwareViewMode === 'by-device'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900',
                      )}
                    >
                      Per Device ({softwareAnalytics.perDeviceRows.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSoftwareViewMode('by-app')}
                      className={cn(
                        'px-2.5 py-1 rounded-md font-semibold transition-colors',
                        softwareViewMode === 'by-app'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900',
                      )}
                    >
                      Grouped By Software ({softwareAnalytics.catalogRows.length})
                    </button>
                  </div>

                  {softwareAnalytics.totalInstallations > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleExportSoftwareCsv()}
                      className="text-xs"
                    >
                      <Download className="w-3.5 h-3.5 mr-1.5 text-emerald-600" /> Export CSV
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={softwareSearch}
                    onChange={(e) => setSoftwareSearch(e.target.value)}
                    placeholder="Filter by software name, publisher, version, host, or employee..."
                    className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <select
                  value={softwareDeviceFilter}
                  onChange={(e) => setSoftwareDeviceFilter(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                >
                  <option value="ALL">All Monitored Agent Devices ({softwareAnalytics.agentDevices.length})</option>
                  {softwareAnalytics.agentDevices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.displayName || d.hostname} {d.assignedToName ? `— ${d.assignedToName}` : ''} (
                      {Array.isArray(d.softwareInventory) ? d.softwareInventory.length : 0} apps)
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>

            <CardContent className="p-0 divide-y divide-slate-100 text-xs">
              {softwareAnalytics.totalInstallations === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <Package className="w-9 h-9 text-slate-300 mx-auto" />
                  <p className="text-xs font-bold text-slate-700">
                    No Software Inventory Received Yet
                  </p>
                  <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                    Deploy or update the Windows RMM Agent (v1.2.0) on Employee &amp; HOD computers. Once checked in, every computer&apos;s hardware details and installed software list will appear here automatically.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setActiveTab('deploy')}
                    className="text-xs mt-1"
                  >
                    Go to Agent Installer
                  </Button>
                </div>
              ) : softwareViewMode === 'by-device' ? (
                softwareAnalytics.perDeviceRows.length === 0 ? (
                  <div className="p-8 text-center text-slate-500">
                    No devices or applications matched your search filter.
                  </div>
                ) : (
                  softwareAnalytics.perDeviceRows.map(({ device, software, totalCount }) => (
                    <div key={device.id} className="p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-900">
                              {device.displayName || device.hostname}
                            </span>
                            {getStatusBadge(device.status)}
                            {device.ownerRole && (
                              <span
                                className={cn(
                                  'px-1.5 py-0.5 rounded text-[9px] font-bold',
                                  device.ownerRole === 'HOD'
                                    ? 'bg-purple-100 text-purple-800'
                                    : 'bg-blue-100 text-blue-800',
                                )}
                              >
                                {device.ownerRole}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                              {totalCount} Installed Software
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            <strong>User:</strong> {device.assignedToName || device.loggedInUser || 'Unassigned'} •{' '}
                            <strong>{device.company || 'SCI'}</strong>
                            {device.department ? ` • ${device.department}` : ''}
                          </p>
                          <p className="text-[10px] font-mono text-slate-500">
                            {[device.manufacturer, device.model].filter(Boolean).join(' ') || 'Hardware'} •{' '}
                            {device.processor || 'CPU'} •{' '}
                            {device.ramTotalGb ? `${device.ramTotalGb} GB RAM` : '—'} •{' '}
                            {device.diskTotalGb ? `${device.diskTotalGb} GB Disk` : '—'} •{' '}
                            SN: {device.serialNumber || '—'} • OS: {device.osName || '—'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openDeviceModal(device)}
                            className="text-xs"
                          >
                            Full Device View
                          </Button>
                        </div>
                      </div>

                      {software.length === 0 ? (
                        <p className="text-[11px] text-slate-400 italic px-1">
                          Waiting for v1.2.0 agent check-in to collect software list from this device.
                        </p>
                      ) : (
                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                          <table className="w-full min-w-[600px] text-left text-[11px]">
                            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                              <tr>
                                <th className="py-2 px-3">Application Name</th>
                                <th className="py-2 px-3">Version</th>
                                <th className="py-2 px-3">Publisher</th>
                                <th className="py-2 px-3">Install Date</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {software.map((sw: any, idx: number) => (
                                <tr key={`${device.id}-${sw.name}-${idx}`} className="hover:bg-slate-50/70">
                                  <td className="py-1.5 px-3 font-semibold text-slate-900">{sw.name}</td>
                                  <td className="py-1.5 px-3 font-mono text-slate-600">{sw.version || '—'}</td>
                                  <td className="py-1.5 px-3 text-slate-600">{sw.publisher || '—'}</td>
                                  <td className="py-1.5 px-3 font-mono text-slate-400">{sw.installDate || '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))
                )
              ) : softwareAnalytics.catalogRows.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  No applications matched your search filter.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4">Software Name</th>
                        <th className="py-2.5 px-3">Publisher</th>
                        <th className="py-2.5 px-3">Versions Found</th>
                        <th className="py-2.5 px-3">Installs</th>
                        <th className="py-2.5 px-4">Installed On Devices</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {softwareAnalytics.catalogRows.map((app) => (
                        <tr key={app.name} className="hover:bg-slate-50/70 align-top">
                          <td className="py-2.5 px-4 font-bold text-slate-900">{app.name}</td>
                          <td className="py-2.5 px-3 text-slate-600">{app.publisher || '—'}</td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                            {app.versionsList.length > 0 ? app.versionsList.join(', ') : '—'}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                              {app.devices.length} device{app.devices.length === 1 ? '' : 's'}
                            </span>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex flex-wrap gap-1.5">
                              {app.devices.map((dx) => (
                                <button
                                  key={`${app.name}-${dx.id}`}
                                  type="button"
                                  onClick={() => {
                                    const found = devices.find((x) => x.id === dx.id);
                                    if (found) openDeviceModal(found);
                                  }}
                                  className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-orange-50 hover:text-[#d95314] border border-slate-200 text-[10px] text-slate-700"
                                >
                                  <strong>{dx.name}</strong> ({dx.user})
                                  {dx.version ? ` v${dx.version}` : ''}
                                </button>
                              ))}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: ALERTS & AUTO-TICKETING */}
      {activeTab === 'alerts' && (
        <Card className="shadow-sm border-slate-200">
          <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/70">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>RMM Threshold Alerts &amp; Help Desk Escalation ({alerts.length})</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-slate-100">
            {alerts.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto" />
                <p className="text-xs font-bold text-slate-700">All Systems Normal</p>
                <p className="text-[11px] text-slate-500">No threshold breaches or connectivity alerts detected.</p>
              </div>
            ) : (
              alerts.map((a) => (
                <div
                  key={a.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs hover:bg-slate-50/70"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                          a.severity === 'CRITICAL'
                            ? 'bg-rose-100 text-rose-800 border-rose-200'
                            : 'bg-amber-100 text-amber-900 border-amber-200',
                        )}
                      >
                        {a.severity}
                      </span>
                      <span className="font-bold text-slate-900">{a.displayName || a.hostname}</span>
                      <span className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                        {a.metricKey}
                      </span>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-semibold',
                          a.status === 'RESOLVED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : a.status === 'ACKNOWLEDGED'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-orange-50 text-[#d95314]',
                        )}
                      >
                        {a.status}
                      </span>
                    </div>
                    <p className="text-slate-700">{a.message}</p>
                    <p className="text-[10px] text-slate-400">
                      {a.company} • Detected {formatTimeAgo(a.createdAt)}
                      {a.linkedTicketNumber ? ` • Linked Ticket: ${a.linkedTicketNumber}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    {a.status !== 'RESOLVED' && (() => {
                      const targetDev = devices.find((dev) => dev.id === a.deviceId);
                      if (!targetDev) return null;
                      return (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleInvestigateDevice(targetDev, true)}
                            isLoading={investigatingId === targetDev.id}
                            className="text-xs border-blue-200 text-blue-700 hover:bg-blue-50"
                          >
                            <Search className="w-3.5 h-3.5 mr-1" /> Investigate
                          </Button>
                          {a.metricKey === 'HIGH_DISK' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                openDeviceModal(targetDev, {
                                  alertId: a.id,
                                  reason: `Authorized disk remediation for ${a.displayName || a.hostname} (${a.message})`,
                                })
                              }
                              className="text-xs border-orange-300 text-[#d95314] hover:bg-orange-50"
                            >
                              <Sparkles className="w-3.5 h-3.5 mr-1" /> Authorized Cleanup
                            </Button>
                          )}
                        </>
                      );
                    })()}

                    {a.linkedTicketId ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          openTab({
                            id: `ticket-${a.linkedTicketId}`,
                            type: 'ticket-detail',
                            label: `#${a.linkedTicketNumber}`,
                            entityId: a.linkedTicketId,
                            ticketNumber: a.linkedTicketNumber,
                          })
                        }
                        className="text-xs border-blue-200 text-blue-700 hover:bg-blue-50"
                      >
                        <TicketIcon className="w-3.5 h-3.5 mr-1" /> Open {a.linkedTicketNumber}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => handleAlertAction(a.id, 'create-ticket')}
                        className="bg-[#F26522] hover:bg-[#d95314] text-white text-xs font-semibold"
                      >
                        <TicketIcon className="w-3.5 h-3.5 mr-1" /> Create Ticket
                      </Button>
                    )}

                    {a.status === 'OPEN' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleAlertAction(a.id, 'acknowledge')}
                        className="text-xs"
                      >
                        Acknowledge
                      </Button>
                    )}

                    {a.status !== 'RESOLVED' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleAlertAction(a.id, 'resolve')}
                        className="text-xs border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                      >
                        Resolve
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: AGENT & SPICEWORKS LAN SCANNER DEPLOYMENT */}
      {activeTab === 'deploy' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Card 0: One-Click Silent Fleet Installer for Employee & HOD Laptops/PCs */}
          <Card className="lg:col-span-2 shadow-sm border-orange-200 bg-gradient-to-br from-orange-50/70 via-white to-slate-50">
            <CardHeader className="py-3.5 border-b border-orange-200/70 bg-orange-50/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#F26522]" />
                  <span>Employee &amp; HOD Persistent Agent Rollout (100+ Laptops / PCs)</span>
                </CardTitle>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Installs a background Scheduled Task (`SCI-RMM-Agent`) at <code>C:\ProgramData\SCI-RMM</code> running every 60 seconds, auto-matching IT Assets, Employee/HOD users, and per-drive disk space.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {fleetBatDownloadUrl && (
                  <a
                    href={fleetBatDownloadUrl}
                    download="Install-SCI-RMM-Agent.bat"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F26522] hover:bg-[#d95314] text-white text-xs font-semibold shadow-xs"
                  >
                    <Download className="w-3.5 h-3.5" /> Download .bat (1-Click)
                  </a>
                )}
                {fleetDownloadUrl && (
                  <a
                    href={fleetDownloadUrl}
                    download="Install-SCI-RMM-Agent.ps1"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-xs"
                  >
                    <Download className="w-3.5 h-3.5" /> Download .ps1
                  </a>
                )}
                {scripts?.uninstallPs1 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleCopy('uninstall', scripts.uninstallPs1)}
                    className="text-xs"
                  >
                    {copiedScriptKey === 'uninstall' ? (
                      <><Check className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Copied Uninstall</>
                    ) : (
                      <><Copy className="w-3.5 h-3.5 mr-1" /> Copy Uninstall Script</>
                    )}
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Default Company Tag
                  </label>
                  <select
                    value={deployCompany}
                    onChange={(e) => {
                      setDeployCompany(e.target.value);
                      setDeployDepartment('');
                    }}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
                  >
                    {COMPANY_DEPARTMENT_DATA.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Default Department (Optional)
                  </label>
                  <select
                    value={deployDepartment}
                    onChange={(e) => setDeployDepartment(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
                  >
                    <option value="">Auto / None</option>
                    {selectedCompanyDepts.map((dept) => (
                      <option key={dept.name} value={dept.name}>
                        {dept.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Endpoint Owner Role
                  </label>
                  <select
                    value={deployRole}
                    onChange={(e) => setDeployRole(e.target.value as any)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
                  >
                    <option value="EMPLOYEE">EMPLOYEE Laptop / PC</option>
                    <option value="HOD">HOD Laptop / PC</option>
                    <option value="">Auto-detect from Staff Directory</option>
                  </select>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950 text-slate-100 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-orange-300">
                    1-Line Silent PowerShell / GPO / Intune Deploy Command (Run as Administrator)
                  </span>
                  {fleetOneLineCmd && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleCopy('oneline', fleetOneLineCmd)}
                      className="h-7 px-2.5 text-[11px] bg-slate-900 border-slate-700 text-white hover:bg-slate-800"
                    >
                      {copiedScriptKey === 'oneline' ? (
                        <><Check className="w-3 h-3 mr-1 text-emerald-400" /> Copied Command</>
                      ) : (
                        <><Copy className="w-3 h-3 mr-1" /> Copy 1-Line Command</>
                      )}
                    </Button>
                  )}
                </div>
                <pre className="text-[11px] font-mono text-emerald-300 overflow-x-auto whitespace-pre-wrap break-all">
                  {fleetOneLineCmd || 'Loading silent rollout command...'}
                </pre>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm border-slate-200">
            <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Monitor className="w-4 h-4 text-blue-600" />
                <span>1. Windows Endpoint Agent (PowerShell)</span>
              </CardTitle>
              {scripts?.windowsPs1 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleCopy('win', scripts.windowsPs1)}
                  className="text-xs"
                >
                  {copiedScriptKey === 'win' ? (
                    <><Check className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Copied</>
                  ) : (
                    <><Copy className="w-3.5 h-3.5 mr-1" /> Copy Script</>
                  )}
                </Button>
              )}
            </CardHeader>
            <CardContent className="p-4 space-y-2 text-xs">
              <p className="text-slate-600 leading-relaxed">
                Run on any company Windows PC or Server (or schedule via Windows Task Scheduler every 1 minute) to push CPU, RAM, Disk, Serial Number, OS, logged-in user, and execute queued remote commands.
              </p>
              <pre className="bg-slate-950 text-emerald-300 p-3 rounded-xl text-[10px] font-mono overflow-x-auto max-h-72">
                {scripts?.windowsPs1 || 'Loading agent script...'}
              </pre>
            </CardContent>
          </Card>

          <Card className="shadow-sm border-slate-200">
            <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Network className="w-4 h-4 text-[#F26522]" />
                <span>2. Spiceworks-Style LAN Subnet Scanner</span>
              </CardTitle>
              {scripts?.lanScannerPs1 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleCopy('lan', scripts.lanScannerPs1)}
                  className="text-xs"
                >
                  {copiedScriptKey === 'lan' ? (
                    <><Check className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Copied</>
                  ) : (
                    <><Copy className="w-3.5 h-3.5 mr-1" /> Copy Scanner</>
                  )}
                </Button>
              )}
            </CardHeader>
            <CardContent className="p-4 space-y-2 text-xs">
              <p className="text-slate-600 leading-relaxed">
                Run on one IT workstation inside your office LAN to scan your local subnet (`192.168.x.x`) for switches, printers, servers, and workstations and push live reachability to this cloud console.
              </p>
              <pre className="bg-slate-950 text-amber-300 p-3 rounded-xl text-[10px] font-mono overflow-x-auto max-h-72">
                {scripts?.lanScannerPs1 || 'Loading LAN scanner script...'}
              </pre>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 shadow-sm border-slate-200">
            <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Server className="w-4 h-4 text-purple-600" />
                <span>3. Linux / macOS Server Agent (Bash)</span>
              </CardTitle>
              {scripts?.linuxBash && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleCopy('linux', scripts.linuxBash)}
                  className="text-xs"
                >
                  {copiedScriptKey === 'linux' ? (
                    <><Check className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Copied</>
                  ) : (
                    <><Copy className="w-3.5 h-3.5 mr-1" /> Copy Bash</>
                  )}
                </Button>
              )}
            </CardHeader>
            <CardContent className="p-4 text-xs">
              <pre className="bg-slate-950 text-sky-300 p-3 rounded-xl text-[10px] font-mono overflow-x-auto">
                {scripts?.linuxBash || 'Loading Linux agent script...'}
              </pre>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: THRESHOLDS & KEY */}
      {activeTab === 'settings' && isManagerOrAdmin && settingsDraft && (
        <Card className="max-w-2xl shadow-sm border-slate-200">
          <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/70">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>RMM Thresholds, Auto-Ticketing &amp; Enrollment Key</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-5 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="block text-[11px] font-bold text-slate-700">
                Agent Enrollment Key (`x-rmm-key`)
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                <code className="flex-1 min-w-[200px] bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs text-slate-900 break-all">
                  {settings?.enrollmentKey}
                </code>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleCopy('key', settings?.enrollmentKey || '')}
                >
                  {copiedScriptKey === 'key' ? 'Copied' : 'Copy Key'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleRegenerateKey}
                  className="text-rose-700 border-rose-200 hover:bg-rose-50"
                >
                  Regenerate
                </Button>
              </div>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Offline Threshold (Minutes)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={settingsDraft.offlineThresholdMinutes}
                    onChange={(e) =>
                      setSettingsDraft((s: any) => ({
                        ...s,
                        offlineThresholdMinutes: Number(e.target.value),
                      }))
                    }
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Agent heartbeats every 1 min. Default 3 min triggers Offline alert &amp; Admin notification.
                  </p>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    CPU Alert Threshold (%)
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    value={settingsDraft.cpuAlertThreshold}
                    onChange={(e) =>
                      setSettingsDraft((s: any) => ({
                        ...s,
                        cpuAlertThreshold: Number(e.target.value),
                      }))
                    }
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    RAM Alert Threshold (%)
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    value={settingsDraft.ramAlertThreshold}
                    onChange={(e) =>
                      setSettingsDraft((s: any) => ({
                        ...s,
                        ramAlertThreshold: Number(e.target.value),
                      }))
                    }
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Disk Critical Threshold (%)
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    value={settingsDraft.diskAlertThreshold}
                    onChange={(e) =>
                      setSettingsDraft((s: any) => ({
                        ...s,
                        diskAlertThreshold: Number(e.target.value),
                      }))
                    }
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settingsDraft.autoCreateTickets)}
                    onChange={(e) =>
                      setSettingsDraft((s: any) => ({
                        ...s,
                        autoCreateTickets: e.target.checked,
                      }))
                    }
                    className="rounded text-[#F26522]"
                  />
                  <span className="font-medium text-slate-800">
                    Automatically create a Help Desk Ticket on Critical RMM alerts
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settingsDraft.syncToAssets)}
                    onChange={(e) =>
                      setSettingsDraft((s: any) => ({
                        ...s,
                        syncToAssets: e.target.checked,
                      }))
                    }
                    className="rounded text-[#F26522]"
                  />
                  <span className="font-medium text-slate-800">
                    Auto-sync telemetry to linked IT Assets Inventory records
                  </span>
                </label>
              </div>

              <Button
                type="submit"
                isLoading={savingSettings}
                className="bg-[#F26522] hover:bg-[#d95314] text-white font-semibold"
              >
                Save RMM Settings
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* MODAL: ADD DEVICE / HTTP-TCP PROBE */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Add Monitored Device or Probe</h3>
                <p className="text-[11px] text-slate-500">
                  Register an HTTP/HTTPS service, TCP port (firewall/VPN/RDP), or pre-register an endpoint.
                </p>
              </div>
              <button type="button" onClick={() => setShowAddModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateDevice} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Display Name *</label>
                  <input
                    type="text"
                    required
                    value={newDevice.displayName}
                    onChange={(e) => setNewDevice((s) => ({ ...s, displayName: e.target.value }))}
                    placeholder="e.g. Colombo HQ Firewall / ERP Web"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hostname</label>
                  <input
                    type="text"
                    value={newDevice.hostname}
                    onChange={(e) => setNewDevice((s) => ({ ...s, hostname: e.target.value }))}
                    placeholder="e.g. SCI-FW-01"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Monitor Mode</label>
                  <select
                    value={newDevice.monitorType}
                    onChange={(e) => setNewDevice((s) => ({ ...s, monitorType: e.target.value }))}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
                  >
                    <option value="HTTP">HTTP / HTTPS URL Probe</option>
                    <option value="TCP">TCP Port Probe (host:port)</option>
                    <option value="AGENT">Endpoint Agent (Heartbeats)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Device Type</label>
                  <select
                    value={newDevice.deviceType}
                    onChange={(e) => setNewDevice((s) => ({ ...s, deviceType: e.target.value }))}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
                  >
                    <option value="SERVICE">Web / Cloud Service</option>
                    <option value="NETWORK">Network / Firewall / Switch</option>
                    <option value="SERVER">Server</option>
                    <option value="WORKSTATION">Workstation</option>
                    <option value="LAPTOP">Laptop</option>
                    <option value="PRINTER">Printer</option>
                  </select>
                </div>
              </div>

              {(newDevice.monitorType === 'HTTP' || newDevice.monitorType === 'TCP') && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {newDevice.monitorType === 'HTTP' ? 'Probe URL *' : 'Target Host:Port *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={newDevice.probeTarget}
                    onChange={(e) => setNewDevice((s) => ({ ...s, probeTarget: e.target.value }))}
                    placeholder={
                      newDevice.monitorType === 'HTTP'
                        ? 'https://example.com/health'
                        : '203.x.x.x:443'
                    }
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Company</label>
                  <select
                    value={newDevice.company}
                    onChange={(e) => setNewDevice((s) => ({ ...s, company: e.target.value }))}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
                  >
                    {COMPANY_DEPARTMENT_DATA.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Assigned User / Owner</label>
                  <input
                    type="text"
                    value={newDevice.assignedToName}
                    onChange={(e) => setNewDevice((s) => ({ ...s, assignedToName: e.target.value }))}
                    placeholder="Optional staff name"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowAddModal(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  isLoading={creatingDevice}
                  className="bg-[#F26522] hover:bg-[#d95314] text-white font-semibold"
                >
                  Save &amp; Run Probe
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: DEVICE TELEMETRY & REMOTE COMMAND QUEUE */}
      {selectedDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {selectedDevice.displayName || selectedDevice.hostname}
                  </h3>
                  {getStatusBadge(selectedDevice.status)}
                </div>
                <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                  {selectedDevice.hostname} • {selectedDevice.ipAddress || selectedDevice.probeTarget || 'No IP'}
                  {selectedDevice.assetTag ? ` • Asset ${selectedDevice.assetTag}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedDevice(null)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Hardware / OS Snapshot */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div><span className="text-[10px] text-slate-400 block">Manufacturer / Model</span><strong>{[selectedDevice.manufacturer, selectedDevice.model].filter(Boolean).join(' ') || '—'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">OS &amp; Version</span><strong>{selectedDevice.osName || '—'} {selectedDevice.osVersion ? `(${selectedDevice.osVersion})` : ''}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">Serial Number</span><strong className="font-mono">{selectedDevice.serialNumber || '—'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">Processor</span><strong className="truncate block" title={selectedDevice.processor || ''}>{selectedDevice.processor || '—'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">RAM / Disk</span><strong>{selectedDevice.ramTotalGb ? `${selectedDevice.ramTotalGb} GB` : '—'} / {selectedDevice.diskTotalGb ? `${selectedDevice.diskTotalGb} GB` : '—'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">IP / MAC Address</span><strong className="font-mono text-[11px]">{selectedDevice.ipAddress || '—'}{selectedDevice.macAddress ? ` • ${selectedDevice.macAddress}` : ''}</strong></div>
                <div className="col-span-2 sm:col-span-3 pt-1 border-t border-slate-200/70 flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <span className="text-[10px] text-slate-400">Assigned Owner / Logged User: </span>
                    <strong>{selectedDevice.assignedToName || selectedDevice.loggedInUser || '—'}</strong>
                    {selectedDevice.ownerRole && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[9px] font-bold">
                        {selectedDevice.ownerRole}
                      </span>
                    )}
                    {selectedDevice.department && (
                      <span className="text-[10px] text-slate-500 ml-1.5">
                        ({selectedDevice.company || 'SCI'} • {selectedDevice.department})
                      </span>
                    )}
                  </div>
                  {selectedDevice.agentVersion && (
                    <span className="text-[10px] font-mono text-slate-500">
                      Agent v{selectedDevice.agentVersion}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 p-3 rounded-xl border border-slate-200 bg-white">
                <MetricBar label="CPU Usage" value={selectedDevice.metrics?.cpuPercent} />
                <MetricBar label="RAM Usage" value={selectedDevice.metrics?.ramUsedPercent} />
                <MetricBar label="Disk Usage" value={selectedDevice.metrics?.diskUsedPercent} />
              </div>

              {/* Hardware Defects & Windows System / User Errors */}
              {Array.isArray(selectedDevice.recentErrors) &&
                selectedDevice.recentErrors.length > 0 && (
                  <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/50 space-y-2">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="font-bold text-rose-900 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                        Detected Defects &amp; Device Errors ({selectedDevice.recentErrors.length})
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleClearDeviceErrors(selectedDevice.id)}
                        className="h-7 px-2.5 text-[11px] bg-white border-rose-200 text-rose-700 hover:bg-rose-100"
                      >
                        <CheckCircle2 className="w-3 h-3 mr-1" /> Mark Fixed / Clear Flags
                      </Button>
                    </div>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {selectedDevice.recentErrors.map((err: any, idx: number) => (
                        <div
                          key={err.id || idx}
                          className="p-2.5 rounded-lg bg-white border border-rose-200/80 text-[11px] space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={cn(
                                  'px-1.5 py-0.5 rounded text-[9px] font-bold',
                                  err.severity === 'CRITICAL'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-900',
                                )}
                              >
                                {err.severity || 'WARNING'}
                              </span>
                              <span className="font-bold text-slate-900">{err.code}</span>
                              <span className="text-[10px] text-slate-500">{err.source}</span>
                            </div>
                            <span className="text-[10px] text-slate-400">
                              {err.occurredAt ? formatTimeAgo(err.occurredAt) : ''}
                            </span>
                          </div>
                          <p className="text-slate-700">{err.message}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Per-Drive Disk Space Breakdown */}
              {Array.isArray(selectedDevice.drives) && selectedDevice.drives.length > 0 && (
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <HardDrive className="w-4 h-4 text-[#F26522]" />
                      Per-Drive Storage Telemetry
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Low disk threshold: {settings?.diskAlertThreshold || 85}% used
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {selectedDevice.drives.map((dr: any) => {
                      const pct = Math.max(0, Math.min(100, Math.round(Number(dr.usedPercent || 0))));
                      const barColor =
                        pct >= 90 ? 'bg-rose-500' : pct >= 75 ? 'bg-amber-500' : 'bg-emerald-500';
                      return (
                        <div key={dr.drive} className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1">
                          <div className="flex items-center justify-between font-semibold text-[11px]">
                            <span>
                              {dr.drive} {dr.label ? `(${dr.label})` : ''}
                            </span>
                            <span className="font-mono text-slate-700">
                              {dr.freeGb} GB free / {dr.totalGb} GB ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                            <div className={cn('h-full rounded-full', barColor)} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Installed Software Inventory on this Device */}
              <div className="p-3.5 rounded-xl border border-indigo-200/80 bg-indigo-50/30 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-indigo-600" />
                    Installed Software (
                    {Array.isArray(selectedDevice.softwareInventory)
                      ? selectedDevice.softwareInventory.length
                      : 0}
                    )
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={modalSoftwareSearch}
                        onChange={(e) => setModalSoftwareSearch(e.target.value)}
                        placeholder="Search installed apps..."
                        className="bg-white border border-slate-200 rounded-lg pl-7 pr-2.5 py-1 text-[11px] w-48"
                      />
                    </div>
                    {Array.isArray(selectedDevice.softwareInventory) &&
                      selectedDevice.softwareInventory.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleExportSoftwareCsv([selectedDevice])}
                          className="h-7 px-2 text-[11px]"
                        >
                          <Download className="w-3 h-3 mr-1" /> CSV
                        </Button>
                      )}
                  </div>
                </div>

                {!Array.isArray(selectedDevice.softwareInventory) ||
                selectedDevice.softwareInventory.length === 0 ? (
                  <p className="text-[11px] text-slate-500 italic">
                    No software inventory collected yet. Ensure the endpoint is running Agent v1.2.0+.
                  </p>
                ) : (
                  <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl bg-white">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                        <tr>
                          <th className="py-1.5 px-3">Application</th>
                          <th className="py-1.5 px-3">Version</th>
                          <th className="py-1.5 px-3">Publisher</th>
                          <th className="py-1.5 px-3">Install Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedDevice.softwareInventory
                          .filter((sw: any) => {
                            if (!modalSoftwareSearch.trim()) return true;
                            const q = modalSoftwareSearch.toLowerCase();
                            return `${sw.name || ''} ${sw.version || ''} ${sw.publisher || ''}`
                              .toLowerCase()
                              .includes(q);
                          })
                          .map((sw: any, idx: number) => (
                            <tr key={`${sw.name}-${idx}`} className="hover:bg-slate-50/70">
                              <td className="py-1.5 px-3 font-semibold text-slate-900">{sw.name}</td>
                              <td className="py-1.5 px-3 font-mono text-slate-600">{sw.version || '—'}</td>
                              <td className="py-1.5 px-3 text-slate-600">{sw.publisher || '—'}</td>
                              <td className="py-1.5 px-3 font-mono text-slate-400">{sw.installDate || '—'}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Remote Desktop Control (RDC) & Live Troubleshooting */}
              <div className="p-3.5 rounded-xl border border-sky-200 bg-sky-50/40 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Monitor className="w-4 h-4 text-sky-600" />
                        Remote Desktop (RDC) &amp; Troubleshooting
                      </span>
                      {selectedDevice.rdpInfo && (
                        <span
                          className={cn(
                            'px-1.5 py-0.5 rounded text-[9px] font-bold border',
                            selectedDevice.rdpInfo.rdpEnabled
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : 'bg-slate-200 text-slate-700 border-slate-300',
                          )}
                        >
                          {selectedDevice.rdpInfo.rdpEnabled
                            ? `RDP Enabled (Port ${selectedDevice.rdpInfo.rdpPort || 3389})`
                            : 'RDP Disabled'}
                        </span>
                      )}
                      {selectedDevice.monitorType === 'AGENT' && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                          Tray Icon: v{selectedDevice.agentVersion || '1.4.0'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Connect via Windows RDC (`.rdp`), trigger Windows Quick Assist, request a live browser screen snapshot, or run remote diagnostics.
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      isLoading={requestingRemote === 'LIVE_RDC'}
                      onClick={() => handleStartLiveAnyDesk(selectedDevice)}
                      className="h-7 px-2.5 text-[11px] bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-xs"
                    >
                      <Monitor className="w-3 h-3 mr-1" /> Connect Live (AnyDesk)
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      isLoading={downloadingRdp}
                      onClick={() => handleDownloadRdp(selectedDevice)}
                      className="h-7 px-2.5 text-[11px] bg-sky-600 hover:bg-sky-700 text-white font-semibold"
                    >
                      <Download className="w-3 h-3 mr-1" /> .rdp
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      isLoading={requestingRemote === 'QUICK_ASSIST'}
                      onClick={() => handleRequestRemoteSession(selectedDevice.id, 'QUICK_ASSIST')}
                      className="h-7 px-2.5 text-[11px] bg-white border-sky-300 text-sky-800 hover:bg-sky-50"
                    >
                      Quick Assist
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      isLoading={requestingRemote === 'SCREEN_SHARE'}
                      onClick={() => handleRequestRemoteSession(selectedDevice.id, 'SCREEN_SHARE')}
                      className="h-7 px-2.5 text-[11px] bg-white border-indigo-300 text-indigo-800 hover:bg-indigo-50"
                    >
                      Request Screen Share
                    </Button>
                  </div>
                </div>

                {/* 1-Click Remote Troubleshooting Presets (Native Windows Agent) */}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: 'ENABLE_RDP', label: 'Enable RDP & Port 3389' },
                    { key: 'NETWORK_DIAGNOSTICS', label: 'Network & DNS Diag' },
                    { key: 'SERVICE_AND_EVENT_CHECK', label: 'Stopped Services & Errors' },
                    { key: 'FLUSH_DNS_AND_RENEW', label: 'Flush DNS & Renew' },
                    { key: 'LAUNCH_QUICK_ASSIST', label: 'Open Quick Assist on PC' },
                  ].map((act) => (
                    <Button
                      key={act.key}
                      type="button"
                      size="sm"
                      variant="outline"
                      isLoading={runningTroubleshoot === act.key}
                      onClick={() =>
                        handleTroubleshootAction(selectedDevice.id, act.key, act.label)
                      }
                      className="h-7 px-2.5 text-[10px] font-semibold bg-white border-slate-200 hover:border-sky-400 hover:text-sky-800"
                    >
                      {act.label}
                    </Button>
                  ))}
                </div>

                {/* Latest User-Shared Browser Screen Snapshot */}
                {(loadingSnapshot || screenSnapshot?.imageDataUrl) && (
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-600">
                      <span className="font-bold text-slate-800">
                        Latest Troubleshooting Screen Snapshot
                        {screenSnapshot?.capturedAt
                          ? ` • ${formatTimeAgo(screenSnapshot.capturedAt)}`
                          : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => fetchDeviceSnapshot(selectedDevice.id)}
                        className="text-sky-700 hover:underline font-semibold"
                      >
                        Refresh Snapshot
                      </button>
                    </div>
                    {loadingSnapshot ? (
                      <p className="text-[11px] text-slate-400">Loading snapshot...</p>
                    ) : (
                      <a
                        href={screenSnapshot.imageDataUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block overflow-hidden rounded-lg border border-slate-200"
                      >
                        <img
                          src={screenSnapshot.imageDataUrl}
                          alt="Remote user troubleshooting screen snapshot"
                          className="w-full max-h-64 object-contain bg-slate-950"
                        />
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* MSP Remediation Workflow: Step 1 Remote Investigate -> Step 2 Authorized Cleanup */}
              <div className="p-3.5 rounded-xl border border-orange-200 bg-orange-50/40 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <span className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#F26522]" />
                      MSP Remote Remediation (Investigate &amp; Authorized Cleanup)
                    </span>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Step 1 inspects large temp folders, logs &amp; processes read-only. Step 2 performs an audited, authorized disk cleanup.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    isLoading={investigatingId === selectedDevice.id}
                    onClick={() => handleInvestigateDevice(selectedDevice, false)}
                    className="border-blue-300 bg-white text-blue-700 hover:bg-blue-50 text-xs font-semibold"
                  >
                    <Search className="w-3.5 h-3.5 mr-1.5" /> 1. Run Remote Investigation
                  </Button>
                </div>

                <form onSubmit={handleAuthorizedCleanup} className="space-y-2.5 pt-2 border-t border-orange-200/70">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        2. Cleanup Profile
                      </label>
                      <select
                        value={cleanupScope}
                        onChange={(e) => setCleanupScope(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-xs"
                      >
                        {(scripts?.cleanupTemplates || [
                          { scope: 'SAFE_SYSTEM_CACHE', title: 'Safe System Temp, Recycle Bin & Old Log Cleanup' },
                          { scope: 'DEEP_USER_TEMP_AND_CACHE', title: 'System Temp + All User Temp & Browser Cache Cleanup' },
                          { scope: 'WINDOWS_UPDATE_CACHE', title: 'Safe Temp + Windows Update SoftwareDistribution Cleanup' },
                        ]).map((tpl: any) => (
                          <option key={tpl.scope} value={tpl.scope}>
                            {tpl.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Authorization Reason *
                      </label>
                      <input
                        type="text"
                        required
                        value={cleanupReason}
                        onChange={(e) => setCleanupReason(e.target.value)}
                        placeholder="e.g. Clearing temp & update cache for HIGH_DISK alert"
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[10px] text-slate-500">
                      {isManagerOrAdmin
                        ? 'Your role (IT Manager / System Admin) authorizes and executes cleanup immediately on next check-in.'
                        : 'As IT Assistant, submitting queues an approval request to IT Manager / System Admin before execution.'}
                    </span>
                    <Button
                      type="submit"
                      size="sm"
                      isLoading={runningCleanup}
                      className="bg-[#F26522] hover:bg-[#d95314] text-white text-xs font-semibold"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
                      {isManagerOrAdmin
                        ? 'Authorize & Execute Cleanup'
                        : 'Request Manager Authorization'}
                    </Button>
                  </div>
                </form>
              </div>

              {/* Remote Command Queue */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Terminal className="w-4 h-4 text-[#F26522]" />
                    Remote Command Queue (Executes on next Agent check-in)
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_REMOTE_COMMANDS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setCommandInput(preset.command);
                        setPresetName(preset.label);
                      }}
                      className="px-2 py-1 rounded-md bg-slate-100 hover:bg-orange-50 hover:text-[#d95314] border border-slate-200 text-[10px] font-semibold transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleQueueCommand} className="flex gap-2">
                  <input
                    type="text"
                    value={commandInput}
                    onChange={(e) => setCommandInput(e.target.value)}
                    placeholder="PowerShell or shell command to queue..."
                    className="flex-1 border border-slate-300 rounded-lg px-3 py-1.5 font-mono text-[11px]"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    isLoading={queuingCommand}
                    className="bg-slate-900 hover:bg-slate-800 text-white text-xs"
                  >
                    <Play className="w-3 h-3 mr-1" /> Queue
                  </Button>
                </form>

                {/* Command History */}
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {loadingCommands ? (
                    <p className="text-slate-400 text-[11px]">Loading command history...</p>
                  ) : deviceCommands.length === 0 ? (
                    <p className="text-slate-400 text-[11px] italic">No remote commands queued for this device yet.</p>
                  ) : (
                    deviceCommands.map((cmd) => (
                      <div key={cmd.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-slate-800">{cmd.presetName}</span>
                            {cmd.kind && cmd.kind !== 'COMMAND' && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[9px] font-bold">
                                {cmd.kind}
                              </span>
                            )}
                          </div>
                          <span
                            className={cn(
                              'px-1.5 py-0.5 rounded text-[9px] font-bold',
                              cmd.status === 'COMPLETED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : cmd.status === 'FAILED' || cmd.status === 'REJECTED'
                                ? 'bg-rose-100 text-rose-800'
                                : cmd.status === 'PENDING_AUTHORIZATION'
                                ? 'bg-purple-100 text-purple-800'
                                : 'bg-amber-100 text-amber-800',
                            )}
                          >
                            {cmd.status}
                          </span>
                        </div>

                        {cmd.authorizationReason && (
                          <p className="text-[10px] text-slate-600">
                            <strong>Reason:</strong> {cmd.authorizationReason}
                            {cmd.authorizedByName ? ` • Authorized by ${cmd.authorizedByName}` : ''}
                          </p>
                        )}

                        {cmd.cleanupSummary && (
                          <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-900">
                            Cleanup Result: Before {cmd.cleanupSummary.beforeFreeGb} GB free → After{' '}
                            {cmd.cleanupSummary.afterFreeGb} GB free (Reclaimed{' '}
                            {cmd.cleanupSummary.reclaimedGb >= 0
                              ? `+${cmd.cleanupSummary.reclaimedGb}`
                              : cmd.cleanupSummary.reclaimedGb}{' '}
                            GB)
                          </div>
                        )}

                        {cmd.status === 'PENDING_AUTHORIZATION' && isManagerOrAdmin && (
                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              size="sm"
                              isLoading={authorizingCmdId === cmd.id}
                              onClick={() => handleAuthorizeCommand(cmd.id)}
                              className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                              <ShieldCheck className="w-3 h-3 mr-1" /> Authorize &amp; Run
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              isLoading={authorizingCmdId === cmd.id}
                              onClick={() => handleRejectCommand(cmd.id)}
                              className="h-7 px-2.5 text-[11px] border-rose-300 text-rose-700"
                            >
                              Decline
                            </Button>
                          </div>
                        )}

                        <code className="block text-[10px] text-slate-600 font-mono truncate">{cmd.command}</code>
                        {(cmd.stdout || cmd.stderr) && (
                          <pre className="bg-slate-950 text-slate-100 p-2 rounded-lg text-[10px] font-mono overflow-x-auto max-h-36 whitespace-pre-wrap">
                            {cmd.stdout || cmd.stderr}
                          </pre>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                {isManagerOrAdmin && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    isLoading={syncingId === selectedDevice.id}
                    onClick={() => handleSyncAsset(selectedDevice.id)}
                  >
                    <Boxes className="w-3.5 h-3.5 mr-1.5" /> Sync to IT Assets
                  </Button>
                )}
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => setSelectedDevice(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* Active AnyDesk-Style Live Remote Desktop Viewer */}
      {activeTechRdc && (
        <AnyDeskRdcModal
          sessionId={activeTechRdc.sessionId}
          role="tech"
          localName={user?.displayName || user?.email || 'IT Support'}
          remoteLabel={activeTechRdc.remoteLabel}
          deviceId={activeTechRdc.deviceId}
          onClose={() => setActiveTechRdc(null)}
        />
      )}
    </div>
  );
}
