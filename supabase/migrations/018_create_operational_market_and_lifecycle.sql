-- ============================================================================
-- BharatFarm Step 1: Operational Market, Grouping, Booking, Outcome & RL-Ready
-- Decision Logging Foundation
-- ============================================================================

-- 1. Persisted Government Mandi Price Records (AGMARKNET / data.gov.in)
CREATE TABLE IF NOT EXISTS public.mandi_price_records (
  record_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  state TEXT NOT NULL,
  district TEXT NOT NULL,
  market TEXT NOT NULL,
  commodity TEXT NOT NULL,
  variety TEXT NOT NULL DEFAULT 'Unknown',
  grade TEXT NOT NULL DEFAULT 'FAQ',
  arrival_date DATE NOT NULL,
  min_price NUMERIC(12, 2),
  max_price NUMERIC(12, 2),
  modal_price NUMERIC(12, 2),
  arrivals_tonnes NUMERIC(12, 2),
  source TEXT NOT NULL DEFAULT 'Government of India — data.gov.in / AGMARKNET',
  suspicious BOOLEAN NOT NULL DEFAULT false,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (state, district, market, commodity, variety, grade, arrival_date)
);

CREATE INDEX IF NOT EXISTS idx_mandi_price_records_lookup
  ON public.mandi_price_records(commodity, state, district, arrival_date DESC);

