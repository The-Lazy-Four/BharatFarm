# FRONTEND AND RESPONSIVE AUDIT (`client/src/`)

## 1. Router & Coverage (`client/src/app/router.tsx`)
- **28 active routes** (3 public: `/`, `/login`, `/register`; 12 protected SIH/profile routes; 13 protected Basic Farmer Needs routes) + 12 redirect/alias routes.
- **Unmounted/Unused pages**: `SihDashboardPage`, `AggregationOptimizerPage`, `GroupBuyingPage`, `GroupDetailsPage`, `KrishiBotPage` (`/krishibot` hits `*` -> `/home`), `WeatherPage`, `ProfileSettingsPage`.

## 2. Backend Integration Status
- **Real working API calls**: `LoginPage`, `RegisterPage`, `SmartMandiPage` (live prices, desktop `NetProfitComparisonPanel`, in-memory requirements/supplies), `ClimateRiskPage`, `CropInsuranceVerificationPage` (claims API; satellite telemetry is hardcoded), `BeforeYouSowPage` (`/api/crop-risk/analyze`), `SahayakPage` (WhatsApp/Call simulator modals).
- **Calling non-existent `server/` routes (404)**: `MasterDashboardPage` (for schemes/marketplace/roadmap/scanner), `MarketplacePage*`, `SchemesPage*`, `ScannerPage`, `CropRoadmapPage`, `FarmerProfilePage` (`/api/profile`), `FloatingKrishiBot` (`/api/krishibot/*`).
- **Static / `localStorage`-only**: `LandingPage`, `ModuleHomePage`, `DemoPage`, `ActionPlannerPage`, `FieldMappingPage`, `FarmerRegistrationPage`, `FarmRecordsPage`, `FarmCalculatorPage`, `LoanEligibilityPage`, `OrdersDeliveryPage`.
- **Completely missing UIs**: Transporter dashboard, Vehicle management, Quotations, Bookings, Route tracking, Sales, Payouts, Admin dashboard, ML Price Prediction (`/predict-price`), Model Status (`/models/status`).

## 3. Responsive QA & Gaps
- `docs/ui-ux/FRONTEND_PAGE_AUDIT.md` notes only `/`, `/login`, `/register` were browser-verified; 23+ authenticated routes were not browser-verified.
- **Mobile parity gap**: `SmartMandiPage.tsx:1661` renders `NetProfitComparisonPanel` on desktop, but `MobileSmartMandiView.tsx:1022` **omits** `NetProfitComparisonPanel` completely.
- **Bundle size**: `vite build` produces `dist/assets/index-DD3o8hu8.js` at `1,232.74 kB` (>500 kB warning).
