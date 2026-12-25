import React, { useEffect, useState } from 'react';
import {
  Ticket,
  Clock,
  CheckCircle2,
  AlertOctagon,
  Flame,
  TrendingUp,
  Users,
  Activity,
  Layers,
  Plus,
  ArrowRight,
  UserCheck,
  MessageSquare,
  Lock,
  ShoppingBag,
  BookOpen,
  FileText,
  ShieldCheck,
  Server,
  Zap,
  ClipboardList,
  Boxes,
  Award,
  XCircle,
  Check,
  UserPlus,
} from 'lucide-react';
import {
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { StatCard } from '../../components/ui/stat-card';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import { StatusBadge } from '../../components/ui/status-badge';
import { PriorityBadge } from '../../components/ui/priority-badge';
import { api } from '../../lib/api';
import { formatTimeAgo } from '../../lib/utils';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { useAuthStore } from '../../stores/auth.store';
import { getDepartmentInfo } from '../../data/company-departments';
import staffDirectoryData from '../../data/staff-directory.json';
import { getHrOnboardingRole, isHrOnboardingAuthorized } from '../../data/hr-onboarding-config';
//import { AgentDownloadCard } from '../../components/rmm/agent-download-card';

export function DashboardPage() {
  const { openTab } = useWorkspaceStore();
  const { user } = useAuthStore();
  const isEmployee = user?.role === 'EMPLOYEE';
  const hrOnboardingRole = getHrOnboardingRole(user);
  const canAccessHrOnboarding = isHrOnboardingAuthorized(user);
  const isHod = user?.role === 'HOD';
  const isItManager = user?.role === 'IT_MANAGER';
  const isSysAdmin = user?.role === 'SYSTEM_ADMIN';

  const [stats, setStats] = useState<any>({
    totalTickets: 0,
    openTickets: 0,
    inProgress: 0,
    resolved: 0,
    overdue: 0,
    criticalIncidents: 0,
    slaComplianceRate: 96,
    avgResponseMinutes: 18,
    avgResolutionHours: 2.8,
  });
  const [recentTickets, setRecentTickets] = useState<any[]>([]);
  const [technicians, setTechnicians] = useState<any[]>([]);
  const [trends, setTrends] = useState<any[]>([]);
  const [employeeAssetRequests, setEmployeeAssetRequests] = useState<any[]>([]);
  const [employeeHodInfo, setEmployeeHodInfo] = useState<any>(null);
  const [hodRequests, setHodRequests] = useState<any[]>([]);
  const [hodAssets, setHodAssets] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadDashboard() {
      try {
        const [statsRes, ticketsRes, techRes, trendsRes, assetReqsRes, assetsRes, myHodRes] = await Promise.all([
          !isEmployee && !isHod ? api.get('/reports/dashboard-stats') : Promise.resolve({ data: null }),
          api.get('/tickets?limit=8'),
          !isEmployee && !isHod ? api.get('/reports/technician-performance') : Promise.resolve({ data: [] }),
          !isEmployee && !isHod ? api.get('/tickets/trends?days=14') : Promise.resolve({ data: [] }),
          isEmployee || isHod ? api.get('/asset-requests').catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
          isHod ? api.get('/assets').catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
          isEmployee ? api.get('/users/my-hod').catch(() => ({ data: null })) : Promise.resolve({ data: null }),
        ]);

        if (statsRes.data) setStats(statsRes.data);
        if (ticketsRes.data?.data) setRecentTickets(ticketsRes.data.data);
        if (techRes.data) setTechnicians(techRes.data);
        if (trendsRes.data) setTrends(trendsRes.data);
        if (Array.isArray(assetReqsRes.data)) {
          setEmployeeAssetRequests(assetReqsRes.data);
          setHodRequests(assetReqsRes.data);
        }
        if (Array.isArray(assetsRes.data)) setHodAssets(assetsRes.data);
        if (myHodRes?.data) setEmployeeHodInfo(myHodRes.data);
      } catch (err) {
        console.error('Failed to load dashboard data', err);
      } finally {
        setIsLoading(false);
      }
    }

    loadDashboard();
  }, [isEmployee, isHod]);

  const pieData = [
    { name: 'Resolved / Closed', value: stats.resolved || 0, color: '#10B981' },
    { name: 'In Progress', value: stats.inProgress || 0, color: '#3B82F6' },
    { name: 'New / Assigned', value: stats.openTickets || 0, color: '#F59E0B' },
    { name: 'Overdue / Breached', value: stats.overdue || 0, color: '#EF4444' },
  ];

  const handleOpenTicket = (ticket: any) => {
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

  // ==========================================
  // HOD EXECUTIVE DASHBOARD VIEW
  // ==========================================
  if (isHod) {
    const pendingCount = hodRequests.filter((r) => !r.recommendation).length;
    const approvedCount = hodRequests.filter((r) => r.recommendation === 'Approved' || r.status === 'APPROVED').length;
    const myOpenTickets = recentTickets.filter(
      (t) => t.status !== 'RESOLVED' && t.status !== 'CLOSED',
    ).length;

    return (
      <div className="p-3 sm:p-6 space-y-5 sm:space-y-6 max-w-7xl mx-auto font-['Inter',sans-serif]">
        {/* Executive Header Banner */}
        <div className="bg-gradient-to-r from-amber-950 via-slate-900 to-slate-950 rounded-2xl p-4 sm:p-6 text-white shadow-xl border border-amber-800/50 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-900/80 text-amber-300 text-xs font-semibold mb-2 border border-amber-700/60">
              <Award className="w-3.5 h-3.5 text-amber-400" />
              <span>HOD Executive Command • Port 5175</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              Welcome, {user?.displayName || 'Department Head'}!
            </h1>
            <p className="text-xs text-amber-200/90 max-w-xl mt-1">
              Overseeing <strong>{user?.departmentName || 'Department'}</strong> at <strong>{user?.company || 'Company'}</strong>. Review employee asset requests, monitor allocated department IT equipment, and manage support tickets.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() =>
                openTab({
                  id: 'ticket-create',
                  type: 'ticket-create',
                  label: 'New Ticket',
                })
              }
              className="px-4 py-2 bg-[#F26522] hover:bg-[#d95314] text-white rounded-xl text-xs font-bold shadow-lg shadow-orange-600/25 flex items-center gap-1.5 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Raise Support Ticket</span>
            </button>

            <button
              onClick={() =>
                openTab({
                  id: 'hod-asset-requests',
                  type: 'hod-asset-requests',
                  label: 'Dept Asset Requests',
                })
              }
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-amber-600/30 flex items-center gap-1.5 transition-all"
            >
              <FileText className="w-4 h-4" />
              <span>Review Dept Requests ({pendingCount})</span>
            </button>
          </div>
        </div>

        {/* Privacy & Department Sandbox Banner */}
        <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl flex items-center gap-2 text-xs text-slate-300">
          <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>
            <strong>Confidential Department Sandbox:</strong> You are strictly isolated to data for <strong>{user?.departmentName} ({user?.company})</strong>. Assets and requests from other departments are hidden.
          </span>
        </div>

        {/* RMM Endpoint Monitoring Agent Download (HOD Self-Service) */}
        {/*<AgentDownloadCard theme="dark" />*/}

        {/* HR Onboarding Authorization Card (Dilini - HOD HR) */}
        {canAccessHrOnboarding && (
          <div className="bg-gradient-to-r from-amber-50 via-emerald-50 to-teal-50 border-2 border-emerald-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">
                    HR Onboarding • HOD Authorization
                  </span>
                  <span className="text-[11px] text-emerald-900/80 font-medium">
                    Enterers (Anuki, Chenuki, Shavinda) → Certifiers (Ruchini, Kavindu) → HOD HR (Dilini)
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 mt-1">
                  Authorize Certified New Employee Onboarding
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Review HR-certified new joiners and authorize them for IT Admin Staff Directory admission and IT asset assignment.
                </p>
              </div>
            </div>
            <button
              onClick={() =>
                openTab({
                  id: 'hr-onboarding',
                  type: 'hr-onboarding',
                  label: 'HR Onboarding',
                })
              }
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm flex items-center gap-2 shrink-0 transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              <span>Open HR Onboarding</span>
            </button>
          </div>
        )}

        {/* Executive Stat Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div
            onClick={() =>
              openTab({
                id: 'hod-asset-requests',
                type: 'hod-asset-requests',
                label: 'Dept Asset Requests',
              })
            }
            className="cursor-pointer transition-transform hover:scale-[1.01]"
          >
            <StatCard
              title="Pending My Recommendation"
              value={pendingCount}
              subtext={pendingCount > 0 ? "Requires your approval" : "All requests up-to-date"}
              icon={Clock}
              color={pendingCount > 0 ? "rose" : "amber"}
            />
          </div>

          <div
            onClick={() =>
              openTab({
                id: 'hod-asset-requests',
                type: 'hod-asset-requests',
                label: 'Dept Asset Requests',
              })
            }
            className="cursor-pointer transition-transform hover:scale-[1.01]"
          >
            <StatCard
              title="Total Dept Requests"
              value={hodRequests.length}
              subtext={`${approvedCount} approved by HOD`}
              icon={FileText}
              color="blue"
            />
          </div>

          <div
            onClick={() =>
              openTab({
                id: 'hod-assets',
                type: 'hod-assets',
                label: 'Dept IT Assets',
              })
            }
            className="cursor-pointer transition-transform hover:scale-[1.01]"
          >
            <StatCard
              title="Department IT Assets"
              value={hodAssets.length}
              subtext={`Assigned to ${user?.departmentName} staff`}
              icon={Boxes}
              color="purple"
            />
          </div>

          <div
            onClick={() =>
              openTab({
                id: 'overview-my_open',
                type: 'overview',
                label: 'My Tickets',
                entityId: 'my_open',
              })
            }
            className="cursor-pointer transition-transform hover:scale-[1.01]"
          >
            <StatCard
              title="My Open Tickets"
              value={myOpenTickets}
              subtext="Executive support tickets"
              icon={Ticket}
              color="emerald"
            />
          </div>
        </div>

        {/* Quick Action Hub */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            onClick={() =>
              openTab({
                id: 'ticket-create',
                type: 'ticket-create',
                label: 'New Ticket',
              })
            }
            className="p-4 rounded-xl bg-slate-900 border border-slate-800 hover:border-[#F26522] hover:shadow-lg transition-all text-left group"
          >
            <div className="w-9 h-9 rounded-lg bg-[#F26522]/20 text-[#F26522] flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
              <Ticket className="w-5 h-5" />
            </div>
            <h3 className="text-xs font-bold text-white group-hover:text-orange-400">
              Raise IT Support Ticket
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Report an issue or request help in Spiceworks Help Desk
            </p>
          </button>

          <button
            onClick={() =>
              openTab({
                id: 'hod-asset-requests',
                type: 'hod-asset-requests',
                label: 'Dept Asset Requests',
              })
            }
            className="p-4 rounded-xl bg-slate-900 border border-slate-800 hover:border-amber-500 hover:shadow-lg transition-all text-left group"
          >
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
              <FileText className="w-5 h-5" />
            </div>
            <h3 className="text-xs font-bold text-white group-hover:text-amber-400">
              Department Asset Requests
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Review and recommend equipment requests for your team
            </p>
          </button>

          <button
            onClick={() =>
              openTab({
                id: 'hod-assets',
                type: 'hod-assets',
                label: 'Dept IT Assets',
              })
            }
            className="p-4 rounded-xl bg-slate-900 border border-slate-800 hover:border-purple-500 hover:shadow-lg transition-all text-left group"
          >
            <div className="w-9 h-9 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
              <Boxes className="w-5 h-5" />
            </div>
            <h3 className="text-xs font-bold text-white group-hover:text-purple-400">
              Department Asset Inventory
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Monitor computers, laptops &amp; monitors assigned to staff
            </p>
          </button>

          <button
            onClick={() =>
              openTab({
                id: 'asset-request',
                type: 'asset-request',
                label: 'Request IT Asset',
              })
            }
            className="p-4 rounded-xl bg-slate-900 border border-slate-800 hover:border-blue-500 hover:shadow-lg transition-all text-left group"
          >
            <div className="w-9 h-9 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
              <ClipboardList className="w-5 h-5" />
            </div>
            <h3 className="text-xs font-bold text-white group-hover:text-blue-400">
              Request IT Asset (For Myself)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Submit official IT asset form for executive desk equipment
            </p>
          </button>
        </div>

        {/* Recent Pending Department Requests Table */}
        <Card className="bg-slate-900 border-slate-800 text-white">
          <CardHeader className="flex justify-between items-center border-b border-slate-800">
            <CardTitle className="text-xs font-bold flex items-center gap-2 uppercase tracking-wider text-amber-400">
              <Clock className="w-4 h-4 text-amber-400" />
              <span>Pending Department Asset Requests Requiring Approval</span>
            </CardTitle>
            <button
              onClick={() =>
                openTab({
                  id: 'hod-asset-requests',
                  type: 'hod-asset-requests',
                  label: 'Dept Asset Requests',
                })
              }
              className="text-xs font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1"
            >
              <span>View All Requests</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            {hodRequests.filter((r) => !r.recommendation).length > 0 ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                    <th className="py-2.5 px-4">Ref #</th>
                    <th className="py-2.5 px-4">Employee</th>
                    <th className="py-2.5 px-4">Specification</th>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {hodRequests
                    .filter((r) => !r.recommendation)
                    .slice(0, 5)
                    .map((req) => (
                      <tr key={req.id} className="hover:bg-slate-800/50 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-amber-400">
                          {req.requestNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">{req.requestingPerson}</div>
                          <div className="text-[10px] text-slate-400">{req.designation || 'Staff'}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-300 max-w-[280px] truncate">
                          {req.assetSpecification || req.purpose}
                        </td>
                        <td className="py-3 px-4 text-slate-400">
                          {req.requestDate || req.createdAt?.split('T')[0]}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() =>
                              openTab({
                                id: 'hod-asset-requests',
                                type: 'hod-asset-requests',
                                label: 'Dept Asset Requests',
                              })
                            }
                            className="px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold"
                          >
                            Review &amp; Approve
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            ) : (
              <div className="p-8 text-center text-slate-400">
                <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                <p className="text-xs font-medium text-slate-300">All department requests have been reviewed!</p>
                <p className="text-[11px] text-slate-500 mt-0.5">No pending asset requests from your staff.</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* HOD Recent IT Support Tickets (Spiceworks Style) */}
        <Card className="bg-slate-900 border-slate-800 text-white">
          <CardHeader className="flex justify-between items-center border-b border-slate-800">
            <CardTitle className="text-xs font-bold flex items-center gap-2 uppercase tracking-wider text-orange-400">
              <Ticket className="w-4 h-4 text-[#F26522]" />
              <span>My IT Support Tickets</span>
            </CardTitle>
            <div className="flex items-center gap-3">
              <button
                onClick={() =>
                  openTab({
                    id: 'ticket-create',
                    type: 'ticket-create',
                    label: 'New Ticket',
                  })
                }
                className="text-xs font-semibold text-orange-400 hover:text-orange-300 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Ticket</span>
              </button>
              <button
                onClick={() =>
                  openTab({
                    id: 'overview-all_open',
                    type: 'overview',
                    label: 'My Tickets',
                    entityId: 'all_open',
                  })
                }
                className="text-xs font-semibold text-slate-300 hover:text-white flex items-center gap-1"
              >
                <span>Open Split-View Queue</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            {recentTickets.length > 0 ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                    <th className="py-2.5 px-4">Ticket #</th>
                    <th className="py-2.5 px-4">Summary</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Assignee</th>
                    <th className="py-2.5 px-4">Priority</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {recentTickets.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => handleOpenTicket(t)}
                      className="hover:bg-slate-800/60 cursor-pointer transition-colors group"
                    >
                      <td className="py-3 px-4 font-mono font-bold text-orange-400 whitespace-nowrap">
                        {t.ticketNumber}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-200 max-w-[260px] truncate group-hover:text-orange-300">
                        {t.title}
                      </td>
                      <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                        {t.categoryName || 'General'}
                      </td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                        {t.assignedToName || <span className="text-amber-400/80 italic">Unassigned</span>}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <PriorityBadge priority={t.priority} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={t.status} />
                      </td>
                      <td className="py-3 px-4 text-right text-slate-400 font-mono whitespace-nowrap">
                        {formatTimeAgo(t.updatedAt || t.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="p-8 text-center text-slate-400">
                <Ticket className="w-8 h-8 mx-auto mb-2 text-slate-600" />
                <p className="text-xs font-medium text-slate-300">You have not raised any support tickets yet.</p>
                <button
                  onClick={() =>
                    openTab({
                      id: 'ticket-create',
                      type: 'ticket-create',
                      label: 'New Ticket',
                    })
                  }
                  className="mt-3 px-3.5 py-1.5 bg-[#F26522] hover:bg-[#d95314] text-white rounded-lg text-xs font-semibold"
                >
                  Raise Support Ticket
                </button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // ==========================================
  // EMPLOYEE SELF-SERVICE VIEW
  // ==========================================
  if (isEmployee) {
    const myOpenCount = recentTickets.filter(
      (t) => t.status !== 'RESOLVED' && t.status !== 'CLOSED',
    ).length;
    const myResolvedCount = recentTickets.filter(
      (t) => t.status === 'RESOLVED' || t.status === 'CLOSED',
    ).length;

    // Resolve Employee's Head of Department (HOD) from live account, staff roster, or company directory
    const norm = (str: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const uNameNorm = norm(user?.displayName || `${user?.firstName || ''} ${user?.lastName || ''}`);
    const uEmail = (user?.email || '').toLowerCase().trim();
    const matchedStaff = (staffDirectoryData as any[]).find((s) => {
      if (uEmail && s.email && s.email.toLowerCase() === uEmail) return true;
      const sNorm = norm(s.name);
      return uNameNorm && sNorm && (sNorm === uNameNorm || (uNameNorm.length >= 5 && (sNorm.includes(uNameNorm) || uNameNorm.includes(sNorm))));
    });

    const empCompany = user?.company || matchedStaff?.company || 'SCI';
    const empDept = user?.departmentName || matchedStaff?.department || 'General';
    const deptDirectoryInfo = getDepartmentInfo(empCompany, empDept);

    const resolvedHodName =
      employeeHodInfo?.displayName ||
      (matchedStaff?.assignedHod && matchedStaff.assignedHod !== '-' && matchedStaff.assignedHod !== 'Not specified'
        ? matchedStaff.assignedHod
        : null) ||
      (deptDirectoryInfo?.hod && deptDirectoryInfo.hod !== 'Not specified' ? deptDirectoryInfo.hod : null) ||
      user?.hodName ||
      'Not Assigned Yet';
    const resolvedHodEmail = employeeHodInfo?.email || null;
    const isHodActiveInPortal = Boolean(employeeHodInfo?.isRegistered && employeeHodInfo?.isActive);

    return (
      <div className="p-3 sm:p-6 space-y-5 sm:space-y-6 max-w-7xl mx-auto font-['Inter',sans-serif]">
        {/* Employee Hero Header */}
        <div className="bg-gradient-to-r from-blue-900 to-indigo-950 rounded-2xl p-4 sm:p-6 text-white shadow-lg border border-blue-800/60 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-800/80 text-blue-200 text-xs font-semibold mb-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              SCI Employee Self-Service Desk • Helpdesk Portal
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              Welcome back, {user?.firstName || 'Colleague'}!
            </h1>
            <p className="text-xs text-blue-200 max-w-xl mt-1">
              Need technical assistance or equipment? Raise a support ticket, submit an official IT asset request, or browse our enterprise self-help library.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() =>
                openTab({
                  id: 'ticket-create',
                  type: 'ticket-create',
                  label: 'New Ticket',
                })
              }
              className="px-4 py-2.5 bg-[#F26522] hover:bg-[#d95314] text-white rounded-xl text-xs font-bold shadow-md shadow-orange-600/30 flex items-center gap-2 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Raise Support Ticket</span>
            </button>
          </div>
        </div>

        {/* HR Onboarding Card (Enterers: Anuki, Chenuki, Shavinda | Certifiers: Ruchini, Kavindu) */}
        {canAccessHrOnboarding && (
          <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border-2 border-emerald-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">
                    {hrOnboardingRole === 'CERTIFIER'
                      ? 'HR Onboarding • Certifier Queue'
                      : 'HR Onboarding • Data Entry'}
                  </span>
                  <span className="text-[11px] text-emerald-800/80 font-medium">
                    Enterers: Anuki, Chenuki, Shavinda • Certifiers: Ruchini, Kavindu • Authorizer: Dilini (HOD HR)
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 mt-1">
                  {hrOnboardingRole === 'CERTIFIER'
                    ? 'Certify New Employee Onboarding Submissions'
                    : 'Report & Submit New Employee Onboarding'}
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {hrOnboardingRole === 'CERTIFIER'
                    ? 'Verify new joiner details entered by HR coordinators and certify them for HOD HR (Dilini) authorization.'
                    : 'Enter new joiner details to send for HR certification (Ruchini / Kavindu), HOD HR authorization (Dilini), and IT Admin asset assignment.'}
                </p>
              </div>
            </div>
            <button
              onClick={() =>
                openTab({
                  id: 'hr-onboarding',
                  type: 'hr-onboarding',
                  label: 'HR Onboarding',
                })
              }
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm flex items-center gap-2 shrink-0 transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              <span>{hrOnboardingRole === 'CERTIFIER' ? 'Review & Certify' : 'Open HR Onboarding'}</span>
            </button>
          </div>
        )}

        {/* Department & Assigned Head of Department (HOD) Card */}
        <div className="bg-white border border-amber-200/90 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                  Head of Department (HOD)
                </span>
                <span className="text-[11px] text-slate-500 font-medium">
                  {empCompany} • {empDept}
                </span>
                {isHodActiveInPortal && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Active on HOD Portal
                  </span>
                )}
              </div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 mt-1">
                {resolvedHodName}
              </h3>
              <div className="flex items-center gap-3 flex-wrap text-[11px] text-slate-500 mt-0.5">
                {resolvedHodEmail && (
                  <span className="font-mono text-blue-700 font-medium">{resolvedHodEmail}</span>
                )}
                {matchedStaff?.immediateSupervisor && matchedStaff.immediateSupervisor !== resolvedHodName && (
                  <span>• Immediate Supervisor: <strong className="text-slate-700">{matchedStaff.immediateSupervisor}</strong></span>
                )}
                {!resolvedHodEmail && (
                  <span>All IT asset requests you submit are routed to your department HOD for approval.</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() =>
                openTab({
                  id: 'asset-request',
                  type: 'asset-request',
                  label: 'Request IT Asset',
                })
              }
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-xs flex items-center gap-1.5 transition-colors"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Request Asset via HOD</span>
            </button>
          </div>
        </div>

        {/* RMM Endpoint Monitoring Agent Download (Employee Self-Service) */}
        {/*<AgentDownloadCard theme="light" />*/}

        {/* Quick Action Tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            onClick={() =>
              openTab({
                id: 'ticket-create',
                type: 'ticket-create',
                label: 'New Ticket',
              })
            }
            className="p-4 rounded-xl bg-white border border-slate-200 hover:border-[#F26522] hover:shadow-md transition-all text-left group"
          >
            <div className="w-9 h-9 rounded-lg bg-orange-50 text-[#F26522] flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
              <Ticket className="w-5 h-5" />
            </div>
            <h3 className="text-xs font-bold text-slate-900 group-hover:text-[#d95314]">
              New Support Ticket
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Raise a ticket in Spiceworks Help Desk
            </p>
          </button>

          <button
            onClick={() =>
              openTab({
                id: 'asset-request',
                type: 'asset-request',
                label: 'Request IT Asset',
              })
            }
            className="p-4 rounded-xl bg-white border border-slate-200 hover:border-amber-400 hover:shadow-md transition-all text-left group"
          >
            <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
              <ClipboardList className="w-5 h-5" />
            </div>
            <h3 className="text-xs font-bold text-slate-900 group-hover:text-amber-600">
              Request IT Asset
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Submit form to HOD for approval
            </p>
          </button>

          <button
            onClick={() =>
              openTab({
                id: 'knowledge-base',
                type: 'knowledge-base',
                label: 'Knowledge Base',
              })
            }
            className="p-4 rounded-xl bg-white border border-slate-200 hover:border-emerald-400 hover:shadow-md transition-all text-left group"
          >
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
              <BookOpen className="w-5 h-5" />
            </div>
            <h3 className="text-xs font-bold text-slate-900 group-hover:text-emerald-600">
              Self-Help Guides
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Browse FAQs & VPN tutorials
            </p>
          </button>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard
            title="My Open Tickets"
            value={myOpenCount}
            subtext="Tickets currently with IT support"
            icon={Clock}
            color="blue"
          />
          <StatCard
            title="Resolved Tickets"
            value={myResolvedCount}
            subtext="Successfully completed issues"
            icon={CheckCircle2}
            color="emerald"
          />
          <div
            onClick={() =>
              openTab({
                id: 'asset-request',
                type: 'asset-request',
                label: 'Request IT Asset',
              })
            }
            className="cursor-pointer transition-transform hover:scale-[1.01]"
          >
            <StatCard
              title="My IT Asset Requests"
              value={employeeAssetRequests.length}
              subtext={
                employeeAssetRequests.some((r) => r.recommendation === 'Approved')
                  ? `${employeeAssetRequests.filter((r) => r.recommendation === 'Approved').length} Approved by HOD`
                  : employeeAssetRequests.length > 0
                    ? `${employeeAssetRequests.filter((r) => !r.recommendation).length} Pending HOD Review`
                    : 'Submit official form to HOD'
              }
              icon={ClipboardList}
              color="amber"
            />
          </div>
        </div>

        {/* Recent Tickets Table (Spiceworks Style) */}
        <Card>
          <CardHeader className="flex justify-between items-center">
            <CardTitle className="text-xs font-bold flex items-center gap-2 uppercase tracking-wider text-slate-700">
              <Ticket className="w-4 h-4 text-[#F26522]" />
              My Helpdesk Tickets
            </CardTitle>
            <div className="flex items-center gap-3">
              <button
                onClick={() =>
                  openTab({
                    id: 'ticket-create',
                    type: 'ticket-create',
                    label: 'New Ticket',
                  })
                }
                className="text-xs font-semibold text-[#d95314] hover:underline flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Ticket</span>
              </button>
              <button
                onClick={() =>
                  openTab({
                    id: 'overview-all_open',
                    type: 'overview',
                    label: 'My Tickets',
                    entityId: 'all_open',
                  })
                }
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1"
              >
                <span>Open Split-View Queue</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            {recentTickets.length > 0 ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Ticket #</th>
                    <th className="py-2.5 px-4">Summary</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Assignee</th>
                    <th className="py-2.5 px-4">Priority</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {recentTickets.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => handleOpenTicket(t)}
                      className="hover:bg-orange-50/40 cursor-pointer transition-colors group"
                    >
                      <td className="py-3 px-4 font-mono font-bold text-[#d95314] whitespace-nowrap">
                        {t.ticketNumber}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800 max-w-[260px] truncate group-hover:text-[#d95314]">
                        {t.title}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {t.categoryName || 'General'}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {t.assignedToName || <span className="text-amber-700 italic text-[11px]">Unassigned</span>}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <PriorityBadge priority={t.priority} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={t.status} />
                      </td>
                      <td className="py-3 px-4 text-right text-slate-400 font-mono whitespace-nowrap">
                        {formatTimeAgo(t.updatedAt || t.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="p-8 text-center text-slate-400">
                <Ticket className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                <p className="text-xs font-medium">You have no active support requests.</p>
                <button
                  onClick={() =>
                    openTab({
                      id: 'ticket-create',
                      type: 'ticket-create',
                      label: 'New Ticket',
                    })
                  }
                  className="mt-3 px-3.5 py-1.5 bg-[#F26522] hover:bg-[#d95314] text-white rounded-lg text-xs font-semibold"
                >
                  Raise a Ticket
                </button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // ==========================================
  // IT MANAGER & SYSADMIN OPERATIONAL VIEW
  // ==========================================
  return (
    <div className="p-3 sm:p-6 space-y-5 sm:space-y-6 max-w-7xl mx-auto font-['Inter',sans-serif]">
      {/* 1. Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span
              className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${isSysAdmin
                ? 'bg-purple-950/80 border-purple-600 text-purple-300'
                : 'bg-blue-950/80 border-blue-600 text-blue-300'
                }`}
            >
              {isSysAdmin ? 'SYSADMIN MASTER CONSOLE' : 'IT OPERATIONS COMMAND'}
            </span>
            <span className="text-xs text-slate-400">•</span>
            <span className="text-xs font-medium text-emerald-600 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Live Firestore DB (sci-ticketing)
            </span>
          </div>

          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            {isSysAdmin
              ? 'Enterprise Architecture & Operations Command'
              : 'IT Operations & Service Command'}
          </h1>
          <p className="text-xs text-slate-500">
            Real-time operational telemetry, assigned queues, and active ticket stream.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(isItManager || isSysAdmin) && (
            <button
              onClick={() =>
                openTab({
                  id: 'admin',
                  type: 'admin',
                  label: 'Department Heads (HODs)',
                })
              }
              className="px-3.5 py-2 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md shadow-amber-600/20 transition-all cursor-pointer"
            >
              <Award className="w-4 h-4 text-amber-200" />
              <span>Department Heads (HODs)</span>
            </button>
          )}

          {isSysAdmin && (
            <button
              onClick={() =>
                openTab({
                  id: 'admin',
                  type: 'admin',
                  label: 'SysAdmin Settings',
                })
              }
              className="px-3 py-1.5 bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-purple-600" />
              <span>Tenant Config & Staff</span>
            </button>
          )}

          {!isItManager && (
            <button
              onClick={() =>
                openTab({
                  id: 'ticket-create',
                  type: 'ticket-create',
                  label: 'New Ticket',
                })
              }
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Ticket</span>
            </button>
          )}
        </div>
      </div>

      {/* HOD Provisioning & Governance Spotlight Banner for IT Manager & SysAdmin */}
      {(isItManager || isSysAdmin) && (
        <div className="bg-gradient-to-r from-amber-950 via-slate-900 to-slate-950 rounded-2xl p-5 text-white shadow-md border border-amber-800/40 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-900/80 text-amber-300 text-[10px] font-bold border border-amber-700/60 uppercase tracking-wider">
              <Award className="w-3 h-3 text-amber-400" />
              <span>Port 5175 • Head of Department (HOD) Governance</span>
            </div>
            <h2 className="text-sm font-bold text-white">
              Provision HOD Accounts &amp; Company Email Credentials
            </h2>
            <p className="text-xs text-slate-300 max-w-2xl">
              HOD accounts are created strictly by the IT Manager. Select company and department to generate portal credentials and dispatch login details to company email.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() =>
                openTab({
                  id: 'admin',
                  type: 'admin',
                  label: 'Department Heads (HODs)',
                })
              }
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-xl shadow-md shadow-amber-600/30 flex items-center gap-1.5 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Register &amp; Dispatch HOD</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. Key Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Open Volume"
          value={stats.openTickets + stats.inProgress}
          subtext={`${stats.totalTickets} total lifetime tickets`}
          icon={Ticket}
          color="blue"
        />
        <StatCard
          title="Resolved Volume"
          value={stats.resolved}
          subtext="Lifetime successfully resolved"
          icon={CheckCircle2}
          color="emerald"
        />
        <StatCard
          title="Active In-Progress"
          value={stats.inProgress}
          subtext="Undergoing technician resolution"
          icon={Activity}
          color="purple"
        />
        <StatCard
          title="Critical Priority (P1)"
          value={stats.criticalIncidents}
          subtext={`${stats.overdue} currently pending triage`}
          icon={AlertOctagon}
          color={stats.criticalIncidents > 0 ? 'rose' : 'purple'}
        />
      </div>

      {/* 3. Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Ticket Volume Line Chart */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-xs font-bold flex items-center gap-2 uppercase tracking-wider text-slate-600">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              Ticket Volume Trajectory (Last 14 Days)
            </CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trends.length > 0 ? trends : [{ date: 'Today', count: 4 }]}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1e293b',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '11px',
                    border: 'none',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="count"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#2563eb' }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Status Distribution Donut */}
        <Card>
          <CardHeader>
            <CardTitle className="text-xs font-bold flex items-center gap-2 uppercase tracking-wider text-slate-600">
              <Layers className="w-4 h-4 text-purple-600" />
              Status Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="h-64 flex flex-col items-center justify-center">
            <ResponsiveContainer width="100%" height={150}>
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={68}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 mt-2 text-[11px] text-slate-600">
              {pieData.map((d) => (
                <div key={d.name} className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                  <span className="truncate">
                    {d.name} ({d.value})
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 4. Bottom Row: Technician Workload & Zammad Active Incident Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Technician Capacity */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-xs font-bold flex items-center gap-2 uppercase tracking-wider text-slate-600">
              <Users className="w-4 h-4 text-emerald-600" />
              Staff Capacity & Load
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-slate-100">
              {technicians.length > 0 ? (
                technicians.map((tech) => (
                  <div
                    key={tech.id}
                    className="p-3 flex items-center justify-between hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center flex-shrink-0">
                        {tech.name?.[0] || 'T'}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 truncate">{tech.name}</p>
                        <p className="text-[10px] text-slate-500 truncate">{tech.email}</p>
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <span className="text-xs font-bold text-blue-600">
                        {tech.assignedCount} active
                      </span>
                      <p className="text-[10px] text-emerald-600 font-semibold">
                        {tech.resolutionRate}% SLA
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <p className="p-4 text-xs text-slate-400">Loading technician workloads...</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Live Active Stream Table */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-wrap justify-between items-center gap-2">
            <CardTitle className="text-xs font-bold flex items-center gap-2 uppercase tracking-wider text-slate-600">
              <Ticket className="w-4 h-4 text-blue-600" />
              Live Operational Queue Stream
            </CardTitle>
            <button
              onClick={() =>
                openTab({
                  id: 'overview-all_open',
                  type: 'overview',
                  label: 'All Open Tickets',
                  entityId: 'all_open',
                })
              }
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
            >
              <span>View All Queues</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-2 px-4">Ticket</th>
                  <th className="py-2 px-4">Title</th>
                  <th className="py-2 px-4">Priority</th>
                  <th className="py-2 px-4">Status</th>
                  <th className="py-2 px-4">Assignee</th>
                  <th className="py-2 px-4 text-right">Age</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {recentTickets.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => handleOpenTicket(t)}
                    className="hover:bg-blue-50/50 cursor-pointer transition-colors group"
                  >
                    <td className="py-2.5 px-4 font-bold text-blue-600 whitespace-nowrap">
                      {t.ticketNumber}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-800 max-w-[220px] truncate group-hover:text-blue-600">
                      {t.title}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <PriorityBadge priority={t.priority} />
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {t.assignedToName || <span className="text-slate-400 italic">Unassigned</span>}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-400 whitespace-nowrap">
                      {formatTimeAgo(t.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
