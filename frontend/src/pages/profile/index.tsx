import React, { useEffect, useMemo, useState } from 'react';
import {
  User as UserIcon,
  Mail,
  Building2,
  Layers,
  Award,
  Laptop,
  ShieldCheck,
  Calendar,
  CreditCard,
  Hash,
  LogOut,
  Lock,
  CheckCircle2,
  AlertCircle,
  Phone,
  MapPin,
  UserCheck,
  Clock,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useWorkspaceStore } from '../../stores/workspace.store';
import staffDirectoryData from '../../data/staff-directory.json';
import { COMPANY_DEPARTMENT_DATA, getDepartmentInfo } from '../../data/company-departments';
import { isHrOnboardingAuthorized } from '../../data/hr-onboarding-config';

export function UserProfilePage() {
  const { user, logout } = useAuthStore();
  const { openTab } = useWorkspaceStore();

  const [liveUser, setLiveUser] = useState<any>(user);
  const [directoryOverride, setDirectoryOverride] = useState<any>(null);
  const [myHodInfo, setMyHodInfo] = useState<any>(null);
  const [assignedAssets, setAssignedAssets] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Change Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      try {
        setIsLoading(true);
        const [profileRes, hodRes, assetsRes] = await Promise.all([
          api.get('/users/me/profile').catch(() => ({ data: null })),
          api.get('/users/my-hod').catch(() => ({ data: null })),
          api.get('/assets').catch(() => ({ data: [] })),
        ]);

        if (!active) return;

        if (profileRes.data?.user) {
          setLiveUser(profileRes.data.user);
        }
        if (profileRes.data?.directoryOverride) {
          setDirectoryOverride(profileRes.data.directoryOverride);
        }
        if (hodRes.data) {
          setMyHodInfo(hodRes.data);
        }

        const u = profileRes.data?.user || user;
        const rawAssets = Array.isArray(assetsRes.data) ? assetsRes.data : [];
        const norm = (str: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const uNameNorm = norm(u?.displayName || `${u?.firstName || ''} ${u?.lastName || ''}`);
        const uEmail = String(u?.email || '').toLowerCase().trim();

        const mine = rawAssets.filter((a: any) => {
          const isActiveAlloc =
            a.allocationStatus === 'ASSIGNED_ACTIVE' ||
            (!a.allocationStatus && Boolean((a.assignedToName || '').trim()));
          if (!isActiveAlloc) return false;
          if (u?.id && a.assignedToId === u.id) return true;
          if (uEmail && a.assignedToEmail && a.assignedToEmail.toLowerCase() === uEmail) return true;
          if (uNameNorm && a.assignedToName && norm(a.assignedToName) === uNameNorm) return true;
          return false;
        });
        setAssignedAssets(mine);
      } finally {
        if (active) setIsLoading(false);
      }
    }
    loadProfile();
    return () => {
      active = false;
    };
  }, [user]);

  const matchedBaselineStaff = useMemo(() => {
    const u = liveUser || user;
    if (!u) return null;
    const norm = (str: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const uEmail = String(u.email || '').toLowerCase().trim();
    const uNameNorm = norm(u.displayName || `${u.firstName || ''} ${u.lastName || ''}`);

    return (
      (staffDirectoryData as any[]).find((s) => {
        if (uEmail && s.email && s.email.toLowerCase() === uEmail) return true;
        const sNorm = norm(s.name);
        const sShortNorm = norm(s.shortName || '');
        if (uNameNorm && sNorm && (sNorm === uNameNorm || sNorm.includes(uNameNorm) || uNameNorm.includes(sNorm))) {
          return true;
        }
        if (uNameNorm && sShortNorm && (sShortNorm === uNameNorm || sShortNorm.includes(uNameNorm) || uNameNorm.includes(sShortNorm))) {
          return true;
        }
        return false;
      }) || null
    );
  }, [liveUser, user]);

  const profile = useMemo(() => {
    const u = liveUser || user || {};
    const base = matchedBaselineStaff || {};
    const ov = directoryOverride || {};

    const fullName =
      ov.name ||
      u.displayName ||
      `${u.firstName || ''} ${u.lastName || ''}`.trim() ||
      base.name ||
      u.email ||
      'Staff Member';
    const shortName = ov.shortName || base.shortName || '';
    const company = ov.company || u.company || base.company || 'SCI';
    const department = ov.department || u.departmentName || base.department || 'General';
    const designation =
      ov.designation ||
      u.designation ||
      base.designation ||
      (u.role === 'SYSTEM_ADMIN'
        ? 'System Administrator'
        : u.role === 'IT_MANAGER'
        ? 'IT Manager'
        : u.role === 'HOD'
        ? 'Head of Department'
        : 'Staff Member');

    const deptInfo = getDepartmentInfo(company, department);
    const assignedHod =
      myHodInfo?.displayName ||
      (ov.assignedHod && ov.assignedHod !== '-' ? ov.assignedHod : '') ||
      (u.hodName && u.hodName !== '-' ? u.hodName : '') ||
      (base.assignedHod && base.assignedHod !== '-' ? base.assignedHod : '') ||
      (deptInfo?.hod && deptInfo.hod !== 'Not specified' ? deptInfo.hod : '') ||
      'Not Assigned';

    const normWords = (str: string) =>
      (str || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const isDeptHod =
      u.role === 'HOD' ||
      COMPANY_DEPARTMENT_DATA.some(
        (c) =>
          c.name.toLowerCase() === company.toLowerCase() &&
          c.departments.some(
            (d) =>
              d.isConfirmed &&
              d.hod
                .split('/')
                .some((p) => {
                  const pWords = normWords(p).split(' ').filter((w) => w.length > 1);
                  const fWords = normWords(fullName).split(' ').filter((w) => w.length > 1);
                  return pWords.length > 0 && pWords.every((w) => fWords.includes(w));
                }),
          ),
      );

    return {
      fullName,
      shortName,
      email: u.email || ov.email || base.email || '—',
      role: u.role || 'EMPLOYEE',
      company,
      department,
      designation,
      epfNo: ov.epfNo || u.epfNo || base.epfNo || '—',
      nic: ov.nic || u.nic || base.nic || '—',
      gender: ov.gender || u.gender || base.gender || '—',
      joinedDate:
        ov.joinedDate ||
        base.joinedDate ||
        (u.createdAt ? String(u.createdAt).split('T')[0] : '—'),
      assignedHod,
      hodEmail: myHodInfo?.email || '',
      immediateSupervisor: ov.immediateSupervisor || base.immediateSupervisor || '—',
      phone: ov.phone || u.phone || '—',
      workLocation: ov.workLocation || '—',
      lastLogin: u.lastLogin || null,
      isActive: u.isActive !== false,
      isDirector: /\bdirector\b/i.test(designation),
      isDeptHod,
      isHrOnboarding: isHrOnboardingAuthorized(u),
    };
  }, [liveUser, user, matchedBaselineStaff, directoryOverride, myHodInfo]);

  const initials = profile.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p: string) => p[0]?.toUpperCase() || '')
    .join('') || 'U';

  const roleLabel: Record<string, string> = {
    SYSTEM_ADMIN: 'System Administrator',
    IT_MANAGER: 'IT Manager',
    IT_ASSISTANT: 'IT Support Assistant',
    HOD: 'Head of Department (HOD)',
    EMPLOYEE: 'Employee',
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    try {
      setIsChangingPassword(true);
      await api.post('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      setPasswordSuccess('Password updated successfully!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to update password.';
      setPasswordError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-6 font-['Inter',sans-serif]">
      {/* Profile Hero Header */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-indigo-900/50 rounded-2xl p-6 text-white shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center text-white text-xl font-bold shadow-lg border-2 border-white/20 shrink-0">
              {initials}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                  {profile.fullName}
                </h1>
                {profile.shortName && (
                  <span className="text-xs text-slate-300 font-medium">
                    ({profile.shortName})
                  </span>
                )}
              </div>
              <p className="text-xs text-indigo-200 mt-0.5">
                {profile.designation} • <strong>{profile.company}</strong> ({profile.department})
              </p>
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-200 border border-blue-400/30">
                  {roleLabel[profile.role] || profile.role}
                </span>
                {profile.isDirector && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/30 text-indigo-200 border border-indigo-400/40">
                    Director
                  </span>
                )}
                {profile.isDeptHod && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/40">
                    Department HOD
                  </span>
                )}
                {profile.isHrOnboarding && profile.role === 'EMPLOYEE' && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/25 text-emerald-200 border border-emerald-400/40">
                    HR Onboarding Team
                  </span>
                )}
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  {profile.isActive ? 'Active Account' : 'Deactivated'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => logout()}
              className="bg-rose-600/90 hover:bg-rose-500 border-rose-500 text-white text-xs font-semibold shadow-sm"
            >
              <LogOut className="w-3.5 h-3.5 mr-1.5" />
              Sign Out
            </Button>
          </div>
        </div>
      </div>

      {/* Employee Profile Details */}
      <Card className="shadow-sm border-slate-200">
        <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/70">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
            <UserIcon className="w-4 h-4 text-blue-600" />
            <span>Employee &amp; Organization Details</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          {isLoading ? (
            <div className="py-6 text-center text-xs text-slate-400">Loading profile details...</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  <Mail className="w-3 h-3" /> Working Email
                </span>
                <p className="font-mono font-semibold text-slate-900 mt-1 break-all">{profile.email}</p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  <Hash className="w-3 h-3" /> EPF Number
                </span>
                <p className="font-mono font-bold text-slate-900 mt-1">{profile.epfNo}</p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  <CreditCard className="w-3 h-3" /> NIC / Passport
                </span>
                <p className="font-mono font-bold text-slate-900 mt-1">{profile.nic}</p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  <Building2 className="w-3 h-3" /> Company
                </span>
                <p className="font-bold text-slate-900 mt-1">{profile.company}</p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  <Layers className="w-3 h-3" /> Department
                </span>
                <p className="font-bold text-slate-900 mt-1">{profile.department}</p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> Designation
                </span>
                <p className="font-semibold text-slate-900 mt-1">{profile.designation}</p>
              </div>

              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                <span className="text-[10px] font-bold uppercase text-amber-700 flex items-center gap-1">
                  <Award className="w-3 h-3" /> Assigned Head of Department (HOD)
                </span>
                <p className="font-bold text-amber-950 mt-1">{profile.assignedHod}</p>
                {profile.hodEmail && (
                  <p className="text-[10px] font-mono text-amber-800 mt-0.5">{profile.hodEmail}</p>
                )}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  <UserCheck className="w-3 h-3" /> Immediate Supervisor
                </span>
                <p className="font-semibold text-slate-900 mt-1">{profile.immediateSupervisor}</p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> Joined Date &amp; Gender
                </span>
                <p className="font-semibold text-slate-900 mt-1">
                  {profile.joinedDate} • {profile.gender}
                </p>
              </div>

              {profile.phone !== '—' && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                    <Phone className="w-3 h-3" /> Contact Phone
                  </span>
                  <p className="font-mono font-semibold text-slate-900 mt-1">{profile.phone}</p>
                </div>
              )}

              {profile.workLocation !== '—' && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> Work Location
                  </span>
                  <p className="font-semibold text-slate-900 mt-1">{profile.workLocation}</p>
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Last Sign In
                </span>
                <p className="font-mono text-slate-800 mt-1">
                  {profile.lastLogin ? new Date(profile.lastLogin).toLocaleString() : 'Active Session'}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Assigned IT Assets */}
        <Card className="shadow-sm border-slate-200">
          <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-row items-center justify-between">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
              <Laptop className="w-4 h-4 text-indigo-600" />
              <span>My Assigned IT Assets ({assignedAssets.length})</span>
            </CardTitle>
            {profile.role === 'EMPLOYEE' && (
              <button
                type="button"
                onClick={() =>
                  openTab({ id: 'my-assets', type: 'my-assets', label: 'My IT Assets' })
                }
                className="text-[11px] font-semibold text-blue-600 hover:underline"
              >
                View All
              </button>
            )}
          </CardHeader>
          <CardContent className="p-4">
            {assignedAssets.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                No IT hardware currently assigned to your profile.
              </div>
            ) : (
              <div className="space-y-2.5">
                {assignedAssets.map((a) => (
                  <div
                    key={a.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-blue-700">
                          {a.assetCode || a.assetTag}
                        </span>
                        <span className="font-semibold text-slate-900 truncate">
                          {a.model || a.deviceType || a.type}
                        </span>
                      </div>
                      <p className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">
                        SN: {a.serialNumber || '—'}
                        {a.processor ? ` • ${a.processor}` : ''}
                        {a.ram ? ` • ${a.ram}` : ''}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-semibold shrink-0">
                      {a.deviceType || a.type}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Change Password */}
        <Card className="shadow-sm border-slate-200">
          <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/70">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
              <Lock className="w-4 h-4 text-slate-700" />
              <span>Security &amp; Password</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            <form onSubmit={handleChangePassword} className="space-y-3 text-xs">
              {passwordError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{passwordError}</span>
                </div>
              )}
              {passwordSuccess && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{passwordSuccess}</span>
                </div>
              )}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    New Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <Button
                  type="submit"
                  size="sm"
                  isLoading={isChangingPassword}
                  className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  Update Password
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
