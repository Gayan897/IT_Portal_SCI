import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './stores/auth.store';
import { AppLayout } from './components/layout/app-layout';

// Pages
import { LoginPage } from './pages/auth/login';
import { DashboardPage } from './pages/dashboard/index';
import { TicketsListPage } from './pages/tickets/index';
import { CreateTicketPage } from './pages/tickets/create';
import { TicketDetailPage } from './pages/tickets/detail';
import { IncidentsPage } from './pages/incidents/index';
import { ProblemsPage } from './pages/problems/index';
import { ChangesPage } from './pages/changes/index';
import { ServiceRequestsPage } from './pages/service-requests/index';
import { AssetsPage } from './pages/assets/index';
import { KnowledgeBasePage } from './pages/knowledge-base/index';
import { ReportsPage } from './pages/reports/index';
import { AdminPage } from './pages/admin/index';
import { TasksPage } from './pages/tasks/index';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuthStore();

  if (isLoading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-900 text-white font-medium">
        Loading Enterprise Workspace...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export function App() {
  const { initialize } = useAuthStore();

  useEffect(() => {
    initialize();
  }, [initialize]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="tickets" element={<TicketsListPage />} />
          <Route path="tickets/create" element={<CreateTicketPage />} />
          <Route path="tickets/:id" element={<TicketDetailPage />} />
          <Route path="incidents" element={<IncidentsPage />} />
          <Route path="problems" element={<ProblemsPage />} />
          <Route path="changes" element={<ChangesPage />} />
          <Route path="service-requests" element={<ServiceRequestsPage />} />
          <Route path="assets" element={<AssetsPage />} />
          <Route path="my-assets" element={<AssetsPage />} />
          <Route path="asset-purchase-records" element={<AssetsPage initialTab="requests" />} />
          <Route path="asset-request" element={<AssetsPage />} />
          <Route path="knowledge-base" element={<KnowledgeBasePage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="admin" element={<AdminPage />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="rmm" element={<AssetsPage />} />
          <Route path="hr-onboarding" element={<AssetsPage />} />
          <Route path="profile" element={<AssetsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;

