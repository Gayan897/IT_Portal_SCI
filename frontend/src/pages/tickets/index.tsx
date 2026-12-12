import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  RefreshCw,
  UserCheck,
  Inbox,
  Clock,
  AlertOctagon,
  CheckCircle2,
  Columns,
  Table2,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Ticket as TicketIcon,
  Maximize2,
  Layers,
  Tag,
  Timer,
  Building2,
  X,
  User,
  Filter,
  ArrowLeft,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { StatusBadge } from '../../components/ui/status-badge';
import { PriorityBadge } from '../../components/ui/priority-badge';
import { api } from '../../lib/api';
import { formatTimeAgo, cn } from '../../lib/utils';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { useAuthStore } from '../../stores/auth.store';
import { Ticket, TicketPriority, TicketStatus } from '../../types';
import { COMPANY_DEPARTMENT_DATA } from '../../data/company-departments';
import {
  SpiceworksTicketWorkspace,
  DEFAULT_IT_CATEGORIES,
} from '../../components/tickets/spiceworks-ticket-workspace';

interface TicketsListPageProps {
  filterPreset?: string;
  embedded?: boolean;
}

type QueueView =
  | 'open'
  | 'my_tickets'
  | 'unassigned'
  | 'waiting'
  | 'overdue'
  | 'closed'
  | 'all';

function mapPresetToView(preset?: string): QueueView {
  switch (preset) {
    case 'my_assigned':
    case 'my_tickets':
      return 'my_tickets';
    case 'unassigned':
      return 'unassigned';
    case 'pending':
    case 'waiting':
      return 'waiting';
    case 'critical':
    case 'overdue':
      return 'overdue';
    case 'resolved':
    case 'closed':
      return 'closed';
    case 'all':
      return 'all';
    case 'all_open':
    case 'open':
    default:
      return 'open';
  }
}

function parseDeptPreset(preset?: string): {
  company: string;
  department: string;
  isByDept: boolean;
  defaultToAllHistory: boolean;
  senderEmail: string;
  senderName: string;
  senderId: string;
} {
  if (!preset) {
    return {
      company: '',
      department: '',
      isByDept: false,
      defaultToAllHistory: false,
      senderEmail: '',
      senderName: '',
      senderId: '',
    };
  }
  if (preset === 'by_department') {
    return {
      company: '',
      department: '',
      isByDept: true,
      defaultToAllHistory: false,
      senderEmail: '',
      senderName: '',
      senderId: '',
    };
  }
  if (preset.startsWith('dept_history::')) {
    const [, company = '', department = ''] = preset.split('::');
    return {
      company,
      department,
      isByDept: true,
      defaultToAllHistory: true,
      senderEmail: '',
      senderName: '',
      senderId: '',
    };
  }
  if (preset.startsWith('dept::')) {
    const [, company = '', department = ''] = preset.split('::');
    return {
      company,
      department,
      isByDept: true,
      defaultToAllHistory: false,
      senderEmail: '',
      senderName: '',
      senderId: '',
    };
  }
  if (preset.startsWith('sender_history::') || preset.startsWith('sender::')) {
    const [, senderEmail = '', senderName = '', senderId = ''] = preset.split('::');
    return {
      company: '',
      department: '',
      isByDept: false,
      defaultToAllHistory: true,
      senderEmail,
      senderName,
      senderId,
    };
  }
  return {
    company: '',
    department: '',
    isByDept: false,
    defaultToAllHistory: false,
    senderEmail: '',
    senderName: '',
    senderId: '',
  };
}

