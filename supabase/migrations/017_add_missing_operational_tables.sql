-- Migration 017: Add Missing Operational Tables, Capacity & Verification Triggers, and Privacy View
-- Reuses existing 014 transport_* tables (transport_provider_profiles, transport_vehicles, transport_pools, transport_pool_members).
-- Does NOT create duplicate transporter/vehicle/group tables.

BEGIN;

-- 1. vehicle_availability
CREATE TABLE IF NOT EXISTS public.vehicle_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES public.transport_vehicles(vehicle_id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES public.transport_provider_profiles(provider_id) ON DELETE CASCADE,
  available_from TIMESTAMPTZ NOT NULL,
  available_to TIMESTAMPTZ NOT NULL,
  available_capacity_kg NUMERIC(10, 2) NOT NULL CHECK (available_capacity_kg > 0),
  base_district TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'BOOKED', 'MAINTENANCE', 'UNAVAILABLE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (available_to > available_from)
);
CREATE INDEX IF NOT EXISTS idx_vehicle_availability_vehicle ON public.vehicle_availability(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_availability_status ON public.vehicle_availability(status, available_from);

-- 2. trips
CREATE TABLE IF NOT EXISTS public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.transport_bookings(booking_id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES public.transport_provider_profiles(provider_id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES public.transport_vehicles(vehicle_id) ON DELETE RESTRICT,
  trip_status TEXT NOT NULL DEFAULT 'PLANNED' CHECK (trip_status IN ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'FAILED')),
  total_distance_km NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (total_distance_km >= 0),
  estimated_duration_min NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (estimated_duration_min >= 0),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_trips_booking ON public.trips(booking_id);
CREATE INDEX IF NOT EXISTS idx_trips_provider ON public.trips(provider_id);

-- 3. trip_stops
CREATE TABLE IF NOT EXISTS public.trip_stops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  listing_id UUID REFERENCES public.crop_listings(listing_id) ON DELETE SET NULL,
  stop_order INTEGER NOT NULL CHECK (stop_order > 0),
  stop_type TEXT NOT NULL CHECK (stop_type IN ('PICKUP', 'MANDI_DROPOFF')),
  location_label TEXT NOT NULL,
  latitude NUMERIC(9, 6),
  longitude NUMERIC(9, 6),
  quantity_kg NUMERIC(10, 2) NOT NULL CHECK (quantity_kg > 0),
  stop_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (stop_status IN ('PENDING', 'ARRIVED', 'COMPLETED', 'SKIPPED')),
  arrived_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (trip_id, stop_order)
);
CREATE INDEX IF NOT EXISTS idx_trip_stops_trip ON public.trip_stops(trip_id);

-- 4. route_calculations
CREATE TABLE IF NOT EXISTS public.route_calculations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID REFERENCES public.transport_pools(pool_id) ON DELETE SET NULL,
  provider TEXT NOT NULL CHECK (provider IN ('ors', 'osrm', 'vroom', 'ortools', 'heuristic-fallback')),
  profile TEXT NOT NULL DEFAULT 'driving-hgv',
  total_distance_km NUMERIC(10, 2) NOT NULL CHECK (total_distance_km >= 0),
  total_duration_min NUMERIC(10, 2) NOT NULL CHECK (total_duration_min >= 0),
  ordered_stops_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_feasible BOOLEAN NOT NULL DEFAULT TRUE,
  infeasible_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_route_calculations_pool ON public.route_calculations(pool_id);

-- 5. expenses
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sale_record_id UUID REFERENCES public.sale_records(sale_id) ON DELETE SET NULL,
  farm_id UUID REFERENCES public.farmer_farms(farm_id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('TRANSPORT', 'LOADING', 'PACKAGING', 'MANDI_FEE', 'INPUTS', 'OTHER')),
  amount_inr NUMERIC(12, 2) NOT NULL CHECK (amount_inr >= 0),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_expenses_farmer ON public.expenses(farmer_user_id);

-- 6. market_arrivals
CREATE TABLE IF NOT EXISTS public.market_arrivals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mandi_id UUID REFERENCES public.mandi_locations(mandi_id) ON DELETE SET NULL,
  state TEXT NOT NULL,
  district TEXT NOT NULL,
  market TEXT NOT NULL,
  commodity TEXT NOT NULL,
  arrivals_tonnes NUMERIC(12, 2) NOT NULL CHECK (arrivals_tonnes >= 0),
  arrival_date DATE NOT NULL,
  source TEXT NOT NULL DEFAULT 'data.gov.in',
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (state, district, market, commodity, arrival_date)
);
CREATE INDEX IF NOT EXISTS idx_market_arrivals_lookup ON public.market_arrivals(commodity, arrival_date);

