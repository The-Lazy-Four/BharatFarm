import { afterEach, describe, expect, it } from 'vitest';
import { demoDriverWorkflow } from '../src/modules/farmer-pooling/demoDriverWorkflow.js';

const values = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => values.set(key, value),
  clear: () => values.clear(),
} });
afterEach(() => globalThis.localStorage.clear());

describe('development demo driver workflow', () => {
  it('creates separate pending requests and requires a manual first acceptance', () => {
    demoDriverWorkflow.addRequests('pool-1', { commodity: 'Tomato' }, [
      { driverId: 'dev-driver-1', name: 'Demo One', vehicleType: 'Mini truck', registrationNumber: 'DEMO-1', maxCapacityKg: 2000 },
      { driverId: 'dev-driver-2', name: 'Demo Two', vehicleType: 'Truck', registrationNumber: 'DEMO-2', maxCapacityKg: 5000 },
    ]);
    const firstInbox = demoDriverWorkflow.getRequests('dev-driver-1');
    const secondInbox = demoDriverWorkflow.getRequests('dev-driver-2');
    expect(firstInbox).toHaveLength(1);
    expect(secondInbox).toHaveLength(1);
    expect(firstInbox[0].status).toBe('pending');
    expect(demoDriverWorkflow.getAcceptedForPool('pool-1')).toBeNull();

    demoDriverWorkflow.respond(firstInbox[0].request_id, true);
    demoDriverWorkflow.respond(secondInbox[0].request_id, true);
    expect(demoDriverWorkflow.getAcceptedForPool('pool-1')?.driver.name).toBe('Demo One');
    expect(demoDriverWorkflow.getRequests('dev-driver-2')[0].status).toBe('rejected');
  });
});
