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
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { PersonAutocomplete, PersonSuggestion } from '../../components/ui/person-autocomplete';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { COMPANY_DEPARTMENT_DATA, getDepartmentInfo } from '../../data/company-departments';
import staffDirectoryData from '../../data/staff-directory.json';
import { isHrOnboardingAuthorized } from '../../data/hr-onboarding-config';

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
  notes: string;
}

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
  notes: '',
};

export function HrOnboardingPage() {
  const { user } = useAuthStore();
  const [serverAuthorized, setServerAuthorized] = useState<boolean | null>(null);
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

  // Queue filters & preview
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING_REVIEW' | 'ADMITTED' | 'REJECTED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewingSubmission, setViewingSubmission] = useState<any | null>(null);

  const clientAuthorized = isHrOnboardingAuthorized(user);

  const fetchData = async () => {
    try {
      setIsLoading(true);
      const accessRes = await api.get('/hr-onboarding/access').catch(() => ({ data: { authorized: false } }));
      const isAllowed = Boolean(accessRes.data?.authorized || clientAuthorized);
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
  }, []);

  // Debounced live duplicate check across HR submissions, Firestore directory & baseline roster
  useEffect(() => {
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
  }, [form.name, form.nic, form.epfNo, form.email, form.company]);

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
        `New member "${created.name}" submitted successfully! IT Administrators have been notified to review and admit them into the Corporate Staff & Asset Directory.`,
      );
      setForm({
        ...EMPTY_ONBOARDING_FORM,
        joinedDate: new Date().toISOString().split('T')[0],
      });
      setDuplicateInfo(null);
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

  const filteredSubmissions = useMemo(() => {
    return submissions.filter((s) => {
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          (s.name || '').toLowerCase().includes(q) ||
          (s.nic || '').toLowerCase().includes(q) ||
          (s.epfNo || '').toLowerCase().includes(q) ||
          (s.email || '').toLowerCase().includes(q) ||
          (s.company || '').toLowerCase().includes(q) ||
          (s.department || '').toLowerCase().includes(q) ||
          (s.submittedByName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [submissions, statusFilter, searchQuery]);

  const pendingCount = submissions.filter((s) => s.status === 'PENDING_REVIEW').length;
  const admittedCount = submissions.filter((s) => s.status === 'ADMITTED').length;
  const rejectedCount = submissions.filter((s) => s.status === 'REJECTED').length;

  if (serverAuthorized === false && !clientAuthorized) {
    return (
      <div className="p-8 max-w-xl mx-auto text-center space-y-3">
        <ShieldCheck className="w-12 h-12 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Restricted HR Onboarding Workspace</h2>
        <p className="text-xs text-slate-500">
          This module is restricted to authorized HR Onboarding coordinators (Anuki Wirasinha, Chenuki Harischandra, and Imalka Shavinda) and IT Administrators.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6 font-['Inter',sans-serif]">
      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 border border-emerald-800/60 rounded-2xl p-5 sm:p-6 text-white shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-800/80 text-emerald-200 text-xs font-semibold mb-2 border border-emerald-600/40">
              <UserPlus className="w-3.5 h-3.5 text-emerald-300" />
              <span>HR Onboarding Desk • Shared Admission Queue</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              New Employee Onboarding &amp; Staff Admission
            </h1>
            <p className="text-xs text-emerald-100/80 max-w-2xl mt-1 leading-relaxed">
              Submit new joiner details for Admin verification and admission into the Corporate Staff &amp; Asset Directory. Duplicate submissions across the 3 HR coordinators are automatically detected and prevented.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="bg-slate-950/50 border border-white/10 rounded-xl px-3.5 py-2 text-xs">
              <span className="text-[10px] text-emerald-300 uppercase font-bold block">
                Authorized HR Team
              </span>
              <span className="text-[11px] text-white font-medium">
                Anuki • Chenuki • Shavinda
              </span>
            </div>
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

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 mt-4 pt-4 border-t border-white/10 text-xs">
          <div className="bg-slate-950/40 rounded-xl p-3 border border-white/10">
            <span className="text-[10px] text-amber-300 uppercase font-bold block">
              Pending Admin Review
            </span>
            <span className="text-xl font-bold text-white">{pendingCount}</span>
          </div>
          <div className="bg-slate-950/40 rounded-xl p-3 border border-white/10">
            <span className="text-[10px] text-emerald-300 uppercase font-bold block">
              Admitted to Staff
            </span>
            <span className="text-xl font-bold text-emerald-300">{admittedCount}</span>
          </div>
          <div className="bg-slate-950/40 rounded-xl p-3 border border-white/10">
            <span className="text-[10px] text-rose-300 uppercase font-bold block">
              Returned / Rejected
            </span>
            <span className="text-xl font-bold text-rose-300">{rejectedCount}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Onboarding Admission Form */}
        <Card className="xl:col-span-7 shadow-sm border-slate-200">
          <CardHeader className="border-b border-slate-100 bg-slate-50/70 py-3.5">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-emerald-600" />
              <span>Report New Employee Admission</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5">
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {/* Live Duplicate Warning */}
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
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Onboarding Notes for IT Admin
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
                    : 'Notifies IT Admin in Corporate Staff & Asset Directory upon submit'}
                </span>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={isSubmitting}
                  disabled={Boolean(duplicateInfo?.isDuplicate) || isSubmitting}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-5"
                >
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                  Submit New Member to Admin
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* RIGHT: Shared HR Team Admission Tracker */}
        <Card className="xl:col-span-5 shadow-sm border-slate-200">
          <CardHeader className="border-b border-slate-100 bg-slate-50/70 py-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" />
                <span>Shared HR Submissions ({submissions.length})</span>
              </CardTitle>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, NIC, EPF, HR submitter..."
                  className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-800"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 font-medium"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING_REVIEW">Pending Review ({pendingCount})</option>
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
                  Submitted employees from Anuki, Chenuki, and Imalka will appear here in real time.
                </p>
              </div>
            ) : (
              filteredSubmissions.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setViewingSubmission(item)}
                  className="p-3.5 hover:bg-slate-50 transition-colors cursor-pointer space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{item.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {item.designation} • <strong>{item.company}</strong> ({item.department})
                      </p>
                    </div>
                    {item.status === 'ADMITTED' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
                        <CheckCircle2 className="w-3 h-3" /> Admitted
                      </span>
                    ) : item.status === 'REJECTED' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 shrink-0">
                        <XCircle className="w-3 h-3" /> Returned
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                        <Clock className="w-3 h-3" /> Pending Admin
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-slate-500">
                    <span>NIC: {item.nic || '—'}</span>
                    {item.epfNo && <span>EPF: #{item.epfNo}</span>}
                    {item.email && <span>{item.email}</span>}
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1">
                    <span>
                      Submitted by <strong className="text-slate-600">{item.submittedByName}</strong> •{' '}
                      {item.submittedAt ? new Date(item.submittedAt).toLocaleDateString() : ''}
                    </span>
                    <span className="inline-flex items-center gap-1 text-blue-600 font-semibold">
                      <Eye className="w-3 h-3" /> Details
                    </span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Preview Modal */}
      {viewingSubmission && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{viewingSubmission.name}</h3>
                <p className="text-[11px] text-slate-500">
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
            <div className="p-5 space-y-3 text-xs">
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
              {viewingSubmission.notes && (
                <div className="text-[11px] bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  <strong>HR Notes:</strong> {viewingSubmission.notes}
                </div>
              )}
              {viewingSubmission.reviewNotes && (
                <div className="text-[11px] bg-amber-50 p-2.5 rounded-lg border border-amber-200 text-amber-900">
                  <strong>Admin Review ({viewingSubmission.reviewedByName}):</strong> {viewingSubmission.reviewNotes}
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setViewingSubmission(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
