-- Migration 022: Fix protect_transport_verification_fields() to allow service_role
-- (enforce_admin_verification_status already has the service_role bypass; this second trigger was missing it)
BEGIN;

CREATE OR REPLACE FUNCTION public.protect_transport_verification_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $$
BEGIN
  -- Allow service_role (direct DB connections or Supabase service key)
  IF current_user = 'supabase_admin'
     OR current_setting('request.jwt.claims', true) IS NOT NULL
        AND current_setting('request.jwt.claims', true) <> ''
        AND (current_setting('request.jwt.claims', true)::jsonb ->> 'role') = 'service_role'
  THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND NOT public.is_transport_admin()
     AND NEW.verification_status <> 'PENDING'
  THEN
    RAISE EXCEPTION 'Only an administrator can set verification status'
      USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND NOT public.is_transport_admin()
     AND NEW.verification_status IS DISTINCT FROM OLD.verification_status
  THEN
    RAISE EXCEPTION 'Only an administrator can change verification status'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
