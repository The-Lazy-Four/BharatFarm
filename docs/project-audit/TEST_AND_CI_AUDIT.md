# TEST AND CI AUDIT

## 1. Local Execution Results (Observed 2026-12-02)

| Suite | Command | Result | Details |
|---|---|---|---|
| Monorepo Build | `npm run build` | **PASS (exit 0)** | `shared` (tsup), `client` (tsc + vite, 1.23 MB chunk warning), `server` (tsc) |
| Client Vitest | `npm test` (`@bharatfarm/client`) | **PASS (26/26)** | 4 files: `app.test.ts` (1), `voiceAssistant.test.ts` (9), `climateRiskEngine.test.ts` (7), `smartMandiFinder.test.ts` (9). Zero React component/router/API tests. |
| Server Vitest | `npm test` (`@bharatfarm/server`) | **FAIL (61/63)** | 5 files passed (`optimizerClient`, `netProfit`, `logisticsFoundation`, `mandiPrice`, `salesValidation`). 2 failed: `call.test.ts` (`optionsMenu.length` 7 vs 6), `whatsapp.test.ts` (Hindi onboarding string mismatch). |
| Python Pytest | `cd optimizer; pytest -v` | **BLOCKED (env)** | `pytest` not installed in local Windows environment. `test_optimizer.py` has 3 tests for `/optimize` only (0 tests for `/optimize-vrp`, `/predict/price`, `/models/status`). |
| Supabase pgTAP | `supabase test db` | **BLOCKED** | Missing `supabase/config.toml` and broken `016`–`023` migration replay. |

## 2. CI Workflows (`.github/workflows/`)
- `.github/workflows/python-optimizer-ci.yml`: Runs `pytest optimizer/test_optimizer.py -v` on Python 3.11.
- `.github/workflows/supabase-db-tests.yml`: Runs `supabase start` and `supabase test db` (blocked by missing `config.toml` and `016`–`023` migration collisions).
