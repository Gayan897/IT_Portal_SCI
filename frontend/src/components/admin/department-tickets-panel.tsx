import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Ticket as TicketIcon,
  Search,
  RefreshCw,
  Clock,
  Inbox,
  AlertOctagon,
  CheckCircle2,
  ExternalLink,
  ArrowLeft,
  Award,
  Layers,
  Users,
  User,
  History,
  Mail,
} from 'lucide-react';
import { api } from '../../lib/api';
import { Button } from '../ui/button';
import { COMPANY_DEPARTMENT_DATA } from '../../data/company-departments';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { formatTimeAgo, cn } from '../../lib/utils';
import { TicketsListPage } from '../../pages/tickets/index';

interface DeptSenderMini {
  requesterId: string;
  name: string;
  email: string;
  total: number;
  open: number;
}

interface DeptDistributionRow {
  departmentId: string;
  name: string;
  company: string;
  total: number;
  open: number;
  unassigned: number;
  waiting: number;
  critical: number;
  closed: number;
  sendersCount?: number;
  topSenders?: DeptSenderMini[];
  lastUpdatedAt: string | null;
}

interface SenderDistributionRow {
  key: string;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  company: string;
  departmentName: string;
  total: number;
  open: number;
  waiting: number;
  critical: number;
  closed: number;
  lastTicketAt: string | null;
  lastTicketNumber: string;
  lastTicketTitle: string;
}

