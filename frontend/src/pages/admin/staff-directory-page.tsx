import React, { useEffect, useState, useMemo } from 'react';
import {
  Users,
  Building2,
  Layers,
  Award,
  Laptop,
  CheckCircle,
  Clock,
  Sparkles,
  Search,
  Filter,
  RefreshCw,
  HardDrive,
  AlertCircle,
  X,
  UserX,
  Mail,
  Lock,
  Copy,
  Check,
  ExternalLink,
  Plus,
  Edit3,
  Trash2,
  UserPlus,
  Bell,
  CheckCircle2,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { PersonAutocomplete, PersonSuggestion } from '../../components/ui/person-autocomplete';
import { getSocket } from '../../lib/socket';
import { api } from '../../lib/api';
import { COMPANY_DEPARTMENT_DATA, getDepartmentInfo } from '../../data/company-departments';
import staffDirectoryData from '../../data/staff-directory.json';
import staticAssetsInventory from '../../data/it-assets-inventory.json';

interface EmployeeFormState {
  name: string;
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
  role: 'EMPLOYEE' | 'HOD' | 'IT_ASSISTANT' | 'IT_MANAGER';
  isActive: boolean;
}

const EMPTY_EMPLOYEE_FORM: EmployeeFormState = {
  name: '',
  epfNo: '',
  email: '',
  company: 'SCI',
  department: 'General',
  designation: '',
  assignedHod: '',
  immediateSupervisor: '',
  nic: '',
  gender: 'Male',
  joinedDate: '',
  role: 'EMPLOYEE',
  isActive: true,
};

export function StaffDirectoryPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [directoryOverrides, setDirectoryOverrides] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>(staticAssetsInventory as any[]);
  const [hrSubmissions, setHrSubmissions] = useState<any[]>([]);
  const [reviewingSubmission, setReviewingSubmission] = useState<any | null>(null);
  const [reviewForm, setReviewForm] = useState<any | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [isProcessingReview, setIsProcessingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [admitBannerMsg, setAdmitBannerMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PENDING' | 'NEW_JOINER'>('ALL');
  const [hodOnlyFilter, setHodOnlyFilter] = useState(false);
  const [directorOnlyFilter, setDirectorOnlyFilter] = useState(false);

  // Add / Edit / Delete Employee Modal State
  const [isEmployeeModalOpen, setIsEmployeeModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<any | null>(null);
  const [employeeForm, setEmployeeForm] = useState<EmployeeFormState>(EMPTY_EMPLOYEE_FORM);
  const [isSavingEmployee, setIsSavingEmployee] = useState(false);
  const [employeeFormError, setEmployeeFormError] = useState<string | null>(null);
  const [deletingStaffId, setDeletingStaffId] = useState<string | null>(null);

  // Modal / Drawer state for managing assets & credentials
  const [selectedStaff, setSelectedStaff] = useState<any | null>(null);
  const [assigningAssetIds, setAssigningAssetIds] = useState<string[]>([]);
  const [isAssigning, setIsAssigning] = useState(false);
  const [assignSuccess, setAssignSuccess] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);

  // Email & Login Credential Dispatch State
  const [staffEmailInput, setStaffEmailInput] = useState('');
  const [staffPasswordInput, setStaffPasswordInput] = useState('');
  const [staffRoleInput, setStaffRoleInput] = useState<'EMPLOYEE' | 'IT_ASSISTANT'>('EMPLOYEE');
  const [isDispatchingStaffCreds, setIsDispatchingStaffCreds] = useState(false);
  const [credentialSuccessMsg, setCredentialSuccessMsg] = useState<string | null>(null);
  const [credentialErrorMsg, setCredentialErrorMsg] = useState<string | null>(null);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  const handleToggleStaffAccountStatus = async (targetUser: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!targetUser?.id) return;
    const isCurrentlyActive = Boolean(targetUser.isActive);
    try {
      setTogglingUserId(targetUser.id);
      await api.patch(`/users/${targetUser.id}/${isCurrentlyActive ? 'deactivate' : 'activate'}`);
      const nextActive = !isCurrentlyActive;
      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, isActive: nextActive } : u)),
      );
      if (selectedStaff?.linkedUser?.id === targetUser.id) {
        setSelectedStaff((prev: any) =>
          prev
            ? {
                ...prev,
                isDeactivated: !nextActive,
                registrationStatus:
                  prev.registrationStatus === 'NEW_JOINER'
                    ? 'NEW_JOINER'
                    : nextActive && prev.hasLoggedIn
                    ? 'ACTIVE'
                    : 'PENDING',
                linkedUser: { ...prev.linkedUser, isActive: nextActive },
              }
            : prev,
        );
      }
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to update account status');
    } finally {
      setTogglingUserId(null);
    }
  };

  const handleSelectStaff = (staff: any) => {
    setSelectedStaff(staff);
    setAssigningAssetIds([]);
    setAssignSuccess(null);
    setAssignError(null);
    setCredentialSuccessMsg(null);
    setCredentialErrorMsg(null);

    // Generate suggested working email
    const cleanName = (staff?.name || '').trim().toLowerCase().replace(/[^a-z\s]/g, '');
    const parts = cleanName.split(/\s+/).filter(Boolean);
    const suggested = parts.length > 1
      ? `${parts[0]}.${parts[parts.length - 1]}@steradiancapital.com`
      : parts.length === 1
      ? `${parts[0]}@steradiancapital.com`
      : 'employee@steradiancapital.com';

    setStaffEmailInput(staff?.email || staff?.linkedUser?.email || suggested);
    setStaffPasswordInput(`Steradian#${Math.floor(100000 + Math.random() * 900000)}!`);
    setStaffRoleInput('EMPLOYEE');
  };

  const fetchUsers = async () => {
    try {
      const res = await api.get('/users?limit=1000').catch(() => api.get('/users'));
      if (res.data?.data) {
        setUsers(res.data.data);
      }
    } catch (e) {
      console.warn('Failed to fetch users', e);
    }
  };

  const fetchDirectoryOverrides = async () => {
    try {
      const res = await api.get('/users/directory-overrides');
      if (Array.isArray(res.data)) {
        setDirectoryOverrides(res.data);
      }
    } catch (e) {
      console.warn('Failed to fetch directory overrides:', e);
    }
  };

  const fetchAssets = async () => {
    try {
      const res = await api.get('/assets');
      if (Array.isArray(res.data)) {
        setAssets(res.data);
      }
    } catch (e) {
      console.warn('Failed to fetch assets:', e);
    }
  };

  const fetchHrSubmissions = async () => {
    try {
      const res = await api.get('/hr-onboarding');
      if (Array.isArray(res.data)) {
        setHrSubmissions(res.data);
      }
    } catch (e) {
      console.warn('Failed to fetch HR onboarding submissions:', e);
    }
  };

  const refreshAll = async () => {
    setIsLoading(true);
    await Promise.all([
      fetchUsers(),
      fetchDirectoryOverrides(),
      fetchAssets(),
      fetchHrSubmissions(),
    ]);
    setIsLoading(false);
  };

  useEffect(() => {
    refreshAll();
    const s = getSocket();
    const onNotif = (payload: any) => {
      if (
        payload?.type === 'HR_ONBOARDING_AUTHORIZED' ||
        payload?.type === 'HR_ONBOARDING_SUBMISSION'
      ) {
        fetchHrSubmissions();
      }
    };
    s.on('notification', onNotif);
    return () => {
      s.off('notification', onNotif);
    };
  }, []);

  // Merged Staff Roster (Excel baseline + Firestore directory overrides + Registered Users + Deployed Assets)
  const mergedStaff = useMemo(() => {
    const norm = (str: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const normWords = (str: string) =>
      (str || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const isHodNameMatch = (staffName: string, hodEntry: string) => {
      const sWords = normWords(staffName).split(' ').filter((w) => w.length > 1);
      if (!sWords.length || !hodEntry || hodEntry === '-' || hodEntry === 'Not specified') return false;
      return hodEntry.split('/').some((part) => {
        const hWords = normWords(part).split(' ').filter((w) => w.length > 1);
        if (!hWords.length) return false;
        return hWords.every((w) => sWords.includes(w)) || sWords.every((w) => hWords.includes(w));
      });
    };
    const resolveCompanyStructure = (companyName: string) => {
      const cNorm = norm(companyName);
      return COMPANY_DEPARTMENT_DATA.find(
        (c) => norm(c.name) === cNorm || norm(c.id) === cNorm,
      );
    };
    const getHodMetadata = (person: {
      name: string;
      company: string;
      department: string;
      assignedHod?: string;
      role?: string;
      linkedUser?: any;
    }) => {
      const companyStruct = resolveCompanyStructure(person.company || '');
      const matchedDepts = (companyStruct?.departments || [])
        .filter((d) => d.isConfirmed && d.hod && isHodNameMatch(person.name, d.hod))
        .map((d) => d.name);

      const hasHodRole = person.linkedUser?.role === 'HOD' || person.role === 'HOD';
      const selfListedAsHod = Boolean(
        person.assignedHod && isHodNameMatch(person.name, person.assignedHod),
      );
      const isDepartmentHod = matchedDepts.length > 0 || hasHodRole || selfListedAsHod;
      const hodDepartments =
        matchedDepts.length > 0
          ? matchedDepts
          : isDepartmentHod && person.department
          ? [person.department]
          : [];

      return { isDepartmentHod, hodDepartments };
    };

    const overrideMap = new Map<string, any>();
    directoryOverrides.forEach((o) => {
      if (o?.id) overrideMap.set(o.id, o);
    });

    const baselineIds = new Set<string>();
    const baseline = (staffDirectoryData as any[])
      .map((raw) => {
        baselineIds.add(raw.id);
        const override = overrideMap.get(raw.id);
        if (override?.deleted) return null;
        return override
          ? { ...raw, ...override, email: override.email || raw.email || '' }
          : raw;
      })
      .filter(Boolean) as any[];

    // Custom added employees stored in Firestore staff_roster_entries
    const customRosterEntries = directoryOverrides.filter(
      (o) => !o?.deleted && !baselineIds.has(o.id),
    );
    const combinedRoster = [...customRosterEntries, ...baseline];

    const mappedRoster = combinedRoster.map((s) => {
      const matchedUser = users.find((u) => {
        if (s.linkedUserId && u.id === s.linkedUserId) return true;
        const uNorm = norm(u.displayName || `${u.firstName || ''} ${u.lastName || ''}`);
        const sNorm = norm(s.name);
        const sShortNorm = norm(s.shortName || '');
        if (uNorm && sNorm && (uNorm.includes(sNorm) || sNorm.includes(uNorm))) return true;
        if (uNorm && sShortNorm && (uNorm.includes(sShortNorm) || sShortNorm.includes(uNorm))) return true;
        if (s.email && u.email && s.email.toLowerCase() === u.email.toLowerCase()) return true;
        if (u.email && s.name) {
          const parts = s.name.toLowerCase().split(' ');
          const lastPart = parts[parts.length - 1];
          if (lastPart && lastPart.length > 3 && u.email.toLowerCase().includes(lastPart)) return true;
        }
        return false;
      });

      const isRegistered = Boolean(matchedUser);
      const hasLoggedIn = Boolean(matchedUser?.lastLogin);
      const isDeactivated = Boolean(matchedUser && matchedUser.isActive === false);
      const assignedAssets = assets.filter((a) => {
        if (matchedUser && a.assignedToId === matchedUser.id) return true;
        if (a.assignedToName && norm(a.assignedToName) === norm(s.name)) return true;
        return false;
      });

      const hodMeta = getHodMetadata({
        name: s.name,
        company: s.company || '',
        department: s.department || '',
        assignedHod: s.assignedHod,
        role: s.role,
        linkedUser: matchedUser || null,
      });

      const isDirector = /\bdirector\b/i.test(s.designation || '');

      return {
        ...s,
        isRegistered,
        hasLoggedIn,
        isDeactivated,
        registrationStatus: isRegistered && hasLoggedIn && !isDeactivated ? 'ACTIVE' : 'PENDING',
        linkedUser: matchedUser || null,
        email: matchedUser?.email || s.email || '',
        assignedAssets,
        isDirector,
        ...hodMeta,
      };
    });

    // Identify newly registered staff (users registered in system not matched to baseline/custom roster)
    const newJoiners: any[] = [];
    users.forEach((u) => {
      if (u.role === 'SYSTEM_ADMIN') return; // skip root admin
      const alreadyMatched = mappedRoster.some((b) => b.linkedUser?.id === u.id);
      if (!alreadyMatched) {
        const uName = u.displayName || `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email;
        const assignedAssets = assets.filter((a) => a.assignedToId === u.id || (a.assignedToName && norm(a.assignedToName) === norm(uName)));
        const hodInfo = getDepartmentInfo(u.company || 'SCI', u.departmentName || 'General');

        const hodMeta = getHodMetadata({
          name: uName,
          company: u.company || 'SCI',
          department: u.departmentName || 'General',
          assignedHod: u.hodName || hodInfo?.hod,
          role: u.role,
          linkedUser: u,
        });

        const uDesignation = u.designation || (u.role === 'HOD' ? 'Department Head' : u.role === 'IT_MANAGER' ? 'IT Manager' : 'Employee');

        newJoiners.push({
          id: `new-${u.id}`,
          name: uName,
          epfNo: u.epfNo || '',
          company: u.company || 'SCI',
          department: u.departmentName || 'General',
          designation: uDesignation,
          gender: u.gender || '—',
          joinedDate: u.createdAt ? u.createdAt.split('T')[0] : 'Recently Registered',
          nic: u.nic || '—',
          immediateSupervisor: '',
          assignedHod: u.hodName || hodInfo?.hod || 'Under HOD',
          isRegistered: true,
          hasLoggedIn: Boolean(u.lastLogin),
          isDeactivated: u.isActive === false,
          registrationStatus: 'NEW_JOINER',
          source: 'SYSTEM_REGISTRATION',
          linkedUser: u,
          email: u.email,
          assignedAssets,
          isDirector: /\bdirector\b/i.test(uDesignation),
          ...hodMeta,
        });
      }
    });

    return [...newJoiners, ...mappedRoster];
  }, [users, directoryOverrides, assets]);

  // Unique list of companies present in merged staff
  const staffCompanies = useMemo(() => {
    return Array.from(new Set(mergedStaff.map((s) => s.company))).sort();
  }, [mergedStaff]);

  // Unique list of departments for selected company
  const staffDepartments = useMemo(() => {
    const list = companyFilter === 'ALL'
      ? mergedStaff
      : mergedStaff.filter((s) => s.company === companyFilter);
    return Array.from(new Set(list.map((s) => s.department))).sort();
  }, [mergedStaff, companyFilter]);

  // Filtered staff list (with Department HODs placed first within each company)
  const filteredStaff = useMemo(() => {
    const filtered = mergedStaff.filter((s) => {
      if (companyFilter !== 'ALL' && s.company !== companyFilter) return false;
      if (deptFilter !== 'ALL' && s.department !== deptFilter) return false;
      if (statusFilter === 'ACTIVE' && (!s.hasLoggedIn || s.isDeactivated)) return false;
      if (statusFilter === 'PENDING' && (s.hasLoggedIn || s.isDeactivated)) return false;
      if (statusFilter === 'NEW_JOINER' && s.registrationStatus !== 'NEW_JOINER') return false;
      if (hodOnlyFilter && !s.isDepartmentHod) return false;
      if (directorOnlyFilter && !s.isDirector) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName =
          s.name.toLowerCase().includes(q) ||
          (s.shortName || '').toLowerCase().includes(q);
        const matchesEpf = (s.epfNo || '').toLowerCase().includes(q);
        const matchesDesig = (s.designation || '').toLowerCase().includes(q);
        const matchesNic = (s.nic || '').toLowerCase().includes(q);
        const matchesEmail = (s.email || '').toLowerCase().includes(q);
        const matchesHod = (s.assignedHod || '').toLowerCase().includes(q) || (s.isDepartmentHod && 'hod'.includes(q));
        const matchesAsset = s.assignedAssets.some((a: any) =>
          (a.assetTag || '').toLowerCase().includes(q) ||
          (a.model || '').toLowerCase().includes(q) ||
          (a.name || '').toLowerCase().includes(q)
        );
        return matchesName || matchesEpf || matchesDesig || matchesNic || matchesEmail || matchesHod || matchesAsset;
      }
      return true;
    });

    const byCompany = new Map<string, any[]>();
    for (const item of filtered) {
      const c = item.company || '';
      if (!byCompany.has(c)) byCompany.set(c, []);
      byCompany.get(c)!.push(item);
    }
    const ordered: any[] = [];
    for (const group of byCompany.values()) {
      const directorsAndHods = group.filter((x) => x.isDirector || x.isDepartmentHod);
      const rest = group.filter((x) => !x.isDirector && !x.isDepartmentHod);
      ordered.push(...directorsAndHods, ...rest);
    }
    return ordered;
  }, [mergedStaff, companyFilter, deptFilter, statusFilter, hodOnlyFilter, directorOnlyFilter, searchQuery]);

  // KPI counters
  const totalStaffCount = mergedStaff.length;
  const activeStaffCount = mergedStaff.filter((s) => s.hasLoggedIn && !s.isDeactivated).length;
  const pendingStaffCount = mergedStaff.filter((s) => !s.hasLoggedIn && !s.isDeactivated).length;
  const newJoinerStaffCount = mergedStaff.filter((s) => s.registrationStatus === 'NEW_JOINER').length;
  const hodStaffCount = mergedStaff.filter((s) => s.isDepartmentHod).length;
  const directorCount = mergedStaff.filter((s) => s.isDirector).length;
  const filteredHodList = useMemo(
    () => filteredStaff.filter((s) => s.isDepartmentHod),
    [filteredStaff],
  );
  const totalDeployedAssetsCount = assets.filter((a) => a.status === 'IN_USE' || a.assignedToId || a.assignedToName).length;

  // Available unassigned assets
  const availableAssets = useMemo(() => {
    return assets.filter((a) => a.status === 'AVAILABLE' || (!a.assignedToId && !a.assignedToName));
  }, [assets]);

  // Suggestions for Assigned HOD & Immediate Supervisor inputs
  const leadershipSuggestions = useMemo<PersonSuggestion[]>(() => {
    const list: PersonSuggestion[] = [];

    // 1. Confirmed department HODs from COMPANY_DEPARTMENT_DATA (including co-HODs)
    COMPANY_DEPARTMENT_DATA.forEach((comp) => {
      comp.departments.forEach((dept) => {
        if (dept.hod && dept.hod !== 'Not specified') {
          dept.hod.split('/').forEach((part, idx) => {
            const cleanName = part.trim();
            if (!cleanName) return;
            list.push({
              id: `dept-hod-${comp.id}-${dept.name}-${idx}`,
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

    // 2. All staff & registered accounts in mergedStaff (HODs flagged first)
    mergedStaff.forEach((s) => {
      if (!s.name) return;
      list.push({
        id: `staff-sug-${s.id}`,
        name: s.name,
        aliases: s.shortName ? [s.shortName] : undefined,
        company: s.company || '',
        department: s.department || '',
        subtitle: s.designation || '',
        email: s.email || '',
        isHod: Boolean(s.isDepartmentHod),
      });
    });

    return list;
  }, [mergedStaff]);

  // Assign one or multiple assets to staff
  const handleAssignAssetToStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaff || assigningAssetIds.length === 0) return;

    setAssignError(null);
    setAssignSuccess(null);
    setIsAssigning(true);

    try {
      await api.post('/assets/bulk-assign', {
        assetIds: assigningAssetIds,
        userId: selectedStaff.linkedUser?.id || selectedStaff.id,
        userName: selectedStaff.name,
        userEmail: selectedStaff.email || selectedStaff.linkedUser?.email || '',
        company: selectedStaff.company || '',
        departmentName: selectedStaff.department,
        designation: selectedStaff.designation || '',
      });

      setAssignSuccess(
        `${assigningAssetIds.length} asset(s) assigned to ${selectedStaff.name} successfully!`,
      );
      setAssigningAssetIds([]);
      await fetchAssets();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to assign asset(s)';
      setAssignError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsAssigning(false);
    }
  };

  // Unassign asset
  const handleUnassignAsset = async (assetId: string) => {
    try {
      await api.patch(`/assets/${assetId}`, {
        status: 'AVAILABLE',
        assignedToId: null,
        assignedToName: null,
      });
      await fetchAssets();
      setAssignSuccess('Asset unassigned and returned to inventory pool.');
    } catch (err: any) {
      setAssignError('Failed to unassign asset');
    }
  };

  // Provision new user from staff roster and dispatch credentials via email
  const handleProvisionAndEmailStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaff) return;

    setCredentialErrorMsg(null);
    setCredentialSuccessMsg(null);

    if (!staffEmailInput.trim()) {
      setCredentialErrorMsg('Working Email address is required.');
      return;
    }
    if (staffPasswordInput.length < 8) {
      setCredentialErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    try {
      setIsDispatchingStaffCreds(true);
      const nameParts = (selectedStaff.name || '').trim().split(/\s+/);
      const firstName = nameParts.length > 1 ? nameParts.slice(0, nameParts.length - 1).join(' ') : nameParts[0] || 'Staff';
      const lastName = nameParts.length > 1 ? nameParts[nameParts.length - 1] : 'Member';

      const res = await api.post('/users/provision', {
        firstName,
        lastName,
        email: staffEmailInput.trim().toLowerCase(),
        password: staffPasswordInput,
        role: staffRoleInput,
        company: selectedStaff.company,
        departmentName: selectedStaff.department,
        epfNo: selectedStaff.epfNo !== '-' ? selectedStaff.epfNo : '',
        designation: selectedStaff.designation,
        hodName: selectedStaff.assignedHod,
      });

      if (res.data?.mailDelivered === false || res.data?.emailDispatch?.status === 'FAILED') {
        setCredentialSuccessMsg(
          `Account provisioned! Note: Microsoft 365 rejected SMTP authentication (535 5.7.3). Please share password manually: "${staffPasswordInput}" with ${staffEmailInput}.`
        );
      } else {
        setCredentialSuccessMsg(`Account created! Login credentials dispatched to ${staffEmailInput} from IT Manager.`);
      }
      await fetchUsers();
      if (res.data?.user) {
        setSelectedStaff((prev: any) =>
          prev
            ? {
                ...prev,
                isRegistered: true,
                hasLoggedIn: false,
                isDeactivated: false,
                registrationStatus: 'PENDING',
                linkedUser: res.data.user,
                email: res.data.user.email || prev.email,
              }
            : prev,
        );
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to provision staff account';
      setCredentialErrorMsg(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsDispatchingStaffCreds(false);
    }
  };

  const openAddEmployeeModal = () => {
    setEditingEmployee(null);
    setEmployeeFormError(null);
    setEmployeeForm(EMPTY_EMPLOYEE_FORM);
    setIsEmployeeModalOpen(true);
  };

  const openEditEmployeeModal = (staff: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingEmployee(staff);
    setEmployeeFormError(null);
    setEmployeeForm({
      name: staff.name || '',
      epfNo: staff.epfNo && staff.epfNo !== '-' ? staff.epfNo : '',
      email: staff.email || staff.linkedUser?.email || '',
      company: staff.company || 'SCI',
      department: staff.department || 'General',
      designation: staff.designation || '',
      assignedHod: staff.assignedHod && staff.assignedHod !== '-' ? staff.assignedHod : '',
      immediateSupervisor: staff.immediateSupervisor || '',
      nic: staff.nic && staff.nic !== '—' ? staff.nic : '',
      gender: staff.gender || 'Male',
      joinedDate: staff.joinedDate && staff.joinedDate !== 'Recently Registered' ? staff.joinedDate : '',
      role: (staff.linkedUser?.role as any) || 'EMPLOYEE',
      isActive: staff.linkedUser ? Boolean(staff.linkedUser.isActive) : true,
    });
    setIsEmployeeModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmployeeFormError(null);

    if (!employeeForm.name.trim()) {
      setEmployeeFormError('Employee full name is required.');
      return;
    }

    try {
      setIsSavingEmployee(true);
      const cleanName = employeeForm.name.trim();
      const parts = cleanName.split(/\s+/).filter(Boolean);
      const firstName = parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] || cleanName;
      const lastName = parts.length > 1 ? parts[parts.length - 1] : '';

      if (!editingEmployee) {
        await api.post('/users/directory', {
          name: cleanName,
          epfNo: employeeForm.epfNo.trim(),
          email: employeeForm.email.trim().toLowerCase(),
          company: employeeForm.company.trim() || 'SCI',
          department: employeeForm.department.trim() || 'General',
          designation: employeeForm.designation.trim() || 'Staff Member',
          assignedHod: employeeForm.assignedHod.trim() || '-',
          immediateSupervisor: employeeForm.immediateSupervisor.trim(),
          nic: employeeForm.nic.trim(),
          gender: employeeForm.gender.trim() || '—',
          joinedDate: employeeForm.joinedDate.trim(),
        });
      } else if (editingEmployee.source === 'SYSTEM_REGISTRATION' && editingEmployee.linkedUser?.id) {
        await api.patch(`/users/${editingEmployee.linkedUser.id}`, {
          displayName: cleanName,
          firstName,
          lastName,
          ...(employeeForm.email.trim() ? { email: employeeForm.email.trim().toLowerCase() } : {}),
          company: employeeForm.company.trim() || 'SCI',
          departmentName: employeeForm.department.trim() || 'General',
          designation: employeeForm.designation.trim(),
          epfNo: employeeForm.epfNo.trim(),
          hodName: employeeForm.assignedHod.trim(),
          nic: employeeForm.nic.trim(),
          gender: employeeForm.gender.trim(),
          role: employeeForm.role,
          isActive: employeeForm.isActive,
        });
      } else {
        await api.patch(`/users/directory/${editingEmployee.id}`, {
          name: cleanName,
          epfNo: employeeForm.epfNo.trim(),
          email: employeeForm.email.trim().toLowerCase(),
          company: employeeForm.company.trim() || 'SCI',
          department: employeeForm.department.trim() || 'General',
          designation: employeeForm.designation.trim() || 'Staff Member',
          assignedHod: employeeForm.assignedHod.trim() || '-',
          immediateSupervisor: employeeForm.immediateSupervisor.trim(),
          nic: employeeForm.nic.trim(),
          gender: employeeForm.gender.trim() || '—',
          joinedDate: employeeForm.joinedDate.trim(),
          linkedUserId: editingEmployee.linkedUser?.id || '',
          ...(editingEmployee.linkedUser
            ? { role: employeeForm.role, isActive: employeeForm.isActive }
            : {}),
        });
      }

      await Promise.all([fetchUsers(), fetchDirectoryOverrides()]);
      if (selectedStaff && editingEmployee && selectedStaff.id === editingEmployee.id) {
        setSelectedStaff((prev: any) =>
          prev
            ? {
                ...prev,
                name: cleanName,
                epfNo: employeeForm.epfNo.trim(),
                email: employeeForm.email.trim().toLowerCase() || prev.email,
                company: employeeForm.company.trim() || prev.company,
                department: employeeForm.department.trim() || prev.department,
                designation: employeeForm.designation.trim() || prev.designation,
                assignedHod: employeeForm.assignedHod.trim() || prev.assignedHod,
                immediateSupervisor: employeeForm.immediateSupervisor.trim(),
                nic: employeeForm.nic.trim() || prev.nic,
                gender: employeeForm.gender.trim() || prev.gender,
                joinedDate: employeeForm.joinedDate.trim() || prev.joinedDate,
                linkedUser: prev.linkedUser
                  ? {
                      ...prev.linkedUser,
                      displayName: cleanName,
                      firstName,
                      lastName,
                      email: employeeForm.email.trim().toLowerCase() || prev.linkedUser.email,
                      company: employeeForm.company.trim() || prev.linkedUser.company,
                      departmentName: employeeForm.department.trim() || prev.linkedUser.departmentName,
                      designation: employeeForm.designation.trim(),
                      role: employeeForm.role,
                      isActive: employeeForm.isActive,
                    }
                  : null,
              }
            : null,
        );
      }
      setIsEmployeeModalOpen(false);
      setEditingEmployee(null);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to save employee.';
      setEmployeeFormError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsSavingEmployee(false);
    }
  };

  const handleDeleteEmployee = async (staff: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const assetWarn =
      staff.assignedAssets?.length > 0
        ? ` Their ${staff.assignedAssets.length} assigned asset(s) will be returned to IT Pool.`
        : '';
    if (
      !window.confirm(
        `Delete employee "${staff.name}" from Corporate Staff & Asset Directory?${assetWarn}`,
      )
    ) {
      return;
    }

    try {
      setDeletingStaffId(staff.id);
      if (staff.source === 'SYSTEM_REGISTRATION' && staff.linkedUser?.id) {
        await api.delete(`/users/${staff.linkedUser.id}`);
      } else {
        const params = new URLSearchParams();
        if (staff.linkedUser?.id) params.set('linkedUserId', staff.linkedUser.id);
        if (staff.name) params.set('name', staff.name);
        const qs = params.toString();
        await api.delete(`/users/directory/${staff.id}${qs ? `?${qs}` : ''}`);
      }

      if (selectedStaff?.id === staff.id) {
        setSelectedStaff(null);
      }
      await Promise.all([fetchUsers(), fetchDirectoryOverrides(), fetchAssets()]);
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || 'Failed to delete employee.');
    } finally {
      setDeletingStaffId(null);
    }
  };

  // Re-dispatch / Reset credentials for an existing staff user
  const handleReDispatchStaffCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaff || !selectedStaff.linkedUser?.id) return;

    setCredentialErrorMsg(null);
    setCredentialSuccessMsg(null);

    if (staffPasswordInput.length < 8) {
      setCredentialErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    try {
      setIsDispatchingStaffCreds(true);
      const res = await api.post(`/users/${selectedStaff.linkedUser.id}/dispatch-credentials`, {
        password: staffPasswordInput,
      });

      if (res.data?.mailDelivered === false || res.data?.emailDispatch?.status === 'FAILED') {
        setCredentialSuccessMsg(
          `Password reset in system! Note: Microsoft 365 rejected SMTP authentication (535 5.7.3). Please share password manually: "${staffPasswordInput}" with ${selectedStaff.linkedUser.email}.`
        );
      } else {
        setCredentialSuccessMsg(`New login credentials successfully sent to ${selectedStaff.linkedUser.email}.`);
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to send credentials';
      setCredentialErrorMsg(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsDispatchingStaffCreds(false);
    }
  };

  const openReviewSubmissionModal = (sub: any) => {
    setReviewingSubmission(sub);
    setReviewForm({
      name: sub.name || '',
      shortName: sub.shortName || '',
      epfNo: sub.epfNo || '',
      email: sub.email || '',
      company: sub.company || 'SCI',
      department: sub.department || 'General',
      designation: sub.designation || '',
      assignedHod: sub.assignedHod && sub.assignedHod !== '-' ? sub.assignedHod : '',
      immediateSupervisor: sub.immediateSupervisor || '',
      nic: sub.nic || '',
      gender: sub.gender || 'Male',
      joinedDate: sub.joinedDate || '',
      phone: sub.phone || '',
      workLocation: sub.workLocation || '',
    });
    setReviewNotes('');
    setReviewError(null);
  };

  const handleAdmitSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingSubmission || !reviewForm) return;
    setReviewError(null);
    try {
      setIsProcessingReview(true);
      const res = await api.post(`/hr-onboarding/${reviewingSubmission.id}/admit`, {
        ...reviewForm,
        reviewNotes,
      });
      const admittedStaff = res.data?.staffEntry;
      setAdmitBannerMsg(
        `Admitted "${reviewForm.name}" into the Corporate Staff & Asset Directory! You can now assign IT assets below.`,
      );
      setReviewingSubmission(null);
      setReviewForm(null);
      await Promise.all([fetchDirectoryOverrides(), fetchHrSubmissions(), fetchUsers()]);
      if (admittedStaff) {
        handleSelectStaff({
          ...admittedStaff,
          assignedAssets: [],
          linkedUser: null,
        });
        setAssignSuccess(
          `Admitted "${admittedStaff.name}"! Select available IT assets below to assign them.`,
        );
      }
      window.dispatchEvent(new CustomEvent('sci:notifications-updated'));
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to admit employee.';
      setReviewError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsProcessingReview(false);
    }
  };

  const handleRejectSubmission = async () => {
    if (!reviewingSubmission) return;
    setReviewError(null);
    try {
      setIsProcessingReview(true);
      await api.post(`/hr-onboarding/${reviewingSubmission.id}/reject`, {
        reviewNotes: reviewNotes.trim() || 'Returned by Administrator for corrections.',
      });
      setAdmitBannerMsg(
        `Returned "${reviewingSubmission.name}" to HR (${reviewingSubmission.submittedByName}).`,
      );
      setReviewingSubmission(null);
      setReviewForm(null);
      await fetchHrSubmissions();
      window.dispatchEvent(new CustomEvent('sci:notifications-updated'));
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to return submission.';
      setReviewError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsProcessingReview(false);
    }
  };

  const pendingHrSubmissions = useMemo(
    () =>
      hrSubmissions.filter(
        (s) => s.status === 'PENDING_ADMIN_REVIEW' || s.status === 'PENDING_REVIEW',
      ),
    [hrSubmissions],
  );

  return (
    <div className="space-y-6 font-['Inter',sans-serif]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-blue-950 text-blue-300 border border-blue-800 font-semibold">
              STAFF &amp; IT INVENTORY DIRECTORY
            </span>
            <span className="text-xs text-slate-400">•</span>
            <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Real-Time IT Hardware Pool
            </span>
            {pendingHrSubmissions.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 animate-pulse">
                <Bell className="w-3 h-3 text-amber-600" />
                {pendingHrSubmissions.length} HR Onboarding Pending Review
              </span>
            )}
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Corporate Staff &amp; Asset Directory
          </h1>
          <p className="text-xs text-slate-500">
            Categorized by Company, Department, and assigned Head of Department (HOD) with live IT asset tracking.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={openAddEmployeeModal}
            size="sm"
            variant="primary"
            className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shadow-sm"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Employee
          </Button>
          <Button
            onClick={refreshAll}
            size="sm"
            variant="outline"
            className="text-xs text-slate-600 shadow-sm"
            isLoading={isLoading}
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh Roster
          </Button>
        </div>
      </div>

      {/* HR Onboarding Admissions Notification Queue */}
      {admitBannerMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{admitBannerMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setAdmitBannerMsg(null)}
            className="text-emerald-700 hover:text-emerald-900 p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {pendingHrSubmissions.length > 0 && (
        <Card className="border-2 border-amber-300 bg-gradient-to-r from-amber-50/90 via-white to-emerald-50/50 shadow-sm overflow-hidden">
          <CardHeader className="py-3 px-4 border-b border-amber-200/80 bg-amber-100/50 flex flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                <UserPlus className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-amber-950 uppercase tracking-wider">
                  New Employee Onboarding Notification ({pendingHrSubmissions.length} Authorized &amp; Ready)
                </h3>
                <p className="text-[11px] text-amber-800">
                  Entered by HR, certified, and authorized by HOD HR (Dilini). Review &amp; admit to assign IT assets.
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-amber-200/60">
            {pendingHrSubmissions.map((sub) => (
              <div
                key={sub.id}
                className="p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs hover:bg-amber-50/60 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 text-sm">{sub.name}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200/80 text-amber-950 border border-amber-300">
                      Pending Admin Admission
                    </span>
                    <span className="text-[11px] text-slate-600 font-medium">
                      {sub.designation} • <strong>{sub.company}</strong> ({sub.department})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600 font-mono">
                    <span>NIC: {sub.nic || '—'}</span>
                    <span>EPF: {sub.epfNo || '—'}</span>
                    <span>Joined: {sub.joinedDate || '—'}</span>
                    {sub.email && <span className="text-blue-700">{sub.email}</span>}
                    {sub.assignedHod && sub.assignedHod !== '-' && (
                      <span className="font-sans text-amber-800 font-semibold">
                        HOD: {sub.assignedHod}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                    <span>
                      Entered by <strong className="text-slate-700">{sub.submittedByName}</strong>
                      {sub.certifiedByName ? (
                        <>
                          {' '}→ Certified by <strong className="text-purple-700">{sub.certifiedByName}</strong>
                        </>
                      ) : null}
                      {sub.authorizedByName ? (
                        <>
                          {' '}→ Authorized by <strong className="text-amber-700">{sub.authorizedByName}</strong>
                        </>
                      ) : null}
                    </span>
                    {Array.isArray(sub.equipmentNeeded) && sub.equipmentNeeded.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                        Needs: {sub.equipmentNeeded.join(', ')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => openReviewSubmissionModal(sub)}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                    Review &amp; Admit
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Top KPI Metrics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <Card className="p-3.5 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Headcount</span>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">{totalStaffCount}</span>
            <span className="text-[10px] text-slate-400 font-medium">18 Properties</span>
          </div>
        </Card>

        <Card className="p-3.5 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-emerald-600 uppercase tracking-wider">Active / Logged In</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-600">{activeStaffCount}</span>
            <span className="text-[10px] text-emerald-700 font-medium font-mono">System Accounts</span>
          </div>
        </Card>

        <Card className="p-3.5 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-amber-600 uppercase tracking-wider">Pending Login</span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-600">{pendingStaffCount}</span>
            <span className="text-[10px] text-amber-700 font-medium font-mono">Inactive Staff</span>
          </div>
        </Card>

        <Card className="p-3.5 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-purple-600 uppercase tracking-wider">New Hires</span>
            <div className="w-7 h-7 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-purple-600">{newJoinerStaffCount}</span>
            <span className="text-[10px] text-purple-700 font-medium font-mono">Portal Joined</span>
          </div>
        </Card>

        <Card className="col-span-2 sm:col-span-1 p-3.5 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-indigo-600 uppercase tracking-wider">Deployed Assets</span>
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Laptop className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-indigo-600">{totalDeployedAssetsCount}</span>
            <span className="text-[10px] text-indigo-700 font-medium font-mono">Hardware Pool</span>
          </div>
        </Card>
      </div>

      {/* Main Table Card */}
      <Card className="shadow-sm">
        <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600" />
                <span>Staff Members, Assigned HODs &amp; IT Equipment</span>
              </CardTitle>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Click on any employee row to view full details or assign hardware from the available IT inventory.
              </p>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 text-[11px]">
                Showing <strong className="text-slate-800">{filteredStaff.length}</strong> of {totalStaffCount} staff
              </span>
            </div>
          </div>
        </CardHeader>

        {/* Filter and Search Bar */}
        <div className="p-3.5 bg-slate-50/80 border-b border-slate-200/80 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name, EPF, NIC, HOD, asset tag..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl pl-8.5 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-xs"
              />
            </div>

            {/* Company Filter Dropdown */}
            <div>
              <select
                value={companyFilter}
                onChange={(e) => {
                  setCompanyFilter(e.target.value);
                  setDeptFilter('ALL');
                }}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-xs"
              >
                <option value="ALL">🏢 All Companies ({totalStaffCount})</option>
                {staffCompanies.map((c) => {
                  const count = mergedStaff.filter((s) => s.company === c).length;
                  return (
                    <option key={c} value={c}>
                      {c} ({count})
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Department Filter Dropdown */}
            <div>
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-xs"
              >
                <option value="ALL">📂 All Departments</option>
                {staffDepartments.map((d) => {
                  const count = (companyFilter === 'ALL'
                    ? mergedStaff
                    : mergedStaff.filter((s) => s.company === companyFilter)
                  ).filter((s) => s.department === d).length;
                  return (
                    <option key={d} value={d}>
                      {d} ({count})
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Status Filter Dropdown */}
            <div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-xs font-medium"
              >
                <option value="ALL">All System Statuses ({totalStaffCount})</option>
                <option value="ACTIVE">🟢 Active / Logged In ({activeStaffCount})</option>
                <option value="PENDING">⚪ Pending Registration (Inactive) ({pendingStaffCount})</option>
                <option value="NEW_JOINER">🟣 Newly Registered (New Hires) ({newJoinerStaffCount})</option>
              </select>
            </div>
          </div>

          {/* Quick Status Pill Bar */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
            <span className="text-slate-400 font-medium mr-1 flex items-center gap-1">
              <Filter className="w-3 h-3" /> Quick Filter:
            </span>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setHodOnlyFilter(false);
                setDirectorOnlyFilter(false);
              }}
              className={`px-2.5 py-0.5 rounded-full transition-all ${
                statusFilter === 'ALL' && !hodOnlyFilter && !directorOnlyFilter
                  ? 'bg-slate-900 text-white font-bold'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              All ({totalStaffCount})
            </button>
            <button
              type="button"
              onClick={() => setDirectorOnlyFilter((v) => !v)}
              className={`px-2.5 py-0.5 rounded-full transition-all flex items-center gap-1 ${
                directorOnlyFilter
                  ? 'bg-indigo-600 text-white font-bold shadow-xs'
                  : 'bg-indigo-50 border border-indigo-300 text-indigo-800 font-semibold hover:bg-indigo-100'
              }`}
            >
              Directors ({directorCount})
            </button>
            <button
              type="button"
              onClick={() => setHodOnlyFilter((v) => !v)}
              className={`px-2.5 py-0.5 rounded-full transition-all flex items-center gap-1 ${
                hodOnlyFilter
                  ? 'bg-amber-500 text-white font-bold shadow-xs'
                  : 'bg-amber-50 border border-amber-300 text-amber-800 font-semibold hover:bg-amber-100'
              }`}
            >
              <Award className={`w-3 h-3 ${hodOnlyFilter ? 'text-white' : 'text-amber-600'}`} />
              Department HODs ({hodStaffCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('ACTIVE')}
              className={`px-2.5 py-0.5 rounded-full transition-all flex items-center gap-1.5 ${
                statusFilter === 'ACTIVE'
                  ? 'bg-emerald-600 text-white font-bold'
                  : 'bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Active / Logged In ({activeStaffCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('PENDING')}
              className={`px-2.5 py-0.5 rounded-full transition-all ${
                statusFilter === 'PENDING'
                  ? 'bg-amber-600 text-white font-bold'
                  : 'bg-white border border-amber-200 text-amber-700 hover:bg-amber-50'
              }`}
            >
              Pending Registration (Inactive) ({pendingStaffCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('NEW_JOINER')}
              className={`px-2.5 py-0.5 rounded-full transition-all flex items-center gap-1 ${
                statusFilter === 'NEW_JOINER'
                  ? 'bg-purple-600 text-white font-bold'
                  : 'bg-white border border-purple-200 text-purple-700 hover:bg-purple-50'
              }`}
            >
              <Sparkles className="w-3 h-3 text-purple-500" />
              Newly Joined Staff ({newJoinerStaffCount})
            </button>
          </div>
        </div>

        {/* Highlighted Department HODs Summary Strip */}
        {(companyFilter !== 'ALL' || deptFilter !== 'ALL') && filteredHodList.length > 0 && (
          <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-200/80 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-amber-900 text-[11px] uppercase tracking-wider shrink-0">
              <Award className="w-3.5 h-3.5 text-amber-600" />
              <span>
                {deptFilter !== 'ALL'
                  ? `${deptFilter} HOD${filteredHodList.length > 1 ? 's' : ''}:`
                  : `${companyFilter} Department HODs:`}
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {filteredHodList.map((hod) => (
                <button
                  key={`hod-pill-${hod.id}`}
                  type="button"
                  onClick={() => handleSelectStaff(hod)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-slate-800 hover:border-amber-500 hover:bg-amber-50 transition-all shadow-2xs text-[11px]"
                  title={`Click to view ${hod.name}`}
                >
                  <span className="font-bold text-amber-700">
                    {hod.hodDepartments?.length ? hod.hodDepartments.join(', ') : hod.department}:
                  </span>
                  <span className="font-semibold text-slate-900">{hod.name}</span>
                  {hod.email && (
                    <span className="text-[10px] font-mono text-slate-500">({hod.email})</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Table / Mobile Card Content */}
        <CardContent className="p-0">
          {filteredStaff.length === 0 ? (
            <div className="p-12 text-center">
              <UserX className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-600">No staff members match your filter criteria.</p>
              <p className="text-[11px] text-slate-400 mt-1">Try clearing your search query or selecting &quot;All Companies&quot;.</p>
            </div>
          ) : (
            <>
              {/* Mobile Card List (< md) */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredStaff.map((staff) => (
                  <div
                    key={staff.id}
                    onClick={() => handleSelectStaff(staff)}
                    className={`p-3.5 space-y-2 text-xs cursor-pointer transition-colors ${
                      staff.isDepartmentHod
                        ? 'bg-amber-50/45 border-l-4 border-l-amber-500'
                        : staff.isDirector
                        ? 'bg-indigo-50/35 border-l-4 border-l-indigo-500'
                        : 'hover:bg-blue-50/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-full font-bold flex items-center justify-center text-xs border shrink-0 ${
                            staff.isDepartmentHod
                              ? 'bg-amber-100 text-amber-900 border-amber-400'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {staff.isDepartmentHod ? (
                            <Award className="w-4 h-4 text-amber-700" />
                          ) : (
                            staff.name?.[0] || 'S'
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">{staff.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">{staff.designation || 'Staff Member'}</p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                        {staff.assignedAssets?.length || 0} asset{(staff.assignedAssets?.length || 0) === 1 ? '' : 's'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                      <span>
                        <strong>{staff.company || 'SCI'}</strong> • {staff.department || 'General'}
                      </span>
                      {staff.epfNo && staff.epfNo !== '-' && (
                        <span className="font-mono text-slate-500">EPF: {staff.epfNo}</span>
                      )}
                      {staff.linkedUser?.isActive ? (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                          Active Account
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                          No Login Yet
                        </span>
                      )}
                    </div>

                    {staff.assignedHod && staff.assignedHod !== '-' && (
                      <p className="text-[10px] text-amber-800 truncate">
                        HOD: <strong>{staff.assignedHod}</strong>
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Table (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[880px] lg:min-w-0 table-fixed text-left text-xs">
              <thead className="bg-slate-50/80 text-slate-500 font-semibold border-b border-slate-200/80">
                <tr>
                  <th className="py-2.5 px-3 w-[23%]">Staff Member</th>
                  <th className="py-2.5 px-2.5 w-[16%]">Company &amp; Dept</th>
                  <th className="py-2.5 px-2.5 w-[16%]">Under HOD</th>
                  <th className="py-2.5 px-2.5 w-[15%]">System Status</th>
                  <th className="py-2.5 px-2.5 w-[12%]">IT Assets</th>
                  <th className="py-2.5 px-3 w-[18%] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStaff.map((staff) => (
                  <tr
                    key={staff.id}
                    className={`transition-colors cursor-pointer group align-middle ${
                      staff.isDepartmentHod
                        ? 'bg-amber-50/45 hover:bg-amber-50/85 border-l-4 border-l-amber-500'
                        : staff.isDirector
                        ? 'bg-indigo-50/35 hover:bg-indigo-50/75 border-l-4 border-l-indigo-500'
                        : 'hover:bg-blue-50/30'
                    }`}
                    onClick={() => handleSelectStaff(staff)}
                  >
                    {/* Staff Member Identity */}
                    <td className="py-2.5 px-3 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`w-7 h-7 rounded-full font-bold flex items-center justify-center text-[11px] border transition-all shrink-0 ${
                            staff.isDepartmentHod
                              ? 'bg-amber-100 text-amber-900 border-amber-400 ring-2 ring-amber-300/60'
                              : 'bg-slate-100 text-slate-700 border-slate-200 group-hover:border-blue-400 group-hover:bg-blue-100 group-hover:text-blue-800'
                          }`}
                        >
                          {staff.isDepartmentHod ? (
                            <Award className="w-3.5 h-3.5 text-amber-700" />
                          ) : (
                            staff.name?.[0] || 'S'
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p
                              className={`font-bold transition-colors truncate ${
                                staff.isDepartmentHod
                                  ? 'text-amber-950 group-hover:text-amber-700'
                                  : 'text-slate-900 group-hover:text-blue-700'
                              }`}
                              title={staff.shortName ? `${staff.name} (${staff.shortName})` : staff.name}
                            >
                              {staff.name}
                            </p>
                            {staff.shortName && (
                              <span className="text-[10px] font-medium text-slate-500 shrink-0 hidden sm:inline">
                                ({staff.shortName})
                              </span>
                            )}
                            {staff.isDirector && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold uppercase tracking-wider bg-indigo-100 text-indigo-900 border border-indigo-300 shrink-0">
                                Director
                              </span>
                            )}
                            {staff.isDepartmentHod && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold uppercase tracking-wider bg-amber-200/80 text-amber-900 border border-amber-400 shrink-0">
                                HOD
                              </span>
                            )}
                          </div>
                          <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 mt-0.5 text-[10px] text-slate-500">
                            {staff.epfNo && staff.epfNo !== '-' && (
                              <span className="font-mono bg-slate-100 px-1 py-0.2 rounded text-slate-600 font-medium shrink-0">
                                EPF #{staff.epfNo}
                              </span>
                            )}
                            <span className="truncate max-w-[140px]" title={staff.designation}>
                              {staff.designation}
                            </span>
                            {staff.joinedDate && (
                              <span className="text-slate-400 shrink-0">
                                • {staff.joinedDate}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Company & Department */}
                    <td className="py-2.5 px-2.5 min-w-0">
                      <div className="font-semibold text-slate-800">
                        <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 max-w-full truncate" title={staff.company}>
                          {staff.company}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1 min-w-0">
                        <Layers className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate" title={staff.department}>{staff.department}</span>
                      </div>
                    </td>

                    {/* Under HOD / Supervisor */}
                    <td className="py-2.5 px-2.5 min-w-0">
                      {staff.isDepartmentHod ? (
                        <div>
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 font-bold text-[10px]">
                            <Award className="w-3 h-3 text-amber-700 shrink-0" />
                            <span>Department Head (HOD)</span>
                          </div>
                          <p
                            className="text-[10px] text-amber-800 font-medium mt-0.5 truncate"
                            title={`Head of ${staff.hodDepartments?.join(', ') || staff.department}`}
                          >
                            Head of {staff.hodDepartments?.join(', ') || staff.department}
                          </p>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-1 min-w-0">
                            <Award className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span className="font-medium text-slate-800 text-[11px] leading-tight truncate" title={staff.assignedHod}>
                              {staff.assignedHod}
                            </span>
                          </div>
                          {staff.immediateSupervisor && staff.immediateSupervisor !== staff.assignedHod && (
                            <p className="text-[10px] text-slate-400 mt-0.5 truncate" title={staff.immediateSupervisor}>
                              Sup: {staff.immediateSupervisor}
                            </p>
                          )}
                        </>
                      )}
                    </td>

                    {/* System Status: Active (after first login) / Pending First Login / Deactivated / New Joiner */}
                    <td className="py-2.5 px-2.5 min-w-0">
                      {staff.isDeactivated ? (
                        <div className="min-w-0">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 whitespace-nowrap">
                            Deactivated
                          </span>
                          {staff.email && (
                            <p className="text-[10px] text-slate-500 font-mono mt-0.5 truncate" title={staff.email}>
                              {staff.email}
                            </p>
                          )}
                        </div>
                      ) : staff.registrationStatus === 'ACTIVE' ? (
                        <div className="min-w-0">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 whitespace-nowrap">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                            Active
                          </span>
                          {staff.email && (
                            <p className="text-[10px] text-slate-500 font-mono mt-0.5 truncate" title={staff.email}>
                              {staff.email}
                            </p>
                          )}
                        </div>
                      ) : staff.registrationStatus === 'NEW_JOINER' ? (
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-300 whitespace-nowrap">
                              <Sparkles className="w-3 h-3 text-purple-600 shrink-0" />
                              New Hire
                            </span>
                            {staff.hasLoggedIn ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                Pending Login
                              </span>
                            )}
                          </div>
                          {staff.email && (
                            <p className="text-[10px] text-slate-500 font-mono mt-0.5 truncate" title={staff.email}>
                              {staff.email}
                            </p>
                          )}
                        </div>
                      ) : staff.isRegistered ? (
                        <div className="min-w-0">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 whitespace-nowrap">
                            <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                            Pending First Login
                          </span>
                          {staff.email && (
                            <p className="text-[10px] text-slate-500 font-mono mt-0.5 truncate" title={staff.email}>
                              {staff.email}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="min-w-0">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                            Pending
                          </span>
                          {staff.email ? (
                            <p className="text-[10px] text-slate-500 font-mono mt-0.5 truncate" title={staff.email}>
                              {staff.email}
                            </p>
                          ) : (
                            <p className="text-[10px] text-slate-400 mt-0.5 truncate">Not registered</p>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Assigned IT Assets */}
                    <td className="py-2.5 px-2.5 min-w-0">
                      {staff.assignedAssets.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {staff.assignedAssets.map((a: any) => (
                            <span
                              key={a.id}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 max-w-full truncate"
                              title={`${a.deviceType || a.type} - ${a.model || a.name || ''}`}
                            >
                              <Laptop className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{a.assetCode || a.assetTag}</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">None</span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectStaff(staff);
                          }}
                          className={`px-2 py-1 rounded-md text-[10px] font-semibold border transition-all inline-flex items-center gap-1 whitespace-nowrap ${
                            staff.isRegistered
                              ? 'border-purple-200 text-purple-700 bg-purple-50 hover:bg-purple-100'
                              : 'border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100'
                          }`}
                          title={staff.isRegistered ? 'Dispatch new credentials to working email' : 'Provision account & email credentials'}
                        >
                          <Mail className="w-3 h-3 shrink-0" />
                          <span>{staff.isRegistered ? 'Password' : 'Login'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectStaff(staff);
                          }}
                          className="px-2 py-1 rounded-md text-[10px] font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 transition-all inline-flex items-center gap-1 whitespace-nowrap"
                          title="Manage Assigned IT Assets"
                        >
                          <Laptop className="w-3 h-3 text-slate-500 shrink-0" />
                          <span>Assets</span>
                        </button>
                        {staff.isRegistered && staff.linkedUser?.id && (
                          <button
                            type="button"
                            disabled={togglingUserId === staff.linkedUser.id}
                            onClick={(e) => handleToggleStaffAccountStatus(staff.linkedUser, e)}
                            className={`px-2 py-1 rounded-md text-[10px] font-semibold border transition-all whitespace-nowrap ${
                              staff.linkedUser.isActive
                                ? 'border-red-200 text-red-600 bg-red-50/40 hover:bg-red-100'
                                : 'border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                            }`}
                          >
                            {togglingUserId === staff.linkedUser.id
                              ? '...'
                              : staff.linkedUser.isActive
                              ? 'Deactivate'
                              : 'Activate'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => openEditEmployeeModal(staff, e)}
                          className="p-1 rounded-md border border-slate-200 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 transition-all"
                          title="Edit Employee Details"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingStaffId === staff.id}
                          onClick={(e) => handleDeleteEmployee(staff, e)}
                          className="p-1 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 transition-all"
                          title="Delete Employee"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* MODAL / DRAWER: STAFF PROFILE & IT ASSET MANAGEMENT */}
      {selectedStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-100 bg-slate-50/50 flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-base border border-blue-200 shadow-xs">
                  {selectedStaff.name?.[0] || 'S'}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900">{selectedStaff.name}</h3>
                    {selectedStaff.shortName && (
                      <span className="text-xs font-medium text-slate-500">
                        ({selectedStaff.shortName})
                      </span>
                    )}
                    {selectedStaff.isDirector && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-900 border border-indigo-300">
                        Director
                      </span>
                    )}
                    {selectedStaff.isDepartmentHod && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                        HOD
                      </span>
                    )}
                    {selectedStaff.isDeactivated ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                        Deactivated
                      </span>
                    ) : selectedStaff.registrationStatus === 'ACTIVE' ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        Active in System
                      </span>
                    ) : selectedStaff.registrationStatus === 'NEW_JOINER' ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                        {selectedStaff.hasLoggedIn ? 'New Hire • Active' : 'New Hire • Pending First Login'}
                      </span>
                    ) : selectedStaff.isRegistered ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                        Pending First Login
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                        Pending Registration
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedStaff.designation} • <strong>{selectedStaff.company}</strong> ({selectedStaff.department})
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditEmployeeModal(selectedStaff)}
                  className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  type="button"
                  disabled={deletingStaffId === selectedStaff.id}
                  onClick={() => handleDeleteEmployee(selectedStaff)}
                  className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStaff(null);
                    setAssignSuccess(null);
                    setAssignError(null);
                  }}
                  className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 text-xs">
              {/* Feedback Alerts */}
              {assignSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <span>{assignSuccess}</span>
                </div>
              )}
              {assignError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-medium flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                  <span>{assignError}</span>
                </div>
              )}

              {/* Employee Information Card */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase block">EPF Number</span>
                  <span className="font-mono font-bold text-slate-800">{selectedStaff.epfNo || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase block">NIC / Passport</span>
                  <span className="font-mono font-bold text-slate-800">{selectedStaff.nic || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase block">Joined Date</span>
                  <span className="font-semibold text-slate-800">{selectedStaff.joinedDate || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase block">Working Email</span>
                  <span className="font-mono font-semibold text-slate-800 break-all">
                    {selectedStaff.email || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase block">Gender</span>
                  <span className="font-semibold text-slate-800">{selectedStaff.gender || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase block">Immediate Supervisor</span>
                  <span className="font-semibold text-slate-800">
                    {selectedStaff.immediateSupervisor || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase block">Company</span>
                  <span className="font-bold text-slate-900">{selectedStaff.company}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase block">Department</span>
                  <span className="font-bold text-slate-900">{selectedStaff.department}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase block">Assigned HOD</span>
                  <span className="font-bold text-amber-700 flex items-center gap-1">
                    <Award className="w-3 h-3 text-amber-600 shrink-0" />
                    <span className="truncate">{selectedStaff.assignedHod}</span>
                  </span>
                </div>
              </div>

              {/* Credential Status Alerts */}
              {credentialSuccessMsg && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-2">
                  <div className="flex items-center gap-2 font-medium text-xs">
                    <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                    <span>{credentialSuccessMsg}</span>
                  </div>
                  <div className="pt-2 border-t border-emerald-200/60 flex items-center justify-between">
                    <span className="text-[10px] text-emerald-800 font-semibold">1-Click Dispatch:</span>
                    <a
                      href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
                        staffEmailInput || selectedStaff.email || selectedStaff.linkedUser?.email || '',
                      )}&su=${encodeURIComponent(`🔐 Official IT Portal Access Credentials — ${selectedStaff.company}`)}&body=${encodeURIComponent(
                        `Dear ${selectedStaff.name},\n\nYour official IT Service Portal credentials are:\n\nPortal URL: http://localhost:5173\nWorking Email: ${
                          staffEmailInput || selectedStaff.email || selectedStaff.linkedUser?.email
                        }\nTemporary Password: ${staffPasswordInput}\nCompany: ${selectedStaff.company}\nDepartment: ${selectedStaff.department}\n\nSecurity Notice: Please sign in and change your password upon first login.\n\nBest regards,\nIT Administration`,
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-red-600 hover:bg-red-500 shadow-sm transition-all"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>🚀 Send via Company Gmail</span>
                      <ExternalLink className="w-3 h-3 opacity-80" />
                    </a>
                  </div>
                </div>
              )}
              {credentialErrorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-medium flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                  <span>{credentialErrorMsg}</span>
                </div>
              )}

              {/* Enterprise Account Provisioning & Email Login Dispatch */}
              <div className="p-4 rounded-2xl border border-purple-200 bg-purple-50/20 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-purple-950 text-xs flex items-center gap-1.5 uppercase tracking-wider">
                    <Mail className="w-3.5 h-3.5 text-purple-600" />
                    <span>User Login Credentials &amp; Working Email Dispatch</span>
                  </h4>
                  {selectedStaff.isRegistered ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      Account Provisioned
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                      Pending Provisioning
                    </span>
                  )}
                </div>

                {selectedStaff.isRegistered ? (
                  <form onSubmit={handleReDispatchStaffCreds} className="space-y-3">
                    <div className="p-3 rounded-xl bg-white border border-purple-100 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Working Email:</span>
                        <span className="font-mono text-purple-900 font-bold">{selectedStaff.email || selectedStaff.linkedUser?.email}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">System Role:</span>
                        <span className="font-semibold text-slate-800">{selectedStaff.linkedUser?.role || 'EMPLOYEE'}</span>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-slate-100 mt-1">
                        <span className="text-slate-500">Account Access Status:</span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              !selectedStaff.linkedUser?.isActive
                                ? 'bg-rose-100 text-rose-800'
                                : selectedStaff.linkedUser?.lastLogin
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {!selectedStaff.linkedUser?.isActive
                              ? 'Deactivated'
                              : selectedStaff.linkedUser?.lastLogin
                              ? 'Active'
                              : 'Pending First Login'}
                          </span>
                          {selectedStaff.linkedUser?.lastLogin && (
                            <span className="text-[10px] font-mono text-slate-400">
                              Last login: {new Date(selectedStaff.linkedUser.lastLogin).toLocaleDateString()}
                            </span>
                          )}
                          {selectedStaff.linkedUser?.id && (
                            <button
                              type="button"
                              disabled={togglingUserId === selectedStaff.linkedUser.id}
                              onClick={() => handleToggleStaffAccountStatus(selectedStaff.linkedUser)}
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                selectedStaff.linkedUser.isActive
                                  ? 'border-red-200 text-red-600 hover:bg-red-50'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              {selectedStaff.linkedUser.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-2">
                      <div className="relative flex-1 w-full">
                        <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={staffPasswordInput}
                          onChange={(e) => setStaffPasswordInput(e.target.value)}
                          placeholder="New temporary password"
                          className="w-full bg-white border border-slate-300 rounded-xl pl-8 pr-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setStaffPasswordInput(`Steradian#${Math.floor(100000 + Math.random() * 900000)}!`)}
                        className="px-2.5 py-2 text-[10px] font-semibold text-purple-700 bg-purple-50 border border-purple-200 rounded-xl hover:bg-purple-100 whitespace-nowrap"
                      >
                        Random
                      </button>
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        isLoading={isDispatchingStaffCreds}
                        className="w-full sm:w-auto bg-purple-600 hover:bg-purple-700 text-white font-semibold text-xs whitespace-nowrap px-4 py-2"
                      >
                        <Mail className="w-3.5 h-3.5 mr-1" />
                        Send New Password
                      </Button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleProvisionAndEmailStaff} className="space-y-3">
                    <p className="text-[11px] text-slate-600">
                      Provision this employee&apos;s corporate account. Access credentials will be dispatched directly to their working email via IT Manager (hw@steradiancapital.com).
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600 uppercase mb-1">
                          Official Working Email
                        </label>
                        <div className="relative">
                          <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="email"
                            required
                            value={staffEmailInput}
                            onChange={(e) => setStaffEmailInput(e.target.value)}
                            placeholder="first.last@steradiancapital.com"
                            className="w-full bg-white border border-slate-300 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600 uppercase mb-1">
                          Assigned System Role
                        </label>
                        <select
                          value={staffRoleInput}
                          onChange={(e) => setStaffRoleInput(e.target.value as any)}
                          className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="EMPLOYEE">Employee (Port 5173 - Self-Service Desk)</option>
                          <option value="IT_ASSISTANT">IT Assistant (Port 5174 - IT Console)</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-2">
                      <div className="relative flex-1 w-full">
                        <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={staffPasswordInput}
                          onChange={(e) => setStaffPasswordInput(e.target.value)}
                          placeholder="Temporary password"
                          className="w-full bg-white border border-slate-300 rounded-xl pl-8 pr-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setStaffPasswordInput(`Steradian#${Math.floor(100000 + Math.random() * 900000)}!`)}
                        className="px-2.5 py-2 text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100 whitespace-nowrap"
                      >
                        Random
                      </button>
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        isLoading={isDispatchingStaffCreds}
                        className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs whitespace-nowrap px-4 py-2"
                      >
                        <Mail className="w-3.5 h-3.5 mr-1" />
                        Provision &amp; Dispatch Credentials
                      </Button>
                    </div>
                  </form>
                )}
              </div>

              {/* Assigned Hardware Assets List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5 uppercase tracking-wider">
                    <Laptop className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Assigned IT Hardware Assets ({selectedStaff.assignedAssets.length})</span>
                  </h4>
                  <span className="text-[10px] text-slate-400 font-medium">Official IT Inventory</span>
                </div>

                {selectedStaff.assignedAssets.length === 0 ? (
                  <div className="p-6 rounded-2xl border border-dashed border-slate-200 text-center bg-slate-50/50">
                    <Laptop className="w-8 h-8 text-slate-300 mx-auto mb-1.5" />
                    <p className="font-semibold text-slate-600 text-xs">No IT assets currently assigned</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">Use the assignment tool below to assign a device to this employee.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedStaff.assignedAssets.map((asset: any) => (
                      <div
                        key={asset.id}
                        className="p-3 rounded-2xl border border-indigo-100 bg-indigo-50/30 flex items-center justify-between"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
                            <Laptop className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-indigo-950 text-xs">{asset.assetCode || asset.assetTag}</span>
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800">
                                {asset.deviceType || asset.type}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 mt-0.5">
                              {asset.manufacturer} {asset.model || asset.name}
                              {asset.serialNumber && <span className="font-mono text-slate-400"> (S/N: {asset.serialNumber})</span>}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleUnassignAsset(asset.id)}
                          className="px-2.5 py-1 rounded-lg text-[10px] font-semibold text-rose-600 border border-rose-200 hover:bg-rose-50 transition-all"
                        >
                          Unassign Asset
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Assign Multiple Hardware Assets Form */}
              <div className="p-4 rounded-2xl border border-blue-200 bg-blue-50/30 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="font-bold text-blue-950 text-xs flex items-center gap-1.5 uppercase tracking-wider">
                    <HardDrive className="w-3.5 h-3.5 text-blue-600" />
                    <span>Assign Hardware Asset(s) to {selectedStaff.name}</span>
                  </h4>
                  {assigningAssetIds.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold">
                      {assigningAssetIds.length} selected
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Check one or multiple available assets (Laptop, Mobile Phone, Mouse, Charger, etc.) to assign together.
                </p>

                <form onSubmit={handleAssignAssetToStaff} className="space-y-3">
                  <div className="max-h-44 overflow-y-auto space-y-1.5 border border-blue-200/80 rounded-xl p-2 bg-white">
                    {availableAssets.length === 0 ? (
                      <div className="p-4 text-center text-slate-400 text-[11px]">
                        No unassigned stock devices currently available. Register devices in IT Assets Management.
                      </div>
                    ) : (
                      availableAssets.map((a) => {
                        const checked = assigningAssetIds.includes(a.id);
                        const toggle = () =>
                          setAssigningAssetIds((prev) =>
                            prev.includes(a.id) ? prev.filter((id) => id !== a.id) : [...prev, a.id],
                          );
                        return (
                          <label
                            key={a.id}
                            className={`flex items-center gap-2.5 p-2 rounded-lg border cursor-pointer text-xs transition-colors ${
                              checked
                                ? 'bg-blue-50 border-blue-400'
                                : 'bg-white border-slate-100 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={toggle}
                              className="rounded text-blue-600"
                            />
                            <span className="font-mono font-bold text-blue-700">
                              {a.assetCode || a.assetTag}
                            </span>
                            <span className="font-semibold text-slate-800">
                              {a.deviceType || a.type}
                            </span>
                            <span className="text-slate-600 truncate">
                              {a.manufacturer} {a.model || a.name}
                            </span>
                            {a.serialNumber && (
                              <span className="ml-auto font-mono text-[10px] text-slate-400">
                                SN: {a.serialNumber}
                              </span>
                            )}
                          </label>
                        );
                      })
                    )}
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={assigningAssetIds.length === 0 || isAssigning}
                      isLoading={isAssigning}
                      className="bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs px-4 py-2"
                    >
                      Assign {assigningAssetIds.length > 0 ? `${assigningAssetIds.length} ` : ''}Selected Asset
                      {assigningAssetIds.length === 1 ? '' : 's'}
                    </Button>
                  </div>
                </form>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedStaff(null);
                  setAssignSuccess(null);
                  setAssignError(null);
                }}
                className="text-xs"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT / UPDATE EMPLOYEE */}
      {isEmployeeModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingEmployee ? `Edit Employee: ${editingEmployee.name}` : 'Add New Employee to Directory'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update organization, designation, HOD, contact email, and HR details.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEmployeeModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={employeeForm.name}
                    onChange={(e) => setEmployeeForm((s) => ({ ...s, name: e.target.value }))}
                    placeholder="Employee full name"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    EPF Number
                  </label>
                  <input
                    type="text"
                    value={employeeForm.epfNo}
                    onChange={(e) => setEmployeeForm((s) => ({ ...s, epfNo: e.target.value }))}
                    placeholder="e.g. 1245"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Working Email
                  </label>
                  <input
                    type="email"
                    value={employeeForm.email}
                    onChange={(e) => setEmployeeForm((s) => ({ ...s, email: e.target.value }))}
                    placeholder="name@steradiancapital.com"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={employeeForm.designation}
                    onChange={(e) =>
                      setEmployeeForm((s) => ({ ...s, designation: e.target.value }))
                    }
                    placeholder="e.g. Executive, Manager, HOD"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Company *
                  </label>
                  <input
                    type="text"
                    list="directory-company-list"
                    required
                    value={employeeForm.company}
                    onChange={(e) => {
                      const nextComp = e.target.value;
                      const info = getDepartmentInfo(nextComp, employeeForm.department);
                      setEmployeeForm((s) => ({
                        ...s,
                        company: nextComp,
                        assignedHod: s.assignedHod || info?.hod || '',
                      }));
                    }}
                    placeholder="e.g. SCI, Mulberry, W15..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Department *
                  </label>
                  <input
                    type="text"
                    list="directory-dept-list"
                    required
                    value={employeeForm.department}
                    onChange={(e) => {
                      const nextDept = e.target.value;
                      const info = getDepartmentInfo(employeeForm.company, nextDept);
                      setEmployeeForm((s) => ({
                        ...s,
                        department: nextDept,
                        assignedHod: info?.hod || s.assignedHod,
                      }));
                    }}
                    placeholder="e.g. Finance, IT, Operations"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Assigned HOD
                  </label>
                  <PersonAutocomplete
                    value={employeeForm.assignedHod}
                    onChange={(val) =>
                      setEmployeeForm((s) => ({ ...s, assignedHod: val }))
                    }
                    suggestions={leadershipSuggestions}
                    placeholder="Type HOD name to search & select..."
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Immediate Supervisor
                  </label>
                  <PersonAutocomplete
                    value={employeeForm.immediateSupervisor}
                    onChange={(val) =>
                      setEmployeeForm((s) => ({ ...s, immediateSupervisor: val }))
                    }
                    suggestions={leadershipSuggestions}
                    placeholder="Type supervisor name (optional)..."
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    NIC / Passport
                  </label>
                  <input
                    type="text"
                    value={employeeForm.nic}
                    onChange={(e) => setEmployeeForm((s) => ({ ...s, nic: e.target.value }))}
                    placeholder="NIC or Passport number"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Gender</label>
                    <select
                      value={employeeForm.gender}
                      onChange={(e) => setEmployeeForm((s) => ({ ...s, gender: e.target.value }))}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                      <option value="—">—</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Joined Date
                    </label>
                    <input
                      type="text"
                      value={employeeForm.joinedDate}
                      onChange={(e) =>
                        setEmployeeForm((s) => ({ ...s, joinedDate: e.target.value }))
                      }
                      placeholder="YYYY-MM-DD"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-mono text-slate-900"
                    />
                  </div>
                </div>

                {editingEmployee?.linkedUser && (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        System Role
                      </label>
                      <select
                        value={employeeForm.role}
                        onChange={(e) =>
                          setEmployeeForm((s) => ({ ...s, role: e.target.value as any }))
                        }
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                      >
                        <option value="EMPLOYEE">Employee</option>
                        <option value="HOD">Head of Department (HOD)</option>
                        <option value="IT_ASSISTANT">IT Assistant</option>
                        <option value="IT_MANAGER">IT Manager</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Account Status
                      </label>
                      <select
                        value={employeeForm.isActive ? 'ACTIVE' : 'INACTIVE'}
                        onChange={(e) =>
                          setEmployeeForm((s) => ({
                            ...s,
                            isActive: e.target.value === 'ACTIVE',
                          }))
                        }
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                      >
                        <option value="ACTIVE">Active</option>
                        <option value="INACTIVE">Deactivated</option>
                      </select>
                    </div>
                  </>
                )}
              </div>

              <datalist id="directory-company-list">
                {Array.from(
                  new Set([...COMPANY_DEPARTMENT_DATA.map((c) => c.name), ...staffCompanies]),
                )
                  .sort()
                  .map((c) => (
                    <option key={c} value={c} />
                  ))}
              </datalist>
              <datalist id="directory-dept-list">
                {Array.from(
                  new Set([
                    ...COMPANY_DEPARTMENT_DATA.flatMap((c) => c.departments.map((d) => d.name)),
                    ...staffDepartments,
                  ]),
                )
                  .sort()
                  .map((d) => (
                    <option key={d} value={d} />
                  ))}
              </datalist>

              {employeeFormError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{employeeFormError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsEmployeeModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={isSavingEmployee}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  {editingEmployee ? 'Save Employee Changes' : 'Add Employee'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADMIN REVIEW & ADMIT HR ONBOARDING SUBMISSION */}
      {reviewingSubmission && reviewForm && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-6 py-4 border-b border-slate-100 bg-amber-50/70 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-950 border border-amber-300">
                    HR ONBOARDING REVIEW
                  </span>
                  <span className="text-[11px] text-slate-600">
                    Entered by <strong>{reviewingSubmission.submittedByName}</strong>
                    {reviewingSubmission.certifiedByName ? (
                      <>
                        {' '}• Certified by <strong>{reviewingSubmission.certifiedByName}</strong>
                      </>
                    ) : null}
                    {reviewingSubmission.authorizedByName ? (
                      <>
                        {' '}• Authorized by <strong>{reviewingSubmission.authorizedByName}</strong>
                      </>
                    ) : null}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 mt-1">
                  Review &amp; Admit New Employee: {reviewingSubmission.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReviewingSubmission(null)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAdmitSubmission} className="p-6 overflow-y-auto space-y-4 text-xs">
              {(reviewingSubmission.notes ||
                (Array.isArray(reviewingSubmission.equipmentNeeded) &&
                  reviewingSubmission.equipmentNeeded.length > 0)) && (
                <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-1.5 text-[11px]">
                  {Array.isArray(reviewingSubmission.equipmentNeeded) &&
                    reviewingSubmission.equipmentNeeded.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <strong className="text-blue-950">Requested IT Equipment:</strong>
                        {reviewingSubmission.equipmentNeeded.map((eq: string) => (
                          <span
                            key={eq}
                            className="px-2 py-0.5 rounded bg-white border border-blue-200 text-blue-800 font-semibold"
                          >
                            {eq}
                          </span>
                        ))}
                      </div>
                    )}
                  {reviewingSubmission.notes && (
                    <div>
                      <strong className="text-blue-950">HR Notes:</strong>{' '}
                      <span className="text-slate-700">{reviewingSubmission.notes}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={reviewForm.name}
                    onChange={(e) => setReviewForm((s: any) => ({ ...s, name: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Short / Display Name</label>
                  <input
                    type="text"
                    value={reviewForm.shortName}
                    onChange={(e) => setReviewForm((s: any) => ({ ...s, shortName: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">NIC / Passport</label>
                  <input
                    type="text"
                    value={reviewForm.nic}
                    onChange={(e) => setReviewForm((s: any) => ({ ...s, nic: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">EPF Number</label>
                  <input
                    type="text"
                    value={reviewForm.epfNo}
                    onChange={(e) => setReviewForm((s: any) => ({ ...s, epfNo: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Working Email</label>
                  <input
                    type="email"
                    value={reviewForm.email}
                    onChange={(e) => setReviewForm((s: any) => ({ ...s, email: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Designation</label>
                  <input
                    type="text"
                    value={reviewForm.designation}
                    onChange={(e) => setReviewForm((s: any) => ({ ...s, designation: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Company *</label>
                  <input
                    type="text"
                    required
                    list="directory-company-list"
                    value={reviewForm.company}
                    onChange={(e) => setReviewForm((s: any) => ({ ...s, company: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Department *</label>
                  <input
                    type="text"
                    required
                    list="directory-dept-list"
                    value={reviewForm.department}
                    onChange={(e) => setReviewForm((s: any) => ({ ...s, department: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Assigned HOD</label>
                  <PersonAutocomplete
                    value={reviewForm.assignedHod}
                    onChange={(val) => setReviewForm((s: any) => ({ ...s, assignedHod: val }))}
                    suggestions={leadershipSuggestions}
                    placeholder="Type HOD name to search & select..."
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Immediate Supervisor</label>
                  <PersonAutocomplete
                    value={reviewForm.immediateSupervisor}
                    onChange={(val) =>
                      setReviewForm((s: any) => ({ ...s, immediateSupervisor: val }))
                    }
                    suggestions={leadershipSuggestions}
                    placeholder="Optional supervisor name..."
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Gender</label>
                  <select
                    value={reviewForm.gender}
                    onChange={(e) => setReviewForm((s: any) => ({ ...s, gender: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                    <option value="—">—</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Joined Date</label>
                  <input
                    type="text"
                    value={reviewForm.joinedDate}
                    onChange={(e) => setReviewForm((s: any) => ({ ...s, joinedDate: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Admin Review Notes (optional for Admit, recommended for Return)
                </label>
                <input
                  type="text"
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Optional verification notes or reason if returning to HR..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                />
              </div>

              {reviewError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{reviewError}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 flex-wrap">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isProcessingReview}
                  onClick={handleRejectSubmission}
                  className="border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold"
                >
                  Return / Reject to HR
                </Button>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setReviewingSubmission(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    isLoading={isProcessingReview}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                    Admit &amp; Assign IT Assets
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