-- 2. Farmer Farm Locations
CREATE TABLE IF NOT EXISTS public.farmer_farms (
  farm_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  farm_name TEXT NOT NULL CHECK (char_length(trim(farm_name)) BETWEEN 2 AND 160),
  village TEXT,
  district TEXT NOT NULL,
  state TEXT NOT NULL,
  latitude NUMERIC(9, 6) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude NUMERIC(9, 6) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  total_area_acres NUMERIC(10, 2) CHECK (total_area_acres IS NULL OR total_area_acres > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_farmer_farms_user ON public.farmer_farms(farmer_user_id);

-- 3. Crop Listings (Farmer Harvest Readiness & Available Quantity)
CREATE TABLE IF NOT EXISTS public.crop_listings (
  listing_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL REFERENCES public.farmer_farms(farm_id) ON DELETE RESTRICT,
  commodity TEXT NOT NULL CHECK (char_length(trim(commodity)) BETWEEN 2 AND 120),
  variety TEXT NOT NULL DEFAULT 'Standard',
  grade TEXT NOT NULL DEFAULT 'FAQ',
  available_quantity_kg NUMERIC(12, 2) NOT NULL CHECK (available_quantity_kg > 0),
  remaining_quantity_kg NUMERIC(12, 2) NOT NULL CHECK (remaining_quantity_kg >= 0 AND remaining_quantity_kg <= available_quantity_kg),
  harvest_readiness TEXT NOT NULL DEFAULT 'READY'
    CHECK (harvest_readiness IN ('READY', 'HARVESTING_SOON', 'HARVESTED', 'SOLD', 'EXPIRED')),
  pickup_window_start TIMESTAMPTZ NOT NULL,
  pickup_window_end TIMESTAMPTZ NOT NULL CHECK (pickup_window_end > pickup_window_start),
  farmgate_offer_per_kg NUMERIC(12, 2) CHECK (farmgate_offer_per_kg IS NULL OR farmgate_offer_per_kg >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'GROUPED', 'BOOKED', 'COMPLETED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crop_listings_active ON public.crop_listings(commodity, status, harvest_readiness);

-- 4. Verified Buyer Profiles & Requirements
CREATE TABLE IF NOT EXISTS public.buyer_profiles (
  buyer_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE RESTRICT,
  business_name TEXT NOT NULL CHECK (char_length(trim(business_name)) BETWEEN 2 AND 160),
  contact_phone TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.buyer_requirements (
  requirement_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id UUID NOT NULL REFERENCES public.buyer_profiles(buyer_id) ON DELETE RESTRICT,
  commodity TEXT NOT NULL,
  variety TEXT,
  grade TEXT,
  required_quantity_kg NUMERIC(12, 2) NOT NULL CHECK (required_quantity_kg > 0),
  offered_price_per_kg NUMERIC(12, 2) NOT NULL CHECK (offered_price_per_kg > 0),
  delivery_mandi_id UUID REFERENCES public.mandi_locations(mandi_id) ON DELETE SET NULL,
  delivery_latitude NUMERIC(9, 6),
  delivery_longitude NUMERIC(9, 6),
  valid_until TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'PARTIALLY_FILLED', 'FILLED', 'EXPIRED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Transport Quotations (Real Transporter Quotes for a Pool)
CREATE TABLE IF NOT EXISTS public.transport_quotations (
  quotation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL REFERENCES public.transport_pools(pool_id) ON DELETE RESTRICT,
  provider_id UUID NOT NULL REFERENCES public.transport_provider_profiles(provider_id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES public.transport_vehicles(vehicle_id) ON DELETE RESTRICT,
  quoted_total_cost_inr NUMERIC(12, 2) NOT NULL CHECK (quoted_total_cost_inr > 0),
  loading_unloading_cost_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (loading_unloading_cost_inr >= 0),
  estimated_distance_km NUMERIC(10, 2) CHECK (estimated_distance_km IS NULL OR estimated_distance_km > 0),
  estimated_duration_min INTEGER CHECK (estimated_duration_min IS NULL OR estimated_duration_min > 0),
  valid_until TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transport_quotations_pool ON public.transport_quotations(pool_id, status);

-- 6. Transport Bookings (Operational Lifecycle)
CREATE TABLE IF NOT EXISTS public.transport_bookings (
  booking_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL UNIQUE REFERENCES public.transport_pools(pool_id) ON DELETE RESTRICT,
  quotation_id UUID NOT NULL REFERENCES public.transport_quotations(quotation_id) ON DELETE RESTRICT,
  provider_id UUID NOT NULL REFERENCES public.transport_provider_profiles(provider_id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES public.transport_vehicles(vehicle_id) ON DELETE RESTRICT,
  driver_id UUID REFERENCES public.transport_drivers(driver_id) ON DELETE SET NULL,
  confirmed_by_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  route_plan JSONB,
  route_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (route_status IN ('PENDING', 'OPTIMIZED', 'INFEASIBLE', 'MANUAL_REVIEW', 'FAILED')),
  total_distance_km NUMERIC(10, 2),
  estimated_duration_min INTEGER,
  lifecycle_status TEXT NOT NULL DEFAULT 'BOOKING_CONFIRMED'
    CHECK (lifecycle_status IN (
      'BOOKING_CONFIRMED',
      'ROUTE_GENERATED',
      'PICKUP_IN_PROGRESS',
      'IN_TRANSIT',
      'DELIVERED',
      'SALE_RECORDED',
      'COMPLETED',
      'CANCELLED',
      'FAILED'
    )),
  cancellation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Pickup & Delivery Records (Per-Farmer Verification)
CREATE TABLE IF NOT EXISTS public.pickup_delivery_records (
  record_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.transport_bookings(booking_id) ON DELETE RESTRICT,
  farmer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  listing_id UUID REFERENCES public.crop_listings(listing_id) ON DELETE SET NULL,
  planned_quantity_kg NUMERIC(12, 2) NOT NULL CHECK (planned_quantity_kg > 0),
  actual_picked_up_kg NUMERIC(12, 2) CHECK (actual_picked_up_kg IS NULL OR actual_picked_up_kg >= 0),
  actual_delivered_kg NUMERIC(12, 2) CHECK (actual_delivered_kg IS NULL OR actual_delivered_kg >= 0),
  spoilage_loss_kg NUMERIC(12, 2) DEFAULT 0 CHECK (spoilage_loss_kg >= 0),
  pickup_confirmed_at TIMESTAMPTZ,
  pickup_confirmed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  delivery_confirmed_at TIMESTAMPTZ,
  delivery_confirmed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'SCHEDULED'
    CHECK (status IN ('SCHEDULED', 'PICKED_UP', 'DELIVERED', 'PARTIAL', 'FAILED', 'CANCELLED')),
  UNIQUE (booking_id, farmer_user_id)
);

-- 8. Actual Sale Records & Farmer Payouts
CREATE TABLE IF NOT EXISTS public.sale_records (
  sale_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.transport_bookings(booking_id) ON DELETE RESTRICT,
  farmer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  mandi_id UUID REFERENCES public.mandi_locations(mandi_id) ON DELETE SET NULL,
  buyer_id UUID REFERENCES public.buyer_profiles(buyer_id) ON DELETE SET NULL,
  commodity TEXT NOT NULL,
  actual_quantity_sold_kg NUMERIC(12, 2) NOT NULL CHECK (actual_quantity_sold_kg >= 0),
  actual_selling_price_per_kg NUMERIC(12, 2) NOT NULL CHECK (actual_selling_price_per_kg >= 0),
  gross_revenue_inr NUMERIC(14, 2) NOT NULL CHECK (gross_revenue_inr >= 0),
  transport_cost_share_inr NUMERIC(12, 2) NOT NULL CHECK (transport_cost_share_inr >= 0),
  loading_unloading_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (loading_unloading_inr >= 0),
  market_fees_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (market_fees_inr >= 0),
  packaging_cost_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (packaging_cost_inr >= 0),
  other_expenses_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (other_expenses_inr >= 0),
  actual_net_return_inr NUMERIC(14, 2) NOT NULL,
  sold_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.farmer_payouts (
  payout_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL UNIQUE REFERENCES public.sale_records(sale_id) ON DELETE RESTRICT,
  farmer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  amount_inr NUMERIC(14, 2) NOT NULL,
  payout_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (payout_status IN ('PENDING', 'PROCESSING', 'PAID', 'FAILED')),
  payment_reference TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. RL-Ready Decision Logging Architecture (No RL Model Implemented Now)
CREATE TABLE IF NOT EXISTS public.decision_logs (
  decision_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_type TEXT NOT NULL CHECK (decision_type IN ('MARKET_SELECTION', 'FARMER_GROUPING', 'ROUTE_OPTIMIZATION', 'TRANSPORTER_SELECTION')),
  entity_id UUID,
  actor_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decision_context JSONB NOT NULL,
  available_actions JSONB NOT NULL,
  selected_action JSONB NOT NULL,
  recommendation_reason TEXT NOT NULL,
  constraints JSONB NOT NULL DEFAULT '{}'::jsonb,
  estimated_outcome JSONB NOT NULL,
  actual_outcome JSONB,
  outcome_recorded_at TIMESTAMPTZ,
  decision_timestamp TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.sale_records
  ADD COLUMN IF NOT EXISTS farmer_user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE public.decision_logs
  ADD COLUMN IF NOT EXISTS decision_type TEXT,
  ADD COLUMN IF NOT EXISTS decision_timestamp TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_decision_logs_type_time ON public.decision_logs(decision_type, decision_timestamp DESC);

-- ============================================================================
-- Row-Level Security (RLS) Policies for Migration 016 Tables
-- ============================================================================

ALTER TABLE public.mandi_price_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_farms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crop_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buyer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buyer_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pickup_delivery_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decision_logs ENABLE ROW LEVEL SECURITY;

-- Mandi prices: readable by authenticated users, writable only by service_role
CREATE POLICY "mandi_price_records_read_authenticated"
  ON public.mandi_price_records FOR SELECT
  TO authenticated
  USING (true);

-- Farmer farms: farmers manage only their own farms
CREATE POLICY "farmer_farms_own_all"
  ON public.farmer_farms FOR ALL
  TO authenticated
  USING (auth.uid() = farmer_user_id)
  WITH CHECK (auth.uid() = farmer_user_id);

-- Crop listings: farmers manage only their own listings
CREATE POLICY "crop_listings_own_all"
  ON public.crop_listings FOR ALL
  TO authenticated
  USING (auth.uid() = farmer_user_id)
  WITH CHECK (auth.uid() = farmer_user_id);

-- Buyer profiles: buyers read/update their own profile
CREATE POLICY "buyer_profiles_own_select"
  ON public.buyer_profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "buyer_profiles_own_insert"
  ON public.buyer_profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND verification_status = 'PENDING');

-- Buyer requirements: buyers manage only their own requirements
CREATE POLICY "buyer_requirements_own_all"
  ON public.buyer_requirements FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.buyer_profiles bp
      WHERE bp.buyer_id = buyer_requirements.buyer_id AND bp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.buyer_profiles bp
      WHERE bp.buyer_id = buyer_requirements.buyer_id AND bp.user_id = auth.uid()
    )
  );

-- Transport quotations: transporters see/manage their own quotations; pool creators see quotations for their pool
CREATE POLICY "transport_quotations_provider_or_pool_creator"
  ON public.transport_quotations FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.transport_provider_profiles tp
      WHERE tp.provider_id = transport_quotations.provider_id AND tp.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.transport_pools p
      WHERE p.pool_id = transport_quotations.pool_id AND p.creator_user_id = auth.uid()
    )
  );

-- Transport bookings: transporter or pool member can view
CREATE POLICY "transport_bookings_participant_select"
  ON public.transport_bookings FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.transport_provider_profiles tp
      WHERE tp.provider_id = transport_bookings.provider_id AND tp.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.transport_pool_members pm
      WHERE pm.pool_id = transport_bookings.pool_id AND pm.farmer_user_id = auth.uid()
    )
  );

-- Pickup & delivery records: farmer sees own records
CREATE POLICY "pickup_delivery_records_farmer_select"
  ON public.pickup_delivery_records FOR SELECT
  TO authenticated
  USING (auth.uid() = farmer_user_id);

-- Sale records: farmer sees own sales
CREATE POLICY "sale_records_farmer_select"
  ON public.sale_records FOR SELECT
  TO authenticated
  USING (auth.uid() = farmer_user_id);

-- Farmer payouts: farmer sees own payouts
CREATE POLICY "farmer_payouts_farmer_select"
  ON public.farmer_payouts FOR SELECT
  TO authenticated
  USING (auth.uid() = farmer_user_id);

-- Decision logs: admin only
CREATE POLICY "decision_logs_admin_select"
  ON public.decision_logs FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );
