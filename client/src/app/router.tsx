import React from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.js';
import { AppLayout } from '../components/layout/AppLayout.js';
import { LoginPage } from './pages/LoginPage.js';
import { RegisterPage } from './pages/RegisterPage.js';
import { LandingPage } from './pages/LandingPage.js';
import { ModuleHomePage } from './pages/ModuleHomePage.js';
import { ModelIntelligencePage } from './pages/ModelIntelligencePage.js';

// SIH Launcher Dashboard & Feature Workspaces
import {
  ClimateRiskPage,
  ActionPlannerPage,
  CropInsuranceVerificationPage,
  SmartMandiPage,
  SahayakPage,
  FieldMappingPage,
  BeforeYouSowPage,
  FarmerRegistrationPage
} from '../modules/sih/index.js';

import {
  MasterDashboardPage,
  ScannerPage,
  MarketplacePage, CreateListingPage, ProductPage,
  GroupBuyingPage,
  SchemesPage, SchemeDetailsPage,
  FarmRecordsPage,
  FarmCalculatorPage,
  OrdersDeliveryPage,
  LoanEligibilityPage,
  CropRoadmapPage
} from '../modules/basic-farmer-needs/index.js';

import { FarmerProfilePage } from './pages/FarmerProfilePage.js';
import { DemoPage } from './pages/DemoPage.js';
import { FarmerListingsPage } from '../modules/farmer-pooling/pages/FarmerListingsPage.js';
import { SharedPoolsPage } from '../modules/farmer-pooling/pages/SharedPoolsPage.js';
import { CreateTransportPoolPage } from '../modules/farmer-pooling/pages/CreateTransportPoolPage.js';
import { TransportPoolDetailPage } from '../modules/farmer-pooling/pages/TransportPoolDetailPage.js';
import { DriverDashboardPage } from '../modules/farmer-pooling/pages/DriverDashboardPage.js';
import { MyBookingsPage } from '../modules/farmer-pooling/pages/MyBookingsPage.js';
import { MarketDetailsPage } from '../modules/sih/smart-mandi/pages/MarketDetailsPage.js';
import { GroupDetailsPage } from '../modules/basic-farmer-needs/group-buying/pages/GroupDetailsPage.js';

/**
 * ProtectedRoute component — Redirects unauthenticated users to /login
 */
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--surface-bg, #0b1d12)',
        color: 'var(--text-primary, #ffffff)',
        flexDirection: 'column',
        gap: '1rem'
      }}>
        <img
          src="/icons/icon-96.png"
          alt="BharatFarm"
          className="spin"
          style={{ width: '48px', height: '48px', borderRadius: '12px', objectFit: 'contain' }}
        />
        <p style={{ fontWeight: 600, fontSize: '0.95rem', color: 'rgba(255,255,255,0.7)' }}>
          Loading BharatFarm Platform...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    try { sessionStorage.setItem('bf_auth_return_to', `${location.pathname}${location.search}${location.hash}`); } catch { /* session storage is optional */ }
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  try { sessionStorage.removeItem('bf_auth_return_to'); } catch { /* session storage is optional */ }

  return <>{children}</>;
};

/**
 * PublicRoute component — Redirects authenticated users from /login and /register to post-login home page /
 */
const PublicRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return null;
  }

  if (isAuthenticated) {
    const from = (location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from;
    let storedDestination = '';
    try { storedDestination = sessionStorage.getItem('bf_auth_return_to') || ''; } catch { /* session storage is optional */ }
    const destination = from?.pathname ? `${from.pathname}${from.search || ''}${from.hash || ''}` : storedDestination || '/dashboard';
    return <Navigate to={destination} replace />;
  }

  return <>{children}</>;
};

