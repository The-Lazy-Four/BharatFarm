/**
 * Aggregates local farmer-reported crop presence and active listings for Price Risk.
 * Returns aggregates only; never returns farmer names, phone numbers, emails or IDs.
 */
import { getSupabaseAdminClient } from '../config/supabase.js';

export interface LocalCropSupplyContext {
  registeredFarmerCount: number;
  activeListingCount: number;
  confirmedSupplyKg: number;
  weightedFarmgatePriceInrPerKg: number | null;
  geographicResolution: 'radius' | 'district' | 'unavailable';
  radiusKm: number;
  limitations: string[];
}

const CROP_ALIASES: Record<string, string[]> = {
  paddy: ['paddy', 'rice'],
  rice: ['paddy', 'rice'],
  tomato: ['tomato', 'tamatar'],
  potato: ['potato', 'aloo'],
  onion: ['onion', 'pyaz'],
  mustard: ['mustard', 'rapeseed'],
  wheat: ['wheat'],
  maize: ['maize', 'corn'],
  jute: ['jute'],
};

function normalize(value: unknown): string {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function aliasesFor(crop: string): Set<string> {
  const key = normalize(crop);
  const entry = Object.entries(CROP_ALIASES).find(([canonical, aliases]) =>
    [canonical, ...aliases].some((value) => normalize(value) === key),
  );
  return new Set((entry ? [entry[0], ...entry[1]] : [crop]).map(normalize));
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function getLocalCropSupplyContext(input: {
  crop: string;
  district: string;
  state: string;
  latitude?: number | null;
  longitude?: number | null;
  radiusKm?: number;
}): Promise<LocalCropSupplyContext> {
  const empty: LocalCropSupplyContext = {
    registeredFarmerCount: 0,
    activeListingCount: 0,
    confirmedSupplyKg: 0,
    weightedFarmgatePriceInrPerKg: null,
    geographicResolution: 'unavailable',
    radiusKm: input.radiusKm ?? 10,
    limitations: [],
  };
  const db = getSupabaseAdminClient();
  if (!db) {
    return { ...empty, limitations: ['Supabase is unavailable; no farmer aggregates were included.'] };
  }

  const { data: farms, error: farmsError } = await db
    .from('farmer_farms')
    .select('farm_id, farmer_user_id, district, state, latitude, longitude')
    .ilike('district', input.district.trim())
    .ilike('state', input.state.trim())
    .limit(5000);

  if (farmsError) {
    return { ...empty, limitations: [`Could not read registered farms: ${farmsError.message}`] };
  }
  if (!farms?.length) {
    return {
      ...empty,
      geographicResolution: 'district',
      limitations: ['No registered farms matched this district and state.'],
    };
  }

  const radiusKm = input.radiusKm ?? 10;
  const hasOrigin = typeof input.latitude === "number" && Number.isFinite(input.latitude)
    && typeof input.longitude === "number" && Number.isFinite(input.longitude);
  const nearbyFarms = farms.filter((farm: any) => {
    if (!hasOrigin) return true;
    if (!Number.isFinite(Number(farm.latitude)) || !Number.isFinite(Number(farm.longitude))) return false;
    return haversineKm(
      Number(input.latitude), Number(input.longitude),
      Number(farm.latitude), Number(farm.longitude),
    ) <= radiusKm;
  });
  const farmerIds = [...new Set(nearbyFarms.map((farm: any) => String(farm.farmer_user_id)))];
  const farmIds = nearbyFarms.map((farm: any) => String(farm.farm_id));
  if (!farmerIds.length || !farmIds.length) {
    return {
      ...empty,
      geographicResolution: hasOrigin ? 'radius' : 'district',
      limitations: ['No registered farms fell inside the selected geographic scope.'],
    };
  }

  const aliases = aliasesFor(input.crop);
  const { data: profiles, error: profileError } = await db
    .from('profiles')
    .select('id, primary_crops')
    .in('id', farmerIds)
    .limit(5000);
  if (profileError) {
    empty.limitations.push(`Farmer crop declarations unavailable: ${profileError.message}`);
  }

  const cropFarmerIds = new Set<string>();
  for (const profile of profiles ?? []) {
    const crops = Array.isArray((profile as any).primary_crops) ? (profile as any).primary_crops : [];
    if (crops.some((crop: unknown) => aliases.has(normalize(crop)))) {
      cropFarmerIds.add(String((profile as any).id));
    }
  }

  const { data: listings, error: listingError } = await db
    .from('crop_listings')
    .select('listing_id, farmer_user_id, farm_id, commodity, remaining_quantity_kg, farmgate_offer_per_kg, status, pickup_window_end')
    .in('farm_id', farmIds)
    .eq('status', 'ACTIVE')
    .gt('remaining_quantity_kg', 0)
    .gt('pickup_window_end', new Date().toISOString())
    .limit(5000);

  if (listingError) {
    empty.limitations.push(`Active crop listings unavailable: ${listingError.message}`);
  }

  const matchedListings = (listings ?? []).filter((listing: any) =>
    aliases.has(normalize(listing.commodity)),
  );
  const confirmedSupplyKg = matchedListings.reduce(
    (sum: number, listing: any) => sum + Math.max(0, Number(listing.remaining_quantity_kg) || 0), 0,
  );
  const pricedListings = matchedListings.filter((listing: any) =>
    Number(listing.farmgate_offer_per_kg) > 0 && Number(listing.remaining_quantity_kg) > 0,
  );
  const weightedFarmgatePrice = pricedListings.length
    ? pricedListings.reduce((sum: number, listing: any) =>
        sum + Number(listing.farmgate_offer_per_kg) * Number(listing.remaining_quantity_kg), 0,
      ) / pricedListings.reduce((sum: number, listing: any) =>
        sum + Number(listing.remaining_quantity_kg), 0,
      )
    : null;

  const listingFarmerIds = new Set(matchedListings.map((listing: any) => String(listing.farmer_user_id)));
  for (const farmerId of listingFarmerIds) cropFarmerIds.add(farmerId);

  return {
    registeredFarmerCount: cropFarmerIds.size,
    activeListingCount: matchedListings.length,
    confirmedSupplyKg: Math.round(confirmedSupplyKg * 100) / 100,
    weightedFarmgatePriceInrPerKg: weightedFarmgatePrice === null
      ? null : Math.round(weightedFarmgatePrice * 100) / 100,
    geographicResolution: hasOrigin ? 'radius' : 'district',
    radiusKm,
    limitations: [
      'Registered primary-crop declarations indicate crop presence, not confirmed current planting area.',
      'Active listing quantities are current offered inventory, not predicted future harvest.',
      'Farm area is not allocated to a crop unless a crop-specific area record exists.',
      ...(farms.length >= 5000 ? ['Farm query reached its 5,000-row safety cap.'] : []),
      ...empty.limitations,
    ],
  };
}
