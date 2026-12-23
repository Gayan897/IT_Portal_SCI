import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, Monitor, PhoneOff, X } from 'lucide-react';
import { ZammadSidebar } from './zammad-sidebar';
import { ZammadSecondaryPanel } from './zammad-secondary-panel';
import { ZammadTabBar } from './zammad-tab-bar';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { useAuthStore } from '../../stores/auth.store';
import { useNotificationsStore, AppNotification } from '../../stores/notifications.store';
import { getSocket } from '../../lib/socket';
import {
  captureAndUploadScreenSnapshot,
  getLastRmmDeviceId,
  reportRmmRuntimeError,
  sendRmmSessionCheckin,
  sendRmmSessionOffline,
} from '../../lib/rmm-session';
import { AnyDeskRdcModal, formatDeskId } from '../rmm/anydesk-rdc-modal';

// Page Views
import { DashboardPage } from '../../pages/dashboard/index';
import { TicketsListPage } from '../../pages/tickets/index';
import { TicketDetailPage } from '../../pages/tickets/detail';
import { CreateTicketPage } from '../../pages/tickets/create';
import { IncidentsPage } from '../../pages/incidents/index';
import { ProblemsPage } from '../../pages/problems/index';
import { ChangesPage } from '../../pages/changes/index';
import { ServiceRequestsPage } from '../../pages/service-requests/index';
import { AssetsPage } from '../../pages/assets/index';
import { KnowledgeBasePage } from '../../pages/knowledge-base/index';
import { ReportsPage } from '../../pages/reports/index';
import { AdminPage } from '../../pages/admin/index';
import { SettingsPage } from '../../pages/admin/settings-page';
import { StaffDirectoryPage } from '../../pages/admin/staff-directory-page';
import { TasksPage } from '../../pages/tasks/index';
import { EmployeeAssetRequestForm } from '../assets/employee-asset-request-form';
import { HodAssetRequestsPage } from '../../pages/hod/hod-asset-requests-page';
import { HodDepartmentAssetsPage } from '../../pages/hod/hod-department-assets-page';
import { MyAssetsPage } from '../../pages/employee/my-assets-page';
import { AdminAssetsInventoryPage } from '../../pages/admin/admin-assets-inventory-page';
import { HrOnboardingPage } from '../../pages/hr/hr-onboarding-page';
import { UserProfilePage } from '../../pages/profile/index';
import { RmmPage } from '../../pages/rmm/index';

