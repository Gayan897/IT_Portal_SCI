import React, { useEffect, useState } from 'react';
import {
  Settings,
  Mail,
  Clock,
  Tag,
  Building2,
  Shield,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Plus,
  Trash2,
  Edit3,
  Send,
  Activity,
  Server,
  Layers,
  X,
  Check,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { api } from '../../lib/api';
import { COMPANY_DEPARTMENT_DATA } from '../../data/company-departments';

export type SettingsTabKey =
  | 'general'
  | 'email'
  | 'sla'
  | 'categories'
  | 'departments'
  | 'security';

interface SettingsPageProps {
  initialTab?: string;
}

const WEEK_DAYS = [
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
  { id: 0, label: 'Sun' },
];

export function SettingsPage({ initialTab }: SettingsPageProps) {
  const resolveTab = (t?: string): SettingsTabKey => {
    if (t === 'audit' || t === 'security') return 'security';
    if (t === 'email' || t === 'sla' || t === 'categories' || t === 'departments') return t;
    return 'general';
  };

  const [activeTab, setActiveTab] = useState<SettingsTabKey>(() => resolveTab(initialTab));
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Platform settings state
  const [settings, setSettings] = useState<any>({
    general: {
      organizationName: 'Steradian Capital Investments',
      portalTitle: 'NEXUS Enterprise ITSM Platform',
      supportEmail: 'int.it@steradiancapital.com',
      timezone: 'Asia/Colombo',
      ticketPrefix: 'INC',
      assetIdPrefix: 'AST',
      defaultCompany: 'SCI',
      maintenanceBanner: '',
      maintenanceMode: false,
    },
    workflows: {
      allowSelfRegistration: true,
      requireHodApprovalForAssets: true,
      autoAssignNewTickets: false,
      enableRealtimeNotifications: true,
      autoCloseResolvedDays: 7,
    },
    businessHours: {
      startHour: 9,
      endHour: 18,
      workingDays: [1, 2, 3, 4, 5],
      slaEscalationEnabled: true,
    },
    email: {
      smtpHost: 'smtp.gmail.com',
      smtpPort: 587,
      smtpUser: 'int.it@steradiancapital.com',
      smtpFromName: 'Steradian Capital IT Admin',
      hasSmtpPassword: false,
      notifyOnTicketCreated: true,
      notifyOnTicketAssigned: true,
      notifyOnTicketReply: true,
      notifyOnAssetAssigned: true,
    },
    security: {
      sessionTimeoutMinutes: 60,
      maxFailedLoginAttempts: 5,
      lockoutDurationMinutes: 30,
      minPasswordLength: 8,
      enforceAuditLogging: true,
    },
  });
  const [smtpPasswordInput, setSmtpPasswordInput] = useState('');

  // Email / SMTP testing state
  const [isTestingSmtp, setIsTestingSmtp] = useState(false);
  const [smtpStatus, setSmtpStatus] = useState<{ success?: boolean; message?: string } | null>(null);
  const [testEmailAddress, setTestEmailAddress] = useState('');
  const [isSendingTestEmail, setIsSendingTestEmail] = useState(false);
  const [dispatches, setDispatches] = useState<any[]>([]);

  // SLA state
  const [slaPolicies, setSlaPolicies] = useState<any[]>([]);
  const [slaCompliance, setSlaCompliance] = useState<any | null>(null);
  const [editingPolicy, setEditingPolicy] = useState<any | null>(null);
  const [isSavingPolicy, setIsSavingPolicy] = useState(false);

  // Categories state
  const [categories, setCategories] = useState<any[]>([]);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryDesc, setNewCategoryDesc] = useState('');
  const [newCategorySubs, setNewCategorySubs] = useState('');
  const [isSavingCategory, setIsSavingCategory] = useState(false);

  // Departments state
  const [departments, setDepartments] = useState<any[]>([]);
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptDesc, setNewDeptDesc] = useState('');
  const [isSavingDept, setIsSavingDept] = useState(false);

  // Security / Audit / Health state
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditFilter, setAuditFilter] = useState('');
  const [healthInfo, setHealthInfo] = useState<any | null>(null);

  useEffect(() => {
    if (initialTab) setActiveTab(resolveTab(initialTab));
  }, [initialTab]);

  const loadAllSettingsData = async () => {
    setIsLoading(true);
    try {
      const [
        settingsRes,
        policiesRes,
        complianceRes,
        categoriesRes,
        deptsRes,
        dispatchesRes,
        auditRes,
        healthRes,
      ] = await Promise.all([
        api.get('/settings').catch(() => ({ data: null })),
        api.get('/sla/policies').catch(() => ({ data: [] })),
        api.get('/sla/compliance').catch(() => ({ data: null })),
        api.get('/categories?includeInactive=true').catch(() => ({ data: [] })),
        api.get('/departments').catch(() => ({ data: [] })),
        api.get('/users/email-dispatches').catch(() => ({ data: [] })),
        api.get('/audit-logs?limit=50').catch(() => ({ data: [] })),
        api.get('/health').catch(() => ({ data: null })),
      ]);

      if (settingsRes.data) setSettings(settingsRes.data);
      if (Array.isArray(policiesRes.data)) setSlaPolicies(policiesRes.data);
      if (complianceRes.data) setSlaCompliance(complianceRes.data);
      if (Array.isArray(categoriesRes.data)) setCategories(categoriesRes.data);
      if (Array.isArray(deptsRes.data)) setDepartments(deptsRes.data);
      if (Array.isArray(dispatchesRes.data)) setDispatches(dispatchesRes.data);
      if (Array.isArray(auditRes.data)) setAuditLogs(auditRes.data);
      if (healthRes.data) setHealthInfo(healthRes.data);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAllSettingsData();
  }, []);

  const handleSaveSettings = async (sectionLabel: string) => {
    setIsSaving(true);
    setSaveSuccess(null);
    setSaveError(null);
    try {
      const payload = {
        ...settings,
        email: {
          ...settings.email,
          ...(smtpPasswordInput.trim() ? { smtpPass: smtpPasswordInput.trim() } : {}),
        },
      };
      const res = await api.patch('/settings', payload);
      if (res.data) setSettings(res.data);
      setSmtpPasswordInput('');
      setSaveSuccess(`${sectionLabel} saved to Cloud Firestore.`);
      setTimeout(() => setSaveSuccess(null), 3500);
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || err?.message || 'Failed to save settings.');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleWorkingDay = (dayId: number) => {
    setSettings((prev: any) => {
      const current: number[] = prev.businessHours?.workingDays || [];
      const next = current.includes(dayId)
        ? current.filter((d) => d !== dayId)
        : [...current, dayId];
      return {
        ...prev,
        businessHours: { ...prev.businessHours, workingDays: next },
      };
    });
  };

  const handleVerifySmtp = async () => {
    setIsTestingSmtp(true);
    setSmtpStatus(null);
    try {
      const res = await api.get('/users/test-smtp');
      setSmtpStatus(res.data);
    } catch (err: any) {
      setSmtpStatus({
        success: false,
        message: err?.response?.data?.message || 'SMTP verification failed.',
      });
    } finally {
      setIsTestingSmtp(false);
    }
  };

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testEmailAddress.trim()) return;
    setIsSendingTestEmail(true);
    setSmtpStatus(null);
    try {
      const res = await api.post('/settings/test-email', {
        toEmail: testEmailAddress.trim(),
      });
      setSmtpStatus(res.data);
    } catch (err: any) {
      setSmtpStatus({
        success: false,
        message: err?.response?.data?.message || 'Failed to send test email.',
      });
    } finally {
      setIsSendingTestEmail(false);
    }
  };

  // SLA Actions
  const handleInitDefaultSla = async () => {
    try {
      setIsSavingPolicy(true);
      const res = await api.post('/sla/policies/init-defaults');
      if (Array.isArray(res.data)) setSlaPolicies(res.data);
      setSaveSuccess('Default P1–P4 SLA policies initialized.');
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || 'Failed to initialize SLA policies.');
    } finally {
      setIsSavingPolicy(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPolicy) return;
    try {
      setIsSavingPolicy(true);
      if (editingPolicy.id) {
        const res = await api.patch(`/sla/policies/${editingPolicy.id}`, {
          name: editingPolicy.name,
          description: editingPolicy.description,
          priority: editingPolicy.priority,
          responseTimeMinutes: Number(editingPolicy.responseTimeMinutes),
          resolutionTimeMinutes: Number(editingPolicy.resolutionTimeMinutes),
          businessHoursOnly: Boolean(editingPolicy.businessHoursOnly),
          isActive: Boolean(editingPolicy.isActive),
        });
        if (res.data) {
          setSlaPolicies((prev) => prev.map((p) => (p.id === editingPolicy.id ? res.data : p)));
        }
      } else {
        const res = await api.post('/sla/policies', {
          name: editingPolicy.name,
          description: editingPolicy.description,
          priority: editingPolicy.priority,
          responseTimeMinutes: Number(editingPolicy.responseTimeMinutes),
          resolutionTimeMinutes: Number(editingPolicy.resolutionTimeMinutes),
          businessHoursOnly: Boolean(editingPolicy.businessHoursOnly),
          businessStartHour: settings.businessHours?.startHour ?? 9,
          businessEndHour: settings.businessHours?.endHour ?? 18,
          businessDays: settings.businessHours?.workingDays ?? [1, 2, 3, 4, 5],
          holidays: [],
        });
        if (res.data) setSlaPolicies((prev) => [...prev, res.data]);
      }
      setEditingPolicy(null);
      setSaveSuccess('SLA policy saved.');
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || 'Failed to save SLA policy.');
    } finally {
      setIsSavingPolicy(false);
    }
  };

  // Categories Actions
  const handleSeedCategories = async () => {
    try {
      setIsSavingCategory(true);
      const res = await api.post('/categories/seed-defaults');
      if (Array.isArray(res.data?.categories)) setCategories(res.data.categories);
      setSaveSuccess('Standard ITSM categories loaded.');
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || 'Failed to load default categories.');
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    try {
      setIsSavingCategory(true);
      const subs = newCategorySubs
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.post('/categories', {
        name: newCategoryName.trim(),
        description: newCategoryDesc.trim(),
        subcategories: subs,
      });
      if (res.data) setCategories((prev) => [...prev, res.data]);
      setNewCategoryName('');
      setNewCategoryDesc('');
      setNewCategorySubs('');
      setSaveSuccess('Ticket category created.');
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || 'Failed to create category.');
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleToggleCategory = async (cat: any) => {
    try {
      const res = await api.patch(`/categories/${cat.id}`, { isActive: !cat.isActive });
      if (res.data) {
        setCategories((prev) => prev.map((c) => (c.id === cat.id ? res.data : c)));
      }
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || 'Failed to update category.');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!window.confirm('Delete this ticket category?')) return;
    try {
      await api.delete(`/categories/${id}`);
      setCategories((prev) => prev.filter((c) => c.id !== id));
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || 'Failed to delete category.');
    }
  };

  // Custom Departments Actions
  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeptName.trim()) return;
    try {
      setIsSavingDept(true);
      const res = await api.post('/departments', {
        name: newDeptName.trim(),
        description: newDeptDesc.trim(),
      });
      if (res.data) setDepartments((prev) => [...prev, res.data]);
      setNewDeptName('');
      setNewDeptDesc('');
      setSaveSuccess('Department record created.');
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || 'Failed to create department.');
    } finally {
      setIsSavingDept(false);
    }
  };

  const handleDeleteDepartment = async (id: string) => {
    if (!window.confirm('Remove this custom department record?')) return;
    try {
      await api.delete(`/departments/${id}`);
      setDepartments((prev) => prev.filter((d) => d.id !== id));
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || 'Failed to delete department.');
    }
  };

  const handleFilterAuditLogs = async (entityType: string) => {
    setAuditFilter(entityType);
    try {
      const qs = entityType ? `?entityType=${encodeURIComponent(entityType)}&limit=50` : '?limit=50';
      const res = await api.get(`/audit-logs${qs}`);
      if (Array.isArray(res.data)) setAuditLogs(res.data);
    } catch {
      // ignore
    }
  };

  const tabs: Array<{ id: SettingsTabKey; label: string; icon: React.ElementType }> = [
    { id: 'general', label: 'General & Workflows', icon: Settings },
    { id: 'email', label: 'Email & SMTP Mailer', icon: Mail },
    { id: 'sla', label: 'SLA Policies & Targets', icon: Clock },
    { id: 'categories', label: 'Ticket Categories', icon: Tag },
    { id: 'departments', label: 'Companies & Departments', icon: Building2 },
    { id: 'security', label: 'Security & Audit Logs', icon: Shield },
  ];

  return (
    <div className="space-y-6 font-['Inter',sans-serif]">
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 border border-slate-700/60 rounded-2xl p-5 text-white shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 border border-indigo-400/30 text-[10px] font-bold uppercase tracking-wider mb-2">
              <Settings className="w-3.5 h-3.5 text-indigo-300" />
              <span>Platform Configuration &amp; Governance</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-white">System Settings</h1>
            <p className="text-xs text-slate-300 mt-1">
              Configure portal workflows, business hours, SMTP mail server, SLA response targets, ticket categories, and security audit policies.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {settings.updatedAt && (
              <span className="text-[11px] text-slate-300/80 hidden md:inline">
                Last saved: {new Date(settings.updatedAt).toLocaleString()}
              </span>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={loadAllSettingsData}
              isLoading={isLoading}
              className="text-xs bg-slate-800/80 border-slate-600 text-slate-200 hover:bg-slate-700 hover:text-white"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
            </Button>
          </div>
        </div>
      </div>

      {/* Feedback Alerts */}
      {saveSuccess && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{saveSuccess}</span>
          </div>
          <button onClick={() => setSaveSuccess(null)} className="text-emerald-600 hover:text-emerald-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {saveError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{saveError}</span>
          </div>
          <button onClick={() => setSaveError(null)} className="text-rose-600 hover:text-rose-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 pb-2 overflow-x-auto">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: GENERAL, WORKFLOWS & BUSINESS HOURS                            */}
      {/* ===================================================================== */}
      {activeTab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="shadow-sm">
            <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Settings className="w-4 h-4 text-blue-600" />
                <span>Organization &amp; Naming Prefixes</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Organization Name
                  </label>
                  <input
                    type="text"
                    value={settings.general.organizationName}
                    onChange={(e) =>
                      setSettings((s: any) => ({
                        ...s,
                        general: { ...s.general, organizationName: e.target.value },
                      }))
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Platform / Portal Title
                  </label>
                  <input
                    type="text"
                    value={settings.general.portalTitle}
                    onChange={(e) =>
                      setSettings((s: any) => ({
                        ...s,
                        general: { ...s.general, portalTitle: e.target.value },
                      }))
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    IT Support Contact Email
                  </label>
                  <input
                    type="email"
                    value={settings.general.supportEmail}
                    onChange={(e) =>
                      setSettings((s: any) => ({
                        ...s,
                        general: { ...s.general, supportEmail: e.target.value },
                      }))
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Default Timezone
                  </label>
                  <select
                    value={settings.general.timezone}
                    onChange={(e) =>
                      setSettings((s: any) => ({
                        ...s,
                        general: { ...s.general, timezone: e.target.value },
                      }))
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="Asia/Colombo">Asia/Colombo (UTC+05:30)</option>
                    <option value="UTC">UTC</option>
                    <option value="Asia/Dubai">Asia/Dubai (UTC+04:00)</option>
                    <option value="Asia/Singapore">Asia/Singapore (UTC+08:00)</option>
                    <option value="Europe/London">Europe/London</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Ticket Number Prefix
                  </label>
                  <input
                    type="text"
                    value={settings.general.ticketPrefix}
                    onChange={(e) =>
                      setSettings((s: any) => ({
                        ...s,
                        general: { ...s.general, ticketPrefix: e.target.value.toUpperCase() },
                      }))
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Auto Asset ID Prefix
                  </label>
                  <input
                    type="text"
                    value={settings.general.assetIdPrefix}
                    onChange={(e) =>
                      setSettings((s: any) => ({
                        ...s,
                        general: { ...s.general, assetIdPrefix: e.target.value.toUpperCase() },
                      }))
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <div>
                    <span className="font-semibold text-slate-800 block">
                      Maintenance Announcement Banner
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Show a scheduled maintenance notice to staff
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.general.maintenanceMode)}
                    onChange={(e) =>
                      setSettings((s: any) => ({
                        ...s,
                        general: { ...s.general, maintenanceMode: e.target.checked },
                      }))
                    }
                    className="rounded text-blue-600"
                  />
                </label>
                {settings.general.maintenanceMode && (
                  <input
                    type="text"
                    value={settings.general.maintenanceBanner}
                    onChange={(e) =>
                      setSettings((s: any) => ({
                        ...s,
                        general: { ...s.general, maintenanceBanner: e.target.value },
                      }))
                    }
                    placeholder="e.g. Scheduled server maintenance tonight at 10:00 PM IST."
                    className="w-full bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-950"
                  />
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600" />
                <span>Helpdesk Workflows &amp; Business Hours</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4 text-xs">
              <div className="space-y-2.5">
                {[
                  {
                    key: 'allowSelfRegistration',
                    title: 'Allow Employee Self-Service Registration',
                    desc: 'Let staff create accounts on Port 5173 using company email.',
                  },
                  {
                    key: 'requireHodApprovalForAssets',
                    title: 'Require HOD Sign-Off for IT Asset Requests',
                    desc: 'Hardware requests route through Department Head approval before IT fulfilment.',
                  },
                  {
                    key: 'autoAssignNewTickets',
                    title: 'Auto-Route New Tickets by Workload',
                    desc: 'Automatically assign incoming tickets to the least-busy active IT technician.',
                  },
                  {
                    key: 'enableRealtimeNotifications',
                    title: 'Real-Time WebSocket Alerts',
                    desc: 'Push live ticket replies and asset updates via Socket.IO.',
                  },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start justify-between gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer hover:bg-slate-100/60"
                  >
                    <div>
                      <span className="font-bold text-slate-800 block">{item.title}</span>
                      <span className="text-[11px] text-slate-500">{item.desc}</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.workflows[item.key])}
                      onChange={(e) =>
                        setSettings((s: any) => ({
                          ...s,
                          workflows: { ...s.workflows, [item.key]: e.target.checked },
                        }))
                      }
                      className="mt-1 rounded text-emerald-600"
                    />
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Business Start (Hr)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={settings.businessHours.startHour}
                    onChange={(e) =>
                      setSettings((s: any) => ({
                        ...s,
                        businessHours: { ...s.businessHours, startHour: Number(e.target.value) },
                      }))
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Business End (Hr)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={settings.businessHours.endHour}
                    onChange={(e) =>
                      setSettings((s: any) => ({
                        ...s,
                        businessHours: { ...s.businessHours, endHour: Number(e.target.value) },
                      }))
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Auto-Close (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={settings.workflows.autoCloseResolvedDays}
                    onChange={(e) =>
                      setSettings((s: any) => ({
                        ...s,
                        workflows: {
                          ...s.workflows,
                          autoCloseResolvedDays: Number(e.target.value),
                        },
                      }))
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                  Working Days (Used for SLA Timers)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {WEEK_DAYS.map((d) => {
                    const active = (settings.businessHours.workingDays || []).includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => toggleWorkingDay(d.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="button"
                  onClick={() => handleSaveSettings('General & Workflow Settings')}
                  isLoading={isSaving}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  <Save className="w-3.5 h-3.5 mr-1.5" /> Save General &amp; Workflow Settings
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: EMAIL / SMTP & NOTIFICATION DISPATCH                           */}
      {/* ===================================================================== */}
      {activeTab === 'email' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card className="shadow-sm">
              <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50 flex flex-row items-center justify-between">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-600" />
                  <span>Outbound SMTP Mail Server Configuration</span>
                </CardTitle>
                <Badge variant={settings.email.hasSmtpPassword ? 'success' : 'warning'}>
                  {settings.email.hasSmtpPassword ? 'Password Configured' : 'Needs Password'}
                </Badge>
              </CardHeader>
              <CardContent className="p-5 space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      SMTP Host
                    </label>
                    <input
                      type="text"
                      value={settings.email.smtpHost}
                      onChange={(e) =>
                        setSettings((s: any) => ({
                          ...s,
                          email: { ...s.email, smtpHost: e.target.value },
                        }))
                      }
                      placeholder="smtp.gmail.com"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      SMTP Port
                    </label>
                    <input
                      type="number"
                      value={settings.email.smtpPort}
                      onChange={(e) =>
                        setSettings((s: any) => ({
                          ...s,
                          email: { ...s.email, smtpPort: Number(e.target.value) },
                        }))
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      SMTP Username / Email
                    </label>
                    <input
                      type="email"
                      value={settings.email.smtpUser}
                      onChange={(e) =>
                        setSettings((s: any) => ({
                          ...s,
                          email: { ...s.email, smtpUser: e.target.value },
                        }))
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      From Display Name
                    </label>
                    <input
                      type="text"
                      value={settings.email.smtpFromName}
                      onChange={(e) =>
                        setSettings((s: any) => ({
                          ...s,
                          email: { ...s.email, smtpFromName: e.target.value },
                        }))
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      SMTP App Password (leave blank to keep current password)
                    </label>
                    <input
                      type="password"
                      value={smtpPasswordInput}
                      onChange={(e) => setSmtpPasswordInput(e.target.value)}
                      placeholder="Enter 16-character Google Workspace App Password to update..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                  {[
                    { key: 'notifyOnTicketCreated', label: 'Ticket Created Emails' },
                    { key: 'notifyOnTicketAssigned', label: 'Ticket Assigned Emails' },
                    { key: 'notifyOnTicketReply', label: 'Ticket Reply Emails' },
                    { key: 'notifyOnAssetAssigned', label: 'Asset Assignment Emails' },
                  ].map((n) => (
                    <label key={n.key} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.email[n.key])}
                        onChange={(e) =>
                          setSettings((s: any) => ({
                            ...s,
                            email: { ...s.email, [n.key]: e.target.checked },
                          }))
                        }
                        className="rounded text-blue-600"
                      />
                      <span className="text-slate-700 font-medium">{n.label}</span>
                    </label>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 flex-wrap">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleVerifySmtp}
                    isLoading={isTestingSmtp}
                    className="text-xs"
                  >
                    <Activity className="w-3.5 h-3.5 mr-1.5 text-blue-600" />
                    Test SMTP Handshake
                  </Button>
                  <Button
                    type="button"
                    onClick={() => handleSaveSettings('SMTP & Email Settings')}
                    isLoading={isSaving}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                  >
                    <Save className="w-3.5 h-3.5 mr-1.5" /> Save SMTP Config
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <Send className="w-4 h-4 text-emerald-600" />
                  <span>Live Email Delivery Test</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-4 text-xs">
                <p className="text-slate-600">
                  Save your SMTP configuration first, then send a test email to confirm outbound mail delivery is working cleanly.
                </p>
                <form onSubmit={handleSendTestEmail} className="flex items-center gap-2">
                  <input
                    type="email"
                    required
                    value={testEmailAddress}
                    onChange={(e) => setTestEmailAddress(e.target.value)}
                    placeholder="recipient@steradiancapital.com"
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono"
                  />
                  <Button
                    type="submit"
                    isLoading={isSendingTestEmail}
                    className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                  >
                    <Send className="w-3.5 h-3.5 mr-1.5" /> Send Test
                  </Button>
                </form>

                {smtpStatus && (
                  <div
                    className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                      smtpStatus.success
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50 border-amber-200 text-amber-950'
                    }`}
                  >
                    {smtpStatus.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <span>{smtpStatus.message}</span>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100">
                  <h4 className="font-bold text-slate-700 text-[11px] uppercase mb-2">
                    Recent Credential / Email Dispatches ({dispatches.length})
                  </h4>
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {dispatches.length === 0 ? (
                      <div className="p-4 text-center text-slate-400">No email dispatches logged yet.</div>
                    ) : (
                      dispatches.slice(0, 12).map((d) => (
                        <div key={d.id} className="p-2.5 flex items-center justify-between gap-2 text-[11px]">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 truncate">{d.to}</div>
                            <div className="text-slate-400 truncate">{d.subject}</div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              d.status === 'DELIVERED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {d.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: SLA POLICIES & RESPONSE TARGETS                                */}
      {/* ===================================================================== */}
      {activeTab === 'sla' && (
        <div className="space-y-5">
          {slaCompliance && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <Card className="p-3.5">
                <span className="text-[10px] font-bold uppercase text-slate-400">SLA Compliance</span>
                <div className="text-xl font-bold text-emerald-600 mt-1">
                  {slaCompliance.complianceRate}%
                </div>
              </Card>
              <Card className="p-3.5">
                <span className="text-[10px] font-bold uppercase text-slate-400">Tracked Tickets</span>
                <div className="text-xl font-bold text-slate-900 mt-1">
                  {slaCompliance.totalTracked}
                </div>
              </Card>
              <Card className="p-3.5">
                <span className="text-[10px] font-bold uppercase text-slate-400">Response Breaches</span>
                <div className="text-xl font-bold text-amber-600 mt-1">
                  {slaCompliance.responseBreached}
                </div>
              </Card>
              <Card className="p-3.5">
                <span className="text-[10px] font-bold uppercase text-slate-400">Resolution Breaches</span>
                <div className="text-xl font-bold text-rose-600 mt-1">
                  {slaCompliance.resolutionBreached}
                </div>
              </Card>
            </div>
          )}

          <Card className="shadow-sm">
            <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50 flex flex-row items-center justify-between flex-wrap gap-2">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-indigo-600" />
                  <span>SLA Response &amp; Resolution Policies</span>
                </CardTitle>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Define response and resolution deadlines for P1–P4 ticket priorities.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleInitDefaultSla}
                  isLoading={isSavingPolicy}
                  className="text-xs"
                >
                  Initialize Default P1–P4
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    setEditingPolicy({
                      name: '',
                      description: '',
                      priority: 'P2',
                      responseTimeMinutes: 30,
                      resolutionTimeMinutes: 240,
                      businessHoursOnly: true,
                      isActive: true,
                    })
                  }
                  className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> New SLA Policy
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              {slaPolicies.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 space-y-3">
                  <p>No custom SLA policies saved in Firestore yet (system uses built-in P1–P4 defaults).</p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleInitDefaultSla}
                    isLoading={isSavingPolicy}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs"
                  >
                    Create Editable P1–P4 Policies Now
                  </Button>
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4">Policy Name</th>
                      <th className="py-2.5 px-4">Priority</th>
                      <th className="py-2.5 px-4">Response Target</th>
                      <th className="py-2.5 px-4">Resolution Target</th>
                      <th className="py-2.5 px-4">Calendar</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {slaPolicies.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          <div>{p.name}</div>
                          {p.description && (
                            <div className="text-[11px] font-normal text-slate-400">{p.description}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-indigo-700">{p.priority}</td>
                        <td className="py-3 px-4 font-mono">{p.responseTimeMinutes} mins</td>
                        <td className="py-3 px-4 font-mono">{p.resolutionTimeMinutes} mins</td>
                        <td className="py-3 px-4">
                          {p.businessHoursOnly ? 'Business Hours' : '24/7 Support'}
                        </td>
                        <td className="py-3 px-4">
                          <Badge variant={p.isActive !== false ? 'success' : 'default'}>
                            {p.isActive !== false ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setEditingPolicy({ ...p })}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          {editingPolicy && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
              <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    {editingPolicy.id ? 'Edit SLA Policy' : 'Create SLA Policy'}
                  </h3>
                  <button onClick={() => setEditingPolicy(null)} className="text-slate-400 hover:text-slate-600">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <form onSubmit={handleSavePolicy} className="space-y-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Policy Name</label>
                    <input
                      type="text"
                      required
                      value={editingPolicy.name}
                      onChange={(e) => setEditingPolicy((p: any) => ({ ...p, name: e.target.value }))}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Priority</label>
                      <select
                        value={editingPolicy.priority}
                        onChange={(e) => setEditingPolicy((p: any) => ({ ...p, priority: e.target.value }))}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-2"
                      >
                        <option value="P1">P1 - Critical</option>
                        <option value="P2">P2 - High</option>
                        <option value="P3">P3 - Medium</option>
                        <option value="P4">P4 - Low</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Response (m)</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={editingPolicy.responseTimeMinutes}
                        onChange={(e) =>
                          setEditingPolicy((p: any) => ({
                            ...p,
                            responseTimeMinutes: Number(e.target.value),
                          }))
                        }
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Resolution (m)</label>
                      <input
                        type="number"
                        min={5}
                        required
                        value={editingPolicy.resolutionTimeMinutes}
                        onChange={(e) =>
                          setEditingPolicy((p: any) => ({
                            ...p,
                            resolutionTimeMinutes: Number(e.target.value),
                          }))
                        }
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-2 font-mono"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingPolicy.businessHoursOnly)}
                      onChange={(e) =>
                        setEditingPolicy((p: any) => ({
                          ...p,
                          businessHoursOnly: e.target.checked,
                        }))
                      }
                    />
                    <span className="font-medium text-slate-700">Apply Business Hours Calendar Only</span>
                  </label>
                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <Button type="button" variant="outline" onClick={() => setEditingPolicy(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" isLoading={isSavingPolicy} className="bg-indigo-600 text-white">
                      Save SLA Policy
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: TICKET CATEGORIES & SUBCATEGORIES                              */}
      {/* ===================================================================== */}
      {activeTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card className="shadow-sm lg:col-span-1">
            <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-600" />
                <span>Add Ticket Category</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-3 text-xs">
              <form onSubmit={handleAddCategory} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Category Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="e.g. Hardware & Devices"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Description
                  </label>
                  <input
                    type="text"
                    value={newCategoryDesc}
                    onChange={(e) => setNewCategoryDesc(e.target.value)}
                    placeholder="Short guidance shown to requesters"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Subcategories (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={newCategorySubs}
                    onChange={(e) => setNewCategorySubs(e.target.value)}
                    placeholder="Laptop, Printer, Charger, Mobile Phone"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
                  />
                </div>
                <Button
                  type="submit"
                  isLoading={isSavingCategory}
                  className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5" /> Create Category
                </Button>
              </form>

              <div className="pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSeedCategories}
                  isLoading={isSavingCategory}
                  className="w-full text-xs"
                >
                  Load Standard IT Categories
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm lg:col-span-2">
            <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Tag className="w-4 h-4 text-blue-600" />
                <span>Configured Ticket Categories ({categories.length})</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0 divide-y divide-slate-100">
              {categories.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  No categories configured yet. Use &quot;Load Standard IT Categories&quot; or create one on the left.
                </div>
              ) : (
                categories.map((cat) => (
                  <div key={cat.id} className="p-4 flex items-start justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{cat.name}</span>
                        <Badge variant={cat.isActive !== false ? 'success' : 'default'}>
                          {cat.isActive !== false ? 'Active' : 'Disabled'}
                        </Badge>
                      </div>
                      {cat.description && <p className="text-slate-500">{cat.description}</p>}
                      {Array.isArray(cat.subcategories) && cat.subcategories.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {cat.subcategories.map((sub: string) => (
                            <span
                              key={sub}
                              className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-medium text-slate-700"
                            >
                              {sub}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleCategory(cat)}
                        className="px-2 py-1 rounded border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {cat.isActive !== false ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(cat.id)}
                        className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: COMPANIES & DEPARTMENTS                                        */}
      {/* ===================================================================== */}
      {activeTab === 'departments' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card className="shadow-sm lg:col-span-1">
            <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Plus className="w-4 h-4 text-blue-600" />
                <span>Add Custom Department</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-3 text-xs">
              <form onSubmit={handleAddDepartment} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Department Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newDeptName}
                    onChange={(e) => setNewDeptName(e.target.value)}
                    placeholder="e.g. Cybersecurity Operations"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Description / Scope
                  </label>
                  <input
                    type="text"
                    value={newDeptDesc}
                    onChange={(e) => setNewDeptDesc(e.target.value)}
                    placeholder="Optional notes"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
                  />
                </div>
                <Button
                  type="submit"
                  isLoading={isSavingDept}
                  className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Department
                </Button>
              </form>

              {departments.length > 0 && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="text-[11px] font-bold uppercase text-slate-500">
                    Custom Firestore Departments ({departments.length})
                  </div>
                  <div className="space-y-1.5">
                    {departments.map((d) => (
                      <div
                        key={d.id}
                        className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-semibold text-slate-800">{d.name}</div>
                          {d.description && (
                            <div className="text-[10px] text-slate-400">{d.description}</div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteDepartment(d.id)}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="shadow-sm lg:col-span-2">
            <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-indigo-600" />
                <span>Corporate Group Directory ({COMPANY_DEPARTMENT_DATA.length} Companies)</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs max-h-[540px] overflow-y-auto">
              {COMPANY_DEPARTMENT_DATA.map((comp) => (
                <div key={comp.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{comp.name}</span>
                    <Badge variant="info">{comp.departments.length} Depts</Badge>
                  </div>
                  <div className="space-y-1">
                    {comp.departments.map((d) => (
                      <div
                        key={d.name}
                        className="flex items-center justify-between gap-2 text-[11px] bg-white px-2.5 py-1 rounded border border-slate-100"
                      >
                        <span className="font-medium text-slate-700 flex items-center gap-1">
                          <Layers className="w-3 h-3 text-slate-400" />
                          {d.name}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate max-w-[140px]">
                          {d.hod}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 6: SECURITY POLICIES, SYSTEM HEALTH & AUDIT LOGS                  */}
      {/* ===================================================================== */}
      {activeTab === 'security' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card className="shadow-sm">
              <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-purple-600" />
                  <span>Authentication &amp; Lockout Policies</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-3.5 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Session Timeout (Minutes)
                    </label>
                    <input
                      type="number"
                      min={5}
                      value={settings.security.sessionTimeoutMinutes}
                      onChange={(e) =>
                        setSettings((s: any) => ({
                          ...s,
                          security: {
                            ...s.security,
                            sessionTimeoutMinutes: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Min Password Length
                    </label>
                    <input
                      type="number"
                      min={6}
                      max={32}
                      value={settings.security.minPasswordLength}
                      onChange={(e) =>
                        setSettings((s: any) => ({
                          ...s,
                          security: {
                            ...s.security,
                            minPasswordLength: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Max Failed Login Attempts
                    </label>
                    <input
                      type="number"
                      min={3}
                      max={20}
                      value={settings.security.maxFailedLoginAttempts}
                      onChange={(e) =>
                        setSettings((s: any) => ({
                          ...s,
                          security: {
                            ...s.security,
                            maxFailedLoginAttempts: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Lockout Duration (Minutes)
                    </label>
                    <input
                      type="number"
                      min={5}
                      value={settings.security.lockoutDurationMinutes}
                      onChange={(e) =>
                        setSettings((s: any) => ({
                          ...s,
                          security: {
                            ...s.security,
                            lockoutDurationMinutes: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div>
                    <span className="font-bold text-slate-800 block">
                      Enforce Mutating API Audit Trail
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Record POST, PATCH, and DELETE actions in Firestore audit_logs.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.security.enforceAuditLogging)}
                    onChange={(e) =>
                      setSettings((s: any) => ({
                        ...s,
                        security: { ...s.security, enforceAuditLogging: e.target.checked },
                      }))
                    }
                    className="rounded text-purple-600"
                  />
                </label>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={() => handleSaveSettings('Security Policies')}
                    isLoading={isSaving}
                    className="bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
                  >
                    <Save className="w-3.5 h-3.5 mr-1.5" /> Save Security Policies
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <Server className="w-4 h-4 text-emerald-600" />
                  <span>Runtime System Status &amp; Portals</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-2.5 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800 block">Backend API Service</span>
                    <span className="text-[11px] text-slate-500 font-mono">
                      {healthInfo?.service || 'itsm-platform-backend'} • v{healthInfo?.version || '1.0.0'}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                    <Check className="w-3 h-3" /> {healthInfo?.status === 'ok' ? 'ONLINE' : 'ACTIVE'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800 block">Portal Sandboxes</span>
                    <span className="text-[11px] text-slate-500">
                      5173 (Employee) • 5174 (IT Admin) • 5175 (HOD)
                    </span>
                  </div>
                  <Badge variant="info">Active</Badge>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800 block">Credential Security</span>
                    <span className="text-[11px] text-slate-500">
                      Argon2id hashing + JWT RBAC + Department Isolation
                    </span>
                  </div>
                  <Badge variant="success">Enforced</Badge>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Security & Activity Audit Logs */}
          <Card className="shadow-sm">
            <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50 flex flex-row items-center justify-between flex-wrap gap-2">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600" />
                <span>System Security &amp; Activity Audit Logs ({auditLogs.length})</span>
              </CardTitle>
              <select
                value={auditFilter}
                onChange={(e) => handleFilterAuditLogs(e.target.value)}
                className="bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs text-slate-700"
              >
                <option value="">All Modules</option>
                <option value="tickets">Tickets</option>
                <option value="assets">IT Assets</option>
                <option value="users">Users &amp; Directory</option>
                <option value="settings">Settings</option>
                <option value="sla">SLA Policies</option>
                <option value="auth">Authentication</option>
              </select>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto max-h-96 overflow-y-auto">
              {auditLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No audit log entries found for this filter.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="py-2 px-4">Timestamp</th>
                      <th className="py-2 px-4">Actor</th>
                      <th className="py-2 px-4">Action</th>
                      <th className="py-2 px-4">Module</th>
                      <th className="py-2 px-4 text-right">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/80">
                        <td className="py-2 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
                        </td>
                        <td className="py-2 px-4">
                          <span className="font-semibold text-slate-800">{log.performedByName}</span>{' '}
                          <span className="text-[10px] text-slate-400">({log.performedByRole})</span>
                        </td>
                        <td className="py-2 px-4 font-mono text-[11px] text-blue-700">{log.action}</td>
                        <td className="py-2 px-4">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                            {log.entityType}
                          </span>
                        </td>
                        <td className="py-2 px-4 text-right font-mono text-[11px] text-slate-500">
                          {log.duration !== undefined ? `${log.duration}ms` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