export const AppRouter: React.FC = () => {
  return (
    <Routes>
      {/* 1. Public Landing Page */}
      <Route
        path="/"
        element={<LandingPage />}
      />

      {/* 2. Public Auth Routes */}
      <Route
        path="/login"
        element={
          <PublicRoute>
            <LoginPage />
          </PublicRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicRoute>
            <RegisterPage />
          </PublicRoute>
        }
      />

      {/* 3. Main Dashboard After Login */}
      <Route
        path="/home"
        element={
          <ProtectedRoute>
            <ModuleHomePage />
          </ProtectedRoute>
        }
      />

      {/* 3b. Demo Page */}
      <Route
        path="/demo"
        element={
          <ProtectedRoute>
            <DemoPage />
          </ProtectedRoute>
        }
      />

      {/* Alias /sih to /home */}
      <Route path="/sih" element={<Navigate to="/home" replace />} />
      <Route path="/module-home" element={<Navigate to="/home" replace />} />

      {/* 4. SIH Innovation Pages (6 Innovation Pages) */}
      <Route
        path="/sih/climate-risk"
        element={
          <ProtectedRoute>
            <ClimateRiskPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/sih/planner"
        element={
          <ProtectedRoute>
            <ActionPlannerPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/planner"
        element={
          <ProtectedRoute>
            <ActionPlannerPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/sih/aggregation"
        element={<Navigate to="/sih/smart-mandi?tab=sell" replace />}
      />
      <Route
        path="/sih/crop-insurance"
        element={
          <ProtectedRoute>
            <CropInsuranceVerificationPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/sih/smart-mandi"
        element={
          <ProtectedRoute>
            <SmartMandiPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/sih/market/:marketName"
        element={
          <ProtectedRoute>
            <MarketDetailsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/sih/sahayak"
        element={
          <ProtectedRoute>
            <SahayakPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/sih/field-mapping"
        element={
          <ProtectedRoute>
            <FieldMappingPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/sih/price-risk"
        element={
          <ProtectedRoute>
            <BeforeYouSowPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/sih/models"
        element={
          <ProtectedRoute>
            <ModelIntelligencePage />
          </ProtectedRoute>
        }
      />
      <Route path="/models" element={<Navigate to="/sih/models" replace />} />
      <Route
        path="/sih/farmer-registration"
        element={
          <ProtectedRoute>
            <FarmerRegistrationPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/farmer/listings"
        element={
          <ProtectedRoute>
            <FarmerListingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/farmer-pooling/pools"
        element={
          <ProtectedRoute>
            <SharedPoolsPage />
          </ProtectedRoute>
        }
      />
      <Route path="/farmer/pools" element={<Navigate to="/farmer-pooling/pools" replace />} />
      <Route
        path="/farmer-pooling/create"
        element={
          <ProtectedRoute>
            <CreateTransportPoolPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/farmer-pooling/pools/:poolId"
        element={
          <ProtectedRoute>
            <TransportPoolDetailPage />
          </ProtectedRoute>
        }
      />
      <Route path="/driver/dashboard" element={<ProtectedRoute><DriverDashboardPage /></ProtectedRoute>} />
      <Route path="/farmer-pooling/bookings" element={<ProtectedRoute><MyBookingsPage /></ProtectedRoute>} />

      {/* Backward Compatibility Aliases for SIH Routes */}
      <Route path="/innovations/climate-risk" element={<Navigate to="/sih/climate-risk" replace />} />
      <Route path="/innovations/aggregation-optimizer" element={<Navigate to="/sih/aggregation" replace />} />
      <Route path="/innovations/satellite-insurance" element={<Navigate to="/sih/crop-insurance" replace />} />
      <Route path="/innovations/smart-mandi" element={<Navigate to="/sih/smart-mandi" replace />} />
      <Route path="/innovations/sahayak" element={<Navigate to="/sih/sahayak" replace />} />
      <Route path="/innovations/price-risk" element={<Navigate to="/sih/price-risk" replace />} />
      <Route path="/innovations/field-mapping" element={<Navigate to="/sih/field-mapping" replace />} />

      {/* 5. Basic Farmer Needs Section (Detached Platform wrapped in AppLayout) */}
      <Route path="/dashboard" element={<Navigate to="/home" replace />} />
      <Route
        path="/scanner"
        element={
          <ProtectedRoute>
            <AppLayout>
              <ScannerPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/marketplace/*"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Routes>
                <Route path="" element={<MarketplacePage />} />
                <Route path="new" element={<CreateListingPage />} />
                <Route path=":id" element={<ProductPage />} />
              </Routes>
            </AppLayout>
          </ProtectedRoute>
        }
      />
      {/* Legacy weather URL */}
      <Route path="/weather" element={<Navigate to="/sih/climate-risk" replace />} />
      <Route
        path="/groupbuying/*"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Routes>
                <Route path="" element={<GroupBuyingPage />} />
                <Route path=":id" element={<GroupDetailsPage />} />
              </Routes>
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/schemes/*"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Routes>
                <Route path="" element={<SchemesPage />} />
                <Route path=":id" element={<SchemeDetailsPage />} />
              </Routes>
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/records"
        element={
          <ProtectedRoute>
            <AppLayout>
              <FarmRecordsPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/calculator"
        element={
          <ProtectedRoute>
            <AppLayout>
              <FarmCalculatorPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/crop-roadmap"
        element={
          <ProtectedRoute>
            <AppLayout>
              <CropRoadmapPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/roadmap"
        element={
          <ProtectedRoute>
            <AppLayout>
              <CropRoadmapPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/loan-eligibility"
        element={
          <ProtectedRoute>
            <AppLayout>
              <LoanEligibilityPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/orders"
        element={
          <ProtectedRoute>
            <AppLayout>
              <OrdersDeliveryPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <FarmerProfilePage />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  );
};
