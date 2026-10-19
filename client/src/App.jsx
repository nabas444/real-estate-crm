import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { PageLoading } from './components/ui.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

// Core Public Pages (Lazy Loaded)
const Portal = lazy(() => import('./pages/Portal.jsx'));
const ClientPortal = lazy(() => import('./pages/ClientPortal.jsx'));
const AgencyDirectory = lazy(() => import('./pages/AgencyDirectory.jsx'));
const AgencyPublicPage = lazy(() => import('./pages/AgencyPublicPage.jsx'));
const Legal = lazy(() => import('./pages/Legal.jsx'));

// Authentication Pages (Lazy Loaded)
const Login = lazy(() => import('./pages/Login.jsx'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword.jsx'));
const ResetPassword = lazy(() => import('./pages/ResetPassword.jsx'));

// Core CRM Pages (Lazy Loaded)
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Properties = lazy(() => import('./pages/Properties.jsx'));
const PropertyDetail = lazy(() => import('./pages/PropertyDetail.jsx'));
const PropertyForm = lazy(() => import('./pages/PropertyForm.jsx'));
const Projects = lazy(() => import('./pages/Projects.jsx'));
const ProjectDetail = lazy(() => import('./pages/ProjectDetail.jsx'));
const ProjectForm = lazy(() => import('./pages/ProjectForm.jsx'));
const Leads = lazy(() => import('./pages/Leads.jsx'));
const Clients = lazy(() => import('./pages/Clients.jsx'));
const ClientDetail = lazy(() => import('./pages/ClientDetail.jsx'));
const Deals = lazy(() => import('./pages/Deals.jsx'));
const Tasks = lazy(() => import('./pages/Tasks.jsx'));
const Calendar = lazy(() => import('./pages/Calendar.jsx'));
const Finance = lazy(() => import('./pages/Finance.jsx'));
const Reports = lazy(() => import('./pages/Reports.jsx'));
const Agents = lazy(() => import('./pages/Agents.jsx'));
const AgentDetail = lazy(() => import('./pages/AgentDetail.jsx'));
const Maintenance = lazy(() => import('./pages/Maintenance.jsx'));
const MapView = lazy(() => import('./pages/MapView.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const Owners = lazy(() => import('./pages/Owners.jsx'));
const OwnerDetail = lazy(() => import('./pages/OwnerDetail.jsx'));
const Documents = lazy(() => import('./pages/Documents.jsx'));
const Compare = lazy(() => import('./pages/Compare.jsx'));
const Activities = lazy(() => import('./pages/Activities.jsx'));

// Tenant Agency Self-Service Pages (Lazy Loaded)
const AgencyBilling = lazy(() => import('./pages/AgencyBilling.jsx'));
const TeamRoles = lazy(() => import('./pages/TeamRoles.jsx'));
const AgencySettings = lazy(() => import('./pages/AgencySettings.jsx'));
const AgencyLandingPageEditor = lazy(() => import('./pages/AgencyLandingPageEditor.jsx'));

// Super Admin Multi-Tenant SaaS Pages (Heavy, isolated to admin users only)
const PlatformDashboard = lazy(() => import('./pages/admin/PlatformDashboard.jsx'));
const Organizations = lazy(() => import('./pages/admin/Organizations.jsx'));
const SubscriptionsPlans = lazy(() => import('./pages/admin/SubscriptionsPlans.jsx'));
const PlatformInvoices = lazy(() => import('./pages/admin/PlatformInvoices.jsx'));
const GlobalAuditLogs = lazy(() => import('./pages/admin/GlobalAuditLogs.jsx'));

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
    <ErrorBoundary>
      <Suspense fallback={<PageLoading />}>
      <Routes>
        {/* Public Landing & Marketing Portal — default entry point */}
        <Route path="/" element={<Portal />} />
        <Route path="/portal" element={<Portal />} />
        <Route path="/client-portal" element={<ClientPortal />} />
        <Route path="/portal/verify" element={<ClientPortal />} />
        <Route path="/client-portal/verify" element={<ClientPortal />} />
        <Route path="/agencies" element={<AgencyDirectory />} />
        <Route path="/agency/:slug" element={<AgencyPublicPage />} />
        <Route path="/privacy" element={<Legal tab="privacy" />} />
        <Route path="/terms" element={<Legal tab="terms" />} />
        <Route path="/fair-housing" element={<Legal tab="fair-housing" />} />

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

        {/* Compatibility Aliases for legacy/external links */}
        <Route path="/admin/subscriptions" element={<SuperAdminOnly><SubscriptionsPlans /></SuperAdminOnly>} />
        <Route path="/platform/overview" element={<SuperAdminOnly><PlatformDashboard /></SuperAdminOnly>} />
        <Route path="/platform/organizations" element={<SuperAdminOnly><Organizations /></SuperAdminOnly>} />
        <Route path="/platform/plans" element={<SuperAdminOnly><SubscriptionsPlans /></SuperAdminOnly>} />
        <Route path="/agency-settings/billing" element={<Protected><AgencyBilling /></Protected>} />
        <Route path="/overview" element={<Protected>{user?.role === 'super_admin' ? <Navigate to="/admin" replace /> : <Dashboard />}</Protected>} />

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
    </Suspense>
    </ErrorBoundary>
  );
}
