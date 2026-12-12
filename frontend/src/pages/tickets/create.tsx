import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mail,
  Phone,
  PhoneOutgoing,
  Send,
  User,
  Building2,
  Zap,
  ImagePlus,
  X,
  Image as ImageIcon,
  Ticket as TicketIcon,
  Laptop,
  Monitor,
  HardDrive,
  Wifi,
  KeyRound,
  Printer,
  AppWindow,
  HelpCircle,
  Calendar,
  Users,
  Check,
  Sparkles,
  Globe,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { PriorityBadge } from '../../components/ui/priority-badge';
import { api } from '../../lib/api';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { useAuthStore } from '../../stores/auth.store';
import { Impact, Urgency, TicketPriority } from '../../types';
import { cn } from '../../lib/utils';
import { DEFAULT_IT_CATEGORIES } from '../../components/tickets/spiceworks-ticket-workspace';
import { COMPANY_DEPARTMENT_DATA, getCompanyByName } from '../../data/company-departments';
import staticAssetsInventory from '../../data/it-assets-inventory.json';

interface QuickTemplate {
  id: string;
  label: string;
  categoryId: string;
  categoryName: string;
  titlePrefix: string;
  promptHint: string;
  priority: TicketPriority;
  icon: React.ComponentType<{ className?: string }>;
}

const QUICK_ISSUE_TEMPLATES: QuickTemplate[] = [
  {
    id: 'hw',
    label: 'Laptop / Hardware',
    categoryId: 'cat-hw',
    categoryName: 'Hardware',
    titlePrefix: 'Hardware issue: ',
    promptHint: 'Device model / symptoms (e.g., battery, screen, keyboard, slow performance):\nSteps tried:',
    priority: 'P2',
    icon: Laptop,
  },
  {
    id: 'email',
    label: 'Email / M365',
    categoryId: 'cat-email',
    categoryName: 'Email / M365',
    titlePrefix: 'Email / Outlook issue: ',
    promptHint: 'Mailbox / error message seen:\nAffecting Outlook desktop, webmail, or mobile?',
    priority: 'P2',
    icon: Mail,
  },
  {
    id: 'net',
    label: 'VPN / Wi-Fi / Network',
    categoryId: 'cat-net',
    categoryName: 'Network / VPN',
    titlePrefix: 'Network / VPN issue: ',
    promptHint: 'Location / Wi-Fi or VPN client used:\nError message or sites unreachable:',
    priority: 'P2',
    icon: Wifi,
  },
  {
    id: 'access',
    label: 'Account / Password',
    categoryId: 'cat-access',
    categoryName: 'Access & Accounts',
    titlePrefix: 'Account / Access request: ',
    promptHint: 'System / folder / application access required:\nReason / approval notes:',
    priority: 'P3',
    icon: KeyRound,
  },
  {
    id: 'sw',
    label: 'Software / App',
    categoryId: 'cat-sw',
    categoryName: 'Software',
    titlePrefix: 'Software issue / install: ',
    promptHint: 'Application name & version:\nError details or business need:',
    priority: 'P3',
    icon: AppWindow,
  },
  {
    id: 'printer',
    label: 'Printer / Scanner',
    categoryId: 'cat-printer',
    categoryName: 'Printers & Peripherals',
    titlePrefix: 'Printer / Scanner issue: ',
    promptHint: 'Printer location / floor / model:\nIssue (paper jam, offline, toner, scan-to-email):',
    priority: 'P3',
    icon: Printer,
  },
];

const PRIORITY_OPTIONS: Array<{
  value: TicketPriority;
  label: string;
  desc: string;
  sla: string;
  impact: Impact;
  urgency: Urgency;
  activeClass: string;
}> = [
  {
    value: 'P4',
    label: 'Low',
    desc: 'Minor inquiry or non-urgent',
    sla: '24h SLA',
    impact: 'LOW',
    urgency: 'LOW',
    activeClass: 'border-slate-500 bg-slate-100 text-slate-900',
  },
  {
    value: 'P3',
    label: 'Medium',
    desc: 'Standard work impact',
    sla: '8h SLA',
    impact: 'MEDIUM',
    urgency: 'MEDIUM',
    activeClass: 'border-blue-500 bg-blue-50 text-blue-900',
  },
  {
    value: 'P2',
    label: 'High',
    desc: 'Urgent blocker for work',
    sla: '4h SLA',
    impact: 'HIGH',
    urgency: 'MEDIUM',
    activeClass: 'border-orange-500 bg-orange-50 text-[#d95314]',
  },
  {
    value: 'P1',
    label: 'Critical',
    desc: 'System down / dept outage',
    sla: '1h SLA',
    impact: 'HIGH',
    urgency: 'HIGH',
    activeClass: 'border-rose-500 bg-rose-50 text-rose-900',
  },
];

