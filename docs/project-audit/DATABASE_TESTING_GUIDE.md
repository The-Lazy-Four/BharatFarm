# Database Testing Guide

## Prerequisites
- Docker Desktop (running)
- Supabase CLI (`npm install supabase --save-dev` or `supabase/setup-cli@v1` in CI)

## Local Execution
1. Start the disposable local Supabase stack (applies migrations `001`–`019`):
   ```bash
   supabase start
   ```
2. Run pgTAP database tests (`supabase/tests/`):
   ```bash
   supabase test db
   ```
3. Stop the local stack:
   ```bash
   supabase stop
   ```

## CI Execution
`.github/workflows/supabase-db-tests.yml` automatically runs `supabase start` and `supabase test db` on pushes/PRs touching `supabase/**`.
