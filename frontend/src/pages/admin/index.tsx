import React, { useEffect, useMemo, useState } from 'react';
import {
  Settings,
  Users,
  Shield,
  Clock,
  Plus,
  Check,
  Power,
  Server,
  Database,
  Radio,
  FileText,
  Lock,
  Award,
  Mail,
  Copy,
  ExternalLink,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Building2,
  RefreshCw,
  Ticket as TicketIcon,
  Search,
  Edit3,
  Trash2,
  Layers,
  X,
  LayoutGrid,
  List,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { PersonAutocomplete, PersonSuggestion } from '../../components/ui/person-autocomplete';
import staffDirectoryData from '../../data/staff-directory.json';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import {
  COMPANY_DEPARTMENT_DATA,
  getCompanyByName,
} from '../../data/company-departments';
import { DepartmentTicketsPanel } from '../../components/admin/department-tickets-panel';

export function AdminPage({
  initialTab,
}: {
  initialTab?: 'hods' | 'users' | 'dept-tickets' | 'telemetry';
}) {
  const { user: currentUser } = useAuthStore();
  const [users, setUsers] = useState<any[]>([]);
  const [hods, setHods] = useState<any[]>([]);
  const [hodAssignments, setHodAssignments] = useState<any[]>([]);
  const [tab, setTab] = useState<'hods' | 'users' | 'dept-tickets' | 'telemetry'>(
    initialTab || 'hods',
  );
  const [emailDispatches, setEmailDispatches] = useState<any[]>([]);

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [toggleErrorMsg, setToggleErrorMsg] = useState<string | null>(null);
  const [isLoadingHods, setIsLoadingHods] = useState(false);
  const [isLoadingDispatches, setIsLoadingDispatches] = useState(false);

  // Search & Filter state for HODs
  const [hodSearch, setHodSearch] = useState('');
  const [hodCompanyFilter, setHodCompanyFilter] = useState('ALL');
  const [hodStatusFilter, setHodStatusFilter] = useState<'ALL' | 'ASSIGNED' | 'UNASSIGNED' | 'PORTAL_ACTIVE'>('ALL');
  const [hodViewLayout, setHodViewLayout] = useState<'grouped' | 'table'>('grouped');

  // Edit / Change / Add Department HOD Modal State
  const [editingHodRow, setEditingHodRow] = useState<any | null>(null);
  const [isAddDeptHodOpen, setIsAddDeptHodOpen] = useState(false);
  const [editHodCompany, setEditHodCompany] = useState('');
  const [editHodDept, setEditHodDept] = useState('');
  const [editHodName, setEditHodName] = useState('');
  const [editHodEmail, setEditHodEmail] = useState('');
  const [editHodConfirmed, setEditHodConfirmed] = useState(true);
  const [editHodActive, setEditHodActive] = useState(true);
  const [editHodProvisionPortal, setEditHodProvisionPortal] = useState(false);
  const [editHodPassword, setEditHodPassword] = useState('');
  const [isSavingHodEdit, setIsSavingHodEdit] = useState(false);
  const [editHodError, setEditHodError] = useState<string | null>(null);
  const [removingHodKey, setRemovingHodKey] = useState<string | null>(null);

  // Search & Filter state for Registered Accounts (Admins, HODs, Staff)
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'ALL' | 'ADMINS' | 'HOD' | 'EMPLOYEE'>('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DEACTIVATED'>('ALL');

  // New HOD Registration Modal State
  const [isRegisteringHod, setIsRegisteringHod] = useState(false);
  const [hodCompany, setHodCompany] = useState<string>(COMPANY_DEPARTMENT_DATA[0].name);
  const [hodDept, setHodDept] = useState<string>('');
  const [hodFirstName, setHodFirstName] = useState('');
  const [hodLastName, setHodLastName] = useState('');
  const [hodEmail, setHodEmail] = useState('');
  const [hodPassword, setHodPassword] = useState('Hod#Pass2026!');
  const [isSubmittingHod, setIsSubmittingHod] = useState(false);
  const [hodFormError, setHodFormError] = useState<string | null>(null);

  // New User Provisioning Modal State
  const [isProvisioningUser, setIsProvisioningUser] = useState(false);
  const [userFirstName, setUserFirstName] = useState('');
  const [userLastName, setUserLastName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userRole, setUserRole] = useState<'EMPLOYEE' | 'IT_ASSISTANT' | 'IT_MANAGER' | 'SYSTEM_ADMIN'>('EMPLOYEE');
  const [userCompany, setUserCompany] = useState<string>(COMPANY_DEPARTMENT_DATA[0].name);
  const [userDept, setUserDept] = useState<string>('Administration');
  const [userPassword, setUserPassword] = useState('');
  const [isSubmittingUser, setIsSubmittingUser] = useState(false);
  const [userFormError, setUserFormError] = useState<string | null>(null);

  // Re-dispatch Credentials Modal State for Existing User
  const [selectedUserForDispatch, setSelectedUserForDispatch] = useState<any | null>(null);
  const [dispatchCustomPassword, setDispatchCustomPassword] = useState('');
  const [isDispatchingCreds, setIsDispatchingCreds] = useState(false);
  const [dispatchCredsError, setDispatchCredsError] = useState<string | null>(null);

  // Email Notification Modal State
  const [dispatchedEmail, setDispatchedEmail] = useState<any | null>(null);
  const [copiedCredentials, setCopiedCredentials] = useState(false);

  // SMTP Testing State
  const [isTestingSmtp, setIsTestingSmtp] = useState(false);
  const [smtpTestResult, setSmtpTestResult] = useState<{
    success?: boolean;
    message?: string;
    host?: string;
    error?: string;
  } | null>(null);

  const handleTestSmtp = async () => {
    setIsTestingSmtp(true);
    setSmtpTestResult(null);
    try {
      const res = await api.get('/users/test-smtp');
      setSmtpTestResult(res.data);
    } catch (err: any) {
      setSmtpTestResult({
        success: false,
        message:
          err?.response?.data?.message ||
          err?.message ||
          'Failed to test SMTP connection. Check backend logs.',
      });
    } finally {
      setIsTestingSmtp(false);
    }
  };

  const fetchUsers = () => {
    api.get('/users?limit=1000').then((res) => {
      if (res.data?.data) setUsers(res.data.data);
    }).catch(() => {
      api.get('/users').then((res) => {
        if (res.data?.data) setUsers(res.data.data);
      });
    });
  };

  const fetchHods = async () => {
    try {
      setIsLoadingHods(true);
      const [hodsRes, assignRes] = await Promise.all([
        api.get('/users/hods'),
        api.get('/users/hod-assignments').catch(() => ({ data: [] })),
      ]);
      if (Array.isArray(hodsRes.data)) {
        setHods(hodsRes.data);
      }
      if (Array.isArray(assignRes.data)) {
        setHodAssignments(assignRes.data);
      }
    } catch (e) {
      console.error('Failed to load HODs', e);
    } finally {
      setIsLoadingHods(false);
    }
  };

  const fetchDispatches = async () => {
    try {
      setIsLoadingDispatches(true);
      const res = await api.get('/users/email-dispatches');
      if (Array.isArray(res.data)) {
        setEmailDispatches(res.data);
      }
    } catch (e) {
      console.warn('Failed to load email dispatches', e);
    } finally {
      setIsLoadingDispatches(false);
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchHods();
    fetchDispatches();
  }, []);

  // Helper: extract HOD first/last name from the hod field (may contain ' / ' for multiple HODs)
  const extractHodName = (hodField: string): { firstName: string; lastName: string } => {
    const firstPerson = hodField.split(' / ')[0].trim();
    if (!firstPerson || firstPerson === 'Not specified') return { firstName: '', lastName: '' };
    const parts = firstPerson.trim().split(' ');
    const lastName = parts.length > 1 ? parts[parts.length - 1] : '';
    const firstName = parts.slice(0, parts.length - 1).join(' ');
    return { firstName, lastName };
  };

  const handleCompanyChange = (comp: string) => {
    setHodCompany(comp);
    const cData = getCompanyByName(comp);
    const filteredDepts = cData?.departments.filter((d) => d.name !== 'IT') || [];
    const firstDept = filteredDepts[0];
    if (firstDept) {
      setHodDept(firstDept.name);
      if (firstDept.hod && firstDept.hod !== 'Not specified') {
        const { firstName, lastName } = extractHodName(firstDept.hod);
        setHodFirstName(firstName);
        setHodLastName(lastName);
      } else {
        setHodFirstName('');
        setHodLastName('');
      }
    } else {
      setHodDept('General');
      setHodFirstName('');
      setHodLastName('');
    }
  };

  const handleDeptChange = (deptName: string) => {
    setHodDept(deptName);
    const cData = getCompanyByName(hodCompany);
    const deptInfo = cData?.departments.find((d) => d.name === deptName);
    if (deptInfo?.hod && deptInfo.hod !== 'Not specified') {
      const { firstName, lastName } = extractHodName(deptInfo.hod);
      setHodFirstName(firstName);
      setHodLastName(lastName);
    } else {
      setHodFirstName('');
      setHodLastName('');
    }
  };

  const hodNameSuggestions = useMemo<PersonSuggestion[]>(() => {
    const list: PersonSuggestion[] = [];

    COMPANY_DEPARTMENT_DATA.forEach((comp) => {
      comp.departments.forEach((dept) => {
        if (dept.hod && dept.hod !== 'Not specified') {
          dept.hod.split('/').forEach((part, idx) => {
            const cleanName = part.trim();
            if (!cleanName) return;
            list.push({
              id: `adm-hod-${comp.id}-${dept.name}-${idx}`,
              name: cleanName,
              company: comp.name,
              department: dept.name,
              subtitle: 'Department HOD',
              isHod: true,
            });
          });
        }
      });
    });

    users.forEach((u) => {
      const displayName =
        (u.displayName || `${u.firstName || ''} ${u.lastName || ''}`).trim() || u.email;
      if (!displayName) return;
      list.push({
        id: `adm-usr-${u.id}`,
        name: displayName,
        company: u.company || '',
        department: u.departmentName || '',
        subtitle: u.designation || u.role || '',
        email: u.email || '',
        isHod: u.role === 'HOD',
      });
    });

    (staffDirectoryData as any[]).forEach((s) => {
      if (!s?.name) return;
      list.push({
        id: `adm-staff-${s.id}`,
        name: s.name,
        company: s.company || '',
        department: s.department || '',
        subtitle: s.designation || '',
        email: s.email || '',
        isHod: false,
      });
    });

    return list;
  }, [users]);

  const handleOpenRegisterModal = () => {
    const defaultComp = COMPANY_DEPARTMENT_DATA[0].name; // 'SCI'
    setHodCompany(defaultComp);
    const cData = getCompanyByName(defaultComp);
    const filteredDepts = cData?.departments.filter((d) => d.name !== 'IT') || [];
    const firstDept = filteredDepts[0];
    if (firstDept) {
      setHodDept(firstDept.name);
      if (firstDept.hod && firstDept.hod !== 'Not specified') {
        const { firstName, lastName } = extractHodName(firstDept.hod);
        setHodFirstName(firstName);
        setHodLastName(lastName);
      } else {
        setHodFirstName('');
        setHodLastName('');
      }
    } else {
      setHodDept('Finance');
      setHodFirstName('');
      setHodLastName('');
    }
    setHodEmail('');
    setHodPassword(`HodPass#${Math.floor(1000 + Math.random() * 9000)}!`);
    setHodFormError(null);
    setIsRegisteringHod(true);
  };

  const handleRegisterHodSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setHodFormError(null);

    if (!hodFirstName.trim() || !hodLastName.trim()) {
      setHodFormError('First Name and Last Name are required.');
      return;
    }
    if (!hodEmail.trim()) {
      setHodFormError('Company Email address is required.');
      return;
    }
    if (hodPassword.length < 8) {
      setHodFormError('Password must be at least 8 characters long.');
      return;
    }

    try {
      setIsSubmittingHod(true);
      const payload = {
        firstName: hodFirstName.trim(),
        lastName: hodLastName.trim(),
        email: hodEmail.trim().toLowerCase(),
        password: hodPassword,
        company: hodCompany,
        departmentName: hodDept,
        replaceExisting: true,
      };

      const res = await api.post('/users/hod', payload);
      setIsRegisteringHod(false);
      const emailDispatchData = res.data?.emailDispatch || {
        to: hodEmail,
        recipientName: `${hodFirstName} ${hodLastName}`,
        role: 'HOD',
        company: hodCompany,
        department: hodDept,
        portalUrl: 'http://localhost:5175',
        temporaryPassword: hodPassword,
        sentAt: new Date().toISOString(),
        status: res.data?.mailDelivered ? 'DELIVERED' : 'FAILED',
        errorMessage: res.data?.mailDelivered ? undefined : 'Microsoft 365 SMTP Authentication (535 5.7.3)',
      };
      setDispatchedEmail(emailDispatchData);

      fetchHods();
      fetchUsers();
      fetchDispatches();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to register HOD';
      setHodFormError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsSubmittingHod(false);
    }
  };

  const handleOpenProvisionUserModal = () => {
    setUserFirstName('');
    setUserLastName('');
    setUserEmail('');
    setUserRole('EMPLOYEE');
    const comp = COMPANY_DEPARTMENT_DATA[0].name;
    setUserCompany(comp);
    const compData = getCompanyByName(comp);
    setUserDept(compData?.departments[0]?.name || 'Administration');
    setUserPassword(`User#Pass${Math.floor(1000 + Math.random() * 9000)}!`);
    setUserFormError(null);
    setIsProvisioningUser(true);
  };

  const handleProvisionUserCompanyChange = (comp: string) => {
    setUserCompany(comp);
    const cData = getCompanyByName(comp);
    setUserDept(cData?.departments[0]?.name || 'General');
  };

  const handleProvisionUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFormError(null);

    if (!userFirstName.trim() || !userLastName.trim()) {
      setUserFormError('First Name and Last Name are required.');
      return;
    }
    if (!userEmail.trim()) {
      setUserFormError('Working Email address is required.');
      return;
    }
    if (userPassword.length < 8) {
      setUserFormError('Password must be at least 8 characters long.');
      return;
    }

    try {
      setIsSubmittingUser(true);
      const payload = {
        firstName: userFirstName.trim(),
        lastName: userLastName.trim(),
        email: userEmail.trim().toLowerCase(),
        password: userPassword,
        role: userRole,
        company: userCompany,
        departmentName: userDept,
      };

      const res = await api.post('/users/provision', payload);
      setIsProvisioningUser(false);
      const emailDispatchData = res.data?.emailDispatch || {
        to: userEmail,
        recipientName: `${userFirstName} ${userLastName}`,
        role: userRole,
        company: userCompany,
        department: userDept,
        portalUrl: userRole === 'EMPLOYEE' ? 'http://localhost:5173' : 'http://localhost:5174',
        temporaryPassword: userPassword,
        sentAt: new Date().toISOString(),
        status: res.data?.mailDelivered ? 'DELIVERED' : 'FAILED',
        errorMessage: res.data?.mailDelivered ? undefined : 'Microsoft 365 SMTP Authentication (535 5.7.3)',
      };
      setDispatchedEmail(emailDispatchData);

      fetchUsers();
      fetchDispatches();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to provision user';
      setUserFormError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsSubmittingUser(false);
    }
  };

  const handleOpenDispatchCredsModal = (targetUser: any) => {
    setSelectedUserForDispatch(targetUser);
    setDispatchCustomPassword(`Steradian#${Math.floor(100000 + Math.random() * 900000)}!`);
    setDispatchCredsError(null);
  };

  const handleDispatchCredsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserForDispatch) return;

    setDispatchCredsError(null);
    if (dispatchCustomPassword.length < 8) {
      setDispatchCredsError('Password must be at least 8 characters long.');
      return;
    }

    try {
      setIsDispatchingCreds(true);
      const res = await api.post(`/users/${selectedUserForDispatch.id}/dispatch-credentials`, {
        password: dispatchCustomPassword,
      });

      const dispatchInfo = res.data?.emailDispatch || {
        to: selectedUserForDispatch.email,
        recipientName: selectedUserForDispatch.displayName || selectedUserForDispatch.email,
        company: selectedUserForDispatch.company || 'SCI',
        department: selectedUserForDispatch.departmentName || 'General',
        role: selectedUserForDispatch.role,
        portalUrl: selectedUserForDispatch.role === 'HOD' ? 'http://localhost:5175' : selectedUserForDispatch.role === 'EMPLOYEE' ? 'http://localhost:5173' : 'http://localhost:5174',
        temporaryPassword: dispatchCustomPassword,
        sentAt: new Date().toISOString(),
        status: res.data?.mailDelivered ? 'DELIVERED' : 'FAILED',
        errorMessage: res.data?.mailDelivered ? undefined : 'Microsoft 365 SMTP Authentication (535 5.7.3)',
      };

      setSelectedUserForDispatch(null);
      setDispatchedEmail(dispatchInfo);
      fetchDispatches();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to dispatch credentials';
      setDispatchCredsError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsDispatchingCreds(false);
    }
  };

  const handleCopyCredentials = () => {
    if (!dispatchedEmail) return;
    const isHod = dispatchedEmail.role === 'HOD' || dispatchedEmail.portalUrl?.includes('5175');
    const roleTitle = isHod ? 'HOD ACCESS CREDENTIALS' : 'IT PORTAL ACCESS CREDENTIALS';
    const text = `=========================================
OFFICIAL ${roleTitle}
=========================================
Portal URL        : ${dispatchedEmail.portalUrl || 'http://localhost:5173'}
Company Email     : ${dispatchedEmail.to}
Temporary Password: ${dispatchedEmail.temporaryPassword}
Assigned Role     : ${dispatchedEmail.role || (isHod ? 'HOD' : 'EMPLOYEE')}
Department        : ${dispatchedEmail.department || 'N/A'}
Company           : ${dispatchedEmail.company || 'SCI'}
Delivery Status   : ${dispatchedEmail.status === 'DELIVERED' ? 'Delivered via Email' : 'Pending Manual Distribution (M365 SMTP Auth)'}
=========================================`;
    navigator.clipboard.writeText(text);
    setCopiedCredentials(true);
    setTimeout(() => setCopiedCredentials(false), 2500);
  };

  const getEmailBodyText = (d: any) => {
    if (!d) return '';
    const isHod = d.role === 'HOD' || d.portalUrl?.includes('5175');
    const portalName = isHod
      ? 'HOD Executive Monitoring Portal'
      : ['IT_MANAGER', 'IT_ASSISTANT', 'SYSTEM_ADMIN'].includes(d.role)
      ? 'IT Management & Administration Console'
      : 'Employee Self-Service Desk';

    return `Dear ${d.recipientName || 'Team Member'},

Your official corporate user account for the Steradian Capital IT Service Desk has been provisioned.

Below are your confidential access credentials:
--------------------------------------------------
Portal Name        : ${portalName}
Portal URL         : ${d.portalUrl || 'http://localhost:5173'}
Company Email      : ${d.to}
Temporary Password : ${d.temporaryPassword}
Assigned Role      : ${d.role || (isHod ? 'HOD' : 'EMPLOYEE')}
Department         : ${d.department || 'General'}
Company            : ${d.company || 'Steradian Capital'}
--------------------------------------------------

Security Notice:
Please sign in and change your password upon first login. Do not share your login credentials with anyone.

Best regards,
Steradian Capital IT Administration`;
  };

  const gmailDraftUrl = dispatchedEmail
    ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(dispatchedEmail.to)}&su=${encodeURIComponent(
        `🔐 Official IT Service Portal Login Credentials — ${dispatchedEmail.company || 'Steradian Capital'}`,
      )}&body=${encodeURIComponent(getEmailBodyText(dispatchedEmail))}`
    : '#';

  const mailtoDraftUrl = dispatchedEmail
    ? `mailto:${dispatchedEmail.to}?subject=${encodeURIComponent(
        `🔐 Official IT Service Portal Login Credentials — ${dispatchedEmail.company || 'Steradian Capital'}`,
      )}&body=${encodeURIComponent(getEmailBodyText(dispatchedEmail))}`
    : '#';

  const handleToggleUserStatus = async (userId: string, currentActive: boolean) => {
    try {
      setTogglingId(userId);
      setToggleErrorMsg(null);
      const endpoint = currentActive ? `/users/${userId}/deactivate` : `/users/${userId}/activate`;
      await api.patch(endpoint);
      const nextActive = !currentActive;
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, isActive: nextActive } : u)),
      );
      setHods((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, isActive: nextActive } : u)),
      );
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to update account status';
      setToggleErrorMsg(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setTogglingId(null);
    }
  };

  const slugKey = (v: string) =>
    String(v || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'general';

  const makeDeptHodKey = (company: string, dept: string) =>
    `${slugKey(company)}__${slugKey(dept)}`;

  // Unified Company & Department-Wise HOD Matrix (Baseline Corporate Chart + Firestore Overrides + Live Port 5175 Accounts)
  const combinedDepartmentHods = useMemo(() => {
    const rowMap = new Map<string, any>();

    // 1. Seed baseline company/department structure from COMPANY_DEPARTMENT_DATA
    COMPANY_DEPARTMENT_DATA.forEach((comp) => {
      comp.departments.forEach((d) => {
        const key = makeDeptHodKey(comp.name, d.name);
        rowMap.set(key, {
          id: key,
          company: comp.name,
          departmentName: d.name,
          hodName: d.hod || 'Not specified',
          hodEmail: '',
          isConfirmed: Boolean(d.isConfirmed),
          isBaseline: true,
          linkedUser: null,
          source: 'CORPORATE_DIRECTORY',
        });
      });
    });

    // 2. Apply Firestore overrides & custom department HOD entries
    hodAssignments.forEach((ov) => {
      const key = ov.id || makeDeptHodKey(ov.company, ov.departmentName);
      if (ov.deleted) {
        rowMap.delete(key);
        return;
      }
      const existing = rowMap.get(key);
      rowMap.set(key, {
        ...(existing || { isBaseline: false }),
        id: key,
        company: ov.company || existing?.company || 'SCI',
        departmentName: ov.departmentName || existing?.departmentName || 'General',
        hodName: ov.hodName ?? existing?.hodName ?? 'Not specified',
        hodEmail: ov.hodEmail ?? existing?.hodEmail ?? '',
        isConfirmed:
          typeof ov.isConfirmed === 'boolean' ? ov.isConfirmed : Boolean(existing?.isConfirmed),
        linkedUserId: ov.linkedUserId || null,
        source: existing ? 'DIRECTORY_OVERRIDE' : 'CUSTOM_DEPT_HOD',
      });
    });

    // 3. Attach live Port 5175 HOD user accounts (prioritizing active accounts)
    const sortedHods = [...hods].sort((a, b) => Number(Boolean(b.isActive)) - Number(Boolean(a.isActive)));
    sortedHods.forEach((u) => {
      const uComp = u.company || 'SCI';
      const uDept = u.departmentName || 'General';
      const key = makeDeptHodKey(uComp, uDept);

      const byLinkedId = Array.from(rowMap.values()).find((r) => r.linkedUserId === u.id);
      const targetKey = byLinkedId?.id || key;
      const existing = rowMap.get(targetKey);

      if (existing) {
        if (!existing.linkedUser || (!existing.linkedUser.isActive && u.isActive)) {
          rowMap.set(targetKey, {
            ...existing,
            hodName: existing.source === 'DIRECTORY_OVERRIDE' && existing.hodName ? existing.hodName : u.displayName || existing.hodName,
            hodEmail: u.email || existing.hodEmail,
            linkedUser: u,
            linkedUserId: u.id,
          });
        }
      } else {
        rowMap.set(targetKey, {
          id: targetKey,
          company: uComp,
          departmentName: uDept,
          hodName: u.displayName || `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Not specified',
          hodEmail: u.email || '',
          isConfirmed: true,
          isBaseline: false,
          linkedUser: u,
          linkedUserId: u.id,
          source: 'PORTAL_ACCOUNT',
        });
      }
    });

    return Array.from(rowMap.values()).map((r) => {
      const cleanName = String(r.hodName || '').trim();
      const isAssigned = Boolean(
        cleanName && cleanName.toLowerCase() !== 'not specified' && cleanName !== '-',
      );
      return {
        ...r,
        hodName: isAssigned ? cleanName : 'Not specified',
        isAssigned,
      };
    });
  }, [hodAssignments, hods]);

  const allHodCompanies = useMemo(() => {
    const set = new Set<string>();
    COMPANY_DEPARTMENT_DATA.forEach((c) => set.add(c.name));
    combinedDepartmentHods.forEach((r) => {
      if (r.company) set.add(r.company);
    });
    return Array.from(set).filter(Boolean).sort();
  }, [combinedDepartmentHods]);

  const filteredDepartmentHods = useMemo(() => {
    return combinedDepartmentHods.filter((r) => {
      if (hodCompanyFilter !== 'ALL' && r.company !== hodCompanyFilter) return false;
      if (hodStatusFilter === 'ASSIGNED' && !r.isAssigned) return false;
      if (hodStatusFilter === 'UNASSIGNED' && r.isAssigned) return false;
      if (hodStatusFilter === 'PORTAL_ACTIVE' && !r.linkedUser?.isActive) return false;
      if (hodSearch.trim()) {
        const q = hodSearch.toLowerCase();
        return (
          r.company.toLowerCase().includes(q) ||
          r.departmentName.toLowerCase().includes(q) ||
          r.hodName.toLowerCase().includes(q) ||
          (r.hodEmail || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [combinedDepartmentHods, hodCompanyFilter, hodStatusFilter, hodSearch]);

  const groupedDepartmentHods = useMemo(() => {
    const groups = new Map<string, any[]>();
    filteredDepartmentHods.forEach((row) => {
      const list = groups.get(row.company) || [];
      list.push(row);
      groups.set(row.company, list);
    });
    return Array.from(groups.entries());
  }, [filteredDepartmentHods]);

  const openEditHodModal = (row: any) => {
    setIsAddDeptHodOpen(false);
    setEditingHodRow(row);
    setEditHodCompany(row.company || 'SCI');
    setEditHodDept(row.departmentName || '');
    setEditHodName(row.isAssigned ? row.hodName : '');
    setEditHodEmail(row.hodEmail || row.linkedUser?.email || '');
    setEditHodConfirmed(row.isAssigned ? Boolean(row.isConfirmed) : true);
    setEditHodActive(row.linkedUser ? Boolean(row.linkedUser.isActive) : true);
    setEditHodProvisionPortal(false);
    setEditHodPassword(`HodPass#${Math.floor(1000 + Math.random() * 9000)}!`);
    setEditHodError(null);
  };

  const openAddDeptHodModal = () => {
    setEditingHodRow(null);
    setIsAddDeptHodOpen(true);
    setEditHodCompany(hodCompanyFilter !== 'ALL' ? hodCompanyFilter : COMPANY_DEPARTMENT_DATA[0].name);
    setEditHodDept('');
    setEditHodName('');
    setEditHodEmail('');
    setEditHodConfirmed(true);
    setEditHodActive(true);
    setEditHodProvisionPortal(false);
    setEditHodPassword(`HodPass#${Math.floor(1000 + Math.random() * 9000)}!`);
    setEditHodError(null);
  };

  const handleOpenRegisterModalForRow = (row: any) => {
    setHodCompany(row.company || COMPANY_DEPARTMENT_DATA[0].name);
    setHodDept(row.departmentName || 'General');
    if (row.isAssigned) {
      const { firstName, lastName } = extractHodName(row.hodName);
      setHodFirstName(firstName);
      setHodLastName(lastName);
    } else {
      setHodFirstName('');
      setHodLastName('');
    }
    setHodEmail(row.hodEmail || '');
    setHodPassword(`HodPass#${Math.floor(1000 + Math.random() * 9000)}!`);
    setHodFormError(null);
    setIsRegisteringHod(true);
  };

  const handleSaveHodAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditHodError(null);

    if (!editHodCompany.trim() || !editHodDept.trim()) {
      setEditHodError('Company and Department are required.');
      return;
    }
    if (editHodProvisionPortal && (!editHodName.trim() || !editHodEmail.trim())) {
      setEditHodError('HOD Name and Working Email are required to provision a Port 5175 login account.');
      return;
    }

    try {
      setIsSavingHodEdit(true);
      const payload = {
        ...(editingHodRow?.id ? { id: editingHodRow.id } : {}),
        company: editHodCompany.trim(),
        departmentName: editHodDept.trim(),
        hodName: editHodName.trim() || 'Not specified',
        hodEmail: editHodEmail.trim().toLowerCase(),
        isConfirmed: Boolean(editHodName.trim()) && editHodConfirmed,
        linkedUserId: editingHodRow?.linkedUser?.id || editingHodRow?.linkedUserId || null,
        ...(editingHodRow?.linkedUser ? { isActive: editHodActive } : {}),
        provisionAccount: !editingHodRow?.linkedUser && editHodProvisionPortal,
        password: editHodPassword,
      };

      if (editingHodRow?.id) {
        await api.patch(`/users/hod-assignments/${editingHodRow.id}`, payload);
      } else {
        await api.post('/users/hod-assignments', payload);
      }

      await Promise.all([fetchHods(), fetchUsers(), fetchDispatches()]);
      setEditingHodRow(null);
      setIsAddDeptHodOpen(false);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to save HOD assignment.';
      setEditHodError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsSavingHodEdit(false);
    }
  };

  const handleRemoveHodFromDept = async (row: any, removeEntireDepartment = false) => {
    const hasPortalUser = Boolean(row.linkedUser?.id);
    const promptMsg = removeEntireDepartment
      ? `Delete custom department "${row.departmentName}" (${row.company}) from HOD directory?`
      : hasPortalUser
      ? `Remove HOD "${row.hodName}" from ${row.company} • ${row.departmentName}? Their Port 5175 HOD account will also be deleted so you can assign a new HOD.`
      : `Clear HOD "${row.hodName}" from ${row.company} • ${row.departmentName} (reset to Not specified)?`;

    if (!window.confirm(promptMsg)) return;

    try {
      setRemovingHodKey(row.id);
      const params = new URLSearchParams();
      params.set('company', row.company);
      params.set('departmentName', row.departmentName);
      if (row.linkedUser?.id) {
        params.set('linkedUserId', row.linkedUser.id);
        params.set('deleteUserAccount', 'true');
      }
      if (removeEntireDepartment) {
        params.set('removeDepartment', 'true');
      }
      await api.delete(`/users/hod-assignments/${row.id}?${params.toString()}`);
      await Promise.all([fetchHods(), fetchUsers()]);
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || 'Failed to remove HOD.');
    } finally {
      setRemovingHodKey(null);
    }
  };

  const selectedCompanyData = getCompanyByName(hodCompany) || COMPANY_DEPARTMENT_DATA[0];

  return (
    <div className="space-y-6 font-['Inter',sans-serif]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-950 text-purple-300 border border-purple-800 font-semibold">
              IT MANAGEMENT CONSOLE • PORT 5174
            </span>
            <span className="text-xs text-slate-400">•</span>
            <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Connected to Cloud Firestore (sci-ticketing)
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            System Administration &amp; Staff Governance
          </h1>
          <p className="text-xs text-slate-500">
            Provision Department Heads (HODs), oversee staff accounts, and monitor system architecture health.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleTestSmtp}
            isLoading={isTestingSmtp}
            className="text-xs border-slate-300 bg-white hover:bg-slate-50 text-slate-700 shadow-sm flex items-center gap-1.5"
            title="Verify Google Workspace SMTP mail connectivity"
          >
            <Mail className="w-3.5 h-3.5 text-blue-600" />
            <span>Test Mail Server (SMTP)</span>
          </Button>
        </div>
      </div>

      {/* SMTP Test Feedback Banner */}
      {smtpTestResult && (
        <div
          className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 text-xs animate-fadeIn ${
            smtpTestResult.success
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {smtpTestResult.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-bold">
                {smtpTestResult.success
                  ? 'Mail Server (Google Workspace SMTP) Connected & Authenticated!'
                  : 'Mail Server SMTP Authentication Notice'}
              </p>
              <p className="text-[11px] mt-0.5 leading-relaxed">
                {smtpTestResult.message}
              </p>
              {!smtpTestResult.success && (
                <div className="mt-2 text-[10px] space-y-1 text-amber-900 bg-amber-100/60 p-2.5 rounded-lg border border-amber-200">
                  <p className="font-bold text-amber-950">How to resolve for Google Workspace (admin.google.com):</p>
                  <p>1. <strong>Google App Password (Recommended)</strong>: Sign in to <span className="font-mono font-semibold">myaccount.google.com/apppasswords</span> as <span className="font-mono font-semibold">int.it@steradiancapital.com</span>. Create an App password (16 characters) and paste into <span className="font-mono font-semibold">backend/.env</span> under <span className="font-mono">SMTP_PASS</span>.</p>
                  <p>2. <strong>Google Admin Relay Service</strong>: In <span className="font-mono font-semibold">admin.google.com</span> &gt; Apps &gt; Google Workspace &gt; Gmail &gt; Routing &gt; configure <strong>SMTP relay service</strong> with <span className="font-mono">smtp-relay.gmail.com</span>.</p>
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSmtpTestResult(null)}
            className="text-slate-400 hover:text-slate-600 text-xs p-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Account Toggle Error Alert */}
      {toggleErrorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
            <span>{toggleErrorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setToggleErrorMsg(null)}
            className="text-rose-500 hover:text-rose-700 font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        <button
          onClick={() => setTab('hods')}
          className={`pb-2.5 text-xs font-semibold px-3 border-b-2 transition-colors flex items-center gap-1.5 ${
            tab === 'hods'
              ? 'border-amber-600 text-amber-700 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Award className="w-3.5 h-3.5" />
          <span>
            Department Heads (HODs) ({combinedDepartmentHods.filter((r) => r.isAssigned).length})
          </span>
        </button>

        <button
          onClick={() => setTab('users')}
          className={`pb-2.5 text-xs font-semibold px-3 border-b-2 transition-colors flex items-center gap-1.5 ${
            tab === 'users'
              ? 'border-purple-600 text-purple-700 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Registered Accounts ({users.length})</span>
        </button>

        <button
          onClick={() => setTab('dept-tickets')}
          className={`pb-2.5 text-xs font-semibold px-3 border-b-2 transition-colors flex items-center gap-1.5 ${
            tab === 'dept-tickets'
              ? 'border-[#F26522] text-[#d95314] font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <TicketIcon className="w-3.5 h-3.5" />
          <span>Department-Wise Tickets</span>
        </button>

        <button
          onClick={() => setTab('telemetry')}
          className={`pb-2.5 text-xs font-semibold px-3 border-b-2 transition-colors flex items-center gap-1.5 ${
            tab === 'telemetry'
              ? 'border-indigo-600 text-indigo-700 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          <span>System Health &amp; Telemetry</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* 1. COMPANY & DEPARTMENT-WISE HOD MANAGEMENT + CRUD                        */}
      {/* ========================================================================= */}
      {tab === 'hods' && (
        <div className="space-y-6">
          {/* Summary KPI Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <Card className="p-3.5">
              <span className="text-[10px] font-bold uppercase text-slate-400">Companies</span>
              <div className="text-xl font-bold text-slate-900 mt-1">{allHodCompanies.length}</div>
            </Card>
            <Card className="p-3.5">
              <span className="text-[10px] font-bold uppercase text-slate-400">Total Departments</span>
              <div className="text-xl font-bold text-slate-900 mt-1">{combinedDepartmentHods.length}</div>
            </Card>
            <Card className="p-3.5">
              <span className="text-[10px] font-bold uppercase text-amber-600">HODs Assigned</span>
              <div className="text-xl font-bold text-amber-600 mt-1">
                {combinedDepartmentHods.filter((r) => r.isAssigned).length}
              </div>
            </Card>
            <Card className="p-3.5">
              <span className="text-[10px] font-bold uppercase text-emerald-600">Portal Active (5175)</span>
              <div className="text-xl font-bold text-emerald-600 mt-1">
                {hods.filter((h) => Boolean(h.isActive)).length}
              </div>
            </Card>
            <Card className="p-3.5">
              <span className="text-[10px] font-bold uppercase text-slate-400">Unassigned Depts</span>
              <div className="text-xl font-bold text-slate-600 mt-1">
                {combinedDepartmentHods.filter((r) => !r.isAssigned).length}
              </div>
            </Card>
          </div>

          <Card className="shadow-sm">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-3.5 border-b border-slate-100">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-600" />
                  <span>Company &amp; Department-Wise HOD Directory (CRUD Management)</span>
                </CardTitle>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  View all Department Heads grouped by Company &amp; Department. Edit, change/replace, remove HODs, or provision Port <span className="font-mono text-amber-700 font-bold">5175</span> login access.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  onClick={fetchHods}
                  size="sm"
                  variant="outline"
                  className="text-xs text-slate-600"
                  title="Refresh HOD List"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingHods ? 'animate-spin' : ''}`} />
                </Button>
                <Button
                  onClick={openAddDeptHodModal}
                  size="sm"
                  variant="outline"
                  className="text-xs border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 font-semibold"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Add Dept / HOD
                </Button>
                <Button
                  onClick={handleOpenRegisterModal}
                  size="sm"
                  variant="primary"
                  className="bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Register New HOD (5175)
                </Button>
              </div>
            </CardHeader>

            {/* Filter, Search & View Toggle Bar */}
            <div className="p-3 bg-slate-50 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center gap-2 justify-between">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <input
                  type="text"
                  placeholder="Search company, department, HOD name, email..."
                  value={hodSearch}
                  onChange={(e) => setHodSearch(e.target.value)}
                  className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-500 w-full max-w-xs"
                />

                <select
                  value={hodCompanyFilter}
                  onChange={(e) => setHodCompanyFilter(e.target.value)}
                  className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-amber-500"
                >
                  <option value="ALL">All Companies ({allHodCompanies.length})</option>
                  {allHodCompanies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <select
                  value={hodStatusFilter}
                  onChange={(e) => setHodStatusFilter(e.target.value as any)}
                  className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-amber-500"
                >
                  <option value="ALL">All Departments ({combinedDepartmentHods.length})</option>
                  <option value="ASSIGNED">HOD Assigned ({combinedDepartmentHods.filter((r) => r.isAssigned).length})</option>
                  <option value="UNASSIGNED">Not Specified ({combinedDepartmentHods.filter((r) => !r.isAssigned).length})</option>
                  <option value="PORTAL_ACTIVE">Portal Active 5175 ({combinedDepartmentHods.filter((r) => r.linkedUser?.isActive).length})</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                  Showing {filteredDepartmentHods.length} of {combinedDepartmentHods.length} depts
                </span>
                <div className="flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setHodViewLayout('grouped')}
                    className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 ${
                      hodViewLayout === 'grouped'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="w-3 h-3" /> By Company
                  </button>
                  <button
                    type="button"
                    onClick={() => setHodViewLayout('table')}
                    className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 ${
                      hodViewLayout === 'table'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <List className="w-3 h-3" /> Flat Table
                  </button>
                </div>
              </div>
            </div>

            <CardContent className="p-4">
              {isLoadingHods ? (
                <div className="p-8 text-center text-xs text-slate-400">Loading Department Heads...</div>
              ) : filteredDepartmentHods.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  No companies or departments match the current search/filter.
                </div>
              ) : hodViewLayout === 'grouped' ? (
                <div className="space-y-4">
                  {groupedDepartmentHods.map(([companyName, deptRows]) => {
                    const assignedCount = deptRows.filter((d) => d.isAssigned).length;
                    const portalCount = deptRows.filter((d) => d.linkedUser?.isActive).length;
                    return (
                      <div
                        key={companyName}
                        className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-2xs"
                      >
                        <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-3 flex-wrap">
                          <div className="flex items-center gap-2.5">
                            <Building2 className="w-4 h-4 text-amber-400" />
                            <span className="font-bold text-sm">{companyName}</span>
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
                              {deptRows.length} Dept{deptRows.length === 1 ? '' : 's'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30 font-semibold">
                              {assignedCount} HOD Assigned
                            </span>
                            {portalCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-semibold">
                                {portalCount} Port 5175 Active
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="divide-y divide-slate-100">
                          {deptRows.map((row) => (
                            <div
                              key={row.id}
                              className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-amber-50/20 transition-colors text-xs"
                            >
                              <div className="flex items-start gap-3 min-w-0 flex-1">
                                <div className="mt-0.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-semibold text-slate-800 flex items-center gap-1.5 shrink-0">
                                  <Layers className="w-3.5 h-3.5 text-slate-500" />
                                  <span>{row.departmentName}</span>
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    {row.isAssigned ? (
                                      <span className="font-bold text-slate-900">{row.hodName}</span>
                                    ) : (
                                      <span className="italic text-slate-400 font-medium">
                                        Not specified (No HOD assigned)
                                      </span>
                                    )}

                                    {row.linkedUser ? (
                                      <Badge variant={row.linkedUser.isActive ? 'success' : 'default'}>
                                        {row.linkedUser.isActive
                                          ? 'Port 5175 Active'
                                          : 'Account Deactivated'}
                                      </Badge>
                                    ) : row.isAssigned ? (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                        Directory HOD (No 5175 Login)
                                      </span>
                                    ) : null}
                                  </div>

                                  {(row.hodEmail || row.linkedUser?.email) && (
                                    <p className="text-[11px] font-mono text-slate-500 mt-0.5 flex items-center gap-1">
                                      <Mail className="w-3 h-3 text-slate-400" />
                                      <span>{row.hodEmail || row.linkedUser?.email}</span>
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditHodModal(row)}
                                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-indigo-200 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-all inline-flex items-center gap-1"
                                  title="Edit or Change Department HOD"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>{row.isAssigned ? 'Change / Edit HOD' : 'Assign HOD'}</span>
                                </button>

                                {row.linkedUser ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenDispatchCredsModal(row.linkedUser)}
                                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100 transition-all inline-flex items-center gap-1"
                                    >
                                      <Mail className="w-3 h-3" />
                                      <span>Email Login</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleToggleUserStatus(
                                          row.linkedUser.id,
                                          Boolean(row.linkedUser.isActive),
                                        )
                                      }
                                      disabled={togglingId === row.linkedUser.id}
                                      className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-all ${
                                        row.linkedUser.isActive
                                          ? 'border-red-200 text-red-600 bg-red-50/40 hover:bg-red-100'
                                          : 'border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                                      }`}
                                    >
                                      {togglingId === row.linkedUser.id
                                        ? '...'
                                        : row.linkedUser.isActive
                                        ? 'Deactivate'
                                        : 'Activate'}
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenRegisterModalForRow(row)}
                                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-amber-200 text-amber-800 bg-amber-50 hover:bg-amber-100 transition-all inline-flex items-center gap-1"
                                    title="Provision Port 5175 HOD Login"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    <span>Create 5175 Login</span>
                                  </button>
                                )}

                                {(row.isAssigned || !row.isBaseline) && (
                                  <button
                                    type="button"
                                    disabled={removingHodKey === row.id}
                                    onClick={() =>
                                      handleRemoveHodFromDept(row, !row.isBaseline && !row.isAssigned)
                                    }
                                    className="p-1.5 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 transition-all"
                                    title={
                                      row.isAssigned
                                        ? 'Remove HOD from this department'
                                        : 'Delete custom department'
                                    }
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                      <tr>
                        <th className="py-2.5 px-3">Company</th>
                        <th className="py-2.5 px-3">Department</th>
                        <th className="py-2.5 px-3">Department Head (HOD)</th>
                        <th className="py-2.5 px-3">Portal Status</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredDepartmentHods.map((row) => (
                        <tr key={row.id} className="hover:bg-amber-50/20">
                          <td className="py-2.5 px-3 font-bold text-slate-900">{row.company}</td>
                          <td className="py-2.5 px-3 text-slate-700 font-medium">{row.departmentName}</td>
                          <td className="py-2.5 px-3">
                            <div className={row.isAssigned ? 'font-bold text-slate-900' : 'italic text-slate-400'}>
                              {row.hodName}
                            </div>
                            {(row.hodEmail || row.linkedUser?.email) && (
                              <div className="text-[11px] font-mono text-slate-500">
                                {row.hodEmail || row.linkedUser?.email}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {row.linkedUser ? (
                              <Badge variant={row.linkedUser.isActive ? 'success' : 'default'}>
                                {row.linkedUser.isActive ? 'Active (5175)' : 'Deactivated'}
                              </Badge>
                            ) : row.isAssigned ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                Directory Only
                              </span>
                            ) : (
                              <span className="text-slate-400">Unassigned</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEditHodModal(row)}
                                className="px-2 py-1 rounded text-[11px] font-semibold border border-indigo-200 text-indigo-700 bg-indigo-50 hover:bg-indigo-100"
                              >
                                {row.isAssigned ? 'Edit / Change' : 'Assign'}
                              </button>
                              {row.linkedUser ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenDispatchCredsModal(row.linkedUser)}
                                  className="px-2 py-1 rounded text-[11px] font-semibold border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100"
                                >
                                  Email Login
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleOpenRegisterModalForRow(row)}
                                  className="px-2 py-1 rounded text-[11px] font-semibold border border-amber-200 text-amber-800 bg-amber-50 hover:bg-amber-100"
                                >
                                  5175 Login
                                </button>
                              )}
                              {row.isAssigned && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveHodFromDept(row)}
                                  className="p-1 rounded border border-rose-200 text-rose-600 hover:bg-rose-50"
                                  title="Remove HOD"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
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

          {/* COMPANY EMAIL CREDENTIAL DISPATCH AUDIT LOG */}
          <Card className="shadow-sm">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-3.5 border-b border-slate-100 bg-slate-50/50">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-600" />
                  <span>Company Email Dispatches &amp; Credentials Sent Log</span>
                </CardTitle>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Audit log of official credentials dispatched to company email mailboxes for Port 5175 access.
                </p>
              </div>

              <Button
                onClick={fetchDispatches}
                size="sm"
                variant="outline"
                className="text-xs text-slate-600"
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoadingDispatches ? 'animate-spin' : ''}`} />
                Refresh Dispatches
              </Button>
            </CardHeader>

            <CardContent className="p-0 overflow-x-auto">
              {isLoadingDispatches ? (
                <div className="p-8 text-center text-xs text-slate-400">Loading dispatch records...</div>
              ) : emailDispatches.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No company email credentials dispatched yet. Register an HOD above to generate dispatch records.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                    <tr>
                      <th className="py-2.5 px-4">Recipient</th>
                      <th className="py-2.5 px-4">Company Email</th>
                      <th className="py-2.5 px-4">Department &amp; Company</th>
                      <th className="py-2.5 px-4">Delivery Status</th>
                      <th className="py-2.5 px-4">Dispatched At</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {emailDispatches.map((d: any) => (
                      <tr key={d.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4 font-bold text-slate-900">{d.recipientName}</td>
                        <td className="py-3 px-4 font-mono text-blue-600 font-semibold">{d.to}</td>
                        <td className="py-3 px-4 text-slate-600">
                          {d.department} • <span className="font-semibold">{d.company}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            {d.status || 'DELIVERED'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                          {d.sentAt?.replace('T', ' ').split('.')[0] || '—'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setDispatchedEmail(d)}
                            className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 transition-all"
                          >
                            View / Copy
                          </button>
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

      {/* ========================================================================= */}
      {/* 2. ALL ACCOUNTS DIRECTORY TAB (DATABASE USERS)                            */}
      {/* ========================================================================= */}
      {tab === 'users' && (
        <Card className="shadow-sm">
          <CardHeader className="py-3.5 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Users className="w-4 h-4 text-purple-600" />
                <span>Registered Accounts Directory ({users.length})</span>
              </CardTitle>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Activate or deactivate any Admin, IT Staff, HOD, or Employee account and dispatch login credentials.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                onClick={fetchUsers}
                size="sm"
                variant="outline"
                className="text-xs text-slate-600"
                title="Refresh Accounts"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </Button>
              <Button
                onClick={handleOpenProvisionUserModal}
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-3.5 py-1.5 rounded-xl shadow-sm flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Provision User &amp; Email Credentials</span>
              </Button>
            </div>
          </CardHeader>

          {/* Search & Role / Status Filters for All Accounts */}
          <div className="p-3 bg-slate-50 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name, email, company, dept..."
                  className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
              </div>

              <div className="flex items-center gap-1 bg-white border border-slate-200 p-0.5 rounded-lg">
                {[
                  { key: 'ALL', label: `All (${users.length})` },
                  {
                    key: 'ADMINS',
                    label: `Admins & IT (${users.filter((u) => ['SYSTEM_ADMIN', 'IT_MANAGER', 'IT_ASSISTANT'].includes(u.role)).length})`,
                  },
                  { key: 'HOD', label: `HODs (${users.filter((u) => u.role === 'HOD').length})` },
                  { key: 'EMPLOYEE', label: `Employees (${users.filter((u) => u.role === 'EMPLOYEE').length})` },
                ].map((pill) => (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setUserRoleFilter(pill.key as any)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                      userRoleFilter === pill.key
                        ? 'bg-purple-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            <select
              value={userStatusFilter}
              onChange={(e) => setUserStatusFilter(e.target.value as any)}
              className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Only ({users.filter((u) => Boolean(u.isActive)).length})</option>
              <option value="DEACTIVATED">Deactivated Only ({users.filter((u) => !u.isActive).length})</option>
            </select>
          </div>

          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-4">User</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Company &amp; Dept</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users
                  .filter((u) => {
                    if (userRoleFilter === 'ADMINS' && !['SYSTEM_ADMIN', 'IT_MANAGER', 'IT_ASSISTANT'].includes(u.role)) {
                      return false;
                    }
                    if (userRoleFilter === 'HOD' && u.role !== 'HOD') return false;
                    if (userRoleFilter === 'EMPLOYEE' && u.role !== 'EMPLOYEE') return false;
                    if (userStatusFilter === 'ACTIVE' && !u.isActive) return false;
                    if (userStatusFilter === 'DEACTIVATED' && Boolean(u.isActive)) return false;
                    if (userSearch.trim()) {
                      const q = userSearch.toLowerCase();
                      const match =
                        (u.displayName || '').toLowerCase().includes(q) ||
                        (u.email || '').toLowerCase().includes(q) ||
                        (u.company || '').toLowerCase().includes(q) ||
                        (u.departmentName || '').toLowerCase().includes(q) ||
                        (u.role || '').toLowerCase().includes(q);
                      if (!match) return false;
                    }
                    return true;
                  })
                  .map((u) => {
                    const isSelfSession = currentUser?.id === u.id;
                    const isActive = Boolean(u.isActive);

                    return (
                      <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-slate-200 text-slate-700 font-bold flex items-center justify-center text-[10px]">
                              {u.firstName?.[0] || u.displayName?.[0] || 'U'}
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <p className="font-bold text-slate-900">{u.displayName}</p>
                                {isSelfSession && (
                                  <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-bold">
                                    You
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-400 font-mono">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              u.role === 'SYSTEM_ADMIN'
                                ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                : u.role === 'IT_MANAGER'
                                ? 'bg-blue-100 text-blue-800 border border-blue-200'
                                : u.role === 'IT_ASSISTANT'
                                ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                                : u.role === 'HOD'
                                ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {u.company || '—'} • {u.departmentName || 'General'}
                        </td>
                        <td className="py-3 px-4">
                          <Badge variant={isActive ? 'success' : 'default'}>
                            {isActive ? 'Active' : 'Deactivated'}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenDispatchCredsModal(u)}
                              className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100 transition-all flex items-center gap-1"
                              title="Dispatch new password to user's working email"
                            >
                              <Mail className="w-3 h-3 text-blue-600" />
                              <span>Email Login</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleUserStatus(u.id, isActive)}
                              disabled={togglingId === u.id || (isSelfSession && isActive)}
                              title={
                                isSelfSession && isActive
                                  ? 'Cannot deactivate your own active session'
                                  : isActive
                                  ? `Deactivate ${u.displayName}`
                                  : `Activate ${u.displayName}`
                              }
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                                isActive
                                  ? 'border-red-200 text-red-600 bg-red-50/40 hover:bg-red-100'
                                  : 'border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                              }`}
                            >
                              {togglingId === u.id
                                ? 'Updating...'
                                : isSelfSession && isActive
                                ? 'Current Session'
                                : isActive
                                ? 'Deactivate'
                                : 'Activate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* ========================================================================= */}
      {/* 2B. DEPARTMENT-WISE TICKETS TAB                                           */}
      {/* ========================================================================= */}
      {tab === 'dept-tickets' && <DepartmentTicketsPanel />}

      {/* ========================================================================= */}
      {/* 3. SECURITY & TELEMETRY TAB                                               */}
      {/* ========================================================================= */}
      {tab === 'telemetry' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="p-5 space-y-3">
            <CardTitle className="text-xs font-bold flex items-center gap-2 uppercase tracking-wider text-slate-700">
              <Server className="w-4 h-4 text-purple-600" />
              Multi-Portal Architecture &amp; Port Mapping
            </CardTitle>
            <div className="space-y-2 text-xs">
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-1">
                <span className="font-bold text-blue-900 text-xs block">
                  Port 5173 • Employee Self-Service Desk
                </span>
                <p className="text-slate-600 text-[11px]">
                  Public employee helpdesk for submitting incident/service tickets and filing official IT asset request forms.
                </p>
              </div>

              <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-xl space-y-1">
                <span className="font-bold text-purple-900 text-xs block">
                  Port 5174 • IT Management &amp; Admin Console
                </span>
                <p className="text-slate-600 text-[11px]">
                  Exclusive operational dashboard for IT Manager &amp; System Administrators. Provision HODs and govern corporate infrastructure.
                </p>
              </div>

              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-1">
                <span className="font-bold text-amber-900 text-xs block">
                  Port 5175 • Head of Department (HOD) Portal
                </span>
                <p className="text-slate-600 text-[11px]">
                  Strictly isolated sandbox for Department Heads to review asset requests and monitor hardware allocated to their department.
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <CardTitle className="text-xs font-bold flex items-center gap-2 uppercase tracking-wider text-slate-700">
              <Database className="w-4 h-4 text-blue-600" />
              Database Engine &amp; Security Protocols
            </CardTitle>
            <div className="space-y-2 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Firestore Instance</span>
                  <span className="text-[10px] font-mono font-bold text-emerald-600">CONNECTED</span>
                </div>
                <p className="text-[11px] text-slate-500 font-mono">Project: sci-ticketing • asia-south1</p>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Password Hashing</span>
                  <span className="text-[10px] font-mono font-bold text-purple-700">ARGON2ID</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Military-grade memory-hard hashing protects all credentials dispatched to HODs and IT Staff.
                </p>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Department Privacy Enforcement</span>
                  <span className="text-[10px] font-mono font-bold text-emerald-600">ACTIVE</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Server-side security rules ensure HODs cannot view or access data belonging to other companies or departments.
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADD / EDIT / CHANGE COMPANY & DEPARTMENT HOD                       */}
      {/* ========================================================================= */}
      {(editingHodRow || isAddDeptHodOpen) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-white rounded-2xl w-full max-w-lg p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingHodRow
                    ? `Edit / Change HOD — ${editingHodRow.company} (${editingHodRow.departmentName})`
                    : 'Add Department & Assign HOD'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Change the Department Head name, email, status, or reassign another person.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingHodRow(null);
                  setIsAddDeptHodOpen(false);
                }}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editHodError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>{editHodError}</span>
              </div>
            )}

            <form onSubmit={handleSaveHodAssignment} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Company *</label>
                  <input
                    type="text"
                    required
                    list="hod-company-suggestions"
                    value={editHodCompany}
                    onChange={(e) => setEditHodCompany(e.target.value)}
                    placeholder="e.g. SCI, Mulberry..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Department *</label>
                  <input
                    type="text"
                    required
                    value={editHodDept}
                    onChange={(e) => setEditHodDept(e.target.value)}
                    placeholder="e.g. Finance, Operations..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-bold text-slate-700">
                    Head of Department (HOD) Full Name
                  </label>
                  {editHodName && (
                    <button
                      type="button"
                      onClick={() => setEditHodName('')}
                      className="text-[10px] text-rose-600 hover:underline font-semibold"
                    >
                      Clear HOD (Set Not Specified)
                    </button>
                  )}
                </div>
                <PersonAutocomplete
                  value={editHodName}
                  onChange={(val) => setEditHodName(val)}
                  onSelectSuggestion={(sug) => {
                    if (sug.email) {
                      setEditHodEmail(sug.email);
                    }
                  }}
                  suggestions={hodNameSuggestions}
                  placeholder="Type HOD name to search & select (leave blank for Not specified)"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  HOD Working Email
                </label>
                <input
                  type="email"
                  value={editHodEmail}
                  onChange={(e) => setEditHodEmail(e.target.value)}
                  placeholder="hod.name@steradiancapital.com"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                />
              </div>

              {editingHodRow?.linkedUser ? (
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-amber-950 block">Port 5175 Account Status</span>
                    <span className="text-[11px] text-amber-800">
                      Syncs changes directly to linked login account ({editingHodRow.linkedUser.email}).
                    </span>
                  </div>
                  <select
                    value={editHodActive ? 'ACTIVE' : 'INACTIVE'}
                    onChange={(e) => setEditHodActive(e.target.value === 'ACTIVE')}
                    className="bg-white border border-amber-300 rounded-lg px-2.5 py-1 text-xs font-semibold"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Deactivated</option>
                  </select>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editHodProvisionPortal}
                      onChange={(e) => setEditHodProvisionPortal(e.target.checked)}
                    />
                    <span className="font-semibold text-slate-800">
                      Also create Port 5175 HOD login account &amp; send credentials
                    </span>
                  </label>
                  {editHodProvisionPortal && (
                    <input
                      type="text"
                      value={editHodPassword}
                      onChange={(e) => setEditHodPassword(e.target.value)}
                      placeholder="Temporary Password (min 8 chars)"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono"
                    />
                  )}
                </div>
              )}

              <datalist id="hod-company-suggestions">
                {allHodCompanies.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditingHodRow(null);
                    setIsAddDeptHodOpen(false);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  isLoading={isSavingHodEdit}
                  className="bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                >
                  Save HOD Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: REGISTER NEW HOD DIALOG                                            */}
      {/* ========================================================================= */}
      {isRegisteringHod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                  <Award className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Register Head of Department (HOD)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Provision an HOD account and assign company credentials for Port 5175.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRegisteringHod(false)}
                className="text-slate-400 hover:text-slate-600 text-xs p-1"
              >
                ✕
              </button>
            </div>

            {hodFormError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
                <span>{hodFormError}</span>
              </div>
            )}

            <form onSubmit={handleRegisterHodSubmit} className="space-y-3.5 text-xs">
              {/* Company & Department Selection */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Company
                  </label>
                  <select
                    value={hodCompany}
                    onChange={(e) => handleCompanyChange(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {COMPANY_DEPARTMENT_DATA.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Department
                  </label>
                  <select
                    value={hodDept}
                    onChange={(e) => handleDeptChange(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {selectedCompanyData.departments
                      .filter((d) => d.name !== 'IT')
                      .map((d) => (
                        <option key={d.name} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Name Fields */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    First Name
                  </label>
                  <input
                    type="text"
                    required
                    value={hodFirstName}
                    onChange={(e) => setHodFirstName(e.target.value)}
                    placeholder="e.g. Kasun"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Last Name
                  </label>
                  <input
                    type="text"
                    required
                    value={hodLastName}
                    onChange={(e) => setHodLastName(e.target.value)}
                    placeholder="e.g. Silva"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-400 -mt-1">
                ✦ Auto-filled from company directory — you may edit if needed.
              </p>

              {/* Company Email Field */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Company Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={hodEmail}
                    onChange={(e) => setHodEmail(e.target.value)}
                    placeholder="e.g. kasun.silva@steradiancapital.com"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <p className="text-[10px] text-slate-500 mt-1">
                  Credentials and login access details will be dispatched to this company email.
                </p>
              </div>

              {/* Initial Password Field */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Assigned Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setHodPassword(`HodPass#${Math.floor(1000 + Math.random() * 9000)}!`)}
                    className="text-[10px] text-amber-700 font-semibold hover:underline"
                  >
                    Generate Random
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={hodPassword}
                    onChange={(e) => setHodPassword(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 leading-relaxed">
                <span className="font-bold text-amber-950">Security Notice: </span>
                This HOD account will be granted exclusive monitoring rights over <strong>{hodDept}</strong> requests and assets at <strong>{hodCompany}</strong> on Port 5175.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsRegisteringHod(false)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={isSubmittingHod}
                  className="bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs px-4"
                >
                  <Award className="w-3.5 h-3.5 mr-1" /> Provision HOD &amp; Send Credentials
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: PROVISION NEW USER / EMPLOYEE & DISPATCH CREDENTIALS               */}
      {/* ========================================================================= */}
      {isProvisioningUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Provision User &amp; Email Credentials
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Create a corporate account and dispatch access credentials to their working email.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsProvisioningUser(false)}
                className="text-slate-400 hover:text-slate-600 text-xs p-1"
              >
                ✕
              </button>
            </div>

            {userFormError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
                <span>{userFormError}</span>
              </div>
            )}

            <form onSubmit={handleProvisionUserSubmit} className="space-y-3.5 text-xs">
              {/* Role Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Account Role
                </label>
                <select
                  value={userRole}
                  onChange={(e) => setUserRole(e.target.value as any)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="EMPLOYEE">Employee (Port 5173 - Self-Service Desk)</option>
                  <option value="IT_ASSISTANT">IT Assistant (Port 5174 - IT Console)</option>
                  <option value="IT_MANAGER">IT Manager (Port 5174 - IT Console)</option>
                  <option value="SYSTEM_ADMIN">System Administrator (Port 5174 - Full Admin)</option>
                </select>
              </div>

              {/* Company & Department */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Company
                  </label>
                  <select
                    value={userCompany}
                    onChange={(e) => handleProvisionUserCompanyChange(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {COMPANY_DEPARTMENT_DATA.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Department
                  </label>
                  <select
                    value={userDept}
                    onChange={(e) => setUserDept(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {(getCompanyByName(userCompany)?.departments || [{ name: 'General' }]).map((d) => (
                      <option key={d.name} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Name Fields */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    First Name
                  </label>
                  <input
                    type="text"
                    required
                    value={userFirstName}
                    onChange={(e) => setUserFirstName(e.target.value)}
                    placeholder="e.g. John"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Last Name
                  </label>
                  <input
                    type="text"
                    required
                    value={userLastName}
                    onChange={(e) => setUserLastName(e.target.value)}
                    placeholder="e.g. Doe"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Working Email */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Working Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={userEmail}
                    onChange={(e) => setUserEmail(e.target.value)}
                    placeholder="e.g. john.doe@steradiancapital.com"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <p className="text-[10px] text-slate-500 mt-1">
                  Login credentials will be dispatched to this working email immediately.
                </p>
              </div>

              {/* Password */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Temporary Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setUserPassword(`User#Pass${Math.floor(1000 + Math.random() * 9000)}!`)}
                    className="text-[10px] text-blue-600 font-semibold hover:underline"
                  >
                    Generate Random
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={userPassword}
                    onChange={(e) => setUserPassword(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsProvisioningUser(false)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={isSubmittingUser}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-4"
                >
                  <Mail className="w-3.5 h-3.5 mr-1" /> Provision &amp; Send Credentials
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: RE-DISPATCH CREDENTIALS TO EXISTING USER                           */}
      {/* ========================================================================= */}
      {selectedUserForDispatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                  <Mail className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Dispatch Credentials to Email
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Reset and send new login credentials to user&apos;s working email.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserForDispatch(null)}
                className="text-slate-400 hover:text-slate-600 text-xs p-1"
              >
                ✕
              </button>
            </div>

            {dispatchCredsError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
                <span>{dispatchCredsError}</span>
              </div>
            )}

            <form onSubmit={handleDispatchCredsSubmit} className="space-y-3.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">User:</span>
                  <span className="font-bold text-slate-900">{selectedUserForDispatch.displayName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Working Email:</span>
                  <span className="font-mono text-blue-700 font-semibold">{selectedUserForDispatch.email}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Role:</span>
                  <span className="font-semibold text-slate-700">{selectedUserForDispatch.role}</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    New Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setDispatchCustomPassword(`Steradian#${Math.floor(100000 + Math.random() * 900000)}!`)}
                    className="text-[10px] text-blue-600 font-semibold hover:underline"
                  >
                    Generate Random
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={dispatchCustomPassword}
                    onChange={(e) => setDispatchCustomPassword(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedUserForDispatch(null)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={isDispatchingCreds}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-4"
                >
                  <Mail className="w-3.5 h-3.5 mr-1" /> Send to Working Email
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: COMPANY EMAIL DISPATCH CONFIRMATION DIALOG                         */}
      {/* ========================================================================= */}
      {dispatchedEmail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-2xl w-full max-w-lg p-6 shadow-2xl border border-slate-200 space-y-4">
            {dispatchedEmail.status === 'FAILED' ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
                    <AlertTriangle className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Account Provisioned • Outbound Email Delivery Notice
                    </h3>
                    <p className="text-xs text-amber-800 font-medium">
                      User is active in database, but mail server rejected SMTP authentication (535).
                    </p>
                  </div>
                </div>

                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs space-y-1.5 text-amber-900">
                  <div className="flex items-center gap-1.5 font-bold text-amber-950">
                    <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                    <span>Action Required: Share Credentials Manually</span>
                  </div>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    Click <strong>&quot;Copy Credentials&quot;</strong> below and send them directly to the employee via Google Chat, Gmail, or WhatsApp.
                  </p>
                  <p className="text-[10px] text-amber-700">
                    To enable automated email delivery: Generate a 16-character Google App Password at <span className="font-mono font-semibold">myaccount.google.com/apppasswords</span> for <span className="font-mono font-semibold">int.it@steradiancapital.com</span> and set into <span className="font-mono font-semibold">backend/.env</span> under <span className="font-mono">SMTP_PASS</span>.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Account Provisioned &amp; Credentials Dispatched!
                  </h3>
                  <p className="text-xs text-slate-500">
                    Official login credentials successfully dispatched to the recipient&apos;s working email address.
                  </p>
                </div>
              </div>
            )}

            {/* Email Preview Card */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Company Account Credentials
                </span>
                {dispatchedEmail.status === 'FAILED' ? (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold text-[10px] flex items-center gap-1 border border-amber-200">
                    <AlertTriangle className="w-3 h-3 text-amber-600" /> Share Manually (M365 535)
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold text-[10px]">
                    ✓ Delivered to Mailbox
                  </span>
                )}
              </div>

              <div>
                <span className="text-slate-500 font-medium">Recipient: </span>
                <strong className="text-slate-900">{dispatchedEmail.recipientName}</strong>
              </div>

              <div>
                <span className="text-slate-500 font-medium">Working Email: </span>
                <span className="font-mono text-blue-700 font-bold">{dispatchedEmail.to}</span>
              </div>

              <div>
                <span className="text-slate-500 font-medium">Company &amp; Dept: </span>
                <span className="text-slate-800 font-semibold">
                  {dispatchedEmail.company} {dispatchedEmail.department ? `• ${dispatchedEmail.department}` : ''}
                </span>
              </div>

              <div className="pt-2 border-t border-slate-200">
                <span className="text-slate-500 font-medium">Portal URL: </span>
                <div className="mt-0.5 font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1.5 rounded-lg border border-blue-200 flex items-center justify-between">
                  <span>{dispatchedEmail.portalUrl || 'http://localhost:5173'}</span>
                  <a
                    href={dispatchedEmail.portalUrl || 'http://localhost:5173'}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-blue-700 hover:text-blue-900 underline font-sans font-semibold flex items-center gap-1"
                  >
                    Open Portal <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              <div>
                <span className="text-slate-500 font-medium">Temporary Password: </span>
                <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 bg-white px-2.5 py-1.5 rounded-lg border border-slate-300 select-all">
                  {dispatchedEmail.temporaryPassword}
                </div>
              </div>
            </div>

            {/* 1-Click Webmail Dispatch (Zero Admin Console Changes Required) */}
            <div className="p-3 bg-slate-100/90 border border-slate-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-blue-600" />
                  <span>Send Direct to Recipient (Zero Admin Console Setup Required)</span>
                </span>
                <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 font-semibold px-2 py-0.5 rounded-full">
                  Instant Webmail Draft
                </span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Click below to open a pre-filled credential draft in your official logged-in webmail. You simply review and click <strong>Send</strong>.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <a
                  href={gmailDraftUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-red-600 hover:bg-red-500 shadow-sm transition-all"
                  title="Open pre-filled draft in Google Workspace / Gmail"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>🚀 Send via Company Gmail</span>
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </a>

                <a
                  href={mailtoDraftUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 shadow-sm transition-all"
                  title="Open pre-filled draft in Outlook or default mail client"
                >
                  <Mail className="w-3.5 h-3.5 text-blue-600" />
                  <span>Open in Outlook / Mail Client</span>
                </a>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant={dispatchedEmail.status === 'FAILED' ? 'primary' : 'outline'}
                size="sm"
                onClick={handleCopyCredentials}
                className={`text-xs ${
                  dispatchedEmail.status === 'FAILED'
                    ? 'bg-amber-600 hover:bg-amber-500 text-white font-bold px-4 shadow-sm'
                    : 'border-blue-300 text-blue-800 hover:bg-blue-50'
                }`}
              >
                {copiedCredentials ? (
                  <>
                    <Check className="w-3.5 h-3.5 mr-1 text-emerald-200" /> Copied All Credentials!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 mr-1" />
                    {dispatchedEmail.status === 'FAILED'
                      ? 'Copy Credentials to Share Manually'
                      : 'Copy Login Details'}
                  </>
                )}
              </Button>

              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => setDispatchedEmail(null)}
                className="bg-slate-900 hover:bg-slate-800 text-white text-xs px-5"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
