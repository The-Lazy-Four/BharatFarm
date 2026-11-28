-- Migration 020: Fix enforce_booking_vehicle_capacity() to use capacity_quintals * 100.0
-- (transport_vehicles has capacity_quintals, not payload_capacity_kg)
BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_booking_vehicle_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_capacity_kg NUMERIC;
  v_pool_qty_kg NUMERIC;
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
    INTO v_pool_qty_kg
    FROM public.transport_pool_members
   WHERE pool_id = NEW.pool_id
     AND membership_status IN ('CONFIRMED', 'PENDING');

  IF v_pool_qty_kg > v_capacity_kg THEN
    RAISE EXCEPTION 'Confirmed pool quantity (% kg) exceeds vehicle capacity (% kg)',
      v_pool_qty_kg, v_capacity_kg
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