-- 7. audit_logs (insert only by service_role or triggers; no UPDATE/DELETE for anyone)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id TEXT,
  old_value JSONB,
  new_value JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_table ON public.audit_logs(table_name, created_at DESC);

-- 8. Unique constraint: one active booking per group (pool) matching transport_bookings.lifecycle_status
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_booking_per_pool
  ON public.transport_bookings (pool_id)
  WHERE lifecycle_status NOT IN ('CANCELLED', 'FAILED');

-- 9. Enable RLS on all 7 new tables
ALTER TABLE public.vehicle_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_calculations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_arrivals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 10. Explicit RLS Policies using (select auth.uid())
CREATE POLICY "vehicle_availability_read_authenticated" ON public.vehicle_availability
  FOR SELECT TO authenticated USING (status = 'AVAILABLE' OR EXISTS (
    SELECT 1 FROM public.transport_provider_profiles tp
    WHERE tp.provider_id = vehicle_availability.provider_id AND tp.user_id = (select auth.uid())
  ));

CREATE POLICY "vehicle_availability_own_write" ON public.vehicle_availability
  FOR ALL TO authenticated USING (EXISTS (
    SELECT 1 FROM public.transport_provider_profiles tp
    WHERE tp.provider_id = vehicle_availability.provider_id AND tp.user_id = (select auth.uid())
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM public.transport_provider_profiles tp
    WHERE tp.provider_id = vehicle_availability.provider_id AND tp.user_id = (select auth.uid())
  ));

CREATE POLICY "trips_participant_select" ON public.trips
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.transport_provider_profiles tp WHERE tp.provider_id = trips.provider_id AND tp.user_id = (select auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.transport_bookings tb
      JOIN public.transport_pool_members pm ON pm.pool_id = tb.pool_id
      WHERE tb.booking_id = trips.booking_id AND pm.farmer_user_id = (select auth.uid())
    )
  );

CREATE POLICY "trips_provider_update" ON public.trips
  FOR UPDATE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.transport_provider_profiles tp WHERE tp.provider_id = trips.provider_id AND tp.user_id = (select auth.uid()))
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM public.transport_provider_profiles tp WHERE tp.provider_id = trips.provider_id AND tp.user_id = (select auth.uid()))
  );

CREATE POLICY "trip_stops_participant_select" ON public.trip_stops
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.trips t
      JOIN public.transport_provider_profiles tp ON tp.provider_id = t.provider_id
      WHERE t.id = trip_stops.trip_id AND tp.user_id = (select auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.trips t
      JOIN public.transport_bookings tb ON tb.booking_id = t.booking_id
      JOIN public.transport_pool_members pm ON pm.pool_id = tb.pool_id
      WHERE t.id = trip_stops.trip_id AND pm.farmer_user_id = (select auth.uid())
    )
  );

CREATE POLICY "route_calculations_participant_select" ON public.route_calculations
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.transport_pools p
      WHERE p.pool_id = route_calculations.pool_id
        AND (p.creator_user_id = (select auth.uid()) OR EXISTS (
          SELECT 1 FROM public.transport_pool_members pm
          WHERE pm.pool_id = p.pool_id AND pm.farmer_user_id = (select auth.uid())
        ))
    )
  );

