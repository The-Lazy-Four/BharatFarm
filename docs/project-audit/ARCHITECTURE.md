# Architecture Audit

- **Frontend**: React `18.3.1`, TypeScript `5.5.3`, Vite `5.4.1`, `react-router-dom` `6.26.1`, `lucide-react`, `vite-plugin-pwa`.
- **Backend**: Node.js, Express `4.19.2`, TypeScript `5.3.3`, `@supabase/supabase-js` `2.112.4`, `decimal.js`, `jsonwebtoken`.
- **Shared**: `@bharatfarm/shared` (`tsup` CJS/ESM/DTS).
- **Optimizer**: Python FastAPI + Google OR-Tools (`optimizer/main.py`, `optimizer/Dockerfile`).
- **Database**: Supabase PostgreSQL (`supabase/migrations/001`–`017`).
- **External APIs**: `api.data.gov.in` (AGMARKNET `9ef84268-d588-465a-a308-a864a43d0070`), Open-Meteo, OSRM (configurable), OpenRouter/Gemini (KrishiBot/Sahayak).
