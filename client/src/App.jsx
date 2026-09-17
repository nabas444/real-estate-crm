import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { PageLoading } from './components/ui.jsx';

import Login from './pages/Login.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Properties from './pages/Properties.jsx';
import PropertyDetail from './pages/PropertyDetail.jsx';
import PropertyForm from './pages/PropertyForm.jsx';
import Projects from './pages/Projects.jsx';
import ProjectDetail from './pages/ProjectDetail.jsx';
import ProjectForm from './pages/ProjectForm.jsx';
import Leads from './pages/Leads.jsx';
import Clients from './pages/Clients.jsx';
import ClientDetail from './pages/ClientDetail.jsx';
import Deals from './pages/Deals.jsx';
import Tasks from './pages/Tasks.jsx';
import Calendar from './pages/Calendar.jsx';
import Finance from './pages/Finance.jsx';
import Reports from './pages/Reports.jsx';
import Agents from './pages/Agents.jsx';
import AgentDetail from './pages/AgentDetail.jsx';
import Maintenance from './pages/Maintenance.jsx';
import MapView from './pages/MapView.jsx';
import Settings from './pages/Settings.jsx';
import Owners from './pages/Owners.jsx';
import OwnerDetail from './pages/OwnerDetail.jsx';
import Documents from './pages/Documents.jsx';
import Compare from './pages/Compare.jsx';
import Activities from './pages/Activities.jsx';
import Portal from './pages/Portal.jsx';
import ClientPortal from './pages/ClientPortal.jsx';

// Multi-Tenant SaaS Pages
import PlatformDashboard from './pages/admin/PlatformDashboard.jsx';
import Organizations from './pages/admin/Organizations.jsx';
import SubscriptionsPlans from './pages/admin/SubscriptionsPlans.jsx';
import PlatformInvoices from './pages/admin/PlatformInvoices.jsx';
import GlobalAuditLogs from './pages/admin/GlobalAuditLogs.jsx';
import AgencyBilling from './pages/AgencyBilling.jsx';
import TeamRoles from './pages/TeamRoles.jsx';
import AgencySettings from './pages/AgencySettings.jsx';
import AgencyDirectory from './pages/AgencyDirectory.jsx';
import AgencyPublicPage from './pages/AgencyPublicPage.jsx';
import AgencyLandingPageEditor from './pages/AgencyLandingPageEditor.jsx';

function Protected({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoading />;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  return children;
}

function SuperAdminOnly({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoading />;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  if (user.role !== 'super_admin') return <Navigate to="/dashboard" replace />;
  return children;
}

export default function App() {
  const { user, loading } = useAuth();

  return (
    <Routes>
      {/* Public Landing & Marketing Portal — default entry point */}
      <Route path="/" element={<Portal />} />
      <Route path="/portal" element={<Portal />} />
      <Route path="/client-portal" element={<ClientPortal />} />
      <Route path="/portal/verify" element={<ClientPortal />} />
      <Route path="/client-portal/verify" element={<ClientPortal />} />
      <Route path="/agencies" element={<AgencyDirectory />} />
      <Route path="/agency/:slug" element={<AgencyPublicPage />} />

      <Route
        path="/login"
        element={
          loading ? (
            <PageLoading />
          ) : user ? (
            <Navigate to={user.role === 'super_admin' ? '/admin' : '/dashboard'} replace />
          ) : (
            <Login />
          )
        }
      />

      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* Super Admin Platform Routes */}
      <Route path="/admin" element={<SuperAdminOnly><PlatformDashboard /></SuperAdminOnly>} />
      <Route path="/admin/organizations" element={<SuperAdminOnly><Organizations /></SuperAdminOnly>} />
      <Route path="/admin/plans" element={<SuperAdminOnly><SubscriptionsPlans /></SuperAdminOnly>} />
      <Route path="/admin/invoices" element={<SuperAdminOnly><PlatformInvoices /></SuperAdminOnly>} />
      <Route path="/admin/audit-logs" element={<SuperAdminOnly><GlobalAuditLogs /></SuperAdminOnly>} />

      {/* Tenant Agency Self-Service Routes */}
      <Route path="/billing" element={<Protected><AgencyBilling /></Protected>} />
      <Route path="/team-roles" element={<Protected><TeamRoles /></Protected>} />
      <Route path="/agency-settings" element={<Protected><AgencySettings /></Protected>} />
      <Route path="/settings/landing-page" element={<Protected><AgencyLandingPageEditor /></Protected>} />

      {/* Core CRM Dashboard Route */}
      <Route
        path="/dashboard"
        element={
          <Protected>
            {user?.role === 'super_admin' ? <Navigate to="/admin" replace /> : <Dashboard />}
          </Protected>
        }
      />
      <Route path="/properties" element={<Protected><Properties /></Protected>} />
      <Route path="/properties/new" element={<Protected><PropertyForm /></Protected>} />
      <Route path="/properties/:id" element={<Protected><PropertyDetail /></Protected>} />
      <Route path="/properties/:id/edit" element={<Protected><PropertyForm /></Protected>} />
      <Route path="/projects" element={<Protected><Projects /></Protected>} />
      <Route path="/projects/new" element={<Protected><ProjectForm /></Protected>} />
      <Route path="/projects/:id" element={<Protected><ProjectDetail /></Protected>} />
      <Route path="/projects/:id/edit" element={<Protected><ProjectForm /></Protected>} />
      <Route path="/compare" element={<Protected><Compare /></Protected>} />
      <Route path="/leads" element={<Protected><Leads /></Protected>} />
      <Route path="/clients" element={<Protected><Clients /></Protected>} />
      <Route path="/clients/:id" element={<Protected><ClientDetail /></Protected>} />
      <Route path="/owners" element={<Protected><Owners /></Protected>} />
      <Route path="/owners/:id" element={<Protected><OwnerDetail /></Protected>} />
      <Route path="/deals" element={<Protected><Deals /></Protected>} />
      <Route path="/tasks" element={<Protected><Tasks /></Protected>} />
      <Route path="/calendar" element={<Protected><Calendar /></Protected>} />
      <Route path="/finance" element={<Protected><Finance /></Protected>} />
      <Route path="/documents" element={<Protected><Documents /></Protected>} />
      <Route path="/reports" element={<Protected><Reports /></Protected>} />
      <Route path="/activities" element={<Protected><Activities /></Protected>} />
      <Route path="/agents" element={<Protected><Agents /></Protected>} />
      <Route path="/agents/:id" element={<Protected><AgentDetail /></Protected>} />
      <Route path="/maintenance" element={<Protected><Maintenance /></Protected>} />
      <Route path="/map" element={<Protected><MapView /></Protected>} />
      <Route path="/settings" element={<Protected><Settings /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
