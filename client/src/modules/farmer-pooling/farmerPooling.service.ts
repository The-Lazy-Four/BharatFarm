import { ApiClient } from '../../services/apiClient';

export type QuantityUnit = 'kg' | 'quintal' | 'tonne';

export interface CropListingDto {
  listing_id?: string;
  id?: string;
  commodity?: string;
  crop_name?: string;
  variety?: string;
  grade?: string;
  available_quantity_kg?: number;
  remaining_quantity_kg?: number;
  quantity_kg?: number;
  quantity_unit?: QuantityUnit;
  harvest_date?: string;
  pickup_location?: string;
  preferred_mandi?: string;
  latitude?: number;
  longitude?: number;
  status?: string;
  listing_status?: string;
}

export interface TransportPoolDto {
  pool_id?: string;
  id?: string;
  commodity?: string;
  crop_name?: string;
  target_mandi?: string;
  destination_mandi?: string;
  mandi_id?: string;
  total_required_capacity?: number;
  target_quantity_kg?: number;
  available_capacity?: number;
  current_quantity_kg?: number;
  organizer_user_id?: string;
  pool_status?: string;
  departure_window_start?: string;
  departure_window_end?: string;
  departure_window?: unknown;
  transport_date?: string;
  pickup_area?: string;
  target_district?: string;
  target_state?: string;
  distance_km?: number | null;
  distance_type?: 'straight-line' | 'road' | null;
  my_booking?: { quantity_kg?: number; status?: string } | null;
  my_membership?: { quantity_quintals?: number; membership_status?: string } | null;
  created_at?: string;
}

export interface PoolListResult {
  pools: TransportPoolDto[];
  page: number;
  pageSize: number;
  total: number;
  hasLocation: boolean;
}

export interface TransportPoolDetailDto {
  pool: TransportPoolDto;
  members: Array<{ confirmed_quantity_kg?: number; membership_status?: string }>;
  my_booking?: { booking_id: string; quantity_kg: number; status: string } | null;
  quotations: Array<Record<string, unknown>>;
  selected_driver?: Record<string, unknown> | null;
  driver_requests?: DriverRequestDto[];
}

export interface DriverCandidateDto {
  driverId: string;
  name: string;
  vehicleType: string;
  maxCapacityKg: number;
  serviceRadiusKm: number;
  lastActiveAt: string;
  verificationStatus: string;
  distanceKm: number;
  estimatedCostInr: number;
  costBasis: string;
  rating: number;
  isDemo: boolean;
}

export interface DriverRequestDto {
  request_id: string;
  pool_id: string;
  driver_id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'taken' | 'expired';
  expires_at: string;
  pool?: Record<string, any> | null;
  driver?: { name?: string; vehicle_type?: string; max_capacity_kg?: number; verification_status?: string };
}

export interface DriverProfileDto {
  driver_id: string;
  name?: string;
  full_name?: string;
  phone?: string;
  vehicle_type?: string;
  registration_number?: string;
  max_capacity_kg?: number;
  service_radius_km?: number;
  verification_status?: string;
  is_online?: boolean;
  last_seen_at?: string;
  is_demo?: boolean;
}

