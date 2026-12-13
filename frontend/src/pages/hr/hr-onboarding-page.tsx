import React, { useEffect, useMemo, useState } from 'react';
import {
  UserPlus,
  AlertTriangle,
  CheckCircle2,
  Clock,
  XCircle,
  Search,
  RefreshCw,
  ShieldCheck,
  Building2,
  Send,
  Users,
  Eye,
  X,
  ClipboardCheck,
  Award,
  Laptop,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { PersonAutocomplete, PersonSuggestion } from '../../components/ui/person-autocomplete';
import { api } from '../../lib/api';
import { getSocket } from '../../lib/socket';
import { useAuthStore } from '../../stores/auth.store';
import { COMPANY_DEPARTMENT_DATA, getDepartmentInfo } from '../../data/company-departments';
import staffDirectoryData from '../../data/staff-directory.json';
import {
  getHrOnboardingRole,
  getHrOnboardingRoleLabel,
  HrOnboardingRole,
  isHrOnboardingAuthorized,
} from '../../data/hr-onboarding-config';

interface OnboardingFormState {
  name: string;
  shortName: string;
  epfNo: string;
  email: string;
  company: string;
  department: string;
  designation: string;
  assignedHod: string;
  immediateSupervisor: string;
  nic: string;
  gender: string;
  joinedDate: string;
  phone: string;
  workLocation: string;
  equipmentNeeded: string[];
  notes: string;
}

const EQUIPMENT_OPTIONS = [
  'Laptop',
  'Desktop PC',
  'External Monitor',
  'Keyboard & Mouse',
  'Headset',
  'Corporate Email / M365',
];

const EMPTY_ONBOARDING_FORM: OnboardingFormState = {
  name: '',
  shortName: '',
  epfNo: '',
  email: '',
  company: 'SCI',
  department: '',
  designation: '',
  assignedHod: '',
  immediateSupervisor: '',
  nic: '',
  gender: 'Male',
  joinedDate: new Date().toISOString().split('T')[0],
  phone: '',
  workLocation: '',
  equipmentNeeded: [],
  notes: '',
};

function getStatusBadge(status: string) {
  switch (status) {
    case 'ADMITTED':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
          <CheckCircle2 className="w-3 h-3" /> Admitted (IT)
        </span>
      );
    case 'REJECTED':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 shrink-0">
          <XCircle className="w-3 h-3" /> Returned
        </span>
      );
    case 'PENDING_ADMIN_REVIEW':
    case 'PENDING_REVIEW':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200 shrink-0">
          <Laptop className="w-3 h-3" /> Pending IT Admin
        </span>
      );
    case 'PENDING_HOD_AUTH':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200 shrink-0">
          <Award className="w-3 h-3" /> Pending HOD HR Auth
        </span>
      );
    case 'PENDING_CERTIFICATION':
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200 shrink-0">
          <ClipboardCheck className="w-3 h-3" /> Pending Certification
        </span>
      );
  }
}

