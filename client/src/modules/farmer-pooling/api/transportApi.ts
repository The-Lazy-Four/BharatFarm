export interface TransportPoolSummary {
  id: string;
  poolCode: string;
  destinationMandiId: string;
  destinationMandiName: string;
  pickupArea: string;
  distanceKm: number | null;
  distanceLabel: string;
  departureDate: string;
  crop: string;
  vehicleType: string;
  vehicleCapacityKg: number;
  confirmedQtyKg: number;
  reservedQtyKg: number;
  remainingQtyKg: number;
  estimatedCostInr: number | null;
  status: string;
  joinEligible?: boolean;
}

export interface MarketRecommendationResult {
  request_id: string;
  model_name: string;
  model_version: string;
  model_mode: string;
  dataset_type: string;
  fallback_used: boolean;
  recommended_market_id: string | null;
  recommended_market_name: string | null;
  expected_net_realization_inr?: number | null;
  reason: string;
}

async function apiFetch<T>(url: string, options?: RequestInit, token?: string): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options?.headers || {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || err.reason || `Request failed (${res.status})`);
  }
  return res.json();
}

export const transportApi = {
  discoverMarketPools: (
    marketId: string,
    params: { lat?: number; lng?: number; radius?: number; extendedRadius?: number },
    token?: string
  ) => {
    const qs = new URLSearchParams();
    if (params.lat !== undefined) qs.set('lat', String(params.lat));
    if (params.lng !== undefined) qs.set('lng', String(params.lng));
    if (params.radius !== undefined) qs.set('radius', String(params.radius));
    if (params.extendedRadius !== undefined) qs.set('extendedRadius', String(params.extendedRadius));
    return apiFetch<{
      marketId: string;
      nearbyPools: TransportPoolSummary[];
      extendedPools: TransportPoolSummary[];
    }>(`/api/transport/markets/${encodeURIComponent(marketId)}/pools?${qs.toString()}`, undefined, token);
  },

  searchPoolByCode: (poolCode: string, token?: string) =>
    apiFetch<TransportPoolSummary>(`/api/transport/pools/by-code/${encodeURIComponent(poolCode)}`, undefined, token),

  validatePickupRoad: (lat: number, lng: number, roadClass = 'secondary', token?: string) =>
    apiFetch<{
      valid: boolean;
      snappedLat?: number;
      snappedLng?: number;
      roadName?: string;
      roadClass?: string;
      snapDistanceM?: number;
      reason?: string;
    }>('/api/transport/validate-pickup', { method: 'POST', body: JSON.stringify({ lat, lng, roadClass }) }, token),

  getRecommendedTransporters: (quantityKg: number, token?: string) =>
    apiFetch<{ transporters: Array<{ id: string; businessName: string; score: number; reason: string }> }>(
      `/api/transport/recommended-transporters?quantityKg=${quantityKg}`,
      undefined,
      token
    ),

  reservePoolCapacity: (poolId: string, quantityKg: number, idempotencyKey: string, token?: string) =>
    apiFetch<{ ok: boolean; reservation_id: string; advanceAmountPaise: number; totalAmountPaise: number }>(
      `/api/transport/pools/${encodeURIComponent(poolId)}/reservations`,
      { method: 'POST', body: JSON.stringify({ quantityKg, idempotencyKey }) },
      token
    ),

  getRlMarketRecommendation: (
    payload: { crop: string; quantityKg: number; candidates: any[] },
    token?: string
  ) =>
    apiFetch<MarketRecommendationResult>(
      '/api/transport/market-recommendations',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),
};
