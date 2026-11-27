import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { PageLoading } from './components/ui.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import RequirePermission from './components/RequirePermission.jsx';
import RequireCarsModule from './components/cars/RequireCarsModule.jsx';
import ReLoginModal from './components/ReLoginModal.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

// Core Public Pages (Lazy Loaded)
const Portal = lazy(() => import('./pages/Portal.jsx'));
const ClientPortal = lazy(() => import('./pages/ClientPortal.jsx'));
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

// Agency Customization & Team Pages (Lazy Loaded)
const TeamRoles = lazy(() => import('./pages/TeamRoles.jsx'));
const AgencySettings = lazy(() => import('./pages/AgencySettings.jsx'));
const AgencyLandingPageEditor = lazy(() => import('./pages/AgencyLandingPageEditor.jsx'));

// Public Cars Marketplace Pages (Lazy Loaded)
const CarsLanding = lazy(() => import('./pages/cars/CarsLanding.jsx'));
const CarsSearch = lazy(() => import('./pages/cars/CarsSearch.jsx'));
const CarsBrand = lazy(() => import('./pages/cars/CarsBrand.jsx'));
const CarDetail = lazy(() => import('./pages/cars/CarDetail.jsx'));
const CarsCompare = lazy(() => import('./pages/cars/CarsCompare.jsx'));
const CarsFinance = lazy(() => import('./pages/cars/CarsFinance.jsx'));
const CarsSell = lazy(() => import('./pages/cars/CarsSell.jsx'));
const CarsAbout = lazy(() => import('./pages/cars/CarsAbout.jsx'));
const CarsServices = lazy(() => import('./pages/cars/CarsServices.jsx'));
const CarsGallery = lazy(() => import('./pages/cars/CarsGallery.jsx'));
const CarsDrivers = lazy(() => import('./pages/cars/CarsDrivers.jsx'));
const CarsFAQ = lazy(() => import('./pages/cars/CarsFAQ.jsx'));
const CarsContact = lazy(() => import('./pages/cars/CarsContact.jsx'));
const CarsBooking = lazy(() => import('./pages/cars/CarsBooking.jsx'));

// Vehicle & Automotive Pages (Lazy Loaded)
const VehicleInventory = lazy(() => import('./pages/vehicles/VehicleInventory.jsx'));
const VehicleForm = lazy(() => import('./pages/vehicles/VehicleForm.jsx'));
const VehicleDetail = lazy(() => import('./pages/vehicles/VehicleDetail.jsx'));
const VehicleCatalog = lazy(() => import('./pages/vehicles/VehicleCatalog.jsx'));
const TestDrives = lazy(() => import('./pages/vehicles/TestDrives.jsx'));
const CarDeals = lazy(() => import('./pages/vehicles/CarDeals.jsx'));
const TradeIns = lazy(() => import('./pages/vehicles/TradeIns.jsx'));
const FinancePartners = lazy(() => import('./pages/vehicles/FinancePartners.jsx'));
const CarReports = lazy(() => import('./pages/vehicles/CarReports.jsx'));
const CarsSettings = lazy(() => import('./pages/vehicles/CarsSettings.jsx'));

