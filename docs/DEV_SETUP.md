# BharatFarm Development Database & Two-Browser Setup

> **Safety Rule:** Never run `db reset`, `migration repair`, or unreviewed migrations against production. Always use an isolated **development** Supabase project.

## 1. Create an Isolated Dev Supabase Project
1. In the Supabase Dashboard, create a new project (e.g., `bharatfarm-dev`).
2. Copy its **Project Ref**, **Project URL**, **Anon Key**, and **Service Role Key**.

## 2. Configure Environment Variables
In `BharatFarm/.env` (never commit `.env` to Git):
```env
SUPABASE_URL=https://<dev-project-ref>.supabase.co
SUPABASE_ANON_KEY=<dev-anon-key>
# Server-only; never expose to browser bundles
SUPABASE_SERVICE_ROLE_KEY=<dev-service-role-key>
```

## 3. Deploy Migrations Safely (via `npx supabase`)
```bash
cd BharatFarm
npx supabase link --project-ref <dev-project-ref>
npx supabase migration list
npx supabase db push --dry-run
npx supabase db push
```

## 4. Refresh PostgREST Schema Cache
After applying migrations `026`–`029`, run in the Supabase SQL Editor:
```sql
NOTIFY pgrst, 'reload schema';
```

## 5. Restart Server & Client
```bash
npm run dev --workspace=server
npm run dev --workspace=client
```

## 6. Two-Browser Realtime Test Checklist
1. **Browser A (Farmer 1)**: Create a Crop Listing → Save → Reload → Confirm listing persists.
2. **Browser A**: Open `/farmer-pooling/create` → Select official mandi → Select saved listing in Step 2 → Choose vehicle/skip in Step 3 → Create pool in Step 4.
3. **Browser B (Farmer 2)**: Keep `/farmer-pooling/pools?mandi=<selected-mandi>` open.
4. **Verify**: The new pool (`awaiting_driver`) appears in Browser B without refreshing, with no private Farmer 1 listing details exposed.
