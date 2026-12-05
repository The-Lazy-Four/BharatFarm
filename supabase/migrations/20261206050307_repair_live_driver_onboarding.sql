-- Repair driver onboarding/discovery tables for projects where the earlier
-- driver setup migration was skipped or the PostgREST schema cache is stale.

CREATE TABLE IF NOT EXISTS public.driver_profiles (
  driver_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT,
  full_name TEXT,
  phone TEXT,
  vehicle_type TEXT,
  registration_number TEXT,
  max_capacity_kg NUMERIC(12, 2),
  service_radius_km NUMERIC(8, 2) NOT NULL DEFAULT 50,
  verification_status TEXT NOT NULL DEFAULT 'PENDING',
  is_online BOOLEAN NOT NULL DEFAULT false,
  last_seen_at TIMESTAMPTZ,
  current_lat DOUBLE PRECISION,
  current_lng DOUBLE PRECISION,
  rating NUMERIC(3, 2) NOT NULL DEFAULT 0,
  is_test BOOLEAN NOT NULL DEFAULT false,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.driver_profiles
  ADD COLUMN IF NOT EXISTS driver_id UUID,
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS vehicle_type TEXT,
  ADD COLUMN IF NOT EXISTS registration_number TEXT,
  ADD COLUMN IF NOT EXISTS max_capacity_kg NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_radius_km NUMERIC(8, 2) NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS is_online BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS current_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS current_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS rating NUMERIC(3, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'driver_profiles' AND column_name = 'transporter_id'
  ) THEN
    ALTER TABLE public.driver_profiles ALTER COLUMN transporter_id DROP NOT NULL;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'driver_profiles' AND column_name = 'full_name'
  ) THEN
    ALTER TABLE public.driver_profiles ALTER COLUMN full_name DROP NOT NULL;
  END IF;
END $$;

UPDATE public.driver_profiles
SET driver_id = user_id
WHERE driver_id IS NULL AND user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_driver_profiles_driver_id_unique
  ON public.driver_profiles(driver_id);
CREATE INDEX IF NOT EXISTS idx_driver_profiles_live_discovery
  ON public.driver_profiles(is_online, max_capacity_kg, last_seen_at)
  WHERE driver_id IS NOT NULL;

ALTER TABLE public.driver_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "driver_profiles_owner_select" ON public.driver_profiles;
CREATE POLICY "driver_profiles_owner_select"
  ON public.driver_profiles FOR SELECT TO authenticated
  USING (auth.uid() = driver_id OR auth.uid() = user_id);
GRANT SELECT ON public.driver_profiles TO authenticated;
GRANT ALL ON public.driver_profiles TO service_role;

CREATE TABLE IF NOT EXISTS public.driver_pool_requests (
  request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL REFERENCES public.transport_pools(pool_id) ON DELETE CASCADE,
  driver_id UUID NOT NULL REFERENCES public.driver_profiles(driver_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '2 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.driver_pool_requests
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '2 hours'),
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_driver_pool_requests_pool_driver_unique
  ON public.driver_pool_requests(pool_id, driver_id);
CREATE INDEX IF NOT EXISTS idx_driver_pool_requests_driver_status
  ON public.driver_pool_requests(driver_id, status, created_at DESC);

ALTER TABLE public.driver_pool_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "driver_requests_owner_select" ON public.driver_pool_requests;
CREATE POLICY "driver_requests_owner_select"
  ON public.driver_pool_requests FOR SELECT TO authenticated
  USING (
    auth.uid() = driver_id
    OR EXISTS (
      SELECT 1 FROM public.transport_pools p
      WHERE p.pool_id = driver_pool_requests.pool_id AND p.creator_user_id = auth.uid()
    )
  );
GRANT SELECT ON public.driver_pool_requests TO authenticated;
GRANT ALL ON public.driver_pool_requests TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.driver_pool_requests;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