function Protected({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoading />;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  return children;
}

export default function App() {
  const { user, loading } = useAuth();

  return (
    <ErrorBoundary>
      <ReLoginModal />
      <Suspense fallback={<PageLoading />}>
        <Routes>
          {/* Public Landing & Marketing Portal — default entry point */}
          <Route path="/" element={<Portal />} />
          <Route path="/portal" element={<Portal />} />
          <Route path="/client-portal" element={<ClientPortal />} />
          <Route path="/portal/verify" element={<ClientPortal />} />
          <Route path="/client-portal/verify" element={<ClientPortal />} />

          {/* Public Cars Marketplace Routes — Gated by RequireCarsModule */}
          <Route element={<RequireCarsModule />}>
            <Route path="/cars" element={<CarsLanding />} />
            <Route path="/cars/search" element={<CarsSearch />} />
            <Route path="/cars/brand/:slug" element={<CarsBrand />} />
            <Route path="/cars/about" element={<CarsAbout />} />
            <Route path="/cars/services" element={<CarsServices />} />
            <Route path="/cars/gallery" element={<CarsGallery />} />
            <Route path="/cars/drivers" element={<CarsDrivers />} />
            <Route path="/cars/faq" element={<CarsFAQ />} />
            <Route path="/cars/contact" element={<CarsContact />} />
            <Route path="/cars/booking" element={<CarsBooking />} />
            <Route path="/cars/booking/:slug" element={<CarsBooking />} />
            <Route path="/cars/finance" element={<CarsFinance />} />
            <Route path="/cars/sell" element={<CarsSell />} />
            <Route path="/cars/compare" element={<CarsCompare />} />
            <Route path="/cars/:slug" element={<CarDetail />} />
          </Route>

          <Route path="/privacy" element={<Legal tab="privacy" />} />
          <Route path="/terms" element={<Legal tab="terms" />} />
          <Route path="/fair-housing" element={<Legal tab="fair-housing" />} />

          <Route
            path="/login"
            element={
              loading ? (
                <PageLoading />
              ) : user ? (
                <Navigate to="/dashboard" replace />
              ) : (
                <Login />
              )
            }
          />

          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          {/* Compatibility Redirections */}
          <Route path="/overview" element={<Protected><Navigate to="/dashboard" replace /></Protected>} />

          {/* Agency Management Routes */}
          <Route path="/team-roles" element={<RequirePermission permission="team:read" resourceName="Team & Roles"><TeamRoles /></RequirePermission>} />
          <Route path="/agency-settings" element={<RequirePermission role={['admin', 'manager']} resourceName="Branding"><AgencySettings /></RequirePermission>} />
          <Route path="/settings/landing-page" element={<RequirePermission role={['admin', 'manager']} resourceName="Website Editor"><AgencyLandingPageEditor /></RequirePermission>} />

          {/* Core CRM Dashboard Route */}
          <Route
            path="/dashboard"
            element={
              <Protected>
                <Dashboard />
              </Protected>
            }
          />
          <Route path="/properties" element={<RequirePermission permission="properties:read" resourceName="Properties"><Properties /></RequirePermission>} />
          <Route path="/properties/new" element={<RequirePermission permission="properties:write" resourceName="Create Property"><PropertyForm /></RequirePermission>} />
          <Route path="/properties/:id" element={<RequirePermission permission="properties:read" resourceName="Property Detail"><PropertyDetail /></RequirePermission>} />
          <Route path="/properties/:id/edit" element={<RequirePermission permission="properties:write" resourceName="Edit Property"><PropertyForm /></RequirePermission>} />
          <Route path="/projects" element={<RequirePermission permission="projects:read" resourceName="Developments"><Projects /></RequirePermission>} />
          <Route path="/projects/new" element={<RequirePermission permission="projects:write" resourceName="Create Development"><ProjectForm /></RequirePermission>} />
          <Route path="/projects/:id" element={<RequirePermission permission="projects:read" resourceName="Development Detail"><ProjectDetail /></RequirePermission>} />
          <Route path="/projects/:id/edit" element={<RequirePermission permission="projects:write" resourceName="Edit Development"><ProjectForm /></RequirePermission>} />
          <Route path="/compare" element={<Protected><Compare /></Protected>} />
          <Route path="/leads" element={<RequirePermission permission="leads:read" resourceName="Leads"><Leads /></RequirePermission>} />
          <Route path="/clients" element={<RequirePermission permission="clients:read" resourceName="Clients"><Clients /></RequirePermission>} />
          <Route path="/clients/:id" element={<RequirePermission permission="clients:read" resourceName="Client Detail"><ClientDetail /></RequirePermission>} />
          <Route path="/owners" element={<RequirePermission permission="clients:read" resourceName="Owners"><Owners /></RequirePermission>} />
          <Route path="/owners/:id" element={<RequirePermission permission="clients:read" resourceName="Owner Detail"><OwnerDetail /></RequirePermission>} />
          <Route path="/deals" element={<RequirePermission permission="deals:read" resourceName="Deals"><Deals /></RequirePermission>} />
          <Route path="/tasks" element={<RequirePermission permission="tasks:read" resourceName="Tasks"><Tasks /></RequirePermission>} />
          <Route path="/calendar" element={<RequirePermission permission="appointments:read" resourceName="Calendar"><Calendar /></RequirePermission>} />
          <Route path="/finance" element={<RequirePermission permission="transactions:read" resourceName="Finance"><Finance /></RequirePermission>} />
          <Route path="/documents" element={<RequirePermission permission="files:read" resourceName="Documents"><Documents /></RequirePermission>} />
          <Route path="/reports" element={<RequirePermission permission="reports:read" resourceName="Reports"><Reports /></RequirePermission>} />
          <Route path="/activities" element={<RequirePermission role={['admin', 'manager']} resourceName="Activity Logs"><Activities /></RequirePermission>} />
          <Route path="/agents" element={<RequirePermission role={['admin', 'manager']} resourceName="Agents"><Agents /></RequirePermission>} />
          <Route path="/agents/:id" element={<RequirePermission role={['admin', 'manager']} resourceName="Agent Detail"><AgentDetail /></RequirePermission>} />
          <Route path="/maintenance" element={<RequirePermission permission="maintenance:read" resourceName="Maintenance"><Maintenance /></RequirePermission>} />
          <Route path="/map" element={<RequirePermission permission="properties:read" resourceName="Property Map"><MapView /></RequirePermission>} />
          <Route path="/settings" element={<Protected><Settings /></Protected>} />

          {/* Vehicles / Automotive Management Routes */}
          <Route path="/vehicles" element={<RequirePermission permission="vehicles:read" resourceName="Vehicles"><VehicleInventory /></RequirePermission>} />
          <Route path="/vehicles/new" element={<RequirePermission permission="vehicles:write" resourceName="Add Vehicle"><VehicleForm /></RequirePermission>} />
          <Route path="/vehicles/:id" element={<RequirePermission permission="vehicles:read" resourceName="Vehicle Detail"><VehicleDetail /></RequirePermission>} />
          <Route path="/vehicles/:id/edit" element={<RequirePermission permission="vehicles:write" resourceName="Edit Vehicle"><VehicleForm /></RequirePermission>} />
          <Route path="/vehicles/catalog" element={<RequirePermission role={['admin', 'manager']} permission="vehicle_catalog:write" resourceName="Vehicle Catalog"><VehicleCatalog /></RequirePermission>} />
          <Route path="/vehicles/test-drives" element={<RequirePermission permission="vehicles:read" resourceName="Test Drives"><TestDrives /></RequirePermission>} />
          <Route path="/vehicles/deals" element={<RequirePermission permission="vehicles:read" resourceName="Car Deals"><CarDeals /></RequirePermission>} />
          <Route path="/vehicles/trade-ins" element={<RequirePermission permission="vehicles:read" resourceName="Trade-Ins"><TradeIns /></RequirePermission>} />
          <Route path="/vehicles/finance-partners" element={<RequirePermission permission="vehicles:read" resourceName="Finance Partners"><FinancePartners /></RequirePermission>} />
          <Route path="/vehicles/reports" element={<RequirePermission permission="vehicle_reports:read" resourceName="Car Reports"><CarReports /></RequirePermission>} />
          <Route path="/vehicles/settings" element={<RequirePermission role={['admin', 'manager']} resourceName="Cars Settings"><CarsSettings /></RequirePermission>} />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
