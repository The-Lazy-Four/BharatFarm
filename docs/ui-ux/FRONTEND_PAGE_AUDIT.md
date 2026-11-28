# Frontend Page Audit (27 Routes)

| Page | Route | Mobile Status | Desktop Status | Notes |
|---|---|---|---|---|
| LandingPage | `/` | Audited (`360x800`) | Audited (`1366x768`) | Emojis stripped, `common.skip` fixed, overflow rules added |
| LoginPage | `/login` | Audited (`360x800`) | Audited (`1366x768`) | 0 overflowing elements, 0 console errors |
| RegisterPage | `/register` | Audited (`360x800`) | Audited (`1366x768`) | 0 overflowing elements, 0 console errors |
| SmartMandiPage | `/sih/smart-mandi` | Refactored | Refactored | Integrated `NetProfitComparisonPanel` + `DataTable`; auth E2E pending |
| All other 23 authenticated routes | `/home`, `/sih/*`, `/dashboard`, `/marketplace/*`, `/schemes/*`, `/records`, `/calculator`, `/crop-roadmap`, `/loan-eligibility`, `/orders`, `/profile` | Emojis stripped; unified `MobileBottomNav` + `Drawer` | Emojis stripped; `AppLayout` | Live browser QA requires authenticated test account |
