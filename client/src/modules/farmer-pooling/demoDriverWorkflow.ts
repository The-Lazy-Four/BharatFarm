export interface DemoDriverRequest {
  request_id: string;
  pool_id: string;
  driver_id: string;
  status: 'pending' | 'accepted' | 'rejected';
  expires_at: string;
  pool: Record<string, any>;
  driver: { name: string; vehicle_type: string; registration_number: string; max_capacity_kg: number; is_demo: true };
}

const STORAGE_KEY = 'bharatfarm.demo-driver-requests.v1';

function readAll(): DemoDriverRequest[] {
  if (!import.meta.env.DEV) return [];
  try { return JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) || '[]'); } catch { return []; }
}

function writeAll(requests: DemoDriverRequest[]) {
  if (import.meta.env.DEV) globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(requests));
}

export const demoDriverWorkflow = {
  isDemoDriverId: (driverId: string) => import.meta.env.DEV && driverId.startsWith('dev-driver-'),
  addRequests: (poolId: string, pool: Record<string, any>, drivers: Array<Record<string, any>>) => {
    const all = readAll();
    const expiry = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
    for (const driver of drivers) {
      if (!demoDriverWorkflow.isDemoDriverId(String(driver.driverId))) continue;
      const requestId = `${poolId}:${driver.driverId}`;
      if (all.some((request) => request.request_id === requestId)) continue;
      all.unshift({ request_id: requestId, pool_id: poolId, driver_id: driver.driverId, status: 'pending', expires_at: expiry, pool,
        driver: { name: driver.name, vehicle_type: driver.vehicleType, registration_number: driver.registrationNumber || 'DEMO-VEHICLE', max_capacity_kg: driver.maxCapacityKg, is_demo: true } });
    }
    writeAll(all);
  },
  getRequests: (driverId?: string) => readAll().filter((request) => !driverId || request.driver_id === driverId),
  respond: (requestId: string, accept: boolean) => {
    const all = readAll();
    const selected = all.find((request) => request.request_id === requestId);
    if (!selected || selected.status !== 'pending') return selected ?? null;
    if (accept && all.some((request) => request.pool_id === selected.pool_id && request.status === 'accepted')) {
      selected.status = 'rejected';
    } else selected.status = accept ? 'accepted' : 'rejected';
    writeAll(all);
    return selected;
  },
  getAcceptedForPool: (poolId: string) => readAll().find((request) => request.pool_id === poolId && request.status === 'accepted') ?? null,
};