CREATE POLICY "expenses_own_all" ON public.expenses
  FOR ALL TO authenticated
  USING ((select auth.uid()) = farmer_user_id)
  WITH CHECK ((select auth.uid()) = farmer_user_id);

CREATE POLICY "market_arrivals_read_authenticated" ON public.market_arrivals
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "audit_logs_admin_select" ON public.audit_logs
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = (select auth.uid()) AND role = 'admin')
  );

-- 11. Column-level privacy: security_invoker VIEW for group members (no phone or exact address)
CREATE OR REPLACE VIEW public.transport_pool_member_aggregates
WITH (security_invoker = true) AS
SELECT
  pm.pool_id,
  p.commodity,
  p.destination_mandi_id,
  p.status AS pool_status,
  COUNT(*) AS member_count,
  COALESCE(SUM(pm.quantity_quintals * 100), 0) AS total_confirmed_kg
FROM public.transport_pool_members pm
JOIN public.transport_pools p ON p.pool_id = pm.pool_id
WHERE pm.membership_status IN ('CONFIRMED', 'PENDING')
GROUP BY pm.pool_id, p.commodity, p.destination_mandi_id, p.status;

GRANT SELECT ON public.transport_pool_member_aggregates TO authenticated;

-- 12. Verification trigger: block non-admin changes on INSERT and UPDATE
CREATE OR REPLACE FUNCTION public.enforce_admin_verification_status()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.verification_status IS DISTINCT FROM 'PENDING' THEN
      IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin') THEN
        RAISE EXCEPTION 'Only administrators can set initial verification_status to %', NEW.verification_status;
      END IF;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
      IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin') THEN
        RAISE EXCEPTION 'Only administrators can modify verification_status';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_protect_provider_verification ON public.transport_provider_profiles;
CREATE TRIGGER trg_protect_provider_verification
  BEFORE INSERT OR UPDATE ON public.transport_provider_profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_verification_status();

DROP TRIGGER IF EXISTS trg_protect_vehicle_verification ON public.transport_vehicles;
CREATE TRIGGER trg_protect_vehicle_verification
  BEFORE INSERT OR UPDATE ON public.transport_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_verification_status();

DROP TRIGGER IF EXISTS trg_protect_buyer_verification ON public.buyer_profiles;
CREATE TRIGGER trg_protect_buyer_verification
  BEFORE INSERT OR UPDATE ON public.buyer_profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_verification_status();

-- 13. Capacity trigger: confirmed quantity assigned to a booking cannot exceed vehicle payload capacity
CREATE OR REPLACE FUNCTION public.enforce_booking_vehicle_capacity()
RETURNS TRIGGER AS $$
DECLARE
  v_capacity NUMERIC(10, 2);
  v_pool_qty NUMERIC(12, 2);
BEGIN
  SELECT payload_capacity_kg INTO v_capacity
  FROM public.transport_vehicles
  WHERE vehicle_id = NEW.vehicle_id
  FOR UPDATE;

  IF v_capacity IS NULL THEN
    RAISE EXCEPTION 'Vehicle % not found', NEW.vehicle_id;
  END IF;

  SELECT COALESCE(SUM(quantity_quintals * 100), 0) INTO v_pool_qty
  FROM public.transport_pool_members
  WHERE pool_id = NEW.pool_id AND membership_status = 'CONFIRMED';

  IF v_pool_qty > v_capacity THEN
    RAISE EXCEPTION 'Pool confirmed quantity (% kg) exceeds vehicle payload capacity (% kg)', v_pool_qty, v_capacity;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_enforce_booking_vehicle_capacity ON public.transport_bookings;
CREATE TRIGGER trg_enforce_booking_vehicle_capacity
  BEFORE INSERT OR UPDATE ON public.transport_bookings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_booking_vehicle_capacity();

COMMIT;
