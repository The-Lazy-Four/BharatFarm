import { getSupabaseAdminClient } from '../../config/supabase.js';

export interface PoolOpenNotificationPayload {
  poolId: string;
  poolCode: string;
  mandiName: string;
  pickupArea: string;
  crop: string;
  vehicleType: string;
  remainingKg: number;
  departureDate: string;
  estimatedCostInr?: number;
}

export async function notifyNearbyFarmersForOpenPool(
  farmerUserIds: string[],
  payload: PoolOpenNotificationPayload
): Promise<{ sent: number }> {
  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin || farmerUserIds.length === 0) {
    return { sent: 0 };
  }

  const rows = farmerUserIds.map((userId) => ({
    user_id: userId,
    type: 'POOL_OPEN_NEARBY',
    title: `Shared Pool ${payload.poolCode} Open to ${payload.mandiName}`,
    body: `${payload.crop} • ${payload.vehicleType} • ${payload.remainingKg} kg available • Departs ${payload.departureDate}`,
    pool_id: payload.poolId,
    pool_code: payload.poolCode,
    deep_link: `/transport/pools/${payload.poolId}`,
    metadata: {
      pickup_area: payload.pickupArea,
      estimated_cost_inr: payload.estimatedCostInr ?? null,
    },
    idempotency_key: `pool_open_${payload.poolId}_${userId}`,
  }));

  const { error, data } = await supabaseAdmin
    .from('notifications')
    .upsert(rows, { onConflict: 'user_id,idempotency_key', ignoreDuplicates: true })
    .select('id');

  if (error) {
    return { sent: 0 };
  }
  return { sent: data?.length ?? 0 };
}
