import React, { useEffect, useState, useMemo } from 'react';
import {
  Boxes,
  Laptop,
  Monitor,
  HardDrive,
  Search,
  Download,
  Plus,
  RefreshCw,
  Building2,
  UserCheck,
  UserX,
  ShieldCheck,
  CheckCircle2,
  Edit3,
  X,
  Server,
  Check,
  ArrowRightLeft,
  AlertCircle,
  RotateCcw,
  LayoutGrid,
  List,
  Copy,
  Trash2,
  Users,
  Activity,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { api } from '../../lib/api';
import { COMPANY_DEPARTMENT_DATA } from '../../data/company-departments';
import {
  ASSET_DEVICE_CATEGORIES,
  ALL_DEVICE_TYPE_OPTIONS,
  getDeviceTypeFieldConfig,
  getMobileOptionBadges,
} from '../../data/asset-device-config';
import staffDirectoryData from '../../data/staff-directory.json';

type ViewMode = 'all' | 'employee' | 'hod' | 'company' | 'pool';

interface AssigneeFormState {
  assignedToName: string;
  assignedToId: string;
  assignedToEmail: string;
  company: string;
  designation: string;
  department: string;
  billingCompany: string;
}

interface DeviceDraftState {
  draftId: string;
  assetCode: string;
  serialNumber: string;
  imeiNumber: string;
  deviceType: string;
  computerName: string;
  model: string;
  details: string;
  processor: string;
  hdd: string;
  ssd: string;
  ram: string;
  description: string;
  hasBackcover: boolean;
  hasTemperedGlass: boolean;
  mobileSimStatus: '' | 'WITH_SIM' | 'WITHOUT_SIM';
  simNumber: string;
  showAllSpecs: boolean;
}

const EMPTY_ASSIGNEE: AssigneeFormState = {
  assignedToName: '',
  assignedToId: '',
  assignedToEmail: '',
  company: '',
  designation: '',
  department: '',
  billingCompany: '',
};

const createEmptyDeviceDraft = (deviceType = ''): DeviceDraftState => ({
  draftId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  assetCode: '',
  serialNumber: '',
  imeiNumber: '',
  deviceType,
  computerName: '',
  model: '',
  details: '',
  processor: '',
  hdd: '',
  ssd: '',
  ram: '',
  description: '',
  hasBackcover: false,
  hasTemperedGlass: false,
  mobileSimStatus: '',
  simNumber: '',
  showAllSpecs: false,
});

const QUICK_ADD_DEVICE_TYPES = [
  'Laptop',
  'Mobile Phone',
  'Mouse',
  'Keyboard',
  'Charger',
  'Pendrive',
  'Monitor',
  'Headset',
];

export function AdminAssetsInventoryPage() {
  const [assets, setAssets] = useState<any[]>([]);
  const [systemUsers, setSystemUsers] = useState<any[]>([]);
  const [directoryOverrides, setDirectoryOverrides] = useState<any[]>([]);
  const [rmmDevices, setRmmDevices] = useState<any[]>([]);
  const [syncingRmmInModal, setSyncingRmmInModal] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('all');

  // Default to Table View on desktop and Card View on mobile for readability
  const [assetViewLayout, setAssetViewLayout] = useState<'table' | 'cards'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table',
  );
  const [employeeViewLayout, setEmployeeViewLayout] = useState<'cards' | 'table'>('cards');
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [selectedDeptFilter, setSelectedDeptFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [allocationFilter, setAllocationFilter] = useState('ALL');

  // Staff directory filters
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [employeeCompanyFilter, setEmployeeCompanyFilter] = useState('ALL');
  const [employeeDeptFilter, setEmployeeDeptFilter] = useState('ALL');
  const [employeeRoleFilter, setEmployeeRoleFilter] = useState<'ALL' | 'HOD' | 'EMPLOYEE'>('ALL');
  const [employeeAllocationFilter, setEmployeeAllocationFilter] = useState<
    'ALL' | 'ASSIGNED' | 'UNASSIGNED'
  >('ALL');

  // Manual Add (Single or Multi-Device Batch) / Edit Asset Modal
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [assigneeForm, setAssigneeForm] = useState<AssigneeFormState>(EMPTY_ASSIGNEE);
  const [deviceDrafts, setDeviceDrafts] = useState<DeviceDraftState[]>(() => [
    createEmptyDeviceDraft(),
  ]);
  const [quickPickUserKey, setQuickPickUserKey] = useState('');
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Assign from Directory Modal (Multi-select existing pool assets for 1 user)
  const [assigningToStaff, setAssigningToStaff] = useState<any | null>(null);
  const [selectedAssetIdsToAssign, setSelectedAssetIdsToAssign] = useState<string[]>([]);
  const [modalDeviceTypeFilter, setModalDeviceTypeFilter] = useState<string>('ALL');
  const [modalPoolSearch, setModalPoolSearch] = useState<string>('');

  // Multi-select checkboxes in main table / cards
  const [selectedTableAssetIds, setSelectedTableAssetIds] = useState<string[]>([]);

  // Single or Bulk Transfer / Assign Modal (1 asset or N selected assets -> 1 employee/HOD)
  const [transferringAssets, setTransferringAssets] = useState<any[]>([]);
  const [transferTargetUserKey, setTransferTargetUserKey] = useState<string>('');
  const [transferManualName, setTransferManualName] = useState<string>('');

  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);
  const [actionErrorMsg, setActionErrorMsg] = useState<string | null>(null);

  const handleCopy = (text: string, id: string) => {
    if (!text || text === 'N/A' || text === '—') return;
    navigator.clipboard.writeText(text);
    setCopiedField(id);
    setTimeout(() => setCopiedField(null), 1500);
  };

  const fetchData = async () => {
    try {
      setIsLoading(true);
      const [assetsRes, usersRes, overridesRes, rmmRes] = await Promise.all([
        api.get('/assets'),
        api.get('/users?limit=500').catch(() => ({ data: { data: [] } })),
        api.get('/users/directory-overrides').catch(() => ({ data: [] })),
        api.get('/rmm/devices').catch(() => ({ data: [] })),
      ]);

      if (Array.isArray(assetsRes.data)) {
        setAssets(assetsRes.data);
      } else {
        setAssets([]);
      }

      const rawUsers = usersRes.data?.data || usersRes.data || [];
      if (Array.isArray(rawUsers)) {
        setSystemUsers(rawUsers);
      }

      if (Array.isArray(overridesRes.data)) {
        setDirectoryOverrides(overridesRes.data);
      }

      if (Array.isArray(rmmRes.data)) {
        setRmmDevices(rmmRes.data);
      }
    } catch (err) {
      console.warn('Failed to fetch IT assets / users:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const normName = (str: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  // Combined directory of registered portal users (HODs, Employees, Admins) + Excel staff roster
  const combinedPeopleDirectory = useMemo(() => {
    const peopleMap = new Map<string, any>();

    // Priority 1: Registered System Accounts (real HODs, Employees, Admins)
    systemUsers.forEach((u) => {
      const displayName =
        (u.displayName || `${u.firstName || ''} ${u.lastName || ''}`).trim() || u.email;
      const key = `user:${u.id}`;
      peopleMap.set(key, {
        key,
        id: u.id,
        name: displayName,
        email: u.email || '',
        role: u.role || 'EMPLOYEE',
        company: u.company || '',
        department: u.departmentName || u.department || '',
        designation: u.designation || (u.role === 'HOD' ? 'Head of Department' : 'Staff Member'),
        isRegisteredAccount: true,
        isActive: u.isActive !== false,
      });
    });

    // Priority 2: Staff Roster entries (merged with directory overrides & custom additions) not matched to a registered account
    const overrideMap = new Map<string, any>();
    directoryOverrides.forEach((o) => {
      if (o?.id) overrideMap.set(o.id, o);
    });

    const baselineIds = new Set<string>();
    const activeRoster: any[] = [];
    (staffDirectoryData as any[]).forEach((raw) => {
      baselineIds.add(raw.id);
      const override = overrideMap.get(raw.id);
      if (override?.deleted) return;
      activeRoster.push(
        override ? { ...raw, ...override, email: override.email || raw.email || '' } : raw,
      );
    });
    directoryOverrides.forEach((o) => {
      if (!o?.deleted && !baselineIds.has(o.id)) {
        activeRoster.push(o);
      }
    });

    activeRoster.forEach((s) => {
      const sNorm = normName(s.name);
      const alreadyExists = Array.from(peopleMap.values()).some(
        (p) =>
          (s.linkedUserId && p.id === s.linkedUserId) ||
          (normName(p.name) === sNorm && (!s.company || !p.company || p.company === s.company)),
      );
      if (!alreadyExists) {
        const key = `staff:${s.id}`;
        peopleMap.set(key, {
          key,
          id: s.id,
          epfNo: s.epfNo,
          name: s.name,
          email: s.email || '',
          role: 'EMPLOYEE',
          company: s.company || '',
          department: s.department || '',
          designation: s.designation || 'Staff Member',
          assignedHod: s.assignedHod || '',
          isRegisteredAccount: false,
          isActive: true,
        });
      }
    });

    return Array.from(peopleMap.values()).sort((a, b) => {
      if (a.isRegisteredAccount !== b.isRegisteredAccount) {
        return a.isRegisteredAccount ? -1 : 1;
      }
      if (a.role === 'HOD' && b.role !== 'HOD') return -1;
      if (b.role === 'HOD' && a.role !== 'HOD') return 1;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
  }, [systemUsers, directoryOverrides]);

  // Companies & Departments suggestions
  const companiesList = useMemo(() => {
    const set = new Set<string>();
    COMPANY_DEPARTMENT_DATA.forEach((c) => set.add(c.name));
    assets.forEach((a) => {
      if (a.company) set.add(a.company);
      if (a.billingCompany || a.billedCompany) set.add(a.billingCompany || a.billedCompany);
    });
    systemUsers.forEach((u) => {
      if (u.company) set.add(u.company);
    });
    return Array.from(set).filter(Boolean).sort();
  }, [assets, systemUsers]);

  const departmentsList = useMemo(() => {
    const set = new Set<string>();
    COMPANY_DEPARTMENT_DATA.forEach((c) => c.departments.forEach((d) => set.add(d.name)));
    assets.forEach((a) => {
      const d = a.department || a.departmentName;
      if (d) set.add(d);
    });
    systemUsers.forEach((u) => {
      const d = u.departmentName || u.department;
      if (d) set.add(d);
    });
    return Array.from(set).filter(Boolean).sort();
  }, [assets, systemUsers]);

  // Attach assigned assets to each person in the directory
  const mappedStaffRoster = useMemo(() => {
    return combinedPeopleDirectory.map((person) => {
      const pNorm = normName(person.name);
      const pEmail = (person.email || '').toLowerCase().trim();

      const assignedAssets = assets.filter((a) => {
        const isActive =
          a.allocationStatus === 'ASSIGNED_ACTIVE' ||
          (!a.allocationStatus && Boolean((a.assignedToName || '').trim()));
        if (!isActive) return false;
        if (a.assignedToId && a.assignedToId === person.id) return true;
        if (a.assignedToEmail && pEmail && a.assignedToEmail.toLowerCase() === pEmail) return true;
        if (a.assignedToName && pNorm) {
          const aNorm = normName(a.assignedToName);
          if (aNorm === pNorm) return true;
        }
        return false;
      });

      return {
        ...person,
        assignedAssets,
        hasHardware: assignedAssets.length > 0,
        hardwareCount: assignedAssets.length,
      };
    });
  }, [combinedPeopleDirectory, assets]);

  // Filtered People Directory
  const filteredStaff = useMemo(() => {
    return mappedStaffRoster.filter((staff) => {
      if (employeeCompanyFilter !== 'ALL' && staff.company !== employeeCompanyFilter) return false;
      if (employeeDeptFilter !== 'ALL' && staff.department !== employeeDeptFilter) return false;
      if (employeeRoleFilter !== 'ALL' && staff.role !== employeeRoleFilter) return false;
      if (employeeAllocationFilter === 'ASSIGNED' && !staff.hasHardware) return false;
      if (employeeAllocationFilter === 'UNASSIGNED' && staff.hasHardware) return false;

      if (employeeSearch.trim()) {
        const q = employeeSearch.toLowerCase();
        const match =
          (staff.name || '').toLowerCase().includes(q) ||
          (staff.designation || '').toLowerCase().includes(q) ||
          (staff.department || '').toLowerCase().includes(q) ||
          (staff.company || '').toLowerCase().includes(q) ||
          (staff.email || '').toLowerCase().includes(q) ||
          (staff.epfNo || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [
    mappedStaffRoster,
    employeeCompanyFilter,
    employeeDeptFilter,
    employeeRoleFilter,
    employeeAllocationFilter,
    employeeSearch,
  ]);

  // Filtered Assets list
  const filteredAssets = useMemo(() => {
    const hodNameSet = new Set(
      systemUsers
        .filter((u) => u.role === 'HOD')
        .map((u) => normName(u.displayName || `${u.firstName || ''} ${u.lastName || ''}`)),
    );

    return assets.filter((a) => {
      if (viewMode === 'pool') {
        const isAssigned = Boolean((a.assignedToName || '').trim()) && a.allocationStatus === 'ASSIGNED_ACTIVE';
        if (isAssigned) return false;
      }

      if (viewMode === 'hod') {
        const isHodUser =
          (a.designation || '').toLowerCase().includes('hod') ||
          (a.designation || '').toLowerCase().includes('head') ||
          hodNameSet.has(normName(a.assignedToName || ''));
        if (!isHodUser && !a.department && !a.departmentName) return false;
      }

      if (companyFilter !== 'ALL') {
        const comp = a.company || a.billingCompany || a.billedCompany || '';
        if (comp !== companyFilter) return false;
      }

      if (selectedDeptFilter !== 'ALL') {
        const dept = a.department || a.departmentName || '';
        if (dept !== selectedDeptFilter) return false;
      }

      if (typeFilter !== 'ALL') {
        const t = (a.deviceType || a.type || '').toUpperCase();
        if (!t.includes(typeFilter.toUpperCase())) return false;
      }

      if (allocationFilter !== 'ALL') {
        const isAssigned = Boolean((a.assignedToName || '').trim());
        if (allocationFilter === 'ASSIGNED_ACTIVE' && !isAssigned) return false;
        if (allocationFilter === 'IT_POOL' && isAssigned) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const fields = [
          a.assetCode,
          a.assetTag,
          a.serialNumber,
          a.imeiNumber,
          a.simNumber,
          a.assignedToName,
          a.company,
          a.designation,
          a.department,
          a.departmentName,
          a.deviceType,
          a.type,
          a.computerName,
          a.model,
          a.billingCompany,
          a.billedCompany,
          a.details,
          a.processor,
          a.hdd,
          a.ssd,
          a.ram,
          a.description,
          a.notes,
          ...getMobileOptionBadges(a),
        ];
        if (!fields.some((f) => String(f || '').toLowerCase().includes(q))) return false;
      }

      return true;
    });
  }, [
    assets,
    systemUsers,
    viewMode,
    companyFilter,
    selectedDeptFilter,
    typeFilter,
    allocationFilter,
    searchQuery,
  ]);

  // Available pool assets for multi-select quick assign modal
  const modalFilteredPool = useMemo(() => {
    return assets.filter((a) => {
      const isUnassigned = !((a.assignedToName || '').trim()) || a.allocationStatus !== 'ASSIGNED_ACTIVE';
      if (!isUnassigned) return false;
      if (modalDeviceTypeFilter !== 'ALL') {
        const t = (a.deviceType || a.type || '').toUpperCase();
        if (!t.includes(modalDeviceTypeFilter.toUpperCase())) return false;
      }
      if (modalPoolSearch.trim()) {
        const q = modalPoolSearch.toLowerCase();
        const hay = [
          a.assetCode,
          a.assetTag,
          a.serialNumber,
          a.imeiNumber,
          a.deviceType,
          a.computerName,
          a.model,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assets, modalDeviceTypeFilter, modalPoolSearch]);

  const toggleTableAssetSelection = (assetId: string) => {
    setSelectedTableAssetIds((prev) =>
      prev.includes(assetId) ? prev.filter((id) => id !== assetId) : [...prev, assetId],
    );
  };

  const toggleSelectAllVisibleTableAssets = () => {
    const visibleIds = filteredAssets.map((a) => a.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedTableAssetIds.includes(id));
    if (allSelected) {
      setSelectedTableAssetIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedTableAssetIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const openBulkAssignForSelectedTable = () => {
    const picked = assets.filter((a) => selectedTableAssetIds.includes(a.id));
    if (picked.length === 0) return;
    setTransferringAssets(picked);
    setTransferTargetUserKey('');
    setTransferManualName('');
    setActionErrorMsg(null);
    setActionSuccessMsg(null);
  };

  // Metrics
  const totalCount = assets.length;
  const totalAssignedDevices = assets.filter((a) => Boolean((a.assignedToName || '').trim())).length;
  const itPoolCount = totalCount - totalAssignedDevices;
  const hodRosterCount = mappedStaffRoster.filter((s) => s.role === 'HOD').length;
  const activeAssignedPeopleCount = mappedStaffRoster.filter((s) => s.hasHardware).length;

  // Open Manual Add Modal (supports adding 1 or multiple assets for the same employee/HOD)
  const openManualCreateModal = (prefillPerson?: any, initialDeviceCount = 1) => {
    setEditingAssetId(null);
    setFormError(null);
    if (prefillPerson) {
      setQuickPickUserKey(prefillPerson.key || '');
      setAssigneeForm({
        assignedToName: prefillPerson.name || '',
        assignedToId: prefillPerson.isRegisteredAccount ? prefillPerson.id : '',
        assignedToEmail: prefillPerson.email || '',
        company: prefillPerson.company || '',
        designation: prefillPerson.designation || '',
        department: prefillPerson.department || '',
        billingCompany: prefillPerson.company || '',
      });
    } else {
      setQuickPickUserKey('');
      setAssigneeForm(EMPTY_ASSIGNEE);
    }

    const drafts =
      initialDeviceCount > 1
        ? [createEmptyDeviceDraft('Laptop'), createEmptyDeviceDraft('Mobile Phone')]
        : [createEmptyDeviceDraft()];
    setDeviceDrafts(drafts);
    setIsFormModalOpen(true);
  };

  // Open Edit Modal for existing row
  const openEditAssetModal = (asset: any) => {
    setEditingAssetId(asset.id);
    setFormError(null);
    setQuickPickUserKey('');
    setAssigneeForm({
      assignedToName: asset.assignedToName || '',
      assignedToId: asset.assignedToId || '',
      assignedToEmail: asset.assignedToEmail || '',
      company: asset.company || '',
      designation: asset.designation || '',
      department: asset.department || asset.departmentName || '',
      billingCompany: asset.billingCompany || asset.billedCompany || '',
    });
    setDeviceDrafts([
      {
        draftId: `edit-${asset.id}`,
        assetCode: asset.assetCode || asset.assetTag || '',
        serialNumber: asset.serialNumber || '',
        imeiNumber: asset.imeiNumber || '',
        deviceType: asset.deviceType || asset.type || '',
        computerName: asset.computerName || '',
        model: asset.model || '',
        details: asset.details || '',
        processor: asset.processor || '',
        hdd: asset.hdd || '',
        ssd: asset.ssd || '',
        ram: asset.ram || '',
        description: asset.description || asset.notes || '',
        hasBackcover: Boolean(asset.hasBackcover),
        hasTemperedGlass: Boolean(asset.hasTemperedGlass),
        mobileSimStatus:
          asset.mobileSimStatus === 'WITH_SIM' || asset.mobileSimStatus === 'WITHOUT_SIM'
            ? asset.mobileSimStatus
            : '',
        simNumber: asset.simNumber || '',
        showAllSpecs: false,
      },
    ]);
    setIsFormModalOpen(true);
  };

  const updateDeviceDraft = (draftId: string, patch: Partial<DeviceDraftState>) => {
    setDeviceDrafts((prev) =>
      prev.map((d) => (d.draftId === draftId ? { ...d, ...patch } : d)),
    );
  };

  const findMatchingRmmDevice = (draft: DeviceDraftState) => {
    const editingAsset = editingAssetId ? assets.find((a) => a.id === editingAssetId) : null;
    if (editingAsset?.rmmDeviceId) {
      const direct = rmmDevices.find((d) => d.id === editingAsset.rmmDeviceId);
      if (direct) return direct;
    }
    const sn = (draft.serialNumber || '').trim().toLowerCase();
    const host = (draft.computerName || '').trim().toLowerCase();
    return (
      rmmDevices.find((d) => {
        if (sn.length > 2 && String(d.serialNumber || '').trim().toLowerCase() === sn) return true;
        if (host.length > 2 && String(d.hostname || '').trim().toLowerCase() === host) return true;
        return false;
      }) || null
    );
  };

  const handleSyncDraftFromRmm = async (rmmDev: any, draftId: string) => {
    if (!rmmDev?.id) return;
    try {
      setSyncingRmmInModal(true);
      const res = await api.post(`/rmm/devices/${rmmDev.id}/sync-asset`);
      const syncedAsset = res.data?.asset;
      if (syncedAsset) {
        updateDeviceDraft(draftId, {
          computerName: syncedAsset.computerName || '',
          model: syncedAsset.model || '',
          serialNumber: syncedAsset.serialNumber || '',
          details: syncedAsset.details || '',
          processor: syncedAsset.processor || '',
          hdd: syncedAsset.hdd || '',
          ssd: syncedAsset.ssd || '',
          ram: syncedAsset.ram || '',
          description: syncedAsset.description || syncedAsset.notes || '',
        });
      }
      await fetchData();
    } catch (err: any) {
      setFormError(
        err?.response?.data?.message || 'Failed to sync RMM hardware details into asset fields.',
      );
    } finally {
      setSyncingRmmInModal(false);
    }
  };

  const handleAddDeviceDraft = (deviceType = '') => {
    setDeviceDrafts((prev) => [...prev, createEmptyDeviceDraft(deviceType)]);
  };

  const handleRemoveDeviceDraft = (draftId: string) => {
    setDeviceDrafts((prev) => (prev.length > 1 ? prev.filter((d) => d.draftId !== draftId) : prev));
  };

  const handleQuickPickUserChange = (key: string) => {
    setQuickPickUserKey(key);
    if (!key) return;
    const person = combinedPeopleDirectory.find((p) => p.key === key);
    if (!person) return;
    setAssigneeForm((prev) => ({
      ...prev,
      assignedToName: person.name || '',
      assignedToId: person.isRegisteredAccount ? person.id : '',
      assignedToEmail: person.email || '',
      company: person.company || prev.company,
      designation: person.designation || prev.designation,
      department: person.department || prev.department,
      billingCompany: prev.billingCompany || person.company || '',
    }));
  };

  const buildAssetPayload = (assignee: AssigneeFormState, draft: DeviceDraftState) => {
    const isMobile = getDeviceTypeFieldConfig(draft.deviceType).showImeiAndMobileOptions;
    return {
      assetCode: draft.assetCode.trim(),
      assetTag: draft.assetCode.trim(),
      serialNumber: draft.serialNumber.trim(),
      imeiNumber: draft.imeiNumber.trim(),
      hasBackcover: isMobile ? Boolean(draft.hasBackcover) : false,
      hasTemperedGlass: isMobile ? Boolean(draft.hasTemperedGlass) : false,
      mobileSimStatus: isMobile ? draft.mobileSimStatus : '',
      simNumber:
        isMobile && draft.mobileSimStatus === 'WITH_SIM' ? draft.simNumber.trim() : '',
      assignedToName: assignee.assignedToName.trim(),
      assignedToId: assignee.assignedToName.trim() ? assignee.assignedToId || null : null,
      assignedToEmail: assignee.assignedToName.trim() ? assignee.assignedToEmail || null : null,
      company: assignee.company.trim(),
      designation: assignee.designation.trim(),
      department: assignee.department.trim(),
      departmentName: assignee.department.trim(),
      deviceType: draft.deviceType.trim() || 'Desktop',
      computerName: draft.computerName.trim(),
      model: draft.model.trim(),
      billingCompany: assignee.billingCompany.trim(),
      billedCompany: assignee.billingCompany.trim(),
      details: draft.details.trim(),
      processor: draft.processor.trim(),
      hdd: draft.hdd.trim(),
      ssd: draft.ssd.trim(),
      ram: draft.ram.trim(),
      description: draft.description.trim(),
      notes: draft.description.trim(),
    };
  };

  const handleSaveManualAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    for (let i = 0; i < deviceDrafts.length; i++) {
      const d = deviceDrafts[i];
      if (
        !d.assetCode.trim() &&
        !d.serialNumber.trim() &&
        !d.imeiNumber.trim() &&
        !d.model.trim() &&
        !d.deviceType.trim()
      ) {
        setFormError(
          `Device #${i + 1}: Please enter at least an ID, Serial Number, IMEI Number, Device Type, or Model.`,
        );
        return;
      }
    }

    try {
      setIsSavingForm(true);

      if (editingAssetId) {
        const payload = buildAssetPayload(assigneeForm, deviceDrafts[0]);
        const res = await api.patch(`/assets/${editingAssetId}`, payload);
        if (res.data) {
          setAssets((prev) => prev.map((a) => (a.id === editingAssetId ? res.data : a)));
        }
      } else if (deviceDrafts.length === 1) {
        const payload = buildAssetPayload(assigneeForm, deviceDrafts[0]);
        const res = await api.post('/assets', payload);
        if (res.data) {
          setAssets((prev) => [res.data, ...prev]);
        }
      } else {
        const items = deviceDrafts.map((d) => buildAssetPayload(assigneeForm, d));
        const res = await api.post('/assets/bulk-create', {
          assignee: {
            assignedToName: assigneeForm.assignedToName.trim(),
            assignedToId: assigneeForm.assignedToName.trim() ? assigneeForm.assignedToId || null : null,
            assignedToEmail: assigneeForm.assignedToName.trim()
              ? assigneeForm.assignedToEmail || null
              : null,
            company: assigneeForm.company.trim(),
            designation: assigneeForm.designation.trim(),
            department: assigneeForm.department.trim(),
            billingCompany: assigneeForm.billingCompany.trim(),
          },
          items,
        });
        const createdList = Array.isArray(res.data?.assets) ? res.data.assets : [];
        if (createdList.length > 0) {
          setAssets((prev) => [...createdList, ...prev]);
        }
      }

      setIsFormModalOpen(false);
      setEditingAssetId(null);
      setAssigneeForm(EMPTY_ASSIGNEE);
      setDeviceDrafts([createEmptyDeviceDraft()]);
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.message || 'Failed to save IT asset(s).');
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleDeleteAsset = async (asset: any) => {
    const label = asset.assetCode || asset.model || asset.serialNumber || asset.id;
    if (!window.confirm(`Delete IT asset "${label}" permanently?`)) return;
    try {
      await api.delete(`/assets/${asset.id}`);
      setAssets((prev) => prev.filter((a) => a.id !== asset.id));
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to delete asset.');
    }
  };

  const handleUnassignAsset = async (asset: any) => {
    if (
      !window.confirm(
        `Unassign ${asset.assetCode || asset.model || 'this asset'} from ${asset.assignedToName}?`,
      )
    ) {
      return;
    }
    try {
      const res = await api.post(`/assets/${asset.id}/unassign`);
      const updated = res.data;
      setAssets((prev) =>
        prev.map((a) => (a.id === asset.id ? { ...a, ...updated } : a)),
      );
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Unassign failed.');
    }
  };

  const handleUnassignAllUsers = async () => {
    if (
      !window.confirm(
        'Remove all existing user assignments across ALL IT assets? Assets will remain in the table as Unassigned.',
      )
    ) {
      return;
    }
    try {
      setIsLoading(true);
      await api.post('/assets/unassign-all');
      await fetchData();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to unassign all assets.');
      setIsLoading(false);
    }
  };

  const handleConfirmAssignFromPool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningToStaff || selectedAssetIdsToAssign.length === 0) return;

    try {
      setIsSubmittingAction(true);
      setActionErrorMsg(null);
      setActionSuccessMsg(null);

      const res = await api.post('/assets/bulk-assign', {
        assetIds: selectedAssetIdsToAssign,
        userId: assigningToStaff.isRegisteredAccount ? assigningToStaff.id : '',
        userName: assigningToStaff.name,
        userEmail: assigningToStaff.email || '',
        company: assigningToStaff.company,
        departmentName: assigningToStaff.department,
        designation: assigningToStaff.designation,
      });

      const updatedList: any[] = Array.isArray(res.data?.assets) ? res.data.assets : [];
      if (updatedList.length > 0) {
        const updatedMap = new Map(updatedList.map((a) => [a.id, a]));
        setAssets((prev) => prev.map((a) => updatedMap.get(a.id) || a));
      }

      setActionSuccessMsg(
        `${selectedAssetIdsToAssign.length} asset(s) assigned to ${assigningToStaff.name}!`,
      );
      setTimeout(() => {
        setAssigningToStaff(null);
        setSelectedAssetIdsToAssign([]);
        setModalPoolSearch('');
        setActionSuccessMsg(null);
      }, 1100);
    } catch (err: any) {
      setActionErrorMsg(err?.response?.data?.message || 'Failed to assign selected assets.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleConfirmTransferAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (transferringAssets.length === 0) return;

    const pickedPerson = transferTargetUserKey
      ? combinedPeopleDirectory.find((p) => p.key === transferTargetUserKey)
      : null;

    const finalUserName = (pickedPerson?.name || transferManualName).trim();
    if (!finalUserName) {
      setActionErrorMsg('Select a user/HOD or enter a User name manually.');
      return;
    }

    try {
      setIsSubmittingAction(true);
      setActionErrorMsg(null);
      setActionSuccessMsg(null);

      if (transferringAssets.length === 1) {
        const single = transferringAssets[0];
        const res = await api.post(`/assets/${single.id}/assign`, {
          userId: pickedPerson?.isRegisteredAccount ? pickedPerson.id : '',
          userName: finalUserName,
          userEmail: pickedPerson?.email || '',
          company: pickedPerson?.company || single.company || '',
          departmentName: pickedPerson?.department || single.department || '',
          designation: pickedPerson?.designation || single.designation || '',
        });

        if (res.data) {
          setAssets((prev) => prev.map((a) => (a.id === single.id ? { ...a, ...res.data } : a)));
        }
      } else {
        const res = await api.post('/assets/bulk-assign', {
          assetIds: transferringAssets.map((a) => a.id),
          userId: pickedPerson?.isRegisteredAccount ? pickedPerson.id : '',
          userName: finalUserName,
          userEmail: pickedPerson?.email || '',
          company: pickedPerson?.company || '',
          departmentName: pickedPerson?.department || '',
          designation: pickedPerson?.designation || '',
        });

        const updatedList: any[] = Array.isArray(res.data?.assets) ? res.data.assets : [];
        if (updatedList.length > 0) {
          const updatedMap = new Map(updatedList.map((a) => [a.id, a]));
          setAssets((prev) => prev.map((a) => updatedMap.get(a.id) || a));
        }
        setSelectedTableAssetIds([]);
      }

      setActionSuccessMsg(
        `${transferringAssets.length} asset(s) assigned to ${finalUserName} successfully!`,
      );
      setTimeout(() => {
        setTransferringAssets([]);
        setTransferTargetUserKey('');
        setTransferManualName('');
        setActionSuccessMsg(null);
      }, 1100);
    } catch (err: any) {
      setActionErrorMsg(err?.response?.data?.message || 'Assignment failed.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Export CSV with all columns including IMEI & Mobile Phone options
  const handleExportCsv = () => {
    const headers = [
      'ID',
      'Serial Number',
      'IMEI Number',
      'User',
      'Company',
      'Designation',
      'Department',
      'Device type',
      'Device / Computer Name',
      'Model',
      'Billed Company',
      'Details',
      'Mobile Options',
      'Processor',
      'HDD GB/TB',
      'UPDATED SSD',
      'RAM GB',
      'Description',
    ];

    const esc = (v: any) => `"${String(v || '').replace(/"/g, '""')}"`;

    const rows = filteredAssets.map((a) =>
      [
        esc(a.assetCode || a.assetTag),
        esc(a.serialNumber),
        esc(a.imeiNumber),
        esc(a.assignedToName),
        esc(a.company),
        esc(a.designation),
        esc(a.department || a.departmentName),
        esc(a.deviceType || a.type),
        esc(a.computerName),
        esc(a.model),
        esc(a.billedCompany || a.billingCompany),
        esc(a.details),
        esc(getMobileOptionBadges(a).join(' | ')),
        esc(a.processor),
        esc(a.hdd),
        esc(a.ssd),
        esc(a.ram),
        esc(a.description || a.notes),
      ].join(','),
    );

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute(
      'download',
      `IT_Assets_Inventory_${new Date().toISOString().split('T')[0]}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-5 font-['Inter',sans-serif]">
      {/* Top Banner Header */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-indigo-900/40 rounded-2xl p-5 text-white shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-indigo-900/80 text-indigo-300 text-xs font-semibold mb-2 border border-indigo-700/60">
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
              <span>IT Assets Management • Manual 16-Field Hardware Registry</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white flex items-center gap-3 flex-wrap">
              <span>IT Assets &amp; Hardware Inventory</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-400/30 font-mono">
                {totalCount} Total Devices
              </span>
            </h1>
            <p className="text-xs text-indigo-200/80 max-w-3xl mt-1 leading-relaxed">
              Add, edit, and assign IT assets manually with all 16 specifications. Assets assigned to
              HODs and Employees appear automatically in their portals.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              size="sm"
              onClick={() => openManualCreateModal()}
              className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shadow-sm"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" /> Add / Assign IT Asset
            </Button>

            <Button
              size="sm"
              onClick={() => openManualCreateModal(undefined, 2)}
              className="text-xs bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow-sm"
            >
              <Boxes className="w-3.5 h-3.5 mr-1.5" /> Assign Multiple Assets to User
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="text-xs bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700 hover:text-white"
            >
              <Download className="w-3.5 h-3.5 mr-1.5 text-emerald-400" /> Export CSV
            </Button>

            {totalAssignedDevices > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleUnassignAllUsers}
                className="text-xs bg-slate-800/80 border-rose-700/60 text-rose-300 hover:bg-rose-950/60 hover:text-rose-200"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Unassign All
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={fetchData}
              isLoading={isLoading}
              className="text-xs bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700 hover:text-white"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5 text-blue-400" /> Refresh
            </Button>
          </div>
        </div>

        {/* KPI Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-indigo-900/50 text-xs">
          <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80">
            <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">
              Total Registered Assets
            </span>
            <span className="text-xl font-bold text-white mt-0.5 block">{totalCount} Devices</span>
            <span className="text-[10px] text-slate-400">16-column hardware registry</span>
          </div>

          <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80">
            <span className="text-[10px] text-emerald-400 uppercase font-bold tracking-wider block">
              Assigned to Staff / HODs
            </span>
            <span className="text-xl font-bold text-emerald-400 mt-0.5 block">
              {totalAssignedDevices} Assigned
            </span>
            <span className="text-[10px] text-slate-400">
              {activeAssignedPeopleCount} user(s) equipped
            </span>
          </div>

          <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80">
            <span className="text-[10px] text-blue-400 uppercase font-bold tracking-wider block">
              Unassigned / IT Stock
            </span>
            <span className="text-xl font-bold text-blue-300 mt-0.5 block">{itPoolCount} Units</span>
            <span className="text-[10px] text-blue-400/70">Available for manual assignment</span>
          </div>

          <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80">
            <span className="text-[10px] text-amber-400 uppercase font-bold tracking-wider block">
              HODs &amp; Staff Accounts
            </span>
            <span className="text-xl font-bold text-amber-300 mt-0.5 block">
              {hodRosterCount} HODs
            </span>
            <span className="text-[10px] text-amber-400/70">
              {mappedStaffRoster.length} total directory members
            </span>
          </div>
        </div>
      </div>

      {/* Mode Selector Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setViewMode('all')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap ${
            viewMode === 'all'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Boxes className="w-3.5 h-3.5" />
          <span>All IT Assets Table ({totalCount})</span>
        </button>

        <button
          onClick={() => setViewMode('employee')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap ${
            viewMode === 'employee'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Assign to HODs &amp; Employees ({mappedStaffRoster.length})</span>
        </button>

        <button
          onClick={() => setViewMode('company')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap ${
            viewMode === 'company'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Company-Wise</span>
        </button>

        <button
          onClick={() => setViewMode('hod')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap ${
            viewMode === 'hod'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>HOD &amp; Department Assets</span>
        </button>

        <button
          onClick={() => setViewMode('pool')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap ${
            viewMode === 'pool'
              ? 'bg-purple-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Server className="w-3.5 h-3.5" />
          <span>Unassigned / IT Pool ({itPoolCount})</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* VIEW MODE: ASSIGN TO HODs & EMPLOYEES DIRECTORY                          */}
      {/* ========================================================================= */}
      {viewMode === 'employee' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col lg:flex-row items-center justify-between gap-3 text-xs">
            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={employeeSearch}
                onChange={(e) => setEmployeeSearch(e.target.value)}
                placeholder="Search HOD or employee name, email, EPF..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              {/* Role Filter Pills */}
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                <button
                  onClick={() => setEmployeeRoleFilter('ALL')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                    employeeRoleFilter === 'ALL'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Roles
                </button>
                <button
                  onClick={() => setEmployeeRoleFilter('HOD')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                    employeeRoleFilter === 'HOD'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  HODs ({hodRosterCount})
                </button>
                <button
                  onClick={() => setEmployeeRoleFilter('EMPLOYEE')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                    employeeRoleFilter === 'EMPLOYEE'
                      ? 'bg-slate-800 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Employees
                </button>
              </div>

              {/* Allocation Pills */}
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                <button
                  onClick={() => setEmployeeAllocationFilter('ALL')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                    employeeAllocationFilter === 'ALL'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => setEmployeeAllocationFilter('ASSIGNED')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                    employeeAllocationFilter === 'ASSIGNED'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Equipped ({activeAssignedPeopleCount})
                </button>
                <button
                  onClick={() => setEmployeeAllocationFilter('UNASSIGNED')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                    employeeAllocationFilter === 'UNASSIGNED'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Unassigned
                </button>
              </div>

              <select
                value={employeeCompanyFilter}
                onChange={(e) => setEmployeeCompanyFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 text-slate-700 font-medium px-2 py-1.5 rounded-lg text-xs focus:outline-none"
              >
                <option value="ALL">All Companies</option>
                {companiesList.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={employeeDeptFilter}
                onChange={(e) => setEmployeeDeptFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 text-slate-700 font-medium px-2 py-1.5 rounded-lg text-xs focus:outline-none"
              >
                <option value="ALL">All Departments</option>
                {departmentsList.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setEmployeeViewLayout('cards')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1 ${
                    employeeViewLayout === 'cards'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Cards</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEmployeeViewLayout('table')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1 ${
                    employeeViewLayout === 'table'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <List className="w-3.5 h-3.5 text-slate-600" />
                  <span>Rows</span>
                </button>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs text-slate-500 font-medium">
              <div>
                Showing <strong className="text-slate-800">{filteredStaff.length}</strong> of{' '}
                {mappedStaffRoster.length} HODs &amp; Staff Members
              </div>
              <div className="text-[11px] text-slate-500">
                Click <strong>Add &amp; Assign Asset</strong> to manually enter hardware for any HOD or Employee.
              </div>
            </div>

            {filteredStaff.length === 0 ? (
              <div className="p-12 text-center">
                <UserX className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">No Staff Match Filters</p>
              </div>
            ) : employeeViewLayout === 'cards' ? (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 p-4 bg-slate-50/50">
                {filteredStaff.map((staff) => {
                  const hasDevices = staff.hasHardware;
                  const isHodRole = staff.role === 'HOD';
                  return (
                    <div
                      key={staff.key}
                      className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-col justify-between relative overflow-hidden"
                    >
                      <div
                        className={`absolute top-0 left-0 right-0 h-1 ${
                          hasDevices ? 'bg-emerald-500' : isHodRole ? 'bg-indigo-500' : 'bg-slate-300'
                        }`}
                      />
                      <div>
                        <div className="flex items-start justify-between gap-3 mb-3 pt-1">
                          <div className="flex items-start gap-3">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${
                                isHodRole
                                  ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                                  : hasDevices
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                              }`}
                            >
                              {staff.name.charAt(0)}
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-sm font-bold text-slate-900">{staff.name}</h4>
                                {isHodRole && (
                                  <span className="text-[10px] px-2 py-0.2 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                                    HOD
                                  </span>
                                )}
                                {staff.epfNo && (
                                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                    EPF: {staff.epfNo}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-600 mt-0.5">{staff.designation}</p>
                              <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-500 flex-wrap">
                                {staff.company && (
                                  <span className="font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200">
                                    {staff.company}
                                  </span>
                                )}
                                {staff.department && <span>• {staff.department}</span>}
                                {staff.email && <span className="font-mono text-[10px]">• {staff.email}</span>}
                              </div>
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                              hasDevices
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                          >
                            {hasDevices ? `${staff.hardwareCount} Assigned` : 'No Assets'}
                          </span>
                        </div>

                        {hasDevices ? (
                          <div className="space-y-2 mb-3">
                            {staff.assignedAssets.map((asset: any) => {
                              const dCfg = getDeviceTypeFieldConfig(asset.deviceType || asset.type);
                              const mBadges = getMobileOptionBadges(asset);
                              const specBits = [
                                asset.serialNumber ? `SN: ${asset.serialNumber}` : '',
                                asset.imeiNumber ? `IMEI: ${asset.imeiNumber}` : '',
                                asset.computerName ? `${dCfg.nameFieldLabel}: ${asset.computerName}` : '',
                                asset.processor || '',
                                asset.ram || '',
                                asset.ssd ? `${dCfg.ssdLabel}: ${asset.ssd}` : '',
                              ].filter(Boolean);
                              return (
                                <div
                                  key={asset.id}
                                  className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 font-mono flex-wrap">
                                      <span className="font-bold text-blue-700">
                                        {asset.assetCode || asset.assetTag}
                                      </span>
                                      <span className="font-sans font-semibold text-slate-800 truncate">
                                        {asset.model || asset.deviceType}
                                      </span>
                                      <span className="text-[10px] px-1.5 rounded bg-slate-200 text-slate-700">
                                        {asset.deviceType}
                                      </span>
                                      {mBadges.map((tag) => (
                                        <span
                                          key={tag}
                                          className="text-[10px] px-1.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-sans font-semibold"
                                        >
                                          {tag}
                                        </span>
                                      ))}
                                    </div>
                                    <div className="text-[10px] text-slate-500 font-mono mt-0.5 truncate">
                                      {specBits.length > 0 ? specBits.join(' • ') : 'No serial/spec details'}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      onClick={() => openEditAssetModal(asset)}
                                      title="Edit Asset"
                                      className="p-1.5 rounded hover:bg-slate-200 text-slate-600"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      onClick={() => handleUnassignAsset(asset)}
                                      title="Unassign Asset"
                                      className="p-1.5 rounded hover:bg-rose-100 text-rose-600"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="p-3 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-[11px] text-slate-500 mb-3">
                            No IT assets currently assigned to this user.
                          </div>
                        )}
                      </div>

                      <div className="pt-2.5 border-t border-slate-100 flex items-center justify-end gap-2 flex-wrap">
                        {itPoolCount > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setAssigningToStaff(staff);
                              setSelectedAssetIdsToAssign([]);
                              setModalDeviceTypeFilter('ALL');
                              setModalPoolSearch('');
                              setActionErrorMsg(null);
                              setActionSuccessMsg(null);
                            }}
                            className="text-xs"
                          >
                            Assign Existing Stock (Multi)
                          </Button>
                        )}
                        <Button
                          size="sm"
                          onClick={() => openManualCreateModal(staff)}
                          className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" /> Add &amp; Assign Assets
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredStaff.map((staff) => (
                  <div
                    key={staff.key}
                    className="p-3.5 hover:bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{staff.name}</span>
                        {staff.role === 'HOD' && (
                          <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                            HOD
                          </span>
                        )}
                        <span className="text-slate-500">• {staff.designation}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {staff.company || '—'} • {staff.department || '—'} •{' '}
                        <strong className="text-emerald-700">{staff.hardwareCount} asset(s)</strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        onClick={() => openManualCreateModal(staff)}
                        className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add &amp; Assign Asset
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW MODES: ALL ASSETS TABLE / COMPANY / HOD / POOL                      */}
      {/* ========================================================================= */}
      {viewMode !== 'employee' && (
        <>
          {viewMode === 'company' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {companiesList.map((comp) => {
                const compAssets = assets.filter(
                  (a) => (a.company || a.billingCompany || a.billedCompany) === comp,
                );
                const activeInComp = compAssets.filter((a) =>
                  Boolean((a.assignedToName || '').trim()),
                ).length;
                const isSelected = companyFilter === comp;

                return (
                  <div
                    key={comp}
                    onClick={() => setCompanyFilter(isSelected ? 'ALL' : comp)}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 border-blue-500 shadow-sm ring-2 ring-blue-500/20'
                        : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h3 className="text-xs font-bold text-slate-900 truncate">{comp}</h3>
                      <Badge variant={isSelected ? 'default' : 'info'} className="text-[10px]">
                        {compAssets.length}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Assigned: <strong className="text-emerald-600">{activeInComp}</strong>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Filter & Toolbar Bar */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm flex flex-col lg:flex-row items-center justify-between gap-3 text-xs">
            <div className="relative w-full lg:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, serial #, user, model, PC name, CPU, RAM..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <div className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-lg border border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Company:</span>
                <select
                  value={companyFilter}
                  onChange={(e) => setCompanyFilter(e.target.value)}
                  className="bg-transparent text-slate-700 font-medium focus:outline-none cursor-pointer text-xs"
                >
                  <option value="ALL">All Companies</option>
                  {companiesList.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-lg border border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Department:</span>
                <select
                  value={selectedDeptFilter}
                  onChange={(e) => setSelectedDeptFilter(e.target.value)}
                  className="bg-transparent text-slate-700 font-medium focus:outline-none cursor-pointer text-xs"
                >
                  <option value="ALL">All Departments</option>
                  {departmentsList.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-lg border border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Device:</span>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="bg-transparent text-slate-700 font-medium focus:outline-none cursor-pointer text-xs"
                >
                  <option value="ALL">All Types</option>
                  {ASSET_DEVICE_CATEGORIES.map((grp) => (
                    <optgroup key={grp.category} label={grp.category}>
                      {grp.types.map((dt) => (
                        <option key={dt} value={dt}>
                          {dt}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-lg border border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Allocation:</span>
                <select
                  value={allocationFilter}
                  onChange={(e) => setAllocationFilter(e.target.value)}
                  className="bg-transparent text-slate-700 font-medium focus:outline-none cursor-pointer text-xs"
                >
                  <option value="ALL">All</option>
                  <option value="ASSIGNED_ACTIVE">Assigned to User</option>
                  <option value="IT_POOL">Unassigned / Stock</option>
                </select>
              </div>

              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setAssetViewLayout('table')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1 ${
                    assetViewLayout === 'table'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <List className="w-3.5 h-3.5 text-blue-600" />
                  <span>Table View</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAssetViewLayout('cards')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1 ${
                    assetViewLayout === 'cards'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-slate-600" />
                  <span>Cards View</span>
                </button>
              </div>
            </div>
          </div>

          {/* Main 16-Column Asset Table / Cards Container */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            {selectedTableAssetIds.length > 0 && (
              <div className="px-4 py-2.5 bg-indigo-50 border-b border-indigo-200 flex items-center justify-between gap-3 flex-wrap text-xs">
                <div className="flex items-center gap-2 text-indigo-900 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                  <span>{selectedTableAssetIds.length} asset(s) selected for batch assignment</span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={openBulkAssignForSelectedTable}
                    className="text-xs bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
                  >
                    <UserCheck className="w-3.5 h-3.5 mr-1.5" />
                    Assign Selected ({selectedTableAssetIds.length}) to One Employee / HOD
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedTableAssetIds([])}
                    className="text-xs bg-white"
                  >
                    Clear Selection
                  </Button>
                </div>
              </div>
            )}

            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs text-slate-500 font-medium flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span>
                  Showing <strong className="text-slate-800">{filteredAssets.length}</strong> of{' '}
                  {totalCount} IT assets
                </span>
                <span className="text-[11px] text-slate-400">
                  • Select multiple checkboxes to assign Laptop, Phone, Mouse, etc. to one employee together
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" /> Assigned ({totalAssignedDevices})
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-blue-500" /> Unassigned ({itPoolCount})
                </span>
              </div>
            </div>

            {isLoading ? (
              <div className="p-14 text-center text-xs text-slate-400 font-mono">
                <RefreshCw className="w-4 h-4 inline mr-2 animate-spin text-blue-500" />
                Loading IT asset inventory...
              </div>
            ) : filteredAssets.length === 0 ? (
              <div className="p-14 text-center">
                <Boxes className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">
                  {totalCount === 0
                    ? 'No IT Assets Registered Yet'
                    : 'No IT Assets Match Current Filters'}
                </p>
                <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                  {totalCount === 0
                    ? 'All previous asset assignments have been cleared. Click "Add / Assign IT Asset" to manually enter asset details and assign devices to HODs or Employees.'
                    : 'Try clearing your search or dropdown filters.'}
                </p>
                {totalCount === 0 && (
                  <Button
                    size="sm"
                    onClick={() => openManualCreateModal()}
                    className="mt-4 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1.5" /> Add First IT Asset Manually
                  </Button>
                )}
              </div>
            ) : assetViewLayout === 'cards' ? (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 p-4 bg-slate-50/50">
                {filteredAssets.map((asset) => {
                  const isAssigned = Boolean((asset.assignedToName || '').trim());
                  const cardCfg = getDeviceTypeFieldConfig(asset.deviceType || asset.type);
                  const mobileBadges = getMobileOptionBadges(asset);
                  return (
                    <div
                      key={asset.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            checked={selectedTableAssetIds.includes(asset.id)}
                            onChange={() => toggleTableAssetSelection(asset.id)}
                            title="Select for bulk assignment"
                            className="mt-1 rounded text-indigo-600 cursor-pointer"
                          />
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                                {asset.assetCode || asset.assetTag}
                              </span>
                              <span className="font-semibold text-slate-900">
                                {asset.deviceType || asset.type} • {asset.model || '—'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono mt-1 flex flex-wrap gap-x-2">
                              <span>SN: {asset.serialNumber || '—'}</span>
                              {asset.imeiNumber && <span>• IMEI: {asset.imeiNumber}</span>}
                              <span>• {cardCfg.nameFieldLabel}: {asset.computerName || '—'}</span>
                            </div>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            isAssigned
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {isAssigned ? asset.assignedToName : 'Unassigned'}
                        </span>
                      </div>

                      {mobileBadges.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {mobileBadges.map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-100 text-[11px]">
                        <div><span className="text-slate-400 block text-[10px]">Company</span><span className="font-medium text-slate-800">{asset.company || '—'}</span></div>
                        <div><span className="text-slate-400 block text-[10px]">Designation</span><span className="font-medium text-slate-800">{asset.designation || '—'}</span></div>
                        <div><span className="text-slate-400 block text-[10px]">Department</span><span className="font-medium text-slate-800">{asset.department || asset.departmentName || '—'}</span></div>
                        <div><span className="text-slate-400 block text-[10px]">Billed Company</span><span className="font-medium text-slate-800">{asset.billedCompany || asset.billingCompany || '—'}</span></div>
                        <div><span className="text-slate-400 block text-[10px]">Processor</span><span className="font-mono font-semibold text-slate-800">{asset.processor || '—'}</span></div>
                        <div><span className="text-slate-400 block text-[10px]">HDD GB/TB</span><span className="font-mono font-semibold text-slate-800">{asset.hdd || '—'}</span></div>
                        <div><span className="text-slate-400 block text-[10px]">{cardCfg.ssdLabel}</span><span className="font-mono font-semibold text-slate-800">{asset.ssd || '—'}</span></div>
                        <div><span className="text-slate-400 block text-[10px]">RAM GB</span><span className="font-mono font-semibold text-slate-800">{asset.ram || '—'}</span></div>
                      </div>

                      {(asset.details || asset.description || asset.notes) && (
                        <div className="text-[11px] text-slate-600 bg-slate-50/70 px-3 py-2 rounded-lg border border-slate-100 space-y-0.5">
                          {asset.details && (
                            <div><strong>Details:</strong> {asset.details}</div>
                          )}
                          {(asset.description || asset.notes) && (
                            <div><strong>Description:</strong> {asset.description || asset.notes}</div>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-100">
                        <button
                          onClick={() => openEditAssetModal(asset)}
                          className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" /> Edit
                        </button>
                        <button
                          onClick={() => {
                            setTransferringAssets([asset]);
                            setTransferTargetUserKey('');
                            setTransferManualName(asset.assignedToName || '');
                            setActionErrorMsg(null);
                            setActionSuccessMsg(null);
                          }}
                          className="px-2.5 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-semibold flex items-center gap-1"
                        >
                          <ArrowRightLeft className="w-3 h-3" /> {isAssigned ? 'Reassign' : 'Assign'}
                        </button>
                        {isAssigned && (
                          <button
                            onClick={() => handleUnassignAsset(asset)}
                            className="px-2.5 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" /> Unassign
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteAsset(asset)}
                          className="px-2.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 font-bold uppercase text-[10px] tracking-wider">
                      <th className="py-2.5 px-3 w-[17%]">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={
                              filteredAssets.length > 0 &&
                              filteredAssets.every((a) => selectedTableAssetIds.includes(a.id))
                            }
                            onChange={toggleSelectAllVisibleTableAssets}
                            title="Select all visible assets"
                            className="rounded text-indigo-600 cursor-pointer"
                          />
                          <span>Asset ID &amp; Type</span>
                        </div>
                      </th>
                      <th className="py-2.5 px-3 w-[20%]">Model &amp; Identifiers</th>
                      <th className="py-2.5 px-3 w-[22%]">User &amp; Organization</th>
                      <th className="py-2.5 px-3 w-[28%]">Specs &amp; Details</th>
                      <th className="py-2.5 px-3 w-[13%] text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAssets.map((asset) => {
                      const isAssigned = Boolean((asset.assignedToName || '').trim());
                      const code = asset.assetCode || asset.assetTag || asset.id;
                      const mobileBadges = getMobileOptionBadges(asset);
                      const fieldCfg = getDeviceTypeFieldConfig(asset.deviceType || asset.type);
                      const dept = asset.department || asset.departmentName;
                      const billedComp = asset.billedCompany || asset.billingCompany;
                      const descriptionText = asset.description || asset.notes;
                      const specItems = [
                        asset.processor ? { label: 'CPU', value: asset.processor } : null,
                        asset.ram ? { label: 'RAM', value: asset.ram } : null,
                        asset.ssd ? { label: fieldCfg.ssdLabel || 'SSD', value: asset.ssd } : null,
                        asset.hdd ? { label: 'HDD', value: asset.hdd } : null,
                      ].filter(Boolean) as { label: string; value: string }[];

                      return (
                        <tr key={asset.id} className="hover:bg-blue-50/30 transition-colors group align-top">
                          {/* 1. Checkbox + Asset ID + Type + Device Name */}
                          <td className="py-3 px-3">
                            <div className="flex items-start gap-2">
                              <input
                                type="checkbox"
                                checked={selectedTableAssetIds.includes(asset.id)}
                                onChange={() => toggleTableAssetSelection(asset.id)}
                                title="Select for batch assignment"
                                className="mt-0.5 rounded text-indigo-600 cursor-pointer shrink-0"
                              />
                              <div className="min-w-0 space-y-1">
                                <button
                                  type="button"
                                  onClick={() => handleCopy(code, `id-${asset.id}`)}
                                  className="inline-flex items-center gap-1 font-mono font-bold text-blue-700 hover:underline break-all text-left"
                                  title="Copy ID"
                                >
                                  <span>{code}</span>
                                  {copiedField === `id-${asset.id}` ? (
                                    <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                                  ) : (
                                    <Copy className="w-2.5 h-2.5 text-slate-300 opacity-0 group-hover:opacity-100 shrink-0" />
                                  )}
                                </button>
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px]">
                                    {asset.deviceType || asset.type || '—'}
                                  </span>
                                </div>
                                {asset.computerName && (
                                  <div className="text-[11px] font-mono text-slate-600 break-words">
                                    {fieldCfg.nameFieldLabel}: <span className="font-semibold text-slate-800">{asset.computerName}</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* 2. Model, Serial Number, IMEI */}
                          <td className="py-3 px-3 space-y-1">
                            <div className="font-semibold text-slate-900 break-words">
                              {asset.model || <span className="text-slate-400 font-normal">No model</span>}
                            </div>
                            <div className="text-[11px] font-mono text-slate-600 break-all">
                              <span className="text-slate-400">SN:</span>{' '}
                              {asset.serialNumber || <span className="text-slate-300">—</span>}
                            </div>
                            {asset.imeiNumber && (
                              <div className="text-[11px] font-mono text-slate-600 break-all">
                                <span className="text-slate-400">IMEI:</span> {asset.imeiNumber}
                              </div>
                            )}
                          </td>

                          {/* 3. Assigned User, Designation, Company, Department, Billed Company */}
                          <td className="py-3 px-3 space-y-1">
                            <div>
                              {isAssigned ? (
                                <span className="font-semibold text-slate-900 break-words">
                                  {asset.assignedToName}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-500">
                                  Unassigned
                                </span>
                              )}
                            </div>
                            {asset.designation && (
                              <div className="text-[11px] text-slate-500 break-words">
                                {asset.designation}
                              </div>
                            )}
                            {(asset.company || dept) && (
                              <div className="text-[11px] text-slate-700 break-words">
                                {[asset.company, dept].filter(Boolean).join(' • ')}
                              </div>
                            )}
                            {billedComp && (
                              <div className="text-[10px] text-slate-500 break-words">
                                <span className="font-semibold text-slate-400 uppercase">Billed:</span>{' '}
                                {billedComp}
                              </div>
                            )}
                          </td>

                          {/* 4. Hardware Specs, Mobile Badges, Details & Description */}
                          <td className="py-3 px-3 space-y-1.5">
                            {specItems.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {specItems.map((spec) => (
                                  <span
                                    key={spec.label}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono text-slate-700"
                                  >
                                    <span className="text-slate-400 font-sans font-semibold">{spec.label}:</span>
                                    <span className="font-semibold text-slate-800">{spec.value}</span>
                                  </span>
                                ))}
                              </div>
                            )}
                            {mobileBadges.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {mobileBadges.map((tag) => (
                                  <span
                                    key={tag}
                                    className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                            {asset.details && (
                              <div className="text-[11px] text-slate-700 break-words">
                                <span className="font-semibold text-slate-500">Details:</span> {asset.details}
                              </div>
                            )}
                            {descriptionText && (
                              <div className="text-[11px] text-slate-600 break-words">
                                <span className="font-semibold text-slate-500">Notes:</span> {descriptionText}
                              </div>
                            )}
                            {specItems.length === 0 &&
                              mobileBadges.length === 0 &&
                              !asset.details &&
                              !descriptionText && <span className="text-slate-300">—</span>}
                          </td>

                          {/* 5. Actions */}
                          <td className="py-3 px-3 text-right">
                            <div className="flex items-center justify-end gap-1 flex-wrap">
                              <button
                                type="button"
                                onClick={() => openEditAssetModal(asset)}
                                title="Edit All Fields"
                                className="p-1.5 rounded text-slate-500 hover:text-indigo-700 hover:bg-indigo-50"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setTransferringAssets([asset]);
                                  setTransferTargetUserKey('');
                                  setTransferManualName(asset.assignedToName || '');
                                  setActionErrorMsg(null);
                                  setActionSuccessMsg(null);
                                }}
                                title={isAssigned ? 'Reassign User' : 'Assign User'}
                                className="px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <ArrowRightLeft className="w-3 h-3" />
                                <span>{isAssigned ? 'Reassign' : 'Assign'}</span>
                              </button>
                              {isAssigned && (
                                <button
                                  type="button"
                                  onClick={() => handleUnassignAsset(asset)}
                                  title="Unassign User"
                                  className="p-1.5 rounded text-amber-600 hover:bg-amber-50"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteAsset(asset)}
                                title="Delete Asset"
                                className="p-1.5 rounded text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ========================================================================= */}
      {/* MODAL: MANUAL ADD (SINGLE / MULTI-DEVICE BATCH) OR EDIT IT ASSET          */}
      {/* ========================================================================= */}
      {isFormModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-5xl w-full p-6 shadow-2xl relative text-left max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingAssetId
                    ? 'Edit IT Asset Details'
                    : deviceDrafts.length > 1
                    ? `Assign Multiple IT Assets to Employee / HOD (${deviceDrafts.length} Devices)`
                    : 'Add & Assign IT Asset (Single or Multiple Devices)'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingAssetId
                    ? 'Update manual fields for this IT asset.'
                    : 'Pick or enter the Employee / HOD once below, then add one or multiple devices (Laptop, Mobile Phone, Mouse, Charger, Pendrive, etc.) to assign together.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveManualAsset} className="flex-1 overflow-y-auto space-y-4 pr-1">
              {/* Shared Employee / HOD & Organization Block */}
              <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold uppercase text-indigo-900">
                    Employee / HOD &amp; Organization (Applied to {editingAssetId ? 'this asset' : `all ${deviceDrafts.length} device(s)`})
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-indigo-800 mb-1">
                    Quick-Fill User Account (Optional — HODs &amp; Employees)
                  </label>
                  <select
                    value={quickPickUserKey}
                    onChange={(e) => handleQuickPickUserChange(e.target.value)}
                    className="w-full bg-white border border-indigo-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  >
                    <option value="">-- Or type User, Company, Designation &amp; Department manually below --</option>
                    {combinedPeopleDirectory.map((p) => (
                      <option key={p.key} value={p.key}>
                        [{p.role === 'HOD' ? 'HOD' : p.isRegisteredAccount ? p.role : 'Staff'}] {p.name}
                        {p.company ? ` • ${p.company}` : ''}
                        {p.department ? ` - ${p.department}` : ''}
                        {p.designation ? ` (${p.designation})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">User</label>
                    <input
                      type="text"
                      value={assigneeForm.assignedToName}
                      onChange={(e) =>
                        setAssigneeForm((s) => ({
                          ...s,
                          assignedToName: e.target.value,
                          assignedToId: '',
                          assignedToEmail: '',
                        }))
                      }
                      placeholder="Employee or HOD full name"
                      className="w-full bg-white border border-indigo-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Company</label>
                    <input
                      type="text"
                      list="company-suggestions"
                      value={assigneeForm.company}
                      onChange={(e) => setAssigneeForm((s) => ({ ...s, company: e.target.value }))}
                      placeholder="e.g. SCI, Mulberry..."
                      className="w-full bg-white border border-indigo-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Designation</label>
                    <input
                      type="text"
                      value={assigneeForm.designation}
                      onChange={(e) =>
                        setAssigneeForm((s) => ({ ...s, designation: e.target.value }))
                      }
                      placeholder="e.g. HOD, Executive"
                      className="w-full bg-white border border-indigo-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Department</label>
                    <input
                      type="text"
                      list="department-suggestions"
                      value={assigneeForm.department}
                      onChange={(e) =>
                        setAssigneeForm((s) => ({ ...s, department: e.target.value }))
                      }
                      placeholder="e.g. IT, Finance..."
                      className="w-full bg-white border border-indigo-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Billed Company</label>
                    <input
                      type="text"
                      list="company-suggestions"
                      value={assigneeForm.billingCompany}
                      onChange={(e) =>
                        setAssigneeForm((s) => ({ ...s, billingCompany: e.target.value }))
                      }
                      placeholder="e.g. SCI, W15 Hotels"
                      className="w-full bg-white border border-indigo-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                  </div>
                </div>
              </div>

              {/* Device Cards List (1 item in Edit mode, 1..N items in Create mode) */}
              <div className="space-y-4">
                {deviceDrafts.map((draft, idx) => {
                  const draftConfig = getDeviceTypeFieldConfig(draft.deviceType);
                  return (
                    <div
                      key={draft.draftId}
                      className="border border-slate-200 rounded-2xl p-4 bg-white shadow-2xs space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-bold font-mono">
                            Device #{idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-slate-700">
                            {draft.deviceType || 'Select device type below'}
                            {draft.model ? ` • ${draft.model}` : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateDeviceDraft(draft.draftId, { showAllSpecs: !draft.showAllSpecs })
                            }
                            className="text-[11px] text-blue-600 hover:underline font-medium"
                          >
                            {draft.showAllSpecs
                              ? 'Auto-tailor fields by type'
                              : 'Show all CPU/HDD/SSD/RAM'}
                          </button>
                          {!editingAssetId && deviceDrafts.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveDeviceDraft(draft.draftId)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 text-[11px] font-semibold"
                            >
                              <Trash2 className="w-3 h-3" /> Remove
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Categorized Device Type Selector */}
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5 text-xs">
                        {ASSET_DEVICE_CATEGORIES.map((grp) => (
                          <div key={grp.category} className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-bold uppercase text-slate-400 w-36 shrink-0">
                              {grp.category}:
                            </span>
                            {grp.types.map((dt) => {
                              const isSelected =
                                draft.deviceType.trim().toLowerCase() === dt.toLowerCase();
                              return (
                                <button
                                  key={dt}
                                  type="button"
                                  onClick={() =>
                                    updateDeviceDraft(draft.draftId, { deviceType: dt })
                                  }
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                                    isSelected
                                      ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                      : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:bg-blue-50/40'
                                  }`}
                                >
                                  {dt}
                                </button>
                              );
                            })}
                          </div>
                        ))}
                      </div>

                      {/* Dynamic Device Fields Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            ID
                          </label>
                          <input
                            type="text"
                            value={draft.assetCode}
                            onChange={(e) =>
                              updateDeviceDraft(draft.draftId, { assetCode: e.target.value })
                            }
                            placeholder="e.g. SCIPC-0001 (auto if blank)"
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Serial Number
                          </label>
                          <input
                            type="text"
                            value={draft.serialNumber}
                            onChange={(e) =>
                              updateDeviceDraft(draft.draftId, { serialNumber: e.target.value })
                            }
                            placeholder="e.g. SGH828RVB0"
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Device type
                          </label>
                          <input
                            type="text"
                            list="devicetype-suggestions"
                            value={draft.deviceType}
                            onChange={(e) =>
                              updateDeviceDraft(draft.draftId, { deviceType: e.target.value })
                            }
                            placeholder="Laptop, Mobile Phone, Mouse, Charger..."
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            {draftConfig.nameFieldLabel}
                          </label>
                          <input
                            type="text"
                            value={draft.computerName}
                            onChange={(e) =>
                              updateDeviceDraft(draft.draftId, { computerName: e.target.value })
                            }
                            placeholder={draftConfig.namePlaceholder}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Model
                          </label>
                          <input
                            type="text"
                            value={draft.model}
                            onChange={(e) =>
                              updateDeviceDraft(draft.draftId, { model: e.target.value })
                            }
                            placeholder={draftConfig.modelPlaceholder}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Details
                          </label>
                          <input
                            type="text"
                            value={draft.details}
                            onChange={(e) =>
                              updateDeviceDraft(draft.draftId, { details: e.target.value })
                            }
                            placeholder={draftConfig.detailsPlaceholder}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"
                          />
                        </div>

                        {(() => {
                          const matchedRmm = findMatchingRmmDevice(draft);
                          if (!matchedRmm) return null;
                          const swCount =
                            matchedRmm.softwareCount ??
                            (Array.isArray(matchedRmm.softwareInventory)
                              ? matchedRmm.softwareInventory.length
                              : 0);
                          return (
                            <div className="sm:col-span-2 lg:col-span-4 rounded-xl border border-orange-200 bg-orange-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#d95314]">
                                  <Activity className="w-3.5 h-3.5" />
                                  <span>
                                    RMM Agent Linked: {matchedRmm.displayName || matchedRmm.hostname}
                                  </span>
                                  {swCount > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                                      {swCount} Installed Apps
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-600 truncate">
                                  OS: {matchedRmm.osName || '—'} • RAM: {matchedRmm.ramTotalGb ? `${matchedRmm.ramTotalGb} GB` : '—'} • Disk: {matchedRmm.diskTotalGb ? `${matchedRmm.diskTotalGb} GB` : '—'} • IP: {matchedRmm.ipAddress || '—'}
                                </p>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                isLoading={syncingRmmInModal}
                                onClick={() => handleSyncDraftFromRmm(matchedRmm, draft.draftId)}
                                className="bg-[#F26522] hover:bg-[#d95314] text-white text-[11px] font-semibold shrink-0"
                              >
                                <RefreshCw className="w-3 h-3 mr-1" /> Fill Details / HDD / Description from RMM
                              </Button>
                            </div>
                          );
                        })()}

                        {(draft.showAllSpecs || draftConfig.showProcessor) && (
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Processor
                            </label>
                            <input
                              type="text"
                              value={draft.processor}
                              onChange={(e) =>
                                updateDeviceDraft(draft.draftId, { processor: e.target.value })
                              }
                              placeholder="e.g. Intel Core i7 12th Gen"
                              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"
                            />
                          </div>
                        )}

                        {(draft.showAllSpecs || draftConfig.showHdd) && (
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              {draftConfig.hddLabel}
                            </label>
                            <input
                              type="text"
                              value={draft.hdd}
                              onChange={(e) =>
                                updateDeviceDraft(draft.draftId, { hdd: e.target.value })
                              }
                              placeholder={draftConfig.hddPlaceholder || 'e.g. 1 TB or N/A'}
                              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"
                            />
                          </div>
                        )}

                        {(draft.showAllSpecs || draftConfig.showSsd) && (
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              {draftConfig.ssdLabel}
                            </label>
                            <input
                              type="text"
                              value={draft.ssd}
                              onChange={(e) =>
                                updateDeviceDraft(draft.draftId, { ssd: e.target.value })
                              }
                              placeholder={draftConfig.ssdPlaceholder || 'e.g. 512 GB NVMe'}
                              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"
                            />
                          </div>
                        )}

                        {(draft.showAllSpecs || draftConfig.showRam) && (
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              RAM GB
                            </label>
                            <input
                              type="text"
                              value={draft.ram}
                              onChange={(e) =>
                                updateDeviceDraft(draft.draftId, { ram: e.target.value })
                              }
                              placeholder={draftConfig.ramPlaceholder || 'e.g. 16 GB'}
                              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"
                            />
                          </div>
                        )}

                        {draftConfig.showImeiAndMobileOptions && (
                          <div className="sm:col-span-2 lg:col-span-4 bg-indigo-50/70 border border-indigo-200 rounded-xl p-3.5 space-y-3">
                            <div className="text-[11px] font-bold uppercase text-indigo-900">
                              Mobile Device Details (IMEI Number, Protection &amp; SIM Category)
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-start">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                  IMEI Number
                                </label>
                                <input
                                  type="text"
                                  value={draft.imeiNumber}
                                  onChange={(e) =>
                                    updateDeviceDraft(draft.draftId, { imeiNumber: e.target.value })
                                  }
                                  placeholder="e.g. 356938035643809"
                                  className="w-full bg-white border border-indigo-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                  Accessories / Protection
                                </label>
                                <div className="flex flex-wrap gap-2">
                                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-indigo-200 cursor-pointer text-xs font-medium text-slate-800">
                                    <input
                                      type="checkbox"
                                      checked={draft.hasBackcover}
                                      onChange={(e) =>
                                        updateDeviceDraft(draft.draftId, {
                                          hasBackcover: e.target.checked,
                                        })
                                      }
                                      className="rounded text-indigo-600"
                                    />
                                    <span>With Backcover</span>
                                  </label>
                                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-indigo-200 cursor-pointer text-xs font-medium text-slate-800">
                                    <input
                                      type="checkbox"
                                      checked={draft.hasTemperedGlass}
                                      onChange={(e) =>
                                        updateDeviceDraft(draft.draftId, {
                                          hasTemperedGlass: e.target.checked,
                                        })
                                      }
                                      className="rounded text-indigo-600"
                                    />
                                    <span>With Tempered</span>
                                  </label>
                                </div>
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                  SIM Category
                                </label>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateDeviceDraft(draft.draftId, {
                                        mobileSimStatus:
                                          draft.mobileSimStatus === 'WITH_SIM' ? '' : 'WITH_SIM',
                                      })
                                    }
                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                      draft.mobileSimStatus === 'WITH_SIM'
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-100/50'
                                    }`}
                                  >
                                    With SIM
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateDeviceDraft(draft.draftId, {
                                        mobileSimStatus:
                                          draft.mobileSimStatus === 'WITHOUT_SIM'
                                            ? ''
                                            : 'WITHOUT_SIM',
                                        simNumber: '',
                                      })
                                    }
                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                      draft.mobileSimStatus === 'WITHOUT_SIM'
                                        ? 'bg-slate-800 text-white border-slate-800'
                                        : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-100/50'
                                    }`}
                                  >
                                    Without SIM
                                  </button>
                                </div>

                                {draft.mobileSimStatus === 'WITH_SIM' && (
                                  <input
                                    type="text"
                                    value={draft.simNumber}
                                    onChange={(e) =>
                                      updateDeviceDraft(draft.draftId, {
                                        simNumber: e.target.value,
                                      })
                                    }
                                    placeholder="Optional SIM / Phone Number"
                                    className="mt-2 w-full bg-white border border-indigo-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                                  />
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="sm:col-span-2 lg:col-span-4">
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Description
                          </label>
                          <textarea
                            rows={3}
                            value={draft.description}
                            onChange={(e) =>
                              updateDeviceDraft(draft.draftId, { description: e.target.value })
                            }
                            placeholder="Additional notes, RMM hardware/OS/drive specs, accessories, condition, warranty or remarks..."
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white resize-y"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Quick-Add More Devices Bar (Create Mode Only) */}
              {!editingAssetId && (
                <div className="bg-emerald-50/70 border border-dashed border-emerald-300 rounded-xl p-3 flex items-center justify-between gap-3 flex-wrap">
                  <div className="text-xs font-semibold text-emerald-900">
                    Need to assign more items to {assigneeForm.assignedToName || 'this user'}?
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {QUICK_ADD_DEVICE_TYPES.map((dt) => (
                      <button
                        key={dt}
                        type="button"
                        onClick={() => handleAddDeviceDraft(dt)}
                        className="px-2 py-1 rounded-lg bg-white hover:bg-emerald-600 hover:text-white text-emerald-800 border border-emerald-200 text-[11px] font-semibold transition-colors"
                      >
                        + {dt}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleAddDeviceDraft('')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" /> Add Blank Device
                    </button>
                  </div>
                </div>
              )}

              <datalist id="company-suggestions">
                {companiesList.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <datalist id="department-suggestions">
                {departmentsList.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
              <datalist id="devicetype-suggestions">
                {ALL_DEVICE_TYPE_OPTIONS.map((dt) => (
                  <option key={dt} value={dt} />
                ))}
              </datalist>

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsFormModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={isSavingForm}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  <CheckCircle2 className="w-4 h-4 mr-1.5" />
                  {editingAssetId
                    ? 'Save Changes'
                    : deviceDrafts.length > 1
                    ? `Save & Assign ${deviceDrafts.length} Assets`
                    : 'Save & Assign Asset'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ASSIGN MULTIPLE EXISTING POOL ASSETS TO ONE USER                   */}
      {/* ========================================================================= */}
      {assigningToStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl relative text-left max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Assign Multiple Stock Devices to {assigningToStaff.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {assigningToStaff.company} • {assigningToStaff.department} •{' '}
                  {assigningToStaff.designation}
                </p>
              </div>
              <button
                onClick={() => setAssigningToStaff(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmAssignFromPool} className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center gap-2 mb-2 flex-wrap text-xs">
                <input
                  type="text"
                  value={modalPoolSearch}
                  onChange={(e) => setModalPoolSearch(e.target.value)}
                  placeholder="Search ID, serial, model, type..."
                  className="flex-1 min-w-[160px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                />
                <select
                  value={modalDeviceTypeFilter}
                  onChange={(e) => setModalDeviceTypeFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs"
                >
                  <option value="ALL">All Device Types</option>
                  {ALL_DEVICE_TYPE_OPTIONS.map((dt) => (
                    <option key={dt} value={dt}>
                      {dt}
                    </option>
                  ))}
                </select>
                {modalFilteredPool.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const ids = modalFilteredPool.map((a) => a.id);
                      const allIn = ids.every((id) => selectedAssetIdsToAssign.includes(id));
                      setSelectedAssetIdsToAssign(
                        allIn
                          ? selectedAssetIdsToAssign.filter((id) => !ids.includes(id))
                          : Array.from(new Set([...selectedAssetIdsToAssign, ...ids])),
                      );
                    }}
                    className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                  >
                    {modalFilteredPool.every((a) => selectedAssetIdsToAssign.includes(a.id))
                      ? 'Unselect Shown'
                      : 'Select All Shown'}
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 border border-slate-200 rounded-xl p-2 bg-slate-50/50 min-h-[180px]">
                {modalFilteredPool.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 text-xs space-y-2">
                    <p>No unassigned pool assets found.</p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const target = assigningToStaff;
                        setAssigningToStaff(null);
                        openManualCreateModal(target, 2);
                      }}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" /> Enter &amp; Assign Multiple Devices Manually
                    </Button>
                  </div>
                ) : (
                  modalFilteredPool.map((asset) => {
                    const isSelected = selectedAssetIdsToAssign.includes(asset.id);
                    const togglePick = () =>
                      setSelectedAssetIdsToAssign((prev) =>
                        prev.includes(asset.id)
                          ? prev.filter((id) => id !== asset.id)
                          : [...prev, asset.id],
                      );
                    return (
                      <div
                        key={asset.id}
                        onClick={togglePick}
                        className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 text-xs ${
                          isSelected
                            ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-500/20'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={togglePick}
                            onClick={(e) => e.stopPropagation()}
                            className="rounded text-blue-600"
                          />
                          <div>
                            <div className="font-mono font-bold text-blue-700">
                              {asset.assetCode || asset.assetTag}{' '}
                              <span className="font-sans text-slate-900">
                                ({asset.deviceType} • {asset.model || '—'})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              SN: {asset.serialNumber || '—'}
                              {asset.imeiNumber ? ` • IMEI: ${asset.imeiNumber}` : ''}
                              {asset.computerName ? ` • ${asset.computerName}` : ''}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {actionSuccessMsg && (
                <div className="mt-3 p-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold">
                  {actionSuccessMsg}
                </div>
              )}
              {actionErrorMsg && (
                <div className="mt-3 p-3 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold">
                  {actionErrorMsg}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-4 border-t border-slate-100 mt-4 flex-wrap">
                <span className="text-xs font-semibold text-slate-600">
                  {selectedAssetIdsToAssign.length} device(s) selected
                </span>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" onClick={() => setAssigningToStaff(null)}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={selectedAssetIdsToAssign.length === 0}
                    isLoading={isSubmittingAction}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white"
                  >
                    Assign {selectedAssetIdsToAssign.length || ''} Selected Asset
                    {selectedAssetIdsToAssign.length === 1 ? '' : 's'}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ASSIGN / REASSIGN SINGLE OR MULTIPLE ASSETS TO ONE USER OR HOD     */}
      {/* ========================================================================= */}
      {transferringAssets.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl relative text-left">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900">
                  {transferringAssets.length > 1
                    ? `Assign ${transferringAssets.length} Assets to Employee / HOD`
                    : 'Assign / Reassign IT Asset'}
                </h3>
              </div>
              <button
                onClick={() => setTransferringAssets([])}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 mb-4 text-xs font-mono space-y-1.5 max-h-36 overflow-y-auto">
              {transferringAssets.map((item) => (
                <div key={item.id} className="border-b border-slate-200/70 last:border-b-0 pb-1 last:pb-0">
                  <div className="font-bold text-blue-700">
                    {item.assetCode || item.assetTag} • {item.deviceType} {item.model}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    SN: {item.serialNumber || '—'}
                    {item.imeiNumber ? ` • IMEI: ${item.imeiNumber}` : ''}
                    {item.computerName ? ` • ${item.computerName}` : ''}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleConfirmTransferAsset} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  Pick HOD or Employee Account:
                </label>
                <select
                  value={transferTargetUserKey}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTransferTargetUserKey(val);
                    const found = combinedPeopleDirectory.find((p) => p.key === val);
                    if (found) setTransferManualName(found.name);
                  }}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800"
                >
                  <option value="">-- Select from Registered HODs &amp; Staff --</option>
                  {combinedPeopleDirectory.map((p) => (
                    <option key={p.key} value={p.key}>
                      [{p.role === 'HOD' ? 'HOD' : p.isRegisteredAccount ? p.role : 'Staff'}]{' '}
                      {p.name} ({p.company || '—'} - {p.department || '—'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  Or Type User Name Manually:
                </label>
                <input
                  type="text"
                  value={transferManualName}
                  onChange={(e) => {
                    setTransferManualName(e.target.value);
                    setTransferTargetUserKey('');
                  }}
                  placeholder="Enter HOD or employee full name..."
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900"
                />
              </div>

              {actionSuccessMsg && (
                <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                  {actionSuccessMsg}
                </div>
              )}
              {actionErrorMsg && (
                <div className="p-2.5 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 font-semibold">
                  {actionErrorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setTransferringAssets([])}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  isLoading={isSubmittingAction}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                >
                  Assign {transferringAssets.length > 1 ? `${transferringAssets.length} Assets` : 'Asset'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