export function DepartmentTicketsPanel() {
  const { openTab } = useWorkspaceStore();
  const [subMode, setSubMode] = useState<'departments' | 'senders'>('departments');

  const [distribution, setDistribution] = useState<DeptDistributionRow[]>([]);
  const [senders, setSenders] = useState<SenderDistributionRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCompany, setSelectedCompany] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showZeroDepts, setShowZeroDepts] = useState(true);

  // Drill-down: either inspecting a department's full ticket history OR a sent person's full ticket history
  const [activeDept, setActiveDept] = useState<{ company: string; name: string } | null>(null);
  const [activeSender, setActiveSender] = useState<{
    email: string;
    name: string;
    id: string;
    company?: string;
    departmentName?: string;
  } | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [deptRes, senderRes] = await Promise.all([
        api.get('/tickets/department-distribution'),
        api.get('/tickets/requester-distribution').catch(() => ({ data: [] })),
      ]);
      if (Array.isArray(deptRes.data)) setDistribution(deptRes.data);
      if (Array.isArray(senderRes.data)) setSenders(senderRes.data);
    } catch (err) {
      console.error('Failed to load department & sender ticket history:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Merge configured company/department catalog with live ticket metrics
  const mergedDepartments = useMemo(() => {
    const map = new Map<string, DeptDistributionRow & { hod?: string }>();

    COMPANY_DEPARTMENT_DATA.forEach((comp) => {
      comp.departments.forEach((dept) => {
        const key = `${comp.name.toLowerCase()}::${dept.name.toLowerCase()}`;
        map.set(key, {
          departmentId: '',
          name: dept.name,
          company: comp.name,
          hod: dept.hod,
          total: 0,
          open: 0,
          unassigned: 0,
          waiting: 0,
          critical: 0,
          closed: 0,
          sendersCount: 0,
          topSenders: [],
          lastUpdatedAt: null,
        });
      });
    });

    distribution.forEach((row) => {
      const compName = row.company || 'Company Wide';
      const deptName = row.name || 'Unassigned / General';
      const key = `${compName.toLowerCase()}::${deptName.toLowerCase()}`;

      const existing = map.get(key);
      if (existing) {
        map.set(key, {
          ...existing,
          ...row,
          company: existing.company,
          name: existing.name,
        });
      } else {
        let matchedByDeptKey: string | null = null;
        if (!row.company || row.company === 'Company Wide') {
          for (const [k, v] of map.entries()) {
            if (v.name.toLowerCase() === deptName.toLowerCase()) {
              matchedByDeptKey = k;
              break;
            }
          }
        }
        if (matchedByDeptKey) {
          const prev = map.get(matchedByDeptKey)!;
          map.set(matchedByDeptKey, {
            ...prev,
            departmentId: row.departmentId || prev.departmentId,
            total: prev.total + row.total,
            open: prev.open + row.open,
            unassigned: prev.unassigned + row.unassigned,
            waiting: prev.waiting + row.waiting,
            critical: prev.critical + row.critical,
            closed: prev.closed + row.closed,
            sendersCount: (prev.sendersCount || 0) + (row.sendersCount || 0),
            topSenders: [...(prev.topSenders || []), ...(row.topSenders || [])],
            lastUpdatedAt:
              !prev.lastUpdatedAt || (row.lastUpdatedAt && row.lastUpdatedAt > prev.lastUpdatedAt)
                ? row.lastUpdatedAt
                : prev.lastUpdatedAt,
          });
        } else {
          map.set(key, { ...row, company: compName, name: deptName });
        }
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      if (b.open !== a.open) return b.open - a.open;
      if (b.total !== a.total) return b.total - a.total;
      return a.company.localeCompare(b.company) || a.name.localeCompare(b.name);
    });
  }, [distribution]);

  const companyOptions = useMemo(() => {
    const set = new Set<string>(COMPANY_DEPARTMENT_DATA.map((c) => c.name));
    mergedDepartments.forEach((d) => {
      if (d.company) set.add(d.company);
    });
    return Array.from(set);
  }, [mergedDepartments]);

  const filteredDepts = useMemo(() => {
    return mergedDepartments.filter((d) => {
      if (selectedCompany !== 'ALL' && d.company.toLowerCase() !== selectedCompany.toLowerCase()) {
        return false;
      }
      if (!showZeroDepts && d.total === 0) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchDept = d.name.toLowerCase().includes(q);
        const matchComp = d.company.toLowerCase().includes(q);
        const matchHod = (d.hod || '').toLowerCase().includes(q);
        const matchSender = (d.topSenders || []).some(
          (s) => s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q),
        );
        if (!matchDept && !matchComp && !matchHod && !matchSender) return false;
      }
      return true;
    });
  }, [mergedDepartments, selectedCompany, showZeroDepts, searchQuery]);

  const filteredSenders = useMemo(() => {
    return senders.filter((s) => {
      if (
        selectedCompany !== 'ALL' &&
        (s.company || '').toLowerCase() !== selectedCompany.toLowerCase()
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = (s.requesterName || '').toLowerCase().includes(q);
        const matchEmail = (s.requesterEmail || '').toLowerCase().includes(q);
        const matchDept = (s.departmentName || '').toLowerCase().includes(q);
        const matchComp = (s.company || '').toLowerCase().includes(q);
        if (!matchName && !matchEmail && !matchDept && !matchComp) return false;
      }
      return true;
    });
  }, [senders, selectedCompany, searchQuery]);

  const totals = useMemo(() => {
    return filteredDepts.reduce(
      (acc, d) => {
        acc.total += d.total;
        acc.open += d.open;
        acc.unassigned += d.unassigned;
        acc.critical += d.critical;
        acc.closed += d.closed;
        return acc;
      },
      { total: 0, open: 0, unassigned: 0, critical: 0, closed: 0 },
    );
  }, [filteredDepts]);

  // Senders belonging to currently inspected department
  const activeDeptSenders = useMemo(() => {
    if (!activeDept) return [];
    return senders.filter(
      (s) =>
        (s.departmentName || '').toLowerCase() === activeDept.name.toLowerCase() &&
        (activeDept.company === 'Company Wide' ||
          (s.company || '').toLowerCase() === activeDept.company.toLowerCase()),
    );
  }, [activeDept, senders]);

  const handleOpenInTicketsWorkspace = (preset: string, label: string) => {
    openTab({
      id: `overview-${preset}`,
      type: 'overview',
      label,
      entityId: preset,
    });
  };

  // =========================================================================
  // DRILL-DOWN 1: SENT PERSON (REQUESTER) COMPLETE TICKET HISTORY
  // =========================================================================
  if (activeSender) {
    const preset = `sender_history::${activeSender.email || ''}::${activeSender.name || ''}::${activeSender.id || ''}`;
    return (
      <div className="space-y-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setActiveSender(null);
                fetchData();
              }}
              className="text-xs"
            >
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              {activeDept ? `Back to ${activeDept.name}` : 'Back to Overview'}
            </Button>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded bg-orange-50 text-[#d95314] border border-orange-200 text-[10px] font-bold flex items-center gap-1">
                  <User className="w-3 h-3" /> Sent Person History
                </span>
                <h3 className="text-sm font-bold text-slate-900">{activeSender.name}</h3>
                {activeSender.email && (
                  <span className="text-xs font-mono text-slate-500">{activeSender.email}</span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                Complete ticket history ({activeSender.company || 'Company'} • {activeSender.departmentName || 'Department'}) — Open, Waiting, and Closed tickets
              </p>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => handleOpenInTicketsWorkspace(preset, `${activeSender.name} History`)}
            className="text-xs text-[#d95314] border-orange-200 hover:bg-orange-50"
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
            Open Full Ticket Tab
          </Button>
        </div>

        <div className="h-[calc(100vh-290px)] min-h-[540px] border border-slate-200 rounded-xl overflow-hidden shadow-sm bg-white">
          <TicketsListPage filterPreset={preset} embedded={true} />
        </div>
      </div>
    );
  }

  // =========================================================================
  // DRILL-DOWN 2: DEPARTMENT COMPLETE TICKET HISTORY & SENDERS BREAKDOWN
  // =========================================================================
  if (activeDept) {
    const presetCompany = activeDept.company === 'Company Wide' ? '' : activeDept.company;
    const preset = `dept_history::${presetCompany}::${activeDept.name}`;
    return (
      <div className="space-y-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setActiveDept(null);
                fetchData();
              }}
              className="text-xs"
            >
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              All Departments
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-orange-50 text-[#d95314] border border-orange-200 text-[10px] font-bold">
                  {activeDept.company}
                </span>
                <h3 className="text-sm font-bold text-slate-900">
                  {activeDept.name} • Complete Department Ticket History
                </h3>
              </div>
              <p className="text-[11px] text-slate-500">
                Showing all open, waiting, resolved, and closed tickets for {activeDept.name}. Click any sender below to filter by person.
              </p>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => handleOpenInTicketsWorkspace(preset, `${activeDept.name} History`)}
            className="text-xs text-[#d95314] border-orange-200 hover:bg-orange-50"
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
            Open Full Ticket Tab
          </Button>
        </div>

        {/* Senders inside this department */}
        {activeDeptSenders.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center gap-2 overflow-x-auto shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0 flex items-center gap-1 pr-1">
              <Users className="w-3.5 h-3.5 text-[#F26522]" />
              Sent Persons ({activeDeptSenders.length}):
            </span>
            {activeDeptSenders.map((sender) => (
              <button
                key={sender.key}
                type="button"
                onClick={() =>
                  setActiveSender({
                    email: sender.requesterEmail,
                    name: sender.requesterName,
                    id: sender.requesterId,
                    company: sender.company,
                    departmentName: sender.departmentName,
                  })
                }
                className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-orange-50 border border-slate-200 hover:border-orange-300 text-xs flex items-center gap-2 whitespace-nowrap transition-colors shrink-0"
              >
                <span className="w-5 h-5 rounded-full bg-orange-100 text-[#d95314] font-bold text-[10px] flex items-center justify-center">
                  {sender.requesterName?.[0] || 'U'}
                </span>
                <span className="font-semibold text-slate-800">{sender.requesterName}</span>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white border border-slate-200 text-slate-600">
                  {sender.total} total • {sender.open} open
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="h-[calc(100vh-320px)] min-h-[540px] border border-slate-200 rounded-xl overflow-hidden shadow-sm bg-white">
          <TicketsListPage filterPreset={preset} embedded={true} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-slate-500" /> Total Tickets History
          </span>
          <div className="text-xl font-bold text-slate-900 mt-1">{totals.total}</div>
          <span className="text-[10px] text-slate-400">
            {senders.length} unique sent person(s)
          </span>
        </div>

        <div className="bg-white border border-orange-200 rounded-xl p-3.5 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#d95314] flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-[#F26522]" /> Open Tickets
          </span>
          <div className="text-xl font-bold text-[#d95314] mt-1">{totals.open}</div>
          <span className="text-[10px] text-slate-500">Active across departments</span>
        </div>

        <div className="bg-white border border-amber-200 rounded-xl p-3.5 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 flex items-center gap-1">
            <Inbox className="w-3.5 h-3.5 text-amber-500" /> Unassigned
          </span>
          <div className="text-xl font-bold text-amber-700 mt-1">{totals.unassigned}</div>
          <span className="text-[10px] text-amber-700/70">Needs IT owner</span>
        </div>

        <div className="bg-white border border-rose-200 rounded-xl p-3.5 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 flex items-center gap-1">
            <AlertOctagon className="w-3.5 h-3.5 text-rose-500" /> Critical P1
          </span>
          <div className="text-xl font-bold text-rose-700 mt-1">{totals.critical}</div>
          <span className="text-[10px] text-rose-600/70">Urgent escalation</span>
        </div>

        <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Resolved / Closed
          </span>
          <div className="text-xl font-bold text-emerald-700 mt-1">{totals.closed}</div>
          <span className="text-[10px] text-emerald-700/70">Historical completed</span>
        </div>
      </div>

      {/* Mode Switcher & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Sub-mode Toggle: By Department vs By Sent Person */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => setSubMode('departments')}
              className={cn(
                'px-3 py-1.5 rounded-md font-semibold flex items-center gap-1.5 transition-all',
                subMode === 'departments'
                  ? 'bg-white text-[#d95314] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>By Department ({filteredDepts.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubMode('senders')}
              className={cn(
                'px-3 py-1.5 rounded-md font-semibold flex items-center gap-1.5 transition-all',
                subMode === 'senders'
                  ? 'bg-white text-[#d95314] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <Users className="w-3.5 h-3.5" />
              <span>By Sent Person / History ({filteredSenders.length})</span>
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                subMode === 'departments'
                  ? 'Search department, HOD, or sender...'
                  : 'Search sender name, email, or dept...'
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#F26522]/30"
            />
          </div>

          <select
            value={selectedCompany}
            onChange={(e) => setSelectedCompany(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none"
          >
            <option value="ALL">All Companies ({companyOptions.length})</option>
            {companyOptions.map((comp) => (
              <option key={comp} value={comp}>
                {comp}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap text-xs">
          {subMode === 'departments' && (
            <button
              type="button"
              onClick={() => setShowZeroDepts((v) => !v)}
              className={cn(
                'px-3 py-1.5 rounded-lg border font-medium transition-colors',
                !showZeroDepts
                  ? 'bg-orange-50 border-orange-300 text-[#d95314] font-semibold'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100',
              )}
            >
              {showZeroDepts ? 'Showing All Departments' : 'Departments with Tickets Only'}
            </button>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={fetchData}
            isLoading={loading}
            className="text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Refresh
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => handleOpenInTicketsWorkspace('by_department', 'Department Tickets')}
            className="bg-[#F26522] hover:bg-[#d95314] text-white text-xs font-semibold"
          >
            <TicketIcon className="w-3.5 h-3.5 mr-1.5" />
            Open Ticket Console
          </Button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* VIEW 1: DEPARTMENT-WISE TICKETS & HISTORY GRID                      */}
      {/* =================================================================== */}
      {subMode === 'departments' ? (
        loading && distribution.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-xs text-slate-400">
            <div className="w-5 h-5 border-2 border-[#F26522] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            Loading department-wise ticket history...
          </div>
        ) : filteredDepts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-xs text-slate-400">
            No departments match the current filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
            {filteredDepts.map((dept) => {
              const hasOpen = dept.open > 0;
              const hasCritical = dept.critical > 0;

              return (
                <div
                  key={`${dept.company}-${dept.name}`}
                  onClick={() => setActiveDept({ company: dept.company, name: dept.name })}
                  className={cn(
                    'bg-white border rounded-2xl p-4 shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between relative overflow-hidden group',
                    hasCritical
                      ? 'border-rose-300'
                      : hasOpen
                      ? 'border-orange-200 hover:border-[#F26522]'
                      : 'border-slate-200 hover:border-slate-300',
                  )}
                >
                  <div
                    className={cn(
                      'absolute top-0 left-0 right-0 h-1',
                      hasCritical
                        ? 'bg-rose-500'
                        : hasOpen
                        ? 'bg-[#F26522]'
                        : 'bg-slate-200',
                    )}
                  />

                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2 pt-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                        <Building2 className="w-3 h-3 text-slate-500" />
                        {dept.company}
                      </span>

                      <div className="flex items-center gap-1">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold font-mono border',
                            hasOpen
                              ? 'bg-orange-50 text-[#d95314] border-orange-200'
                              : 'bg-slate-50 text-slate-500 border-slate-200',
                          )}
                        >
                          {dept.open} Open
                        </span>
                      </div>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 group-hover:text-[#d95314] transition-colors">
                      {dept.name}
                    </h3>

                    {dept.hod && dept.hod !== 'Not specified' && (
                      <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 truncate" title={dept.hod}>
                        <Award className="w-3 h-3 text-amber-500 shrink-0" />
                        <span className="truncate">HOD: {dept.hod}</span>
                      </p>
                    )}

                    {/* Metrics Grid */}
                    <div className="grid grid-cols-4 gap-1.5 mt-3 pt-3 border-t border-slate-100 text-center text-[11px]">
                      <div className="bg-slate-50 rounded-lg py-1.5 px-1">
                        <div className="font-bold text-slate-800">{dept.total}</div>
                        <div className="text-[9px] text-slate-400 uppercase">History</div>
                      </div>
                      <div className={cn('rounded-lg py-1.5 px-1', dept.unassigned > 0 ? 'bg-amber-50' : 'bg-slate-50')}>
                        <div className={cn('font-bold', dept.unassigned > 0 ? 'text-amber-700' : 'text-slate-600')}>
                          {dept.unassigned}
                        </div>
                        <div className="text-[9px] text-slate-400 uppercase">Unassg.</div>
                      </div>
                      <div className={cn('rounded-lg py-1.5 px-1', dept.critical > 0 ? 'bg-rose-50' : 'bg-slate-50')}>
                        <div className={cn('font-bold', dept.critical > 0 ? 'text-rose-700' : 'text-slate-600')}>
                          {dept.critical}
                        </div>
                        <div className="text-[9px] text-slate-400 uppercase">P1</div>
                      </div>
                      <div className="bg-emerald-50/60 rounded-lg py-1.5 px-1">
                        <div className="font-bold text-emerald-700">{dept.closed}</div>
                        <div className="text-[9px] text-slate-400 uppercase">Closed</div>
                      </div>
                    </div>

                    {/* Top Sent Persons inside Department */}
                    {dept.topSenders && dept.topSenders.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                          Sent By ({dept.sendersCount || dept.topSenders.length}):
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {dept.topSenders.slice(0, 3).map((s) => (
                            <button
                              key={s.email || s.name}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveSender({
                                  email: s.email,
                                  name: s.name,
                                  id: s.requesterId,
                                  company: dept.company,
                                  departmentName: dept.name,
                                });
                              }}
                              className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-orange-100 text-slate-700 hover:text-[#d95314] text-[10px] font-medium transition-colors"
                              title={`View ${s.name}'s ticket history`}
                            >
                              {s.name.split(' ')[0]} ({s.total})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Footer */}
                  <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">
                      {dept.lastUpdatedAt ? `Updated ${formatTimeAgo(dept.lastUpdatedAt)}` : 'No tickets yet'}
                    </span>
                    <span className="font-semibold text-[#d95314] group-hover:underline flex items-center gap-1">
                      <History className="w-3 h-3" />
                      View History →
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* ================================================================= */
        /* VIEW 2: SENT PERSON (REQUESTER) TICKET HISTORY DIRECTORY          */
        /* ================================================================= */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-bold text-slate-800">
              <Users className="w-4 h-4 text-[#F26522]" />
              <span>Sent Persons &amp; Individual Ticket History ({filteredSenders.length})</span>
            </div>
            <span className="text-[11px] text-slate-500">
              Click any person to inspect all tickets they have submitted
            </span>
          </div>

          {loading && senders.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-400">
              Loading sent person history...
            </div>
          ) : filteredSenders.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-400">
              No ticket senders match your current filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-2.5 px-4">Sent Person</th>
                    <th className="py-2.5 px-4">Company &amp; Department</th>
                    <th className="py-2.5 px-4 text-center">Total Sent</th>
                    <th className="py-2.5 px-4 text-center">Open</th>
                    <th className="py-2.5 px-4 text-center">Waiting</th>
                    <th className="py-2.5 px-4 text-center">Closed</th>
                    <th className="py-2.5 px-4">Latest Ticket</th>
                    <th className="py-2.5 px-4 text-right">History</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSenders.map((s) => (
                    <tr
                      key={s.key}
                      onClick={() =>
                        setActiveSender({
                          email: s.requesterEmail,
                          name: s.requesterName,
                          id: s.requesterId,
                          company: s.company,
                          departmentName: s.departmentName,
                        })
                      }
                      className="hover:bg-orange-50/40 cursor-pointer transition-colors group"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-orange-100 text-[#d95314] font-bold flex items-center justify-center text-xs border border-orange-200 shrink-0">
                            {s.requesterName?.[0] || 'U'}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 group-hover:text-[#d95314]">
                              {s.requesterName}
                            </div>
                            {s.requesterEmail && (
                              <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1">
                                <Mail className="w-3 h-3 text-slate-400" />
                                {s.requesterEmail}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{s.company}</div>
                        <div className="text-[11px] text-slate-500">{s.departmentName}</div>
                      </td>

                      <td className="py-3 px-4 text-center font-mono font-bold text-slate-800">
                        {s.total}
                      </td>

                      <td className="py-3 px-4 text-center">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[11px] font-mono font-bold',
                            s.open > 0
                              ? 'bg-orange-50 text-[#d95314] border border-orange-200'
                              : 'bg-slate-100 text-slate-500',
                          )}
                        >
                          {s.open}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-center font-mono text-amber-700 font-semibold">
                        {s.waiting}
                      </td>

                      <td className="py-3 px-4 text-center font-mono text-emerald-700 font-semibold">
                        {s.closed}
                      </td>

                      <td className="py-3 px-4 max-w-[260px]">
                        {s.lastTicketNumber ? (
                          <div>
                            <span className="font-mono font-bold text-[#d95314] mr-1.5">
                              {s.lastTicketNumber}
                            </span>
                            <span className="text-slate-700 truncate block">{s.lastTicketTitle}</span>
                            <span className="text-[10px] text-slate-400">
                              {s.lastTicketAt ? formatTimeAgo(s.lastTicketAt) : ''}
                            </span>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-orange-50 text-[#d95314] border border-orange-200 text-[11px] font-semibold group-hover:bg-[#F26522] group-hover:text-white transition-colors">
                          <History className="w-3 h-3" />
                          View Tickets
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
