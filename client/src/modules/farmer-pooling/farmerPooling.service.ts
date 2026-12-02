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
  commodity: string;
  target_mandi?: string;
  mandi_id?: string;
  total_required_capacity?: number;
  available_capacity?: number;
  pool_status?: string;
  departure_window_start?: string;
  departure_window_end?: string;
}

export const FarmerPoolingService = {
  async getMyListings(): Promise<CropListingDto[]> {
    const res = await ApiClient.get<CropListingDto[]>('/farmer/listings');
    return res.data ?? [];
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
    return res.data!;
  },

  async cancelListing(listingId: string): Promise<CropListingDto> {
    const res = await ApiClient.post<CropListingDto>(`/farmer/listings/${listingId}/cancel`, {});
    return res.data!;
  },

  async getPools(): Promise<TransportPoolDto[]> {
    const res = await ApiClient.get<TransportPoolDto[]>('/pools');
    return res.data ?? [];
  },

  async joinPool(poolId: string, quantityQuintals: number): Promise<unknown> {
    return ApiClient.post(`/pools/${poolId}/join`, { quantityQuintals });
  },

  async leavePool(poolId: string): Promise<unknown> {
    return ApiClient.post(`/pools/${poolId}/leave`, {});
  },
};
