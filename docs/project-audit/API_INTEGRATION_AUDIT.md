# API & Frontend Integration Audit

- **Mounted Routers** (`server/src/routes/index.ts`): `/health`, `/auth`, `/ai`, `/push`, `/crop-risk`, `/climate-risk`, `/weather`, `/food-security`, `/smart-mandi`, `/insurance`, `/logistics`, `/farmer`, `/transporter`, `/pools`, `/sales`, `/sahayak/whatsapp`, `/sahayak/call`.
- **Net Profit Engine**: `POST /api/smart-mandi/net-profit/compare` is protected by `authenticateToken` and called by `SmartMandiService.compareNetProfit()` in `NetProfitComparisonPanel.tsx` on `SmartMandiPage.tsx`.
