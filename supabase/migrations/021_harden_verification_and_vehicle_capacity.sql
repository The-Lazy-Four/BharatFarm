-- Migration 021:
-- 1. Harden enforce_admin_verification_status() to allow service_role via current_user OR jwt claim,
--    and block non-admin INSERT/UPDATE on verification_status.
-- 2. Revoke column-level UPDATE on verification_status from authenticated on buyer_profiles,
--    transport_provider_profiles, and transport_vehicles.
-- 3. Update enforce_booking_vehicle_capacity() to lock the vehicle row FOR UPDATE and sum
--    confirmed quantities across NEW.pool_id + all other active bookings on NEW.vehicle_id.
BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_admin_verification_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF current_user = 'service_role'
     OR current_setting('request.jwt.claim.role', true) = 'service_role'
     OR (current_setting('request.jwt.claims', true)::jsonb ->> 'role') = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.verification_status IS DISTINCT FROM 'PENDING' THEN
      IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin') THEN
        RAISE EXCEPTION 'Only administrators can set initial verification_status to %', NEW.verification_status
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
      IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin') THEN
        RAISE EXCEPTION 'Only administrators can modify verification_status'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE UPDATE (verification_status) ON public.buyer_profiles FROM authenticated;
REVOKE UPDATE (verification_status) ON public.transport_provider_profiles FROM authenticated;
REVOKE UPDATE (verification_status) ON public.transport_vehicles FROM authenticated;

CREATE OR REPLACE FUNCTION public.enforce_booking_vehicle_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_capacity_kg NUMERIC;
  v_new_pool_kg NUMERIC;
  v_other_active_kg NUMERIC;
BEGIN
  IF NEW.vehicle_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT (capacity_quintals * 100.0)
    INTO v_capacity_kg
    FROM public.transport_vehicles
   WHERE vehicle_id = NEW.vehicle_id
     FOR UPDATE;

  IF v_capacity_kg IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(quantity_quintals * 100.0), 0)
    INTO v_new_pool_kg
    FROM public.transport_pool_members
   WHERE pool_id = NEW.pool_id
     AND membership_status IN ('CONFIRMED', 'PENDING');

  SELECT COALESCE(SUM(m.quantity_quintals * 100.0), 0)
    INTO v_other_active_kg
    FROM public.transport_bookings b
    JOIN public.transport_pool_members m ON m.pool_id = b.pool_id
   WHERE b.vehicle_id = NEW.vehicle_id
     AND b.pool_id <> NEW.pool_id
     AND b.lifecycle_status NOT IN ('CANCELLED', 'FAILED')
     AND m.membership_status IN ('CONFIRMED', 'PENDING');

  IF (v_new_pool_kg + v_other_active_kg) > v_capacity_kg THEN
    RAISE EXCEPTION 'Confirmed pool quantity (% kg + % kg existing = % kg) exceeds vehicle capacity (% kg)',
      v_new_pool_kg, v_other_active_kg, (v_new_pool_kg + v_other_active_kg), v_capacity_kg
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
