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
  created_at?: string;
}

export interface TransportPoolDetailDto {
  pool: TransportPoolDto;
  members: Array<{ confirmed_quantity_kg?: number; membership_status?: string }>;
  quotations: Array<Record<string, unknown>>;
}

export const FarmerPoolingService = {
  async getMyListings(): Promise<CropListingDto[]> {
    const res = await ApiClient.get<CropListingDto[]>('/farmer/listings');
    if (!res.success) throw new Error(res.error?.message || 'Could not load crop listings.');
    return res.data ?? [];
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

  async getPools(): Promise<TransportPoolDto[]> {
    const res = await ApiClient.get<TransportPoolDto[]>('/pools');
    return res.data ?? [];
  },

  async getMyPools(): Promise<TransportPoolDto[]> {
    const res = await ApiClient.get<TransportPoolDto[]>('/pools?scope=mine');
    return res.data ?? [];
  },

  async getPool(poolId: string): Promise<TransportPoolDetailDto> {
    const res = await ApiClient.get<TransportPoolDetailDto>(`/pools/${encodeURIComponent(poolId)}`);
    if (!res.success || !res.data) throw new Error(res.error?.message || 'Could not load pool details.');
    return res.data;
  },

  async createPool(
    listingIds: string[],
    destinationMandi: string,
    vehicleCapacityKg: number,
    destinationMandiId?: string,
    idempotencyKey?: string
  ): Promise<{ pool: TransportPoolDto }> {
    const res = await ApiClient.post<{ pool: TransportPoolDto }>('/pools', {
      listingIds,
      destinationMandi,
      destinationMandiId,
      vehicleCapacityKg,
      idempotencyKey,
    });
    if (!res.success || !res.data) throw new Error(res.error?.message || 'Could not create transport pool.');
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