export function TicketsListPage({ filterPreset, embedded = false }: TicketsListPageProps = {}) {
  const { openTab } = useWorkspaceStore();
  const { user } = useAuthStore();

  const isEmployee = user?.role === 'EMPLOYEE';
  const isHod = user?.role === 'HOD';
  const isEndUser = isEmployee || isHod;
  const isItManager = user?.role === 'IT_MANAGER';
  const isTechnician = ['SYSTEM_ADMIN', 'IT_MANAGER', 'IT_ASSISTANT'].includes(user?.role || '');

  const parsedInitial = parseDeptPreset(filterPreset);

  // Data state
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState({
    open: 0,
    myTickets: 0,
    unassigned: 0,
    waiting: 0,
    overdue: 0,
    closed: 0,
    all: 0,
  });

  // Spiceworks view / sort / filter / split layout state
  const [activeView, setActiveView] = useState<QueueView>(
    parsedInitial.defaultToAllHistory
      ? 'all'
      : parsedInitial.isByDept
      ? 'open'
      : mapPresetToView(filterPreset),
  );
  const [showDeptBar, setShowDeptBar] = useState<boolean>(parsedInitial.isByDept);
  const [companyFilter, setCompanyFilter] = useState<string>(parsedInitial.company);
  const [departmentFilter, setDepartmentFilter] = useState<string>(parsedInitial.department);
  const [senderFilter, setSenderFilter] = useState<{ email: string; name: string; id: string }>({
    email: parsedInitial.senderEmail,
    name: parsedInitial.senderName,
    id: parsedInitial.senderId,
  });
  const [deptStats, setDeptStats] = useState<any[]>([]);
  const [senderStats, setSenderStats] = useState<any[]>([]);
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [sortBy, setSortBy] = useState<string>('updated_at-desc');
  const [layoutMode, setLayoutMode] = useState<'split' | 'table'>('split');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Selection & Bulk Actions
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkApplying, setBulkApplying] = useState(false);

  // Reference lists
  const [agents, setAgents] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>(DEFAULT_IT_CATEGORIES);

  useEffect(() => {
    if (filterPreset) {
      const parsed = parseDeptPreset(filterPreset);
      if (parsed.isByDept || parsed.senderEmail || parsed.senderName || parsed.senderId) {
        setShowDeptBar(parsed.isByDept);
        setCompanyFilter(parsed.company);
        setDepartmentFilter(parsed.department);
        setSenderFilter({
          email: parsed.senderEmail,
          name: parsed.senderName,
          id: parsed.senderId,
        });
        setActiveView(parsed.defaultToAllHistory ? 'all' : 'open');
      } else {
        setShowDeptBar(false);
        setCompanyFilter('');
        setDepartmentFilter('');
        setSenderFilter({ email: '', name: '', id: '' });
        setActiveView(mapPresetToView(filterPreset));
      }
      setPage(1);
    }
  }, [filterPreset]);

  useEffect(() => {
    if (isTechnician) {
      api
        .get('/users/agents')
        .then((res) => {
          if (Array.isArray(res.data)) setAgents(res.data);
        })
        .catch(() => {});
      api
        .get('/tickets/department-distribution')
        .then((res) => {
          if (Array.isArray(res.data)) setDeptStats(res.data);
        })
        .catch(() => {});
      api
        .get('/tickets/requester-distribution')
        .then((res) => {
          if (Array.isArray(res.data)) setSenderStats(res.data);
        })
        .catch(() => {});
    }
    api
      .get('/categories')
      .then((res) => {
        if (Array.isArray(res.data) && res.data.length > 0) {
          setCategories(res.data);
        }
      })
      .catch(() => {});
  }, [isTechnician]);

  const fetchTickets = async (preserveSelection = true) => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      params.append('view', activeView);
      params.append('sort', sortBy);
      if (priorityFilter) params.append('priority', priorityFilter);
      if (categoryFilter) params.append('categoryId', categoryFilter);
      if (companyFilter) params.append('company', companyFilter);
      if (departmentFilter) params.append('departmentName', departmentFilter);
      if (senderFilter.email) params.append('requesterEmail', senderFilter.email);
      else if (senderFilter.id) params.append('requesterId', senderFilter.id);
      else if (senderFilter.name) params.append('requesterName', senderFilter.name);
      if (searchTerm.trim()) params.append('search', searchTerm.trim());
      params.append('page', String(page));
      params.append('limit', '25');

      const res = await api.get(`/tickets?${params.toString()}`);
      if (res.data?.data) {
        const list: Ticket[] = res.data.data;
        setTickets(list);
        setTotal(res.data.total ?? list.length);
        setTotalPages(res.data.totalPages || 1);
        if (res.data.counts) {
          setCounts(res.data.counts);
        }

        // Auto-select first ticket in split mode if current selection isn't set or missing
        if (list.length > 0) {
          if (!preserveSelection || !selectedTicketId || !list.some((t) => t.id === selectedTicketId)) {
            setSelectedTicketId(list[0].id);
          }
        } else {
          setSelectedTicketId(null);
        }
      }
    } catch (err) {
      console.error('Failed to load tickets', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, [activeView, sortBy, priorityFilter, categoryFilter, companyFilter, departmentFilter, senderFilter.email, senderFilter.name, senderFilter.id, page]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchTickets(false);
  };

  const handleTicketUpdatedInList = (updated: Ticket) => {
    setTickets((prev) => {
      const next = prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t));
      if (sortBy === 'updated_at-desc') {
        next.sort(
          (a, b) =>
            new Date(b.updatedAt || b.createdAt).getTime() -
            new Date(a.updatedAt || a.createdAt).getTime(),
        );
      }
      return next;
    });
  };

  const handleOpenFullTab = (ticket: Ticket) => {
    openTab({
      id: `ticket-${ticket.id}`,
      type: 'ticket-detail',
      label: `#${ticket.ticketNumber}`,
      entityId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      status: ticket.status,
      priority: ticket.priority,
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === tickets.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(tickets.map((t) => t.id));
    }
  };

  const toggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleColumnSort = (field: string) => {
    const [curField, curDir] = sortBy.split('-');
    if (curField === field) {
      setSortBy(`${field}-${curDir === 'desc' ? 'asc' : 'desc'}`);
    } else {
      setSortBy(`${field}-${field === 'priority' || field === 'status' || field === 'assignee' ? 'asc' : 'desc'}`);
    }
    setPage(1);
  };

  const renderSortIcon = (field: string) => {
    const [curField, curDir] = sortBy.split('-');
    if (curField !== field) {
      return <ArrowUpDown className="w-3 h-3 text-slate-300 inline ml-1" />;
    }
    return curDir === 'desc' ? (
      <ChevronDown className="w-3.5 h-3.5 text-[#F26522] inline ml-0.5" />
    ) : (
      <ChevronUp className="w-3.5 h-3.5 text-[#F26522] inline ml-0.5" />
    );
  };

  const handleBulkAction = async (
    action: 'assign' | 'status' | 'priority',
    value: string,
  ) => {
    if (!value || selectedIds.length === 0) return;
    try {
      setBulkApplying(true);
      const payload: any = { ticketIds: selectedIds, action };
      if (action === 'assign') {
        if (value === '__UNASSIGN__') {
          payload.assignedToId = '';
          payload.assignedToName = '';
        } else {
          const ag = agents.find((a) => a.id === value);
          payload.assignedToId = value;
          payload.assignedToName = ag?.displayName || 'IT Staff';
        }
      } else if (action === 'status') {
        payload.status = value as TicketStatus;
      } else if (action === 'priority') {
        payload.priority = value as TicketPriority;
      }

      await api.post('/tickets/bulk', payload);
      setSelectedIds([]);
      await fetchTickets();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Bulk update failed');
    } finally {
      setBulkApplying(false);
    }
  };

  const priorityStripeClass = (priority: TicketPriority) => {
    switch (priority) {
      case 'P1':
        return 'border-l-rose-500';
      case 'P2':
        return 'border-l-orange-500';
      case 'P3':
        return 'border-l-blue-500';
      default:
        return 'border-l-slate-300';
    }
  };

  const viewTabs: Array<{
    key: QueueView;
    label: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
    hideForEndUser?: boolean;
  }> = isEndUser
    ? [
        { key: 'open', label: 'Open Requests', count: counts.open, icon: Clock },
        { key: 'waiting', label: 'Waiting on IT / Pending', count: counts.waiting, icon: Clock },
        { key: 'closed', label: 'Closed / Resolved', count: counts.closed, icon: CheckCircle2 },
        { key: 'all', label: 'All Requests', count: counts.all, icon: Layers },
      ]
    : [
        { key: 'open', label: 'Open Tickets', count: counts.open, icon: TicketIcon },
        { key: 'my_tickets', label: 'My Tickets', count: counts.myTickets, icon: UserCheck },
        { key: 'unassigned', label: 'Unassigned', count: counts.unassigned, icon: Inbox },
        { key: 'waiting', label: 'Waiting on User', count: counts.waiting, icon: Clock },
        { key: 'overdue', label: 'Critical / Past Due', count: counts.overdue, icon: AlertOctagon },
        { key: 'closed', label: 'Closed', count: counts.closed, icon: CheckCircle2 },
        { key: 'all', label: 'All Tickets', count: counts.all, icon: Layers },
      ];

  const uniqueDepartments = Array.from(
    new Set([
      ...COMPANY_DEPARTMENT_DATA.flatMap((c) =>
        !companyFilter || c.name.toLowerCase() === companyFilter.toLowerCase()
          ? c.departments.map((d) => d.name)
          : [],
      ),
      ...deptStats
        .filter((d) => !companyFilter || (d.company || '').toLowerCase() === companyFilter.toLowerCase())
        .map((d) => d.name),
    ]),
  ).sort();

  const activeFilterCount = [
    priorityFilter,
    categoryFilter,
    companyFilter,
    departmentFilter,
    senderFilter.email || senderFilter.name || senderFilter.id,
  ].filter(Boolean).length;

  return (
    <div className="h-full flex flex-col bg-slate-50 overflow-hidden font-['Inter',sans-serif]">
      {/* ================================================================= */}
      {/* 1. SPICEWORKS COMPACT TOP NAVIGATION & VIEW HEADER                */}
      {/* ================================================================= */}
      {!embedded && (
        <div className="bg-white border-b border-slate-200 px-3 sm:px-4 py-2 flex items-center justify-between gap-2 sm:gap-3 flex-wrap flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#F26522] text-white flex items-center justify-center shadow-xs shrink-0">
              <TicketIcon className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0 flex items-center gap-2 flex-wrap">
              <h1 className="text-sm font-bold text-slate-900 tracking-tight truncate">
                {isEndUser ? 'My Help Desk Tickets' : 'Help Desk • Tickets'}
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-orange-50 text-[#d95314] border border-orange-200 text-[10px] font-bold font-mono">
                {total} {activeView === 'open' ? 'Open' : 'Matching'}
              </span>
              {departmentFilter && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-semibold">
                  <Building2 className="w-3 h-3 text-orange-400" />
                  {companyFilter ? `${companyFilter} • ` : ''}
                  {departmentFilter}
                  <button
                    type="button"
                    onClick={() => {
                      setCompanyFilter('');
                      setDepartmentFilter('');
                    }}
                    className="ml-0.5 hover:text-orange-300"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              )}
              {(senderFilter.name || senderFilter.email) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-600 text-white text-[10px] font-semibold">
                  <User className="w-3 h-3" />
                  Sender: {senderFilter.name || senderFilter.email}
                  <button
                    type="button"
                    onClick={() => setSenderFilter({ email: '', name: '', id: '' })}
                    className="ml-0.5 hover:text-orange-200"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <div className="hidden md:flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => setLayoutMode('split')}
                title="Vertical Split View (Spiceworks Default)"
                className={cn(
                  'flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-all',
                  layoutMode === 'split'
                    ? 'bg-white text-[#d95314] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                <Columns className="w-3.5 h-3.5" />
                <span>Split</span>
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('table')}
                title="Full Table View (No Split)"
                className={cn(
                  'flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-all',
                  layoutMode === 'table'
                    ? 'bg-white text-[#d95314] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>List</span>
              </button>
            </div>

            {!isItManager && (
              <Button
                onClick={() =>
                  openTab({
                    id: 'ticket-create',
                    type: 'ticket-create',
                    label: isEndUser ? 'New Request' : 'New Ticket',
                  })
                }
                size="sm"
                className="bg-[#F26522] hover:bg-[#d95314] text-white font-semibold shadow-xs"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                {isEndUser ? 'New Request' : 'New Ticket'}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 2. COMPACT QUEUE TABS + SEARCH + SORT + FILTER TOGGLE             */}
      {/* ================================================================= */}
      <div className="bg-slate-50 border-b border-slate-200 px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2 flex-wrap flex-shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar w-full md:w-auto text-xs">
          {viewTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeView === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveView(tab.key);
                  setSelectedIds([]);
                  setPage(1);
                }}
                className={cn(
                  'px-2.5 py-1 rounded-lg font-medium transition-all flex items-center gap-1.5 whitespace-nowrap',
                  isActive
                    ? 'bg-white text-[#d95314] shadow-2xs border border-orange-200 font-bold'
                    : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900',
                )}
              >
                <Icon
                  className={cn(
                    'w-3.5 h-3.5',
                    isActive
                      ? 'text-[#F26522]'
                      : tab.key === 'overdue'
                      ? 'text-rose-500'
                      : 'text-slate-400',
                  )}
                />
                <span>{tab.label}</span>
                <span
                  className={cn(
                    'px-1.5 py-0.2 rounded-full text-[10px] font-mono',
                    isActive
                      ? 'bg-orange-100 text-[#d95314]'
                      : 'bg-slate-200/80 text-slate-600',
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 w-full md:w-auto flex-wrap sm:flex-nowrap shrink-0">
          <form onSubmit={handleSearchSubmit} className="relative flex-1 sm:flex-none">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search #INC, title, user..."
              className="bg-white border border-slate-200 rounded-lg pl-8 pr-2.5 py-1 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#F26522]/30 focus:border-[#F26522] w-full sm:w-44 xl:w-52"
            />
          </form>

          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
            title="Sort Tickets"
            className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-medium text-slate-700 focus:outline-none"
          >
            <option value="updated_at-desc">Updated (Newest)</option>
            <option value="updated_at-asc">Updated (Oldest)</option>
            <option value="created_at-desc">Created (Newest)</option>
            <option value="priority-asc">Priority (Urgent)</option>
            <option value="status-asc">Status</option>
            <option value="assignee-asc">Assignee</option>
            <option value="ticketNumber-desc">Ticket #</option>
          </select>

          <button
            type="button"
            onClick={() => setShowFiltersPanel((v) => !v)}
            className={cn(
              'px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors',
              showFiltersPanel || activeFilterCount > 0
                ? 'bg-orange-50 border-orange-300 text-[#d95314]'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100',
            )}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-[#F26522] text-white text-[10px] font-mono">
                {activeFilterCount}
              </span>
            )}
          </button>

          {isTechnician && !embedded && (
            <button
              type="button"
              onClick={() => setShowDeptBar((v) => !v)}
              className={cn(
                'px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-colors',
                showDeptBar
                  ? 'bg-orange-50 border-orange-300 text-[#d95314]'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100',
              )}
              title="Toggle Department Breakdown Bar"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Depts</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => fetchTickets()}
            className="p-1.5 bg-white border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            title="Refresh Tickets"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Collapsible Structured Filter Row (Prevents toolbar cramming) */}
      {showFiltersPanel && (
        <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center gap-2 text-xs flex-shrink-0">
          <select
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
            className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs text-slate-700"
          >
            <option value="">All Priorities</option>
            <option value="P1">P1 Critical</option>
            <option value="P2">P2 High</option>
            <option value="P3">P3 Medium</option>
            <option value="P4">P4 Low</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs text-slate-700"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {isTechnician && !embedded && (
            <>
              <select
                value={companyFilter}
                onChange={(e) => {
                  setCompanyFilter(e.target.value);
                  setDepartmentFilter('');
                  setPage(1);
                }}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs text-slate-700"
              >
                <option value="">All Companies</option>
                {COMPANY_DEPARTMENT_DATA.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={departmentFilter}
                onChange={(e) => {
                  setDepartmentFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs text-slate-700 max-w-[180px]"
              >
                <option value="">All Departments</option>
                {uniqueDepartments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <select
                value={senderFilter.email || senderFilter.name || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    setSenderFilter({ email: '', name: '', id: '' });
                  } else {
                    const matched = senderStats.find(
                      (s) => (s.requesterEmail || s.requesterName) === val,
                    );
                    setSenderFilter({
                      email: matched?.requesterEmail || '',
                      name: matched?.requesterName || val,
                      id: matched?.requesterId || '',
                    });
                    setActiveView('all');
                  }
                  setPage(1);
                }}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs text-slate-700 max-w-[190px]"
              >
                <option value="">All Sent Persons</option>
                {senderStats.map((s) => (
                  <option key={s.key} value={s.requesterEmail || s.requesterName}>
                    {s.requesterName} ({s.total})
                  </option>
                ))}
              </select>
            </>
          )}

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setPriorityFilter('');
                setCategoryFilter('');
                setCompanyFilter('');
                setDepartmentFilter('');
                setSenderFilter({ email: '', name: '', id: '' });
                setPage(1);
              }}
              className="px-2.5 py-1 text-xs font-semibold text-rose-600 hover:underline"
            >
              Reset Filters
            </button>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* 2B. DEPARTMENT-WISE QUICK BREAKDOWN STRIP (ADMIN / IT STAFF)      */}
      {/* ================================================================= */}
      {isTechnician && showDeptBar && !embedded && (
        <div className="bg-white border-b border-slate-200 px-5 py-2.5 flex items-center gap-2 overflow-x-auto flex-shrink-0">
          <button
            type="button"
            onClick={() => {
              setDepartmentFilter('');
              setCompanyFilter('');
              setPage(1);
            }}
            className={cn(
              'px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors shrink-0',
              !departmentFilter
                ? 'bg-[#F26522] text-white border-[#F26522]'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100',
            )}
          >
            All Departments ({counts.all})
          </button>

          {deptStats.map((d) => {
            const isSelected =
              departmentFilter.toLowerCase() === (d.name || '').toLowerCase() &&
              (!companyFilter || companyFilter.toLowerCase() === (d.company || '').toLowerCase());
            return (
              <button
                key={`${d.company}-${d.name}`}
                type="button"
                onClick={() => {
                  setCompanyFilter(d.company && d.company !== 'Company Wide' ? d.company : '');
                  setDepartmentFilter(d.name);
                  setPage(1);
                }}
                className={cn(
                  'px-3 py-1.5 rounded-lg border text-xs whitespace-nowrap transition-all flex items-center gap-2 shrink-0',
                  isSelected
                    ? 'bg-orange-50 border-[#F26522] text-[#d95314] font-bold shadow-2xs'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300',
                )}
              >
                <span className="font-semibold">{d.name}</span>
                {d.company && d.company !== 'Company Wide' && (
                  <span className="text-[10px] text-slate-400">({d.company})</span>
                )}
                <span className="px-1.5 py-0.2 rounded-full bg-white border border-slate-200 text-[10px] font-mono font-bold text-slate-700">
                  {d.open} open
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* 3. FUNCTIONAL BULK ACTION BAR                                     */}
      {/* ================================================================= */}
      {isTechnician && selectedIds.length > 0 && (
        <div className="px-5 py-2 bg-orange-50 border-b border-orange-200 flex items-center justify-between gap-3 text-xs text-slate-900 flex-wrap flex-shrink-0">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full bg-[#F26522] text-white font-bold text-[11px]">
              {selectedIds.length}
            </span>
            <span className="font-semibold">ticket(s) selected</span>
            {bulkApplying && (
              <span className="text-[11px] text-[#d95314] animate-pulse font-medium">
                Applying bulk update...
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              defaultValue=""
              disabled={bulkApplying}
              onChange={(e) => {
                if (e.target.value) {
                  handleBulkAction('assign', e.target.value);
                  e.target.value = '';
                }
              }}
              className="bg-white border border-orange-300 rounded-md px-2.5 py-1 text-xs font-medium text-slate-800"
            >
              <option value="">Bulk Assign...</option>
              <option value="__UNASSIGN__">-- Unassign --</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  Assign to {a.displayName}
                </option>
              ))}
            </select>

            <select
              defaultValue=""
              disabled={bulkApplying}
              onChange={(e) => {
                if (e.target.value) {
                  handleBulkAction('status', e.target.value);
                  e.target.value = '';
                }
              }}
              className="bg-white border border-orange-300 rounded-md px-2.5 py-1 text-xs font-medium text-slate-800"
            >
              <option value="">Bulk Change Status...</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="PENDING">Waiting on User</option>
              <option value="RESOLVED">Resolved</option>
              <option value="CLOSED">Closed</option>
            </select>

            <select
              defaultValue=""
              disabled={bulkApplying}
              onChange={(e) => {
                if (e.target.value) {
                  handleBulkAction('priority', e.target.value);
                  e.target.value = '';
                }
              }}
              className="bg-white border border-orange-300 rounded-md px-2.5 py-1 text-xs font-medium text-slate-800"
            >
              <option value="">Bulk Priority...</option>
              <option value="P1">P1 Critical</option>
              <option value="P2">P2 High</option>
              <option value="P3">P3 Medium</option>
              <option value="P4">P4 Low</option>
            </select>

            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2 py-1 text-slate-600 hover:text-slate-900 hover:underline font-medium"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 4. MAIN WORKSPACE: VERTICAL SPLIT VIEW vs FULL LIST TABLE VIEW    */}
      {/* ================================================================= */}
      {layoutMode === 'split' ? (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* LEFT PANE: Compact Spiceworks Queue List */}
          <div
            className={cn(
              'w-full md:w-[300px] lg:w-[320px] xl:w-[350px] bg-white border-r border-slate-200 flex-col min-h-0 flex-shrink-0',
              mobileShowDetail && selectedTicketId ? 'hidden md:flex' : 'flex',
            )}
          >
            {/* List Subheader */}
            <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                {isTechnician && (
                  <input
                    type="checkbox"
                    checked={tickets.length > 0 && selectedIds.length === tickets.length}
                    onChange={toggleSelectAll}
                    className="rounded text-[#F26522] focus:ring-[#F26522]"
                  />
                )}
                <span>
                  {loading
                    ? 'Refreshing...'
                    : `${tickets.length} of ${total} tickets`}
                </span>
              </label>
              <span className="text-[10px] font-mono text-slate-400">
                Page {page}/{totalPages}
              </span>
            </div>

            {/* Scrollable Ticket Cards List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {loading && tickets.length === 0 ? (
                <div className="p-12 text-center text-slate-400 text-xs">
                  <div className="w-5 h-5 border-2 border-[#F26522] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  <span>Loading help desk queue...</span>
                </div>
              ) : tickets.length === 0 ? (
                <div className="p-12 text-center text-slate-400">
                  <Inbox className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-slate-700">No tickets in this view</p>
                  <p className="text-[11px] mt-1">
                    Try switching queue tabs or adjusting filters.
                  </p>
                </div>
              ) : (
                tickets.map((t) => {
                  const isActiveRow = selectedTicketId === t.id;
                  const isChecked = selectedIds.includes(t.id);

                  return (
                    <div
                      key={t.id}
                      onClick={() => {
                        setSelectedTicketId(t.id);
                        setMobileShowDetail(true);
                      }}
                      className={cn(
                        'p-3.5 cursor-pointer transition-colors border-l-4 group',
                        priorityStripeClass(t.priority),
                        isActiveRow
                          ? 'bg-orange-50/75 border-l-[#F26522]'
                          : 'hover:bg-slate-50',
                      )}
                    >
                      {/* Top row: Checkbox, Ticket #, Status, Updated Time */}
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2 min-w-0">
                          {isTechnician && (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onClick={(e) => toggleSelect(t.id, e)}
                              onChange={() => {}}
                              className="rounded text-[#F26522] focus:ring-[#F26522]"
                            />
                          )}
                          <span
                            className={cn(
                              'font-mono font-bold text-[11px]',
                              isActiveRow ? 'text-[#d95314]' : 'text-blue-700',
                            )}
                          >
                            {t.ticketNumber}
                          </span>
                          <StatusBadge status={t.status} />
                        </div>

                        <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                          {formatTimeAgo(t.updatedAt || t.createdAt)}
                        </span>
                      </div>

                      {/* Middle: Summary / Title */}
                      <h4
                        className={cn(
                          'text-xs font-semibold text-slate-900 line-clamp-2 leading-snug mb-1.5',
                          isActiveRow ? 'text-slate-950' : 'group-hover:text-[#d95314]',
                        )}
                      >
                        {t.title}
                      </h4>

                      {/* Bottom Meta: Requester + Category + Assignee */}
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-4 h-4 rounded-full bg-slate-200 text-slate-700 text-[9px] font-bold flex items-center justify-center shrink-0">
                            {t.requesterName?.[0] || 'U'}
                          </span>
                          <span className="truncate font-medium text-slate-700">
                            {t.requesterName}
                          </span>
                          {t.categoryName && (
                            <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 text-[10px] truncate max-w-[90px]">
                              {t.categoryName}
                            </span>
                          )}
                        </div>

                        <div className="shrink-0">
                          {t.assignedToName ? (
                            <span className="text-[10px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                              {t.assignedToName.split(' ')[0]}
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              Unassigned
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Left List Pagination */}
            <div className="px-3.5 py-2 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[11px] text-slate-500 flex-shrink-0">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-7 px-2.5 text-[11px]"
                >
                  Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="h-7 px-2.5 text-[11px]"
                >
                  Next
                </Button>
              </div>
            </div>
          </div>

          {/* RIGHT PANE: Live Spiceworks Ticket Workspace */}
          <div
            className={cn(
              'flex-1 min-w-0 flex-col bg-white',
              mobileShowDetail && selectedTicketId ? 'flex' : 'hidden md:flex',
            )}
          >
            {mobileShowDetail && selectedTicketId && (
              <div className="md:hidden bg-slate-50 border-b border-slate-200 px-3 py-2 flex items-center justify-between flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileShowDetail(false)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#d95314]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Ticket Queue</span>
                </button>
              </div>
            )}
            {selectedTicketId ? (
              <SpiceworksTicketWorkspace
                ticketId={selectedTicketId}
                agents={agents}
                categories={categories}
                onTicketUpdated={handleTicketUpdatedInList}
                onOpenFullTab={handleOpenFullTab}
              />
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 p-8 text-center bg-slate-50/40">
                <div className="w-14 h-14 rounded-2xl bg-orange-50 border border-orange-200 text-[#F26522] flex items-center justify-center mb-3">
                  <TicketIcon className="w-7 h-7" />
                </div>
                <h3 className="text-sm font-bold text-slate-800">No Ticket Selected</h3>
                <p className="text-xs text-slate-500 max-w-sm mt-1">
                  Select a ticket from the queue on the left to inspect its conversation, edit properties inline, or send a reply.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ================================================================= */
        /* FULL TABLE VIEW (NO SPLIT) WITH SORTABLE COLUMN HEADERS           */
        /* ================================================================= */
        <div className="flex-1 flex flex-col min-h-0 bg-white">
          <div className="flex-1 overflow-auto">
            <table className="w-full min-w-[820px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider sticky top-0 z-10">
                  {isTechnician && (
                    <th className="py-2.5 px-4 w-10">
                      <input
                        type="checkbox"
                        checked={tickets.length > 0 && selectedIds.length === tickets.length}
                        onChange={toggleSelectAll}
                        className="rounded text-[#F26522] focus:ring-[#F26522]"
                      />
                    </th>
                  )}
                  <th
                    onClick={() => handleColumnSort('ticketNumber')}
                    className="py-2.5 px-4 w-32 cursor-pointer hover:text-slate-900 select-none"
                  >
                    ID {renderSortIcon('ticketNumber')}
                  </th>
                  <th
                    onClick={() => handleColumnSort('title')}
                    className="py-2.5 px-4 cursor-pointer hover:text-slate-900 select-none"
                  >
                    Summary {renderSortIcon('title')}
                  </th>
                  <th className="py-2.5 px-4 w-36">Creator</th>
                  <th className="py-2.5 px-4 w-32">Category</th>
                  <th
                    onClick={() => handleColumnSort('assignee')}
                    className="py-2.5 px-4 w-36 cursor-pointer hover:text-slate-900 select-none"
                  >
                    Assignee {renderSortIcon('assignee')}
                  </th>
                  <th
                    onClick={() => handleColumnSort('priority')}
                    className="py-2.5 px-4 w-28 cursor-pointer hover:text-slate-900 select-none"
                  >
                    Priority {renderSortIcon('priority')}
                  </th>
                  <th
                    onClick={() => handleColumnSort('status')}
                    className="py-2.5 px-4 w-28 cursor-pointer hover:text-slate-900 select-none"
                  >
                    Status {renderSortIcon('status')}
                  </th>
                  <th
                    onClick={() => handleColumnSort('updated_at')}
                    className="py-2.5 px-4 w-32 text-right cursor-pointer hover:text-slate-900 select-none"
                  >
                    Updated {renderSortIcon('updated_at')}
                  </th>
                  <th className="py-2.5 px-3 w-12" />
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 text-xs">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400">
                      <div className="flex items-center justify-center gap-2">
                        <div className="w-4 h-4 border-2 border-[#F26522] border-t-transparent rounded-full animate-spin" />
                        <span>Loading tickets...</span>
                      </div>
                    </td>
                  </tr>
                ) : tickets.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-16 text-center text-slate-400">
                      <p className="font-semibold text-slate-600 mb-1">No tickets found</p>
                      <p className="text-[11px]">No tickets match the current view or filter criteria.</p>
                    </td>
                  </tr>
                ) : (
                  tickets.map((t) => {
                    const isSelected = selectedIds.includes(t.id);

                    return (
                      <tr
                        key={t.id}
                        onClick={() => {
                          setSelectedTicketId(t.id);
                          setLayoutMode('split');
                        }}
                        className={cn(
                          'hover:bg-orange-50/40 cursor-pointer transition-colors group',
                          isSelected && 'bg-orange-50/70',
                        )}
                      >
                        {isTechnician && (
                          <td className="py-3 px-4" onClick={(e) => toggleSelect(t.id, e)}>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {}}
                              className="rounded text-[#F26522] focus:ring-[#F26522]"
                            />
                          </td>
                        )}

                        <td className="py-3 px-4 font-mono font-bold text-[#d95314] whitespace-nowrap">
                          {t.ticketNumber}
                        </td>

                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900 group-hover:text-[#d95314] transition-colors line-clamp-1">
                            {t.title}
                          </p>
                          <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                            <span className="line-clamp-1">{t.description}</span>
                            {t.timeSpentMinutes ? (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-500 shrink-0">
                                <Timer className="w-2.5 h-2.5" /> {t.timeSpentMinutes}m
                              </span>
                            ) : null}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <div className="w-5 h-5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold flex items-center justify-center shrink-0">
                              {t.requesterName?.[0] || 'U'}
                            </div>
                            <span className="truncate max-w-[110px]">{t.requesterName}</span>
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                            <Tag className="w-2.5 h-2.5 text-slate-400" />
                            {t.categoryName || 'General'}
                          </span>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap text-slate-600">
                          {t.assignedToName ? (
                            <div className="flex items-center gap-1.5">
                              <div className="w-5 h-5 rounded-full bg-orange-100 text-[#d95314] text-[10px] font-bold flex items-center justify-center shrink-0">
                                {t.assignedToName[0]}
                              </div>
                              <span className="truncate max-w-[110px]">{t.assignedToName}</span>
                            </div>
                          ) : (
                            <span className="text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded text-[10px] font-semibold">
                              Unassigned
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <PriorityBadge priority={t.priority} />
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusBadge status={t.status} />
                        </td>

                        <td className="py-3 px-4 text-right text-slate-500 whitespace-nowrap font-mono text-[11px]">
                          {formatTimeAgo(t.updatedAt || t.createdAt)}
                        </td>

                        <td
                          className="py-3 px-3 text-right whitespace-nowrap"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenFullTab(t);
                          }}
                        >
                          <button
                            type="button"
                            title="Open in Full Tab"
                            className="p-1 rounded text-slate-400 hover:text-[#d95314] hover:bg-orange-50"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Table Pagination Footer */}
          <div className="px-6 py-2.5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 bg-slate-50 flex-shrink-0">
            <span>
              Showing Page {page} of {totalPages} ({total} total)
            </span>
            <div className="flex gap-1">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(p - 1, 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default TicketsListPage;
