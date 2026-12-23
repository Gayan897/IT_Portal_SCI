import React, { useEffect, useState } from 'react';
import {
  X,
  RefreshCw,
  Inbox,
  UserCheck,
  AlertOctagon,
  Clock,
  CheckCircle2,
  ShoppingBag,
  Check,
  Users,
  FileText,
  Laptop,
  Boxes,
  UserPlus,
  Bell,
  Trash2,
  Activity,
} from 'lucide-react';
import { cn, formatTimeAgo } from '../../lib/utils';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { useAuthStore } from '../../stores/auth.store';
import { useNotificationsStore, AppNotification } from '../../stores/notifications.store';
import { api } from '../../lib/api';
import { isHrOnboardingAuthorized } from '../../data/hr-onboarding-config';

interface OverviewCount {
  myAssigned: number;
  unassigned: number;
  allOpen: number;
  pending: number;
  critical: number;
  resolved: number;
}

export function ZammadSecondaryPanel() {
  const { sidebarPanel, setSidebarPanel, openTab } = useWorkspaceStore();
  const { user } = useAuthStore();
  const isEmployee = user?.role === 'EMPLOYEE';
  const isHod = user?.role === 'HOD';
  const isEndUser = isEmployee || isHod;
  const isSysAdmin = user?.role === 'SYSTEM_ADMIN';
  const canAccessHrOnboarding = isHrOnboardingAuthorized(user);
  const {
    notifications,
    unreadCount,
    loading: loadingNotifications,
    error: notificationError,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearReadNotifications,
    deleteAllNotifications,
  } = useNotificationsStore();
  const [counts, setCounts] = useState<OverviewCount>({
    myAssigned: 0,
    unassigned: 0,
    allOpen: 0,
    pending: 0,
    critical: 0,
    resolved: 0,
  });
  const [loading, setLoading] = useState(false);

  const fetchCounts = async () => {
    try {
      setLoading(true);
      const res = await api.get('/tickets/stats');
      if (res.data) {
        setCounts({
          myAssigned: res.data.myAssigned ?? 0,
          unassigned: res.data.unassigned ?? res.data.NEW ?? 0,
          allOpen: res.data.allOpen ?? ((res.data.NEW || 0) + (res.data.ASSIGNED || 0) + (res.data.IN_PROGRESS || 0)),
          pending: res.data.PENDING ?? 0,
          critical: (res.data.overdue || 0) + (res.data.ESCALATED || 0),
          resolved: (res.data.RESOLVED || 0) + (res.data.CLOSED || 0),
        });
      }
    } catch {
      // fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (sidebarPanel === 'overviews') {
      fetchCounts();
      const interval = setInterval(fetchCounts, 15000);
      return () => clearInterval(interval);
    }
    if (sidebarPanel === 'notifications') {
      fetchNotifications();
    }
  }, [sidebarPanel, fetchNotifications]);

  const closeOnMobile = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarPanel(null);
    }
  };

  const handleOpenNotification = async (n: AppNotification) => {
    if (!n.isRead) {
      await markAsRead(n.id);
    }

    if (n.type === 'HR_ONBOARDING_AUTHORIZED' || n.referenceType === 'staff-directory') {
      openTab({
        id: 'staff-directory',
        type: 'staff-directory',
        label: 'Staff & Asset Directory',
      });
    } else if (
      n.type === 'HR_ONBOARDING_SUBMISSION' ||
      n.type === 'HR_ONBOARDING_CERTIFIED' ||
      n.type === 'HR_ONBOARDING_ADMITTED' ||
      n.type === 'HR_ONBOARDING_REJECTED' ||
      n.referenceType === 'hr-onboarding'
    ) {
      openTab({
        id: 'hr-onboarding',
        type: 'hr-onboarding',
        label: 'HR Onboarding',
      });
    } else if (n.type === 'RMM_REMOTE_SESSION_REQUEST') {
      if (n.referenceType === 'SCREEN_SHARE') {
        import('../../lib/rmm-session').then(({ captureAndUploadScreenSnapshot }) => {
          void captureAndUploadScreenSnapshot(
            n.referenceId || undefined,
            'Shared in response to IT Support troubleshooting request',
          );
        });
      } else {
        openTab({
          id: 'dashboard',
          type: 'dashboard',
          label: 'Dashboard',
        });
      }
    } else if (
      n.type === 'RMM_ALERT' ||
      n.type === 'RMM_CLEANUP_APPROVAL' ||
      n.referenceType === 'rmm'
    ) {
      openTab({
        id: 'rmm-monitor',
        type: 'rmm',
        label: 'RMM & Network Monitor',
      });
    } else if (n.referenceType === 'ticket' && n.referenceId) {
      openTab({
        id: `ticket-${n.referenceId}`,
        type: 'ticket-detail',
        label: '#Ticket',
        entityId: n.referenceId,
      });
    } else if (n.referenceType === 'task') {
      openTab({
        id: 'daily-tasks',
        type: 'tasks',
        label: 'Daily Tasks',
      });
    } else if (n.referenceType === 'asset-request') {
      if (isHod) {
        openTab({
          id: 'hod-asset-requests',
          type: 'hod-asset-requests',
          label: 'Dept Asset Requests',
        });
      } else if (isEmployee) {
        openTab({
          id: 'my-assets',
          type: 'my-assets',
          label: 'My IT Assets',
        });
      } else {
        openTab({
          id: 'asset-purchase-records',
          type: 'asset-purchase-records',
          label: 'Asset Purchase Record',
        });
      }
    }
    closeOnMobile();
  };

  if (!sidebarPanel) return null;

  const handleSelectOverview = (filterKey: string, label: string) => {
    openTab({
      id: `overview-${filterKey}`,
      type: 'overview',
      label: label,
      entityId: filterKey,
    });
    closeOnMobile();
  };

  const handleOpenModule = (moduleId: string, label: string, type: any) => {
    openTab({
      id: moduleId,
      type: type,
      label: label,
    });
    closeOnMobile();
  };

  return (
    <>
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px] z-40 md:hidden"
        onClick={() => setSidebarPanel(null)}
      />
      <aside className="fixed inset-y-0 left-0 z-50 w-[85vw] max-w-[300px] h-[100dvh] md:h-full md:static md:w-64 md:z-30 bg-slate-900 border-r border-slate-800 flex flex-col flex-shrink-0 select-none transition-all duration-200 shadow-2xl md:shadow-none">
      {/* Panel Header */}
      <div className="h-12 px-4 border-b border-slate-800 flex items-center justify-between text-slate-200">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {sidebarPanel === 'overviews' && (isEndUser ? 'My Helpdesk' : isSysAdmin ? 'SysAdmin Console' : 'Ticket Queues')}
          {sidebarPanel === 'notifications' && 'Notifications'}
          {sidebarPanel === 'recent' && 'Recent Work'}
        </span>
        <div className="flex items-center gap-1">
          {(sidebarPanel === 'overviews' || sidebarPanel === 'notifications') && (
            <button
              onClick={sidebarPanel === 'overviews' ? fetchCounts : fetchNotifications}
              title={sidebarPanel === 'overviews' ? 'Refresh counts' : 'Refresh notifications'}
              className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800"
            >
              <RefreshCw
                className={cn(
                  'w-3.5 h-3.5',
                  (sidebarPanel === 'overviews' ? loading : loadingNotifications) && 'animate-spin',
                )}
              />
            </button>
          )}
          <button
            onClick={() => setSidebarPanel(null)}
            title="Close panel"
            className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto py-2 text-xs">
        {sidebarPanel === 'overviews' && (
          <div className="space-y-4 px-2">
            {isEndUser ? (
              <>
                <div>
                  <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {isHod ? 'My Executive Helpdesk' : 'My Helpdesk'}
                  </p>
                  <div className="space-y-0.5">
                    <button
                      onClick={() => handleSelectOverview('all_open', 'Open Tickets')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-[#F26522]" />
                        <span>Open Tickets</span>
                      </div>
                      <span className="bg-orange-950 text-orange-300 border border-orange-800/80 px-1.5 py-0.2 rounded-full text-[10px] font-semibold">
                        {counts.allOpen}
                      </span>
                    </button>

                    <button
                      onClick={() => handleSelectOverview('pending', 'Waiting on IT / Pending')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-yellow-400" />
                        <span>Waiting / Pending</span>
                      </div>
                      <span className="bg-slate-800 text-slate-400 px-1.5 py-0.2 rounded-full text-[10px]">
                        {counts.pending}
                      </span>
                    </button>

                    <button
                      onClick={() => handleSelectOverview('resolved', 'Closed / Resolved')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Closed / Resolved</span>
                      </div>
                      <span className="bg-slate-800 text-slate-400 px-1.5 py-0.2 rounded-full text-[10px]">
                        {counts.resolved}
                      </span>
                    </button>
                  </div>
                </div>

                <div>
                  <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {isHod ? 'Department & Self Service' : 'Self Service'}
                  </p>
                  <div className="space-y-0.5">
                    {isHod ? (
                      <>
                        <button
                          onClick={() => handleOpenModule('hod-asset-requests', 'Dept Asset Requests', 'hod-asset-requests')}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                        >
                          <FileText className="w-3.5 h-3.5 text-amber-400" />
                          <span>Dept Asset Requests</span>
                        </button>
                        <button
                          onClick={() => handleOpenModule('hod-assets', 'Dept IT Assets', 'hod-assets')}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                        >
                          <Boxes className="w-3.5 h-3.5 text-purple-400" />
                          <span>Department IT Assets</span>
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => handleOpenModule('my-assets', 'My IT Assets', 'my-assets')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                      >
                        <Laptop className="w-3.5 h-3.5 text-indigo-400" />
                        <span>My Assigned IT Assets</span>
                      </button>
                    )}
                    {canAccessHrOnboarding && (
                      <button
                        onClick={() => handleOpenModule('hr-onboarding', 'HR Onboarding', 'hr-onboarding')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-emerald-300 hover:bg-emerald-950/60 hover:text-white transition-colors"
                      >
                        <UserPlus className="w-3.5 h-3.5 text-emerald-400" />
                        <span>HR Member Onboarding</span>
                      </button>
                    )}
                    <button
                      onClick={() => handleOpenModule('knowledge-base', 'Knowledge Base', 'knowledge-base')}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-400" />
                      <span>Self-Help Guides &amp; FAQs</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Core Queues
                  </p>
                  <div className="space-y-0.5">
                    <button
                      onClick={() => handleSelectOverview('my_assigned', 'My Assigned')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-3.5 h-3.5 text-blue-400" />
                        <span>My Assigned</span>
                      </div>
                      <span className="bg-blue-950 text-blue-300 border border-blue-800/80 px-1.5 py-0.2 rounded-full text-[10px] font-semibold">
                        {counts.myAssigned}
                      </span>
                    </button>

                    <button
                      onClick={() => handleSelectOverview('unassigned', 'Unassigned & Open')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Inbox className="w-3.5 h-3.5 text-amber-400" />
                        <span>Unassigned</span>
                      </div>
                      <span className="bg-amber-950 text-amber-300 border border-amber-800/80 px-1.5 py-0.2 rounded-full text-[10px] font-semibold">
                        {counts.unassigned}
                      </span>
                    </button>

                    <button
                      onClick={() => handleSelectOverview('all_open', 'All Open Tickets')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-emerald-400" />
                        <span>All Open</span>
                      </div>
                      <span className="bg-emerald-950 text-emerald-300 border border-emerald-800/80 px-1.5 py-0.2 rounded-full text-[10px] font-semibold">
                        {counts.allOpen}
                      </span>
                    </button>

                    <button
                      onClick={() => handleSelectOverview('pending', 'Pending Tickets')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-yellow-400" />
                        <span>Pending (Paused)</span>
                      </div>
                      <span className="bg-slate-800 text-slate-400 px-1.5 py-0.2 rounded-full text-[10px]">
                        {counts.pending}
                      </span>
                    </button>

                    <button
                      onClick={() => handleSelectOverview('critical', 'Critical & Escalated')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <AlertOctagon className="w-3.5 h-3.5 text-rose-400" />
                        <span>Escalated P1</span>
                      </div>
                      <span className="bg-rose-950 text-rose-300 border border-rose-800/80 px-1.5 py-0.2 rounded-full text-[10px] font-bold">
                        {counts.critical}
                      </span>
                    </button>

                    <button
                      onClick={() => handleSelectOverview('resolved', 'Resolved / Closed')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-slate-400" />
                        <span>Closed Archive</span>
                      </div>
                      <span className="bg-slate-800 text-slate-400 px-1.5 py-0.2 rounded-full text-[10px]">
                        {counts.resolved}
                      </span>
                    </button>

                    <button
                      onClick={() => handleSelectOverview('by_department', 'Department Tickets')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-orange-300 hover:bg-slate-800 hover:text-white transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Boxes className="w-3.5 h-3.5 text-[#F26522]" />
                        <span>Department-Wise Tickets</span>
                      </div>
                    </button>
                  </div>
                </div>

                {isSysAdmin && (
                  <div>
                    <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-purple-400">
                      SysAdmin Management
                    </p>
                    <div className="space-y-0.5">
                      <button
                        onClick={() => handleOpenModule('it-assets', 'IT Assets Inventory', 'it-assets')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-purple-200 hover:bg-purple-950/50 hover:text-white transition-colors"
                      >
                        <Boxes className="w-3.5 h-3.5 text-blue-400" />
                        <span>IT Hardware & Assets Inventory</span>
                      </button>
                      <button
                        onClick={() =>
                          openTab({
                            id: 'admin',
                            type: 'admin',
                            label: 'Staff & Role Access',
                            entityId: 'users',
                          })
                        }
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-purple-200 hover:bg-purple-950/50 hover:text-white transition-colors"
                      >
                        <Users className="w-3.5 h-3.5 text-purple-400" />
                        <span>Staff & Role Access</span>
                      </button>
                      <button
                        onClick={() =>
                          openTab({
                            id: 'settings',
                            type: 'settings',
                            label: 'Security & Audit Logs',
                            entityId: 'security',
                          })
                        }
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-purple-200 hover:bg-purple-950/50 hover:text-white transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5 text-purple-400" />
                        <span>System Audit Logs</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {sidebarPanel === 'notifications' && (
          <div className="p-3 space-y-3">
            <div className="flex items-center justify-between text-slate-400 pb-2 border-b border-slate-800 gap-2 flex-wrap">
              <span className="text-[11px] font-medium">{unreadCount} Unread</span>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllAsRead}
                    className="text-[11px] text-blue-400 hover:underline flex items-center gap-1"
                  >
                    <Check className="w-3 h-3" /> Read all
                  </button>
                )}
                {notifications.some((n) => n.isRead) && (
                  <button
                    type="button"
                    onClick={clearReadNotifications}
                    className="text-[11px] text-slate-400 hover:text-amber-300 flex items-center gap-1"
                    title="Clear read notifications"
                  >
                    <Trash2 className="w-3 h-3" /> Clear read
                  </button>
                )}
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={deleteAllNotifications}
                    className="text-[11px] text-rose-400 hover:text-rose-300 flex items-center gap-1"
                    title="Delete all notifications"
                  >
                    <Trash2 className="w-3 h-3" /> Delete all
                  </button>
                )}
              </div>
            </div>

            {notificationError && (
              <div className="p-2 rounded-lg bg-rose-950/70 border border-rose-700/60 text-[11px] text-rose-200">
                {notificationError}
              </div>
            )}

            {loadingNotifications && notifications.length === 0 ? (
              <div className="py-8 text-center text-slate-500 text-[11px]">
                Loading notifications...
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-8 text-center text-slate-500 space-y-1.5">
                <Bell className="w-6 h-6 mx-auto text-slate-600" />
                <p className="text-[11px]">You&apos;re all caught up — no notifications.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => handleOpenNotification(n)}
                    className={`group p-2.5 rounded-lg border cursor-pointer space-y-1 transition-colors relative ${
                      n.isRead
                        ? 'bg-slate-800/40 border-slate-800 hover:bg-slate-800/70'
                        : 'bg-slate-800/95 border-blue-600/60 hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-semibold text-[11px] flex items-center gap-1.5 ${
                          n.type === 'HR_ONBOARDING_SUBMISSION'
                            ? 'text-emerald-400'
                            : n.type === 'HR_ONBOARDING_REJECTED'
                            ? 'text-rose-400'
                            : n.type?.startsWith('ASSET')
                            ? 'text-amber-400'
                            : n.type?.startsWith('TASK')
                            ? 'text-purple-400'
                            : 'text-blue-400'
                        }`}
                      >
                        {!n.isRead && <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />}
                        {n.type === 'HR_ONBOARDING_SUBMISSION'
                          ? 'HR Onboarding'
                          : n.type === 'HR_ONBOARDING_ADMITTED'
                          ? 'Admitted'
                          : n.type === 'HR_ONBOARDING_REJECTED'
                          ? 'Returned'
                          : n.type?.startsWith('ASSET')
                          ? 'Asset Request'
                          : n.type?.startsWith('TASK')
                          ? 'Daily Task'
                          : 'Ticket'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-400">
                          {n.createdAt ? formatTimeAgo(n.createdAt) : ''}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteNotification(n.id);
                          }}
                          title="Delete notification"
                          className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-700/60 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <p className="text-slate-100 text-xs font-medium line-clamp-2">{n.title}</p>
                    <p className="text-slate-400 text-[11px] line-clamp-3">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
    </>
  );
}