export function AppLayout() {
  const { tabs, activeTabId, openTab, setActiveTab } = useWorkspaceStore();
  const { user } = useAuthStore();
  const { toast, pushRealtimeNotification, fetchNotifications, markAsRead, dismissToast } =
    useNotificationsStore();
  const isEmployee = user?.role === 'EMPLOYEE';
  const isHod = user?.role === 'HOD';
  const location = useLocation();
  const navigate = useNavigate();

  // Incoming AnyDesk-style Remote Control Session (for Employees / HODs / Targets)
  const [incomingRdc, setIncomingRdc] = useState<{
    sessionId: string;
    title: string;
    message: string;
    notifId: string;
  } | null>(null);
  const [activeHostRdc, setActiveHostRdc] = useState<{
    sessionId: string;
    remoteLabel: string;
  } | null>(null);

  // Global real-time WebSocket notification listener + 15s background sync fallback
  useEffect(() => {
    if (!user?.id) return;
    fetchNotifications();
    const s = getSocket();
    const onNotif = (notif: AppNotification) => {
      pushRealtimeNotification(notif);
      if (notif?.type === 'RMM_REMOTE_SESSION_REQUEST' && notif?.referenceType === 'LIVE_RDC' && notif?.referenceId) {
        setIncomingRdc({
          sessionId: notif.referenceId,
          title: notif.title,
          message: notif.message,
          notifId: notif.id,
        });
      }
    };
    const onRefresh = () => {
      fetchNotifications();
    };
    const pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchNotifications();
      }
    }, 15_000);
    s.on('notification', onNotif);
    window.addEventListener('sci:notifications-updated', onRefresh);
    return () => {
      clearInterval(pollTimer);
      s.off('notification', onNotif);
      window.removeEventListener('sci:notifications-updated', onRefresh);
    };
  }, [user?.id, fetchNotifications, pushRealtimeNotification]);

  // Automatic zero-script RMM heartbeat on login, online/offline network detection, & tab close
  useEffect(() => {
    if (!user?.id) return;
    void sendRmmSessionCheckin();

    const heartbeatTimer = setInterval(() => {
      if (navigator.onLine) {
        void sendRmmSessionCheckin();
      }
    }, 45_000);

    const onOnline = () => {
      void sendRmmSessionCheckin();
    };
    const onOffline = () => {
      void sendRmmSessionOffline('Device lost network connectivity', true);
    };
    const onPageHide = () => {
      void sendRmmSessionOffline('Portal window closed / disconnected', false);
    };
    const onWindowError = (event: ErrorEvent) => {
      const msg = event?.message || 'Unhandled browser runtime error';
      if (msg && !msg.includes('ResizeObserver')) {
        void reportRmmRuntimeError('Client Application Error', msg, 'SOFTWARE_ERROR');
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('error', onWindowError);

    return () => {
      clearInterval(heartbeatTimer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('error', onWindowError);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => dismissToast(), 8000);
    return () => clearTimeout(timer);
  }, [toast, dismissToast]);

  const handleOpenToast = async (n: AppNotification) => {
    await markAsRead(n.id);
    dismissToast();
    if (n.type === 'HR_ONBOARDING_AUTHORIZED' || n.referenceType === 'staff-directory') {
      openTab({ id: 'staff-directory', type: 'staff-directory', label: 'Staff & Asset Directory' });
    } else if (
      n.type === 'HR_ONBOARDING_SUBMISSION' ||
      n.type === 'HR_ONBOARDING_CERTIFIED' ||
      n.type === 'HR_ONBOARDING_ADMITTED' ||
      n.type === 'HR_ONBOARDING_REJECTED' ||
      n.referenceType === 'hr-onboarding'
    ) {
      openTab({ id: 'hr-onboarding', type: 'hr-onboarding', label: 'HR Onboarding' });
    } else if (n.type === 'RMM_REMOTE_SESSION_REQUEST') {
      if (n.referenceType === 'LIVE_RDC' && n.referenceId) {
        setIncomingRdc({
          sessionId: n.referenceId,
          title: n.title,
          message: n.message,
          notifId: n.id,
        });
      } else if (n.referenceType === 'SCREEN_SHARE') {
        void captureAndUploadScreenSnapshot(
          n.referenceId || undefined,
          'Shared in response to IT Support troubleshooting request',
        );
      } else if (isEmployee || isHod) {
        openTab({
          id: 'dashboard',
          type: 'dashboard',
          label: isHod ? 'Department Command' : 'Self-Service Desk',
        });
      }
    } else if (
      n.type === 'RMM_ALERT' ||
      n.type === 'RMM_CLEANUP_APPROVAL' ||
      n.referenceType === 'rmm'
    ) {
      openTab({ id: 'rmm-monitor', type: 'rmm', label: 'RMM & Network Monitor' });
    } else if (n.referenceType === 'ticket' && n.referenceId) {
      openTab({
        id: `ticket-${n.referenceId}`,
        type: 'ticket-detail',
        label: '#Ticket',
        entityId: n.referenceId,
      });
    } else if (n.referenceType === 'task') {
      openTab({ id: 'daily-tasks', type: 'tasks', label: 'Daily Tasks' });
    } else if (n.referenceType === 'asset-request') {
      if (isHod) {
        openTab({ id: 'hod-asset-requests', type: 'hod-asset-requests', label: 'Dept Asset Requests' });
      } else if (isEmployee) {
        openTab({ id: 'my-assets', type: 'my-assets', label: 'My IT Assets' });
      } else {
        openTab({ id: 'asset-purchase-records', type: 'asset-purchase-records', label: 'Asset Purchase Record' });
      }
    }
  };

  // 1. Initial boot: open Dashboard tab if no tabs are open
  useEffect(() => {
    if (tabs.length === 0) {
      const pathname = location.pathname;

      if (pathname === '/tickets/create') {
        openTab({ id: 'ticket-create', type: 'ticket-create', label: isEmployee ? 'New Request' : 'New Ticket' });
      } else if (pathname.startsWith('/tickets/') && pathname !== '/tickets') {
        const ticketId = pathname.replace('/tickets/', '');
        openTab({
          id: `ticket-${ticketId}`,
          type: 'ticket-detail',
          label: `#Ticket`,
          entityId: ticketId,
        });
      } else if (pathname === '/tickets') {
        openTab({ id: 'overview-all', type: 'overview', label: isEmployee ? 'My Requests' : 'All Tickets' });
      } else if (pathname === '/incidents') {
        openTab({ id: 'incidents', type: 'incident-detail', label: 'Incidents' });
      } else if (pathname === '/knowledge-base') {
        openTab({ id: 'knowledge-base', type: 'knowledge-base', label: 'Knowledge Base' });
      } else if (pathname === '/assets') {
        if (isEmployee) {
          openTab({ id: 'my-assets', type: 'my-assets', label: 'My IT Assets' });
        } else {
          openTab({ id: 'it-assets', type: 'it-assets', label: 'IT Assets Inventory' });
        }
      } else if (pathname === '/my-assets') {
        openTab({ id: 'my-assets', type: 'my-assets', label: 'My IT Assets' });
      } else if (pathname === '/asset-purchase-records') {
        openTab({ id: 'asset-purchase-records', type: 'asset-purchase-records', label: 'Asset Purchase Record' });
      } else if (pathname === '/asset-request') {
        openTab({ id: 'asset-request', type: 'asset-request', label: 'Request IT Asset' });
      } else if (pathname === '/reports') {
        openTab({ id: 'reports', type: 'reports', label: 'Reports' });
      } else if (pathname === '/admin') {
        openTab({ id: 'admin', type: 'admin', label: 'Settings' });
      } else if (pathname === '/tasks') {
        openTab({ id: 'daily-tasks', type: 'tasks', label: 'Daily Tasks' });
      } else if (pathname === '/rmm') {
        openTab({ id: 'rmm-monitor', type: 'rmm', label: 'RMM & Network Monitor' });
      } else if (pathname === '/hr-onboarding') {
        openTab({ id: 'hr-onboarding', type: 'hr-onboarding', label: 'HR Onboarding' });
      } else if (pathname === '/profile') {
        openTab({ id: 'profile', type: 'profile', label: 'My Profile' });
      } else {
        openTab({
          id: 'dashboard',
          type: 'dashboard',
          label: isEmployee ? 'Self-Service Desk' : isHod ? 'Department Command' : 'Dashboard',
        });
      }
    }
  }, []);

  const activeTab = tabs.find((t) => t.id === activeTabId);

  // Sync URL when active tab changes
  useEffect(() => {
    if (!activeTab) return;

    let targetPath = '/';
    if (activeTab.type === 'dashboard') targetPath = '/';
    else if (activeTab.type === 'ticket-create') targetPath = '/tickets/create';
    else if (activeTab.type === 'ticket-detail' && activeTab.entityId)
      targetPath = `/tickets/${activeTab.entityId}`;
    else if (activeTab.type === 'overview') targetPath = '/tickets';
    else if (activeTab.type === 'incident-detail') targetPath = '/incidents';
    else if (activeTab.type === 'knowledge-base') targetPath = '/knowledge-base';
    else if (activeTab.type === 'asset-detail') targetPath = '/assets';
    else if (activeTab.type === 'it-assets') targetPath = '/assets';
    else if (activeTab.type === 'my-assets') targetPath = '/my-assets';
    else if (activeTab.type === 'asset-purchase-records') targetPath = '/asset-purchase-records';
    else if (activeTab.type === 'asset-request') targetPath = '/asset-request';
    else if (activeTab.type === 'reports') targetPath = '/reports';
    else if (activeTab.type === 'admin') targetPath = '/admin';
    else if (activeTab.type === 'tasks') targetPath = '/tasks';
    else if (activeTab.type === 'rmm') targetPath = '/rmm';
    else if (activeTab.type === 'hr-onboarding') targetPath = '/hr-onboarding';
    else if (activeTab.type === 'profile') targetPath = '/profile';
    else if (activeTab.id === 'problems') targetPath = '/problems';
    else if (activeTab.id === 'changes') targetPath = '/changes';
    else if (activeTab.id === 'service-requests') targetPath = '/service-requests';

    if (location.pathname !== targetPath) {
      window.history.replaceState(null, '', targetPath);
    }
  }, [activeTabId, activeTab]);

  const renderActiveTabContent = () => {
    if (!activeTab) {
      return (
        <div className="h-full flex flex-col items-center justify-center bg-slate-50 text-slate-400 p-8 text-center select-none">
          <div className="w-14 h-14 rounded-2xl bg-slate-200/70 flex items-center justify-center text-slate-500 mb-3 text-xl font-bold">
            Z
          </div>
          <h2 className="text-sm font-bold text-slate-700">No Open Tasks or Tickets</h2>
          <p className="text-xs text-slate-400 max-w-sm mt-1">
            Choose a ticket queue from the Overviews sidebar or click the + button to open a new ticket tab.
          </p>
          <button
            onClick={() =>
              openTab({
                id: 'dashboard',
                type: 'dashboard',
                label: 'Dashboard',
              })
            }
            className="mt-4 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm transition-colors"
          >
            Open Dashboard
          </button>
        </div>
      );
    }

    switch (activeTab.type) {
      case 'dashboard':
        return <DashboardPage />;
      case 'overview':
        return (
          <div className="h-full w-full overflow-hidden">
            <TicketsListPage filterPreset={activeTab.entityId} />
          </div>
        );
      case 'ticket-detail':
        return (
          <div className="h-full w-full overflow-hidden">
            <TicketDetailPage ticketId={activeTab.entityId} />
          </div>
        );
      case 'ticket-create':
        return (
          <div className="h-full w-full overflow-hidden">
            <CreateTicketPage />
          </div>
        );
      case 'incident-detail':
        return (
          <div className="p-3 sm:p-6 max-w-7xl mx-auto">
            <IncidentsPage />
          </div>
        );
      case 'asset-detail':
      case 'asset-purchase-records':
        return (
          <div className="p-3 sm:p-6 w-full max-w-[1920px] mx-auto">
            <AssetsPage initialTab="requests" />
          </div>
        );
      case 'asset-request':
        return (
          <div className="p-3 sm:p-6 max-w-5xl mx-auto">
            <EmployeeAssetRequestForm
              initialRequest={activeTab.requestData}
              onSuccess={() => {
                openTab({
                  id: 'dashboard',
                  type: 'dashboard',
                  label: 'Self-Service Desk',
                });
              }}
            />
          </div>
        );
      case 'knowledge-base':
        return <KnowledgeBasePage articleId={activeTab.entityId} />;
      case 'reports':
        return (
          <div className="p-3 sm:p-6 max-w-7xl mx-auto">
            <ReportsPage />
          </div>
        );
      case 'admin':
        return (
          <div className="p-3 sm:p-6 w-full max-w-[1920px] mx-auto">
            <AdminPage initialTab={activeTab.entityId as any} />
          </div>
        );
      case 'settings':
        return (
          <div className="p-3 sm:p-6 w-full max-w-[1920px] mx-auto">
            <SettingsPage initialTab={activeTab.entityId} />
          </div>
        );
      case 'staff-directory':
        return (
          <div className="p-3 sm:p-6 max-w-7xl mx-auto">
            <StaffDirectoryPage />
          </div>
        );
      case 'tasks':
        return (
          <div className="p-3 sm:p-6 max-w-7xl mx-auto">
            <TasksPage />
          </div>
        );
      case 'hod-asset-requests':
        return (
          <div className="p-3 sm:p-6 max-w-7xl mx-auto">
            <HodAssetRequestsPage />
          </div>
        );
      case 'hod-assets':
        return (
          <div className="p-3 sm:p-6 w-full max-w-[1920px] mx-auto">
            <HodDepartmentAssetsPage />
          </div>
        );
      case 'my-assets':
        return (
          <div className="p-3 sm:p-6 w-full max-w-[1920px] mx-auto">
            <MyAssetsPage />
          </div>
        );
      case 'it-assets':
        return (
          <div className="p-3 sm:p-6 w-full max-w-[1920px] mx-auto">
            <AdminAssetsInventoryPage />
          </div>
        );
      case 'hr-onboarding':
        return <HrOnboardingPage />;
      case 'profile':
        return <UserProfilePage />;
      case 'rmm':
        return (
          <div className="p-3 sm:p-6 w-full max-w-[1920px] mx-auto">
            <RmmPage />
          </div>
        );
      default:
        if (activeTab.id === 'problems') {
          return (
            <div className="p-3 sm:p-6 max-w-7xl mx-auto">
              <ProblemsPage />
            </div>
          );
        }
        if (activeTab.id === 'changes') {
          return (
            <div className="p-3 sm:p-6 max-w-7xl mx-auto">
              <ChangesPage />
            </div>
          );
        }
        if (activeTab.id === 'service-requests') {
          return (
            <div className="p-3 sm:p-6 max-w-7xl mx-auto">
              <ServiceRequestsPage />
            </div>
          );
        }
        return <DashboardPage />;
    }
  };

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-slate-900 font-['Inter',sans-serif] print:h-auto print:w-auto print:overflow-visible print:bg-white print:block">
      {/* 1. Global slim icon sidebar (desktop) + mobile navigation drawer */}
      <div className="print:hidden">
        <ZammadSidebar />
      </div>

      {/* 2. Secondary slide-out drawer (Overviews / Queues / Notifications) */}
      <div className="print:hidden">
        <ZammadSecondaryPanel />
      </div>

      {/* 3. Main Workspace Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-white print:overflow-visible print:h-auto print:w-full print:block">
        {/* Multitasking Top Tab Bar with Global Instant Search */}
        <div className="print:hidden">
          <ZammadTabBar />
        </div>

        {/* Dynamic Active Workspace Tab Content */}
        <main
          className={`flex-1 bg-slate-50/60 relative print:overflow-visible print:h-auto print:bg-white print:p-0 print:m-0 print:block ${
            activeTab?.type === 'overview' ||
            activeTab?.type === 'ticket-detail' ||
            activeTab?.type === 'ticket-create'
              ? 'overflow-hidden'
              : 'overflow-y-auto'
          }`}
        >
          {renderActiveTabContent()}
        </main>
      </div>

      {/* Incoming AnyDesk-Style Remote Support Accept / Decline Dialog */}
      {incomingRdc && !activeHostRdc && (
        <div className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm print:hidden">
          <div className="bg-slate-900 border border-rose-500/50 rounded-2xl max-w-md w-full p-5 text-white shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-rose-600 flex items-center justify-center shrink-0">
                <Monitor className="w-5 h-5 text-white animate-pulse" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                  Incoming Remote Control Request
                </p>
                <h4 className="text-sm font-bold text-white leading-snug mt-0.5">
                  {incomingRdc.title}
                </h4>
                <p className="text-xs text-slate-300 mt-1">{incomingRdc.message}</p>
                <p className="text-[11px] font-mono text-orange-300 mt-2">
                  Desk ID: {formatDeskId(incomingRdc.sessionId)}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  getSocket().emit('rdc:decline', {
                    sessionId: incomingRdc.sessionId,
                    reason: `${user?.displayName || 'User'} declined the remote request.`,
                  });
                  void markAsRead(incomingRdc.notifId);
                  setIncomingRdc(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5"
              >
                <PhoneOff className="w-3.5 h-3.5" /> Decline
              </button>
              <button
                type="button"
                onClick={() => {
                  const sid = incomingRdc.sessionId;
                  const lbl = incomingRdc.title;
                  void markAsRead(incomingRdc.notifId);
                  setIncomingRdc(null);
                  setActiveHostRdc({ sessionId: sid, remoteLabel: lbl });
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5 shadow-sm"
              >
                <Monitor className="w-3.5 h-3.5" /> Accept &amp; Share Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Live AnyDesk Host Floating Bar */}
      {activeHostRdc && (
        <AnyDeskRdcModal
          sessionId={activeHostRdc.sessionId}
          role="host"
          localName={user?.displayName || user?.email || 'Employee'}
          remoteLabel={activeHostRdc.remoteLabel}
          deviceId={getLastRmmDeviceId() || undefined}
          onClose={() => setActiveHostRdc(null)}
        />
      )}

      {/* Real-time WebSocket Toast Notification */}
      {toast && (
        <div className="fixed bottom-3 left-3 right-3 sm:left-auto sm:bottom-4 sm:right-4 z-[90] sm:w-96 bg-slate-900 text-white border border-slate-700 rounded-2xl shadow-2xl p-3.5 print:hidden animate-fadeIn">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-blue-600/20 border border-blue-500/40 text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
              <Bell className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-bold text-white leading-snug">{toast.title}</p>
                <button
                  type="button"
                  onClick={dismissToast}
                  className="text-slate-400 hover:text-white p-0.5 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-[11px] text-slate-300 mt-1 line-clamp-2">{toast.message}</p>
              <div className="flex items-center justify-end gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => handleOpenToast(toast)}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold transition-colors"
                >
                  Open
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AppLayout;