export const FarmerPoolingService = {
  async getMyListings(): Promise<CropListingDto[]> {
    const res = await ApiClient.get<CropListingDto[]>('/farmer/listings');
    if (!res.success) throw new Error(res.error?.message || 'Could not load crop listings.');
    return res.data ?? [];
  },

  async getSavedPickup(): Promise<{ label: string; latitude: number; longitude: number } | null> {
    const listings = await this.getMyListings();
    const listing = listings.find((item) => {
      const latitude = Number(item.latitude);
      const longitude = Number(item.longitude);
      return item.latitude != null && item.longitude != null
        && Number.isFinite(latitude) && Math.abs(latitude) <= 90
        && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
    });
    if (!listing) return null;
    return {
      label: listing.pickup_location || 'Saved crop listing pickup',
      latitude: Number(listing.latitude),
      longitude: Number(listing.longitude),
    };
  },

  async registerFarm(payload: {
    farmName: string;
    village: string;
    district: string;
    state: string;
    totalAreaAcres?: number;
  }): Promise<unknown> {
    const res = await ApiClient.post('/farmer/farms', payload);
    if (!res.success || !res.data) throw new Error(res.error?.message || 'Could not register farm.');
    return res.data;
  },

  async createListing(payload: {
    cropName: string;
    variety: string;
    quantityKg: number;
    quantityUnit: QuantityUnit;
    grade: string;
    harvestDate: string;
    availabilityDate: string;
    pickupLocation: string;
    preferredMandi: string;
    expectedPricePerKg: number;
    district: string;
    state: string;
  }): Promise<CropListingDto> {
    const res = await ApiClient.post<CropListingDto>('/farmer/listings', payload);
    if (!res.success || !res.data) throw new Error(res.error?.message || 'Could not create crop listing.');
    return res.data;
  },

  async cancelListing(listingId: string): Promise<CropListingDto> {
    const res = await ApiClient.post<CropListingDto>(`/farmer/listings/${listingId}/cancel`, {});
    return res.data!;
  },

  async getPools(filters: { lat?: number; lng?: number; page?: number; pageSize?: number; mandi?: string; commodity?: string; date?: string } = {}): Promise<PoolListResult> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== '') query.set(key, String(value));
    const res = await ApiClient.get<PoolListResult>(`/pools${query.size ? `?${query}` : ''}`);
    if (!res.success) throw new Error(res.error?.message || 'Could not load open pools.');
    return res.data ?? { pools: [], page: 1, pageSize: 20, total: 0, hasLocation: false };
  },

  async getMyPools(page = 1, pageSize = 20): Promise<PoolListResult> {
    const res = await ApiClient.get<PoolListResult>(`/pools?scope=mine&page=${page}&pageSize=${pageSize}`);
    if (!res.success) throw new Error(res.error?.message || 'Could not load your pools.');
    return res.data ?? { pools: [], page, pageSize, total: 0, hasLocation: false };
  },

  async getPool(poolId: string): Promise<TransportPoolDetailDto> {
    const res = await ApiClient.get<TransportPoolDetailDto>(`/pools/${encodeURIComponent(poolId)}`);
    if (!res.success || !res.data) throw new Error(res.error?.message || 'Could not load pool details.');
    return res.data;
  },

  async createPool(payload: {
    allocations: Array<{ listing_id: string; quantity_kg: number }>;
    destinationMandi: string;
    destinationDistrict: string;
    destinationState: string;
    vehicleCapacityKg: number;
    transportDate: string;
    pickupLabel: string;
    pickupLat: number;
    pickupLng: number;
    idempotencyKey: string;
  }): Promise<{ pool: TransportPoolDto }> {
    const res = await ApiClient.post<{ pool: TransportPoolDto }>('/pools', {
      ...payload,
    });
    if (!res.success || !res.data) throw new Error(res.error?.message || 'Could not create transport pool.');
    return res.data;
  },

  async discoverDrivers(loadKg: number, lat: number, lng: number): Promise<DriverCandidateDto[]> {
    const query = new URLSearchParams({ loadKg: String(loadKg), lat: String(lat), lng: String(lng) });
    const res = await ApiClient.get<{ drivers: DriverCandidateDto[] }>(`/pools/discover-drivers?${query.toString()}`);
    if (!res.success) throw new Error(res.error?.message || 'Could not find nearby drivers.');
    return res.data?.drivers ?? [];
  },

  async requestDrivers(poolId: string, driverIds: string[]): Promise<DriverRequestDto[]> {
    const res = await ApiClient.post<{ requests: DriverRequestDto[] }>(`/pools/${encodeURIComponent(poolId)}/driver-requests`, { driverIds });
    if (!res.success || !res.data) throw new Error(res.error?.message || 'Could not send driver requests.');
    return res.data.requests ?? [];
  },

  async getDriverRequests(poolId: string): Promise<DriverRequestDto[]> {
    const res = await ApiClient.get<DriverRequestDto[]>(`/pools/${encodeURIComponent(poolId)}/driver-requests`);
    if (!res.success) throw new Error(res.error?.message || 'Could not load driver request statuses.');
    return res.data ?? [];
  },

  async getDriverProfile(): Promise<DriverProfileDto | null> {
    const res = await ApiClient.get<DriverProfileDto | null>('/driver/profile');
    if (!res.success) throw new Error(res.error?.message || 'Could not load driver profile.');
    return res.data ?? null;
  },

  async registerDriver(payload: { name: string; phone: string; vehicleType: string; registrationNumber: string; maxCapacityKg: number; serviceRadiusKm: number }): Promise<DriverProfileDto> {
    const res = await ApiClient.post<DriverProfileDto>('/driver/register', payload);
    if (!res.success || !res.data) throw new Error(res.error?.message || 'Could not save driver registration.');
    return res.data;
  },

  async driverHeartbeat(isOnline: boolean, lat?: number, lng?: number): Promise<DriverProfileDto> {
    const res = await ApiClient.post<DriverProfileDto>('/driver/heartbeat', { isOnline, lat, lng });
    if (!res.success || !res.data) throw new Error(res.error?.message || 'Could not update driver availability.');
    return res.data;
  },

  async getDriverInbox(): Promise<DriverRequestDto[]> {
    const res = await ApiClient.get<DriverRequestDto[]>('/driver/requests');
    if (!res.success) throw new Error(res.error?.message || 'Could not load driver requests.');
    return res.data ?? [];
  },

  async getDriverTrips(): Promise<DriverRequestDto[]> {
    const res = await ApiClient.get<DriverRequestDto[]>('/driver/trips');
    if (!res.success) throw new Error(res.error?.message || 'Could not load accepted trips.');
    return res.data ?? [];
  },

  async respondToDriverRequest(requestId: string, accept: boolean): Promise<DriverRequestDto> {
    const res = await ApiClient.post<DriverRequestDto>(`/driver/requests/${encodeURIComponent(requestId)}/respond`, { accept });
    if (!res.success || !res.data) throw new Error(res.error?.message || 'Could not update driver request.');
    return res.data;
  },

  async joinPool(poolId: string, listingId: string, confirmedQuantityKg: number): Promise<unknown> {
    const res = await ApiClient.post(`/pools/${poolId}/join`, { listingId, confirmedQuantityKg });
    if (!res.success) throw new Error(res.error?.message || 'Could not join pool.');
    return res.data;
  },

  async confirmPool(poolId: string): Promise<void> {
    const res = await ApiClient.post(`/pools/${encodeURIComponent(poolId)}/confirm`, {});
    if (!res.success) throw new Error(res.error?.message || 'Could not confirm this pool.');
  },

  async bookTransporter(poolId: string, quotationId: string, vehicleCapacityKg: number): Promise<unknown> {
    const res = await ApiClient.post(`/pools/${encodeURIComponent(poolId)}/book`, { quotationId, vehicleCapacityKg });
    if (!res.success) throw new Error(res.error?.message || 'Could not book this transporter.');
    return res.data;
  },

  async leavePool(poolId: string): Promise<unknown> {
    return ApiClient.post(`/pools/${poolId}/leave`, {});
  },
};