export function HrOnboardingPage() {
  const { user } = useAuthStore();
  const [serverAuthorized, setServerAuthorized] = useState<boolean | null>(null);
  const [serverHrRole, setServerHrRole] = useState<HrOnboardingRole>('NONE');
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [form, setForm] = useState<OnboardingFormState>(EMPTY_ONBOARDING_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  // Live duplicate check state
  const [duplicateInfo, setDuplicateInfo] = useState<{
    isDuplicate: boolean;
    reason?: string;
    matchField?: string;
    matchedRecord?: any;
  } | null>(null);
  const [isCheckingDuplicate, setIsCheckingDuplicate] = useState(false);

  // Queue filters, preview & stage action state
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewingSubmission, setViewingSubmission] = useState<any | null>(null);
  const [stageNote, setStageNote] = useState('');
  const [stageActionError, setStageActionError] = useState<string | null>(null);
  const [isProcessingStage, setIsProcessingStage] = useState(false);

  const clientAuthorized = isHrOnboardingAuthorized(user);
  const clientHrRole = getHrOnboardingRole(user);
  const activeHrRole: HrOnboardingRole = serverHrRole !== 'NONE' ? serverHrRole : clientHrRole;

  const canEnterData = activeHrRole === 'ENTERER' || activeHrRole === 'IT_ADMIN';
  const canCertify = activeHrRole === 'CERTIFIER' || activeHrRole === 'IT_ADMIN';
  const canAuthorize = activeHrRole === 'AUTHORIZER' || activeHrRole === 'IT_ADMIN';

  const fetchData = async () => {
    try {
      setIsLoading(true);
      const accessRes = await api
        .get('/hr-onboarding/access')
        .catch(() => ({ data: { authorized: false, hrRole: 'NONE' } }));
      const resolvedRole: HrOnboardingRole = accessRes.data?.hrRole || clientHrRole || 'NONE';
      const isAllowed = Boolean(accessRes.data?.authorized || clientAuthorized);
      setServerHrRole(resolvedRole);
      setServerAuthorized(isAllowed);
      if (!isAllowed) {
        setSubmissions([]);
        return;
      }
      const listRes = await api.get('/hr-onboarding');
      if (Array.isArray(listRes.data)) {
        setSubmissions(listRes.data);
      }
    } catch (err) {
      console.warn('Failed loading HR onboarding submissions:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const s = getSocket();
    const onNotif = (payload: any) => {
      if (String(payload?.type || '').startsWith('HR_ONBOARDING_')) {
        fetchData();
      }
    };
    s.on('notification', onNotif);
    return () => {
      s.off('notification', onNotif);
    };
  }, []);

  // Debounced live duplicate check across HR submissions, Firestore directory & baseline roster
  useEffect(() => {
    if (!canEnterData) return;
    const hasKeyInput =
      form.nic.trim().length >= 5 ||
      form.epfNo.trim().length >= 1 ||
      form.email.trim().includes('@') ||
      form.name.trim().length >= 4;

    if (!hasKeyInput) {
      setDuplicateInfo(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsCheckingDuplicate(true);
        const params = new URLSearchParams();
        if (form.name.trim()) params.set('name', form.name.trim());
        if (form.nic.trim()) params.set('nic', form.nic.trim());
        if (form.epfNo.trim()) params.set('epfNo', form.epfNo.trim());
        if (form.email.trim()) params.set('email', form.email.trim());
        if (form.company.trim()) params.set('company', form.company.trim());

        const res = await api.get(`/hr-onboarding/check-duplicate?${params.toString()}`);
        setDuplicateInfo(res.data?.isDuplicate ? res.data : null);
      } catch {
        // ignore transient errors while typing
      } finally {
        setIsCheckingDuplicate(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [canEnterData, form.name, form.nic, form.epfNo, form.email, form.company]);

  const leadershipSuggestions = useMemo<PersonSuggestion[]>(() => {
    const list: PersonSuggestion[] = [];
    COMPANY_DEPARTMENT_DATA.forEach((comp) => {
      comp.departments.forEach((dept) => {
        if (dept.hod && dept.hod !== 'Not specified') {
          dept.hod.split('/').forEach((part, idx) => {
            const cleanName = part.trim();
            if (!cleanName) return;
            list.push({
              id: `onb-hod-${comp.id}-${dept.name}-${idx}`,
              name: cleanName,
              company: comp.name,
              department: dept.name,
              subtitle: 'Confirmed Department HOD',
              isHod: true,
            });
          });
        }
      });
    });

    (staffDirectoryData as any[]).forEach((s) => {
      if (!s?.name) return;
      list.push({
        id: `onb-staff-${s.id}`,
        name: s.name,
        aliases: s.shortName ? [s.shortName] : undefined,
        company: s.company || '',
        department: s.department || '',
        subtitle: s.designation || '',
        email: s.email || '',
        isHod: false,
      });
    });

    return list;
  }, []);

  const companyOptions = useMemo(() => {
    const set = new Set<string>(COMPANY_DEPARTMENT_DATA.map((c) => c.name));
    (staffDirectoryData as any[]).forEach((s) => {
      if (s.company) set.add(s.company);
    });
    return Array.from(set).sort();
  }, []);

  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    const compObj = COMPANY_DEPARTMENT_DATA.find(
      (c) => c.name.toLowerCase() === form.company.trim().toLowerCase(),
    );
    if (compObj) {
      compObj.departments.forEach((d) => set.add(d.name));
    } else {
      COMPANY_DEPARTMENT_DATA.forEach((c) => c.departments.forEach((d) => set.add(d.name)));
    }
    (staffDirectoryData as any[]).forEach((s) => {
      if (
        s.department &&
        (!form.company.trim() || s.company?.toLowerCase() === form.company.trim().toLowerCase())
      ) {
        set.add(s.department);
      }
    });
    return Array.from(set).sort();
  }, [form.company]);

  const toggleEquipment = (item: string) => {
    setForm((s) => ({
      ...s,
      equipmentNeeded: s.equipmentNeeded.includes(item)
        ? s.equipmentNeeded.filter((x) => x !== item)
        : [...s.equipmentNeeded, item],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    if (duplicateInfo?.isDuplicate) {
      setSubmitError(
        duplicateInfo.reason ||
          'This employee has already been admitted or submitted for onboarding.',
      );
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await api.post('/hr-onboarding', form);
      const created = res.data;
      setSubmissions((prev) => [created, ...prev]);
      setSubmitSuccess(
        `New member "${created.name}" entered! Sent to HR Certifiers (Ruchini & Kavindu) for certification.`,
      );
      setForm({
        ...EMPTY_ONBOARDING_FORM,
        joinedDate: new Date().toISOString().split('T')[0],
      });
      setDuplicateInfo(null);
      window.dispatchEvent(new CustomEvent('sci:notifications-updated'));
    } catch (err: any) {
      const data = err?.response?.data;
      const msg = data?.message || err?.message || 'Failed to submit employee onboarding.';
      if (err?.response?.status === 409 || data?.isDuplicate) {
        setDuplicateInfo({
          isDuplicate: true,
          reason: Array.isArray(msg) ? msg.join(', ') : msg,
          matchField: data?.matchField,
          matchedRecord: data?.matchedRecord,
        });
      }
      setSubmitError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const openDetails = (item: any) => {
    setViewingSubmission(item);
    setStageNote('');
    setStageActionError(null);
  };

  const handleCertify = async (submissionId: string, notesOverride?: string) => {
    setStageActionError(null);
    try {
      setIsProcessingStage(true);
      const res = await api.post(`/hr-onboarding/${submissionId}/certify`, {
        certifyNotes: (notesOverride ?? stageNote).trim(),
      });
      const updated = res.data;
      setSubmissions((prev) => prev.map((s) => (s.id === submissionId ? updated : s)));
      if (viewingSubmission?.id === submissionId) {
        setViewingSubmission(null);
      }
      setSubmitSuccess(
        `Certified "${updated.name}"! Forwarded to Dilini (HOD HR) for final authorization.`,
      );
      setStageNote('');
      window.dispatchEvent(new CustomEvent('sci:notifications-updated'));
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to certify submission.';
      setStageActionError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsProcessingStage(false);
    }
  };

  const handleAuthorize = async (submissionId: string, notesOverride?: string) => {
    setStageActionError(null);
    try {
      setIsProcessingStage(true);
      const res = await api.post(`/hr-onboarding/${submissionId}/authorize`, {
        authorizeNotes: (notesOverride ?? stageNote).trim(),
      });
      const updated = res.data;
      setSubmissions((prev) => prev.map((s) => (s.id === submissionId ? updated : s)));
      if (viewingSubmission?.id === submissionId) {
        setViewingSubmission(null);
      }
      setSubmitSuccess(
        `Authorized "${updated.name}"! Forwarded to IT Admin for final review and IT asset assignment.`,
      );
      setStageNote('');
      window.dispatchEvent(new CustomEvent('sci:notifications-updated'));
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to authorize submission.';
      setStageActionError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsProcessingStage(false);
    }
  };

  const handleReturnSubmission = async (submissionId: string, notesOverride?: string) => {
    setStageActionError(null);
    const noteText = (notesOverride ?? stageNote).trim();
    if (!noteText) {
      setStageActionError('Please enter a reason/note before returning the submission to HR.');
      return;
    }
    try {
      setIsProcessingStage(true);
      const res = await api.post(`/hr-onboarding/${submissionId}/reject`, {
        reviewNotes: noteText,
      });
      const updated = res.data;
      setSubmissions((prev) => prev.map((s) => (s.id === submissionId ? updated : s)));
      if (viewingSubmission?.id === submissionId) {
        setViewingSubmission(null);
      }
      setSubmitSuccess(`Returned "${updated.name}" to the HR Enterer for corrections.`);
      setStageNote('');
      window.dispatchEvent(new CustomEvent('sci:notifications-updated'));
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to return submission.';
      setStageActionError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsProcessingStage(false);
    }
  };

  const handleLoadForResubmit = (item: any) => {
    setForm({
      name: item.name || '',
      shortName: item.shortName || '',
      epfNo: item.epfNo || '',
      email: item.email || '',
      company: item.company || 'SCI',
      department: item.department || '',
      designation: item.designation || '',
      assignedHod: item.assignedHod && item.assignedHod !== '-' ? item.assignedHod : '',
      immediateSupervisor: item.immediateSupervisor || '',
      nic: item.nic || '',
      gender: item.gender && item.gender !== '—' ? item.gender : 'Male',
      joinedDate: item.joinedDate || new Date().toISOString().split('T')[0],
      phone: item.phone || '',
      workLocation: item.workLocation || '',
      equipmentNeeded: Array.isArray(item.equipmentNeeded) ? item.equipmentNeeded : [],
      notes: item.notes || '',
    });
    setViewingSubmission(null);
    setSubmitError(null);
    setSubmitSuccess(`Loaded "${item.name}" into the form for correction & resubmission.`);
  };

  const filteredSubmissions = useMemo(() => {
    return submissions.filter((s) => {
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'PENDING_ADMIN_REVIEW') {
          if (s.status !== 'PENDING_ADMIN_REVIEW' && s.status !== 'PENDING_REVIEW') return false;
        } else if (s.status !== statusFilter) {
          return false;
        }
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          (s.name || '').toLowerCase().includes(q) ||
          (s.nic || '').toLowerCase().includes(q) ||
          (s.epfNo || '').toLowerCase().includes(q) ||
          (s.email || '').toLowerCase().includes(q) ||
          (s.company || '').toLowerCase().includes(q) ||
          (s.department || '').toLowerCase().includes(q) ||
          (s.submittedByName || '').toLowerCase().includes(q) ||
          (s.certifiedByName || '').toLowerCase().includes(q) ||
          (s.authorizedByName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [submissions, statusFilter, searchQuery]);

  const pendingCertCount = submissions.filter((s) => s.status === 'PENDING_CERTIFICATION').length;
  const pendingHodCount = submissions.filter((s) => s.status === 'PENDING_HOD_AUTH').length;
  const pendingAdminCount = submissions.filter(
    (s) => s.status === 'PENDING_ADMIN_REVIEW' || s.status === 'PENDING_REVIEW',
  ).length;
  const admittedCount = submissions.filter((s) => s.status === 'ADMITTED').length;
  const rejectedCount = submissions.filter((s) => s.status === 'REJECTED').length;

  const myActionQueue = useMemo(() => {
    if (activeHrRole === 'CERTIFIER') {
      return submissions.filter((s) => s.status === 'PENDING_CERTIFICATION');
    }
    if (activeHrRole === 'AUTHORIZER') {
      return submissions.filter((s) => s.status === 'PENDING_HOD_AUTH');
    }
    return [];
  }, [submissions, activeHrRole]);

  if (serverAuthorized === false && !clientAuthorized) {
    return (
      <div className="p-8 max-w-xl mx-auto text-center space-y-3">
        <ShieldCheck className="w-12 h-12 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Restricted HR Onboarding Workspace</h2>
        <p className="text-xs text-slate-500">
          This module is restricted to HR Enterers (Anuki, Chenuki, Shavinda), HR Certifiers (Ruchini, Kavindu), HOD HR (Dilini), and IT Administrators.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6 font-['Inter',sans-serif]">
      {/* Hero Banner & 4-Stage Pipeline */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 border border-emerald-800/60 rounded-2xl p-5 sm:p-6 text-white shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-800/80 text-emerald-200 text-xs font-semibold border border-emerald-600/40">
                <UserPlus className="w-3.5 h-3.5 text-emerald-300" />
                <span>HR Onboarding Desk • 4-Stage Approval Workflow</span>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-amber-200 text-[11px] font-bold border border-white/15">
                <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />
                {getHrOnboardingRoleLabel(activeHrRole)}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              New Employee Onboarding &amp; Authorization
            </h1>
            <p className="text-xs text-emerald-100/80 max-w-2xl mt-1 leading-relaxed">
              Structured approval chain: HR Enterers submit new joiner details, Certifiers verify accuracy, HOD HR authorizes onboarding, and IT Admin admits staff &amp; assigns IT assets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={fetchData}
              isLoading={isLoading}
              className="bg-slate-900/80 border-slate-700 text-slate-200 hover:bg-slate-800 hover:text-white text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
            </Button>
          </div>
        </div>

        {/* 4-Stage Workflow Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 mt-4 pt-4 border-t border-white/10 text-[11px]">
          <div
            className={`rounded-xl p-2.5 border ${
              activeHrRole === 'ENTERER'
                ? 'bg-emerald-500/20 border-emerald-400/60'
                : 'bg-slate-950/40 border-white/10'
            }`}
          >
            <div className="flex items-center justify-between text-emerald-300 font-bold uppercase text-[10px]">
              <span>1. Enterer</span>
              <ArrowRight className="w-3 h-3 opacity-60 hidden lg:block" />
            </div>
            <p className="text-white font-semibold mt-0.5">Anuki • Chenuki • Shavinda</p>
            <p className="text-emerald-100/70 text-[10px]">Enters &amp; submits joiner data</p>
          </div>

          <div
            className={`rounded-xl p-2.5 border ${
              activeHrRole === 'CERTIFIER'
                ? 'bg-purple-500/25 border-purple-400/60'
                : 'bg-slate-950/40 border-white/10'
            }`}
          >
            <div className="flex items-center justify-between text-purple-300 font-bold uppercase text-[10px]">
              <span>2. Certifier ({pendingCertCount})</span>
              <ArrowRight className="w-3 h-3 opacity-60 hidden lg:block" />
            </div>
            <p className="text-white font-semibold mt-0.5">Ruchini • Kavindu</p>
            <p className="text-emerald-100/70 text-[10px]">Verifies &amp; certifies entry</p>
          </div>

          <div
            className={`rounded-xl p-2.5 border ${
              activeHrRole === 'AUTHORIZER'
                ? 'bg-amber-500/25 border-amber-400/60'
                : 'bg-slate-950/40 border-white/10'
            }`}
          >
            <div className="flex items-center justify-between text-amber-300 font-bold uppercase text-[10px]">
              <span>3. HOD HR ({pendingHodCount})</span>
              <ArrowRight className="w-3 h-3 opacity-60 hidden lg:block" />
            </div>
            <p className="text-white font-semibold mt-0.5">Dilini (Head of HR)</p>
            <p className="text-emerald-100/70 text-[10px]">Authorizes certified joiner</p>
          </div>

          <div
            className={`rounded-xl p-2.5 border ${
              activeHrRole === 'IT_ADMIN'
                ? 'bg-blue-500/25 border-blue-400/60'
                : 'bg-slate-950/40 border-white/10'
            }`}
          >
            <div className="flex items-center justify-between text-blue-300 font-bold uppercase text-[10px]">
              <span>4. IT Admin ({pendingAdminCount})</span>
              <CheckCircle2 className="w-3 h-3 opacity-70" />
            </div>
            <p className="text-white font-semibold mt-0.5">IT Admin / Manager</p>
            <p className="text-emerald-100/70 text-[10px]">Reviews, admits &amp; assigns assets</p>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mt-3 text-xs">
          <div className="bg-slate-950/40 rounded-xl p-2.5 border border-white/10">
            <span className="text-[10px] text-purple-300 uppercase font-bold block">
              Pending Certify
            </span>
            <span className="text-lg font-bold text-white">{pendingCertCount}</span>
          </div>
          <div className="bg-slate-950/40 rounded-xl p-2.5 border border-white/10">
            <span className="text-[10px] text-amber-300 uppercase font-bold block">
              Pending HOD Auth
            </span>
            <span className="text-lg font-bold text-amber-200">{pendingHodCount}</span>
          </div>
          <div className="bg-slate-950/40 rounded-xl p-2.5 border border-white/10">
            <span className="text-[10px] text-blue-300 uppercase font-bold block">
              Pending IT Admin
            </span>
            <span className="text-lg font-bold text-blue-200">{pendingAdminCount}</span>
          </div>
          <div className="bg-slate-950/40 rounded-xl p-2.5 border border-white/10">
            <span className="text-[10px] text-emerald-300 uppercase font-bold block">
              Admitted to Staff
            </span>
            <span className="text-lg font-bold text-emerald-300">{admittedCount}</span>
          </div>
          <div className="bg-slate-950/40 rounded-xl p-2.5 border border-white/10">
            <span className="text-[10px] text-rose-300 uppercase font-bold block">
              Returned
            </span>
            <span className="text-lg font-bold text-rose-300">{rejectedCount}</span>
          </div>
        </div>
      </div>

      {stageActionError && !viewingSubmission && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{stageActionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setStageActionError(null)}
            className="text-rose-700 hover:text-rose-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {submitSuccess && !canEnterData && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{submitSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setSubmitSuccess(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Enterer Form OR Certifier / Authorizer Action Queue */}
        {canEnterData ? (
          <Card className="xl:col-span-7 shadow-sm border-slate-200">
            <CardHeader className="border-b border-slate-100 bg-slate-50/70 py-3.5">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-emerald-600" />
                <span>Enter New Employee Onboarding (Stage 1)</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                {duplicateInfo?.isDuplicate && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border-2 border-rose-300 text-rose-900 space-y-1.5">
                    <div className="flex items-center gap-2 font-bold text-xs text-rose-800">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>Duplicate Employee Detected — Already Admitted / Submitted!</span>
                    </div>
                    <p className="text-[11px] leading-relaxed">{duplicateInfo.reason}</p>
                    {duplicateInfo.matchedRecord && (
                      <div className="text-[10px] font-mono bg-white/80 border border-rose-200 rounded-lg px-2.5 py-1.5 text-rose-900">
                        Existing Record: <strong>{duplicateInfo.matchedRecord.name}</strong> •{' '}
                        {duplicateInfo.matchedRecord.company || 'SCI'} •{' '}
                        {duplicateInfo.matchedRecord.department || '—'}
                        {duplicateInfo.matchedRecord.nic ? ` • NIC: ${duplicateInfo.matchedRecord.nic}` : ''}
                        {duplicateInfo.matchedRecord.epfNo ? ` • EPF: ${duplicateInfo.matchedRecord.epfNo}` : ''}
                        {duplicateInfo.matchedRecord.email ? ` • ${duplicateInfo.matchedRecord.email}` : ''}
                      </div>
                    )}
                  </div>
                )}

                {submitError && !duplicateInfo?.isDuplicate && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2">
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                {submitSuccess && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{submitSuccess}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                      placeholder="Employee full legal name"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Preferred / Short Name
                    </label>
                    <input
                      type="text"
                      value={form.shortName}
                      onChange={(e) => setForm((s) => ({ ...s, shortName: e.target.value }))}
                      placeholder="Optional (e.g. R G Dushmantha Kasun)"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      NIC / Passport Number *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.nic}
                      onChange={(e) => setForm((s) => ({ ...s, nic: e.target.value }))}
                      placeholder="e.g. 199912345678 or 921750757V"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      EPF Number
                    </label>
                    <input
                      type="text"
                      value={form.epfNo}
                      onChange={(e) => setForm((s) => ({ ...s, epfNo: e.target.value }))}
                      placeholder="e.g. 245 (or leave blank if pending)"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Working Email
                    </label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))}
                      placeholder="name@steradiancapital.com (if created)"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Designation *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.designation}
                      onChange={(e) => setForm((s) => ({ ...s, designation: e.target.value }))}
                      placeholder="e.g. Executive - Finance, Assistant Manager"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Company *
                    </label>
                    <input
                      type="text"
                      required
                      list="hr-onboarding-company-list"
                      value={form.company}
                      onChange={(e) => {
                        const nextComp = e.target.value;
                        const info = getDepartmentInfo(nextComp, form.department);
                        setForm((s) => ({
                          ...s,
                          company: nextComp,
                          assignedHod: info?.hod && info.hod !== 'Not specified' ? info.hod : s.assignedHod,
                        }));
                      }}
                      placeholder="e.g. SCI, Mulberry, W15 Weligama..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Department *
                    </label>
                    <input
                      type="text"
                      required
                      list="hr-onboarding-dept-list"
                      value={form.department}
                      onChange={(e) => {
                        const nextDept = e.target.value;
                        const info = getDepartmentInfo(form.company, nextDept);
                        setForm((s) => ({
                          ...s,
                          department: nextDept,
                          assignedHod: info?.hod && info.hod !== 'Not specified' ? info.hod : s.assignedHod,
                        }));
                      }}
                      placeholder="e.g. Finance, Human Resource, IT"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Assigned HOD
                    </label>
                    <PersonAutocomplete
                      value={form.assignedHod}
                      onChange={(val) => setForm((s) => ({ ...s, assignedHod: val }))}
                      suggestions={leadershipSuggestions}
                      placeholder="Type HOD name to auto-suggest..."
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Immediate Supervisor
                    </label>
                    <PersonAutocomplete
                      value={form.immediateSupervisor}
                      onChange={(val) => setForm((s) => ({ ...s, immediateSupervisor: val }))}
                      suggestions={leadershipSuggestions}
                      placeholder="Type supervisor name (optional)..."
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Gender</label>
                      <select
                        value={form.gender}
                        onChange={(e) => setForm((s) => ({ ...s, gender: e.target.value }))}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Joined Date *
                      </label>
                      <input
                        type="date"
                        required
                        value={form.joinedDate}
                        onChange={(e) => setForm((s) => ({ ...s, joinedDate: e.target.value }))}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-mono text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Contact Phone
                      </label>
                      <input
                        type="text"
                        value={form.phone}
                        onChange={(e) => setForm((s) => ({ ...s, phone: e.target.value }))}
                        placeholder="07X XXX XXXX"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-mono text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Work Location
                      </label>
                      <input
                        type="text"
                        value={form.workLocation}
                        onChange={(e) => setForm((s) => ({ ...s, workLocation: e.target.value }))}
                        placeholder="e.g. Colombo HQ"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                    IT Assets / Equipment Required
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {EQUIPMENT_OPTIONS.map((item) => {
                      const active = form.equipmentNeeded.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleEquipment(item)}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Onboarding Notes for Certifier / HOD HR / IT Admin
                  </label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm((s) => ({ ...s, notes: e.target.value }))}
                    placeholder="Any special software, seating, reporting line, or laptop requirement notes..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>

                <datalist id="hr-onboarding-company-list">
                  {companyOptions.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <datalist id="hr-onboarding-dept-list">
                  {departmentOptions.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] text-slate-400">
                    {isCheckingDuplicate
                      ? 'Checking for duplicate staff records...'
                      : 'Sends to HR Certifiers (Ruchini & Kavindu) upon submit'}
                  </span>
                  <Button
                    type="submit"
                    variant="primary"
                    isLoading={isSubmitting}
                    disabled={Boolean(duplicateInfo?.isDuplicate) || isSubmitting}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-5"
                  >
                    <Send className="w-3.5 h-3.5 mr-1.5" />
                    Submit for HR Certification
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        ) : (
          /* LEFT for Certifiers (Ruchini, Kavindu) or Authorizer (Dilini HOD HR) */
          <Card className="xl:col-span-7 shadow-sm border-slate-200">
            <CardHeader className="border-b border-slate-100 bg-slate-50/70 py-3.5">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                {activeHrRole === 'AUTHORIZER' ? (
                  <>
                    <Award className="w-4 h-4 text-amber-600" />
                    <span>Pending Your HOD HR Authorization ({myActionQueue.length})</span>
                  </>
                ) : (
                  <>
                    <ClipboardCheck className="w-4 h-4 text-purple-600" />
                    <span>Pending Your HR Certification ({myActionQueue.length})</span>
                  </>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0 divide-y divide-slate-100">
              {isLoading ? (
                <div className="p-10 text-center text-xs text-slate-400">Loading action queue...</div>
              ) : myActionQueue.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <CheckCircle2 className="w-9 h-9 text-emerald-400 mx-auto" />
                  <p className="text-xs font-semibold text-slate-700">
                    {activeHrRole === 'AUTHORIZER'
                      ? 'No Certified Submissions Pending Authorization'
                      : 'No New Submissions Pending Certification'}
                  </p>
                  <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                    {activeHrRole === 'AUTHORIZER'
                      ? 'Once Ruchini or Kavindu certifies a new joiner submission, it will appear here for your HOD HR authorization.'
                      : 'New employee entries submitted by Anuki, Chenuki, or Shavinda will appear here for your certification.'}
                  </p>
                </div>
              ) : (
                myActionQueue.map((item) => (
                  <div key={item.id} className="p-4 space-y-2.5 text-xs hover:bg-slate-50/70">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900">{item.name}</p>
                        <p className="text-[11px] text-slate-600">
                          {item.designation} • <strong>{item.company}</strong> ({item.department})
                        </p>
                      </div>
                      {getStatusBadge(item.status)}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] bg-slate-50 p-2.5 rounded-xl border border-slate-200/80 font-mono">
                      <span>NIC: {item.nic || '—'}</span>
                      <span>EPF: {item.epfNo || '—'}</span>
                      <span>Joined: {item.joinedDate || '—'}</span>
                      {item.email && <span className="col-span-2 sm:col-span-3 text-blue-700">{item.email}</span>}
                    </div>

                    {Array.isArray(item.equipmentNeeded) && item.equipmentNeeded.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                        <span className="font-bold text-slate-600">Equipment:</span>
                        {item.equipmentNeeded.map((eq: string) => (
                          <span
                            key={eq}
                            className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold"
                          >
                            {eq}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="text-[11px] text-slate-500 space-y-0.5">
                      <p>
                        Entered by <strong className="text-slate-700">{item.submittedByName}</strong> •{' '}
                        {item.submittedAt ? new Date(item.submittedAt).toLocaleString() : ''}
                      </p>
                      {item.certifiedByName && (
                        <p>
                          Certified by <strong className="text-purple-700">{item.certifiedByName}</strong> •{' '}
                          {item.certifiedAt ? new Date(item.certifiedAt).toLocaleString() : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openDetails(item)}
                        className="text-xs"
                      >
                        <Eye className="w-3.5 h-3.5 mr-1" /> Review Details / Return
                      </Button>
                      {activeHrRole === 'CERTIFIER' && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isProcessingStage}
                          onClick={() => handleCertify(item.id, '')}
                          className="bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5 mr-1" /> Certify &amp; Send to HOD HR
                        </Button>
                      )}
                      {activeHrRole === 'AUTHORIZER' && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isProcessingStage}
                          onClick={() => handleAuthorize(item.id, '')}
                          className="bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold"
                        >
                          <Award className="w-3.5 h-3.5 mr-1" /> Authorize &amp; Send to IT Admin
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        )}

        {/* RIGHT: Shared HR Team Admission Tracker */}
        <Card className="xl:col-span-5 shadow-sm border-slate-200">
          <CardHeader className="border-b border-slate-100 bg-slate-50/70 py-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" />
                <span>All Onboarding Submissions ({submissions.length})</span>
              </CardTitle>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, NIC, EPF, enterer, certifier..."
                  className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-800"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 font-medium"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING_CERTIFICATION">Pending Certification ({pendingCertCount})</option>
                <option value="PENDING_HOD_AUTH">Pending HOD HR Auth ({pendingHodCount})</option>
                <option value="PENDING_ADMIN_REVIEW">Pending IT Admin ({pendingAdminCount})</option>
                <option value="ADMITTED">Admitted ({admittedCount})</option>
                <option value="REJECTED">Returned ({rejectedCount})</option>
              </select>
            </div>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
            {isLoading ? (
              <div className="p-10 text-center text-xs text-slate-400">
                Loading HR onboarding log...
              </div>
            ) : filteredSubmissions.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-600">No Onboarding Submissions Found</p>
                <p className="text-[11px] text-slate-400">
                  Submissions from Anuki, Chenuki, and Shavinda will appear here across all approval stages.
                </p>
              </div>
            ) : (
              filteredSubmissions.map((item) => (
                <div
                  key={item.id}
                  onClick={() => openDetails(item)}
                  className="p-3.5 hover:bg-slate-50 transition-colors cursor-pointer space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{item.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {item.designation} • <strong>{item.company}</strong> ({item.department})
                      </p>
                    </div>
                    {getStatusBadge(item.status)}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-slate-500">
                    <span>NIC: {item.nic || '—'}</span>
                    {item.epfNo && <span>EPF: #{item.epfNo}</span>}
                    {item.email && <span>{item.email}</span>}
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1">
                    <span className="truncate">
                      Entered by <strong className="text-slate-600">{item.submittedByName}</strong>
                      {item.certifiedByName ? ` → Cert: ${item.certifiedByName}` : ''}
                      {item.authorizedByName ? ` → Auth: ${item.authorizedByName}` : ''}
                    </span>
                    <span className="inline-flex items-center gap-1 text-blue-600 font-semibold shrink-0 ml-2">
                      <Eye className="w-3 h-3" /> Details
                    </span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Preview & Stage Action Modal */}
      {viewingSubmission && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">{viewingSubmission.name}</h3>
                  {getStatusBadge(viewingSubmission.status)}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {viewingSubmission.designation} • {viewingSubmission.company} ({viewingSubmission.department})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingSubmission(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div><span className="text-[10px] text-slate-400 block">NIC / Passport</span><strong className="font-mono">{viewingSubmission.nic || '—'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">EPF No</span><strong className="font-mono">{viewingSubmission.epfNo || '—'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">Joined Date</span><strong>{viewingSubmission.joinedDate || '—'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">Email</span><strong className="font-mono break-all">{viewingSubmission.email || '—'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">Gender</span><strong>{viewingSubmission.gender || '—'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">Assigned HOD</span><strong>{viewingSubmission.assignedHod || '—'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">Supervisor</span><strong>{viewingSubmission.immediateSupervisor || '—'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">Phone</span><strong className="font-mono">{viewingSubmission.phone || '—'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">Location</span><strong>{viewingSubmission.workLocation || '—'}</strong></div>
              </div>

              {Array.isArray(viewingSubmission.equipmentNeeded) && viewingSubmission.equipmentNeeded.length > 0 && (
                <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 flex items-center gap-2 flex-wrap text-[11px]">
                  <strong className="text-blue-950">IT Equipment Needed:</strong>
                  {viewingSubmission.equipmentNeeded.map((eq: string) => (
                    <span key={eq} className="px-2 py-0.5 rounded bg-white border border-blue-200 text-blue-800 font-semibold">
                      {eq}
                    </span>
                  ))}
                </div>
              )}

              {viewingSubmission.notes && (
                <div className="text-[11px] bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  <strong>HR Notes:</strong> {viewingSubmission.notes}
                </div>
              )}

              {/* 4-Stage Audit Trail */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-[11px]">
                <div className="font-bold text-slate-700 uppercase text-[10px]">Approval Audit Trail</div>
                <div>
                  <span className="font-semibold text-emerald-700">1. Entered:</span>{' '}
                  {viewingSubmission.submittedByName || '—'}{' '}
                  {viewingSubmission.submittedAt ? `(${new Date(viewingSubmission.submittedAt).toLocaleString()})` : ''}
                </div>
                <div>
                  <span className="font-semibold text-purple-700">2. Certified:</span>{' '}
                  {viewingSubmission.certifiedByName
                    ? `${viewingSubmission.certifiedByName} (${new Date(viewingSubmission.certifiedAt).toLocaleString()})${viewingSubmission.certifyNotes ? ` — "${viewingSubmission.certifyNotes}"` : ''}`
                    : 'Pending Ruchini / Kavindu'}
                </div>
                <div>
                  <span className="font-semibold text-amber-700">3. Authorized (HOD HR):</span>{' '}
                  {viewingSubmission.authorizedByName
                    ? `${viewingSubmission.authorizedByName} (${new Date(viewingSubmission.authorizedAt).toLocaleString()})${viewingSubmission.authorizeNotes ? ` — "${viewingSubmission.authorizeNotes}"` : ''}`
                    : 'Pending Dilini (HOD HR)'}
                </div>
                <div>
                  <span className="font-semibold text-blue-700">4. IT Admin Admission:</span>{' '}
                  {viewingSubmission.status === 'ADMITTED'
                    ? `${viewingSubmission.reviewedByName} (${new Date(viewingSubmission.reviewedAt).toLocaleString()})`
                    : viewingSubmission.status === 'REJECTED'
                    ? `Returned by ${viewingSubmission.reviewedByName}: ${viewingSubmission.reviewNotes}`
                    : 'Pending IT Admin Review & Asset Assignment'}
                </div>
              </div>

              {/* Action Controls for Active Stage */}
              {((viewingSubmission.status === 'PENDING_CERTIFICATION' && canCertify) ||
                (viewingSubmission.status === 'PENDING_HOD_AUTH' && canAuthorize)) && (
                <div className="space-y-2 pt-1">
                  <label className="block text-[11px] font-bold text-slate-700">
                    {viewingSubmission.status === 'PENDING_CERTIFICATION'
                      ? 'Certification Notes (optional for Certify, required to Return)'
                      : 'HOD Authorization Notes (optional for Authorize, required to Return)'}
                  </label>
                  <input
                    type="text"
                    value={stageNote}
                    onChange={(e) => setStageNote(e.target.value)}
                    placeholder="Add remarks or correction instructions..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              )}

              {stageActionError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-semibold">
                  {stageActionError}
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2 flex-wrap">
              <div>
                {viewingSubmission.status === 'REJECTED' && canEnterData && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleLoadForResubmit(viewingSubmission)}
                    className="border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-xs font-semibold"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Load into Form to Resubmit
                  </Button>
                )}
                {((viewingSubmission.status === 'PENDING_CERTIFICATION' && canCertify) ||
                  (viewingSubmission.status === 'PENDING_HOD_AUTH' && canAuthorize)) && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isProcessingStage}
                    onClick={() => handleReturnSubmission(viewingSubmission.id)}
                    className="border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold"
                  >
                    Return / Reject
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setViewingSubmission(null)}>
                  Close
                </Button>
                {viewingSubmission.status === 'PENDING_CERTIFICATION' && canCertify && (
                  <Button
                    size="sm"
                    isLoading={isProcessingStage}
                    onClick={() => handleCertify(viewingSubmission.id)}
                    className="bg-purple-600 hover:bg-purple-500 text-white font-semibold"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 mr-1.5" />
                    Certify &amp; Send to HOD HR
                  </Button>
                )}
                {viewingSubmission.status === 'PENDING_HOD_AUTH' && canAuthorize && (
                  <Button
                    size="sm"
                    isLoading={isProcessingStage}
                    onClick={() => handleAuthorize(viewingSubmission.id)}
                    className="bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                  >
                    <Award className="w-3.5 h-3.5 mr-1.5" />
                    Authorize &amp; Send to IT Admin
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
