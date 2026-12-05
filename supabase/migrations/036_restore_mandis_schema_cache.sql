-- Restore the canonical mandi table expected by pool creation and refresh
-- PostgREST's schema cache after the migration is applied.
CREATE TABLE IF NOT EXISTS public.mandis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  district TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  coordinate_source TEXT NOT NULL DEFAULT 'UNAVAILABLE',
  is_approximate BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  mandi_location_id UUID
);

CREATE INDEX IF NOT EXISTS idx_mandis_name_district
  ON public.mandis (lower(name), lower(district));

DO $$
BEGIN
  IF to_regclass('public.mandi_locations') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conname = 'mandis_mandi_location_id_fkey'
         AND conrelid = 'public.mandis'::regclass
     ) THEN
    ALTER TABLE public.mandis
      ADD CONSTRAINT mandis_mandi_location_id_fkey
      FOREIGN KEY (mandi_location_id)
      REFERENCES public.mandi_locations(mandi_id) ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE public.mandis ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "mandis_public_read" ON public.mandis;
CREATE POLICY "mandis_public_read"
  ON public.mandis FOR SELECT TO authenticated, anon USING (true);
GRANT SELECT ON public.mandis TO authenticated, anon;

NOTIFY pgrst, 'reload schema';