export function CreateTicketPage() {
  const { openTab, closeTab } = useWorkspaceStore();
  const { user } = useAuthStore();

  const isEmployee = user?.role === 'EMPLOYEE';
  const isHod = user?.role === 'HOD';
  const isEndUser = isEmployee || isHod;
  const isItManager = user?.role === 'IT_MANAGER';
  const isTechnician = ['SYSTEM_ADMIN', 'IT_MANAGER', 'IT_ASSISTANT'].includes(user?.role || '');

  const [channel, setChannel] = useState<'web' | 'email' | 'phone_in' | 'phone_out'>('web');

  // Requester & Organization
  const [employeeName, setEmployeeName] = useState(user?.displayName || '');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [company, setCompany] = useState(user?.company || COMPANY_DEPARTMENT_DATA[0].name);
  const [departmentName, setDepartmentName] = useState(user?.departmentName || '');
  const [departmentId, setDepartmentId] = useState(user?.departmentId || '');
  const [dbDepartments, setDbDepartments] = useState<any[]>([]);

  // Core Spiceworks Ticket Fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('P3');
  const [impact, setImpact] = useState<Impact>('MEDIUM');
  const [urgency, setUrgency] = useState<Urgency>('MEDIUM');
  const [categoryId, setCategoryId] = useState('cat-sw');
  const [categoryName, setCategoryName] = useState('Software');
  const [categories, setCategories] = useState<any[]>(DEFAULT_IT_CATEGORIES);
  const [dueDate, setDueDate] = useState('');
  const [ccInput, setCcInput] = useState('');
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [assetsList, setAssetsList] = useState<any[]>(staticAssetsInventory as any[]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Image upload state
  const [attachedImages, setAttachedImages] = useState<{ file: File; preview: string }[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api
      .get('/departments')
      .then((res) => {
        const depts = res.data?.data || res.data || [];
        if (Array.isArray(depts)) setDbDepartments(depts);
      })
      .catch(() => {});

    api
      .get('/categories')
      .then((res) => {
        if (Array.isArray(res.data) && res.data.length > 0) {
          setCategories(res.data);
        }
      })
      .catch(() => {});

    api
      .get('/assets')
      .then((res) => {
        if (Array.isArray(res.data)) {
          setAssetsList(res.data);
        }
      })
      .catch(() => {});

    if (user?.email) setCustomerEmail(user.email);
    if (user?.displayName) setEmployeeName(user.displayName);
    if (user?.company) setCompany(user.company);
    if (user?.departmentName) setDepartmentName(user.departmentName);
    if (user?.departmentId) setDepartmentId(user.departmentId);
  }, [user]);

  // Available departments for selected company
  const departmentOptions = useMemo(() => {
    const compData = getCompanyByName(company);
    const list = compData?.departments.map((d) => d.name) || [];
    if (departmentName && !list.includes(departmentName)) {
      list.unshift(departmentName);
    }
    if (list.length === 0) list.push('General');
    return list;
  }, [company, departmentName]);

  // Ensure valid default department when company changes
  useEffect(() => {
    if (!departmentName && departmentOptions.length > 0) {
      setDepartmentName(departmentOptions[0]);
    }
  }, [departmentOptions, departmentName]);

  // Scope related IT devices cleanly to logged-in user (or department for HOD)
  const relevantDevices = useMemo(() => {
    const norm = (str: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const uEmail = (customerEmail || user?.email || '').toLowerCase().trim();
    const uNameNorm = norm(employeeName || user?.displayName || '');
    const uDeptLower = (departmentName || user?.departmentName || '').toLowerCase().trim();
    const uCompLower = (company || user?.company || '').toLowerCase().trim();

    if (isEmployee) {
      return assetsList.filter((a) => {
        if (a.allocationStatus !== 'ASSIGNED_ACTIVE') return false;
        if (user?.id && a.assignedToId === user.id) return true;
        if (uEmail && a.assignedToEmail && a.assignedToEmail.toLowerCase() === uEmail) return true;
        if (uNameNorm && a.assignedToName) {
          const aNorm = norm(a.assignedToName);
          if (aNorm === uNameNorm) return true;
          if (uNameNorm.length >= 5 && aNorm.length >= 5 && (aNorm.includes(uNameNorm) || uNameNorm.includes(aNorm))) {
            return true;
          }
        }
        return false;
      });
    }

    if (isHod) {
      return assetsList
        .filter((a) => {
          const aComp = (a.company || a.billingCompany || '').toLowerCase().trim();
          const aDept = (a.department || a.departmentName || '').toLowerCase().trim();
          const compOk = !uCompLower || aComp === uCompLower || aComp.includes(uCompLower) || uCompLower.includes(aComp);
          const deptOk = !uDeptLower || aDept === uDeptLower || aDept.includes(uDeptLower) || uDeptLower.includes(aDept);
          return compOk && deptOk;
        })
        .slice(0, 40);
    }

    return assetsList.filter((a) => a.allocationStatus === 'ASSIGNED_ACTIVE').slice(0, 100);
  }, [assetsList, isEmployee, isHod, user, customerEmail, employeeName, company, departmentName]);

  const handleApplyTemplate = (tpl: QuickTemplate) => {
    const matchedCat = categories.find(
      (c) => c.id === tpl.categoryId || c.name.toLowerCase() === tpl.categoryName.toLowerCase(),
    );
    setCategoryId(matchedCat?.id || tpl.categoryId);
    setCategoryName(matchedCat?.name || tpl.categoryName);

    const priOpt = PRIORITY_OPTIONS.find((p) => p.value === tpl.priority) || PRIORITY_OPTIONS[1];
    setPriority(priOpt.value);
    setImpact(priOpt.impact);
    setUrgency(priOpt.urgency);

    if (!title.trim()) {
      setTitle(tpl.titlePrefix);
    }
    if (!description.trim()) {
      setDescription(tpl.promptHint);
    }
  };

  const handleSelectPriority = (opt: (typeof PRIORITY_OPTIONS)[number]) => {
    setPriority(opt.value);
    setImpact(opt.impact);
    setUrgency(opt.urgency);
  };

  const toggleAssetLink = (assetId: string) => {
    setSelectedAssetIds((prev) =>
      prev.includes(assetId) ? prev.filter((id) => id !== assetId) : [...prev, assetId],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    setIsSubmitting(true);

    try {
      const selectedCat = categories.find((c) => c.id === categoryId);
      const attachments = await Promise.all(
        attachedImages.map(
          (img) =>
            new Promise<{ fileName: string; fileUrl: string; fileSize: number; mimeType: string }>(
              (resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => {
                  resolve({
                    fileName: img.file.name,
                    fileUrl: (reader.result as string) || '',
                    fileSize: img.file.size,
                    mimeType: img.file.type,
                  });
                };
                reader.readAsDataURL(img.file);
              },
            ),
        ),
      );

      const matchedDbDept = dbDepartments.find(
        (d) => d.name?.toLowerCase() === departmentName.toLowerCase() || d.id === departmentId,
      );
      const resolvedDeptId =
        matchedDbDept?.id ||
        departmentId ||
        `${company.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${departmentName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;

      const parsedCcs = ccInput
        .split(',')
        .map((c) => c.trim().toLowerCase())
        .filter((c) => c.includes('@'));

      await api.post('/tickets', {
        title: title.trim(),
        description: description.trim(),
        requesterName: employeeName.trim() || user?.displayName,
        requesterEmail: customerEmail.trim() || user?.email,
        company: company || user?.company || '',
        departmentId: resolvedDeptId,
        departmentName: departmentName || user?.departmentName || 'General',
        impact,
        urgency,
        priority,
        categoryId: categoryId || 'cat-sw',
        categoryName: selectedCat?.name || categoryName || 'General Support',
        channel,
        dueDate: dueDate || undefined,
        ccEmails: parsedCcs,
        assetIds: selectedAssetIds,
        attachments,
      });

      attachedImages.forEach((img) => URL.revokeObjectURL(img.preview));
      closeTab('ticket-create');

      // Land directly in Spiceworks Open Tickets Split View where the new ticket appears first (sorted updated_at-desc)
      openTab({
        id: 'overview-all_open',
        type: 'overview',
        label: isEndUser ? 'My Tickets' : 'Open Tickets',
        entityId: 'all_open',
      });
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to create ticket');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isItManager) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center bg-slate-50 text-slate-600">
        <div className="w-12 h-12 rounded-2xl bg-orange-100 text-[#d95314] flex items-center justify-center mb-3">
          <Zap className="w-6 h-6" />
        </div>
        <h2 className="text-sm font-bold text-slate-800">New Ticket Creation Restricted</h2>
        <p className="text-xs text-slate-500 max-w-md mt-1 mb-4 leading-relaxed">
          As IT Manager, your role focuses on ticket assignment, oversight, and operational approval. New tickets are submitted by Employees/HODs or logged by the IT Assistant.
        </p>
        <Button size="sm" variant="outline" onClick={() => closeTab('ticket-create')}>
          Close Tab
        </Button>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-slate-50 overflow-hidden font-['Inter',sans-serif]">
      {/* ================================================================= */}
      {/* 1. SPICEWORKS TOP HEADER BAR                                      */}
      {/* ================================================================= */}
      <div className="bg-white border-b border-slate-200 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 flex-shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#F26522] text-white flex items-center justify-center shadow-xs shrink-0">
            <TicketIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-slate-900 tracking-tight truncate">
                {isHod
                  ? 'New Department Support Ticket'
                  : isEmployee
                  ? 'New IT Support Ticket'
                  : 'Log New Help Desk Ticket'}
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-orange-50 text-[#d95314] border border-orange-200 text-[10px] font-bold">
                Help Desk
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              {company} • {departmentName || 'General'} • Routed directly to IT Support Queue
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {isTechnician && (
            <div className="hidden lg:flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs mr-2">
              {[
                { key: 'web', label: 'Portal', icon: Globe },
                { key: 'email', label: 'Email', icon: Mail },
                { key: 'phone_in', label: 'Inbound Call', icon: Phone },
                { key: 'phone_out', label: 'Outbound Call', icon: PhoneOutgoing },
              ].map((ch) => {
                const Icon = ch.icon;
                return (
                  <button
                    key={ch.key}
                    type="button"
                    onClick={() => setChannel(ch.key as any)}
                    className={cn(
                      'flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors text-[11px]',
                      channel === ch.key
                        ? 'bg-white text-[#d95314] shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    <Icon className="w-3 h-3" /> {ch.label}
                  </button>
                );
              })}
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => closeTab('ticket-create')}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            isLoading={isSubmitting}
            onClick={handleSubmit}
            disabled={!title.trim() || !description.trim()}
            className="bg-[#F26522] hover:bg-[#d95314] text-white font-semibold shadow-xs"
          >
            <Send className="w-3.5 h-3.5 mr-1.5" />
            Submit Ticket
          </Button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2. SPICEWORKS TWO-PANE TICKET COMPOSER                            */}
      {/* ================================================================= */}
      <form onSubmit={handleSubmit} className="flex-1 flex flex-col md:flex-row min-h-0 overflow-y-auto md:overflow-hidden">
        {/* LEFT PANE: Quick Templates, Summary, Category Pills, Description & Screenshots */}
        <div className="md:flex-1 md:overflow-y-auto p-3 sm:p-5 lg:p-6">
          <div className="max-w-4xl mx-auto space-y-5">
            {/* Quick Issue Templates Strip */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#F26522]" />
                  Quick Issue Templates (Optional 1-Click Fill)
                </span>
                <span className="text-[10px] text-slate-400">Pick a common issue to pre-fill category &amp; priority</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {QUICK_ISSUE_TEMPLATES.map((tpl) => {
                  const Icon = tpl.icon;
                  const isActive = categoryName.toLowerCase() === tpl.categoryName.toLowerCase();
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleApplyTemplate(tpl)}
                      className={cn(
                        'p-2.5 rounded-xl border text-left transition-all flex flex-col gap-1.5 group',
                        isActive
                          ? 'bg-orange-50/80 border-[#F26522] text-[#d95314] shadow-2xs'
                          : 'bg-slate-50/80 border-slate-200 text-slate-700 hover:border-orange-300 hover:bg-orange-50/30',
                      )}
                    >
                      <Icon
                        className={cn(
                          'w-4 h-4',
                          isActive ? 'text-[#F26522]' : 'text-slate-500 group-hover:text-[#F26522]',
                        )}
                      />
                      <span className="text-[11px] font-semibold leading-tight">{tpl.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Main Spiceworks Ticket Form Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
              {/* Summary / Subject */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  Summary / Issue Title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Briefly describe what you need help with (e.g., Cannot connect to office VPN)..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F26522]/30 focus:border-[#F26522] font-medium"
                />
              </div>

              {/* Category Pill Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  Category <span className="text-rose-500">*</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((cat) => {
                    const selected = cat.id === categoryId || cat.name === categoryName;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setCategoryId(cat.id);
                          setCategoryName(cat.name);
                        }}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all',
                          selected
                            ? 'bg-[#F26522] text-white border-[#F26522] shadow-2xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100',
                        )}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Description Body with Screenshot Drop/Upload */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    Description &amp; Details <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#d95314] hover:underline"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Attach Screenshot / Photo</span>
                  </button>
                </div>

                <textarea
                  rows={7}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the issue clearly — include error messages, affected software/device, and urgency..."
                  className="w-full bg-white border border-slate-300 rounded-lg p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F26522]/30 focus:border-[#F26522] leading-relaxed"
                />

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    const newImages = files.map((file) => ({
                      file,
                      preview: URL.createObjectURL(file),
                    }));
                    setAttachedImages((prev) => [...prev, ...newImages]);
                    e.target.value = '';
                  }}
                />

                {attachedImages.length > 0 ? (
                  <div className="mt-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                      <ImageIcon className="w-3.5 h-3.5 text-[#F26522]" />
                      <span>Attached Screenshots ({attachedImages.length})</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {attachedImages.map((img, idx) => (
                        <div
                          key={idx}
                          className="relative group w-24 h-24 rounded-lg border border-slate-200 overflow-hidden bg-slate-50 shadow-2xs"
                        >
                          <img
                            src={img.preview}
                            alt={`Attachment ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              URL.revokeObjectURL(img.preview);
                              setAttachedImages((prev) => prev.filter((_, i) => i !== idx));
                            }}
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-sm"
                            title="Remove"
                          >
                            <X className="w-3 h-3" />
                          </button>
                          <div className="absolute bottom-0 left-0 right-0 bg-black/55 text-white text-[8px] text-center py-0.5 truncate px-1">
                            {img.file.name}
                          </div>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-24 h-24 rounded-lg border-2 border-dashed border-slate-300 hover:border-[#F26522] flex flex-col items-center justify-center text-slate-400 hover:text-[#d95314] transition-colors bg-slate-50/50"
                      >
                        <ImagePlus className="w-5 h-5 mb-1" />
                        <span className="text-[9px] font-medium">Add More</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-2.5 w-full py-3 border-2 border-dashed border-slate-200 hover:border-orange-300 rounded-lg flex items-center justify-center gap-2 text-slate-400 hover:text-[#d95314] transition-colors text-[11px]"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>Click to attach screenshots or photos of the error (optional)</span>
                  </button>
                )}
              </div>

              {/* Requester & Organization Details */}
              <div className="p-4 bg-slate-50 border border-slate-200/90 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#F26522]" />
                    Requester &amp; Department Details
                  </span>
                  {isEndUser && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Auto-Filled from Your Account
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Requester Name
                    </label>
                    <input
                      type="text"
                      required
                      value={employeeName}
                      onChange={(e) => setEmployeeName(e.target.value)}
                      readOnly={isEndUser}
                      className={cn(
                        'w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-900',
                        isEndUser ? 'bg-slate-100/80 text-slate-700' : 'bg-white',
                      )}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Company Email
                    </label>
                    <input
                      type="email"
                      required
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      readOnly={isEndUser}
                      className={cn(
                        'w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-900',
                        isEndUser ? 'bg-slate-100/80 text-slate-700' : 'bg-white',
                      )}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Company
                    </label>
                    <select
                      value={company}
                      disabled={isEndUser && Boolean(user?.company)}
                      onChange={(e) => {
                        const nextComp = e.target.value;
                        setCompany(nextComp);
                        const compData = getCompanyByName(nextComp);
                        setDepartmentName(compData?.departments[0]?.name || 'General');
                      }}
                      className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 disabled:bg-slate-100/80"
                    >
                      {COMPANY_DEPARTMENT_DATA.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Department
                    </label>
                    <select
                      value={departmentName}
                      disabled={isEndUser && Boolean(user?.departmentName)}
                      onChange={(e) => setDepartmentName(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 disabled:bg-slate-100/80"
                    >
                      {departmentOptions.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Bottom Submit Row */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => closeTab('ticket-create')}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  isLoading={isSubmitting}
                  disabled={!title.trim() || !description.trim()}
                  className="bg-[#F26522] hover:bg-[#d95314] text-white font-semibold px-5"
                >
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                  Submit Support Ticket
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* RIGHT PANE: SPICEWORKS TICKET PROPERTIES & LINKED HARDWARE        */}
        {/* ================================================================= */}
        <aside className="flex w-full md:w-80 xl:w-96 bg-white border-t md:border-t-0 md:border-l border-slate-200 flex-col md:overflow-y-auto divide-y divide-slate-100 flex-shrink-0 text-xs">
          {/* Priority Visual Picker */}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Priority &amp; Urgency
              </h3>
              <PriorityBadge priority={priority} />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {PRIORITY_OPTIONS.map((opt) => {
                const selected = priority === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelectPriority(opt)}
                    className={cn(
                      'p-2.5 rounded-xl border text-left transition-all',
                      selected
                        ? `${opt.activeClass} ring-1 ring-inset ring-current/20 shadow-2xs`
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100',
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs">{opt.label}</span>
                      <span className="text-[10px] font-mono opacity-80">{opt.sla}</span>
                    </div>
                    <p className="text-[10px] opacity-75 mt-0.5 leading-tight">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Linked Hardware Devices (Scoped to Employee or HOD's Dept) */}
          <div className="p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Laptop className="w-3.5 h-3.5 text-[#F26522]" />
                <span>
                  {isHod
                    ? `${departmentName || 'Department'} IT Devices`
                    : isEmployee
                    ? 'My Assigned IT Devices'
                    : 'Related IT Device'}
                </span>
              </h3>
              <span className="text-[10px] font-mono text-slate-400">{relevantDevices.length} found</span>
            </div>

            {relevantDevices.length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500 flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-slate-400 shrink-0" />
                <span>No hardware devices assigned directly to your profile. You can still submit your ticket!</span>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                {relevantDevices.map((asset) => {
                  const isLinked = selectedAssetIds.includes(asset.id);
                  const isLaptop = (asset.type || '').toUpperCase() === 'LAPTOP';
                  const isMonitor = (asset.type || '').toUpperCase() === 'MONITOR';
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => toggleAssetLink(asset.id)}
                      className={cn(
                        'w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2',
                        isLinked
                          ? 'bg-orange-50/80 border-[#F26522] shadow-2xs'
                          : 'bg-slate-50 border-slate-200 hover:border-slate-300',
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 shrink-0">
                          {isLaptop ? (
                            <Laptop className="w-3.5 h-3.5 text-blue-600" />
                          ) : isMonitor ? (
                            <Monitor className="w-3.5 h-3.5 text-purple-600" />
                          ) : (
                            <HardDrive className="w-3.5 h-3.5 text-indigo-600" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-[11px] text-slate-900 truncate">
                            {asset.assetCode || asset.assetTag} • {asset.model}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            SN: {asset.serialNumber || 'N/A'}
                            {isHod && asset.assignedToName ? ` • ${asset.assignedToName}` : ''}
                          </div>
                        </div>
                      </div>
                      <div
                        className={cn(
                          'w-5 h-5 rounded-full flex items-center justify-center shrink-0 border',
                          isLinked
                            ? 'bg-[#F26522] border-[#F26522] text-white'
                            : 'bg-white border-slate-300 text-transparent',
                        )}
                      >
                        <Check className="w-3 h-3" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Optional Scheduling & Watchers */}
          <div className="p-4 space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Additional Options
            </h3>

            <div>
              <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1 mb-1">
                <Calendar className="w-3 h-3 text-slate-400" />
                <span>Target / Needed By Date (Optional)</span>
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#F26522]"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1 mb-1">
                <Users className="w-3 h-3 text-slate-400" />
                <span>CC / Notify Colleagues (comma-separated)</span>
              </label>
              <input
                type="text"
                value={ccInput}
                onChange={(e) => setCcInput(e.target.value)}
                placeholder="colleague@steradiancapital.com"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#F26522]"
              />
            </div>
          </div>
        </aside>
      </form>
    </div>
  );
}
export default CreateTicketPage;
