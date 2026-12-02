import crypto from 'crypto';

const OPTIMIZER_BASE_URL = process.env.OPTIMIZER_BASE_URL || process.env.OPTIMIZER_URL || 'http://localhost:8000';
const OPTIMIZER_INTERNAL_TOKEN = process.env.OPTIMIZER_INTERNAL_TOKEN || '';
const DEFAULT_TIMEOUT_MS = 10_000;

export interface VehicleSpec {
  vehicle_id: string;
  capacity_kg: number;
  fixed_cost_inr?: number;
  cost_per_km_inr?: number;
  max_duration_min?: number;
}

export interface MultiVehicleVRPRequest {
  request_id?: string;
  distances_km: Array<Array<number | null>>;
  durations_min: Array<Array<number | null>>;
  demands_kg: number[];
  vehicles: VehicleSpec[];
  depot_index?: number;
  pickup_delivery_pairs?: Array<[number, number]>;
  time_windows_min?: Array<[number, number]>;
  alpha_distance?: number;
  beta_time?: number;
  time_limit_sec?: number;
}

export interface VehicleRoute {
  vehicle_id: string;
  ordered_indices: number[];
  total_distance_km: number;
  total_duration_min: number;
  total_load_kg: number;
  capacity_utilization_pct: number;
}

export interface MultiVehicleVRPResponse {
  request_id: string;
  algorithm_version: string;
  status: 'OPTIMIZED' | 'INFEASIBLE' | 'UNOPTIMIZED';
  objective_value: number | null;
  runtime_ms: number;
  routes: VehicleRoute[];
  unserved_nodes: number[];
  warnings: string[];
  reason?: string;
}

export class OptimizerClientService {
  static async checkHealth(): Promise<{ healthy: boolean; algorithmVersion?: string; error?: string }> {
    try {
      const res = await fetch(`${OPTIMIZER_BASE_URL}/health`, {
        signal: AbortSignal.timeout(3_000),
      });
      if (!res.ok) {
        return { healthy: false, error: `HTTP ${res.status}` };
      }
      const data = (await res.json()) as { status?: string; algorithm_version?: string };
      return {
        healthy: data.status === 'ok',
        algorithmVersion: data.algorithm_version,
      };
    } catch (err: any) {
      return { healthy: false, error: err?.message || 'Optimizer unreachable' };
    }
  }

  static async optimizeMultiVehicleVRP(
    payload: MultiVehicleVRPRequest
  ): Promise<MultiVehicleVRPResponse> {
    const requestId = payload.request_id || crypto.randomUUID();
    const body = { ...payload, request_id: requestId };

    let lastError = 'Optimizer unavailable';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(`${OPTIMIZER_BASE_URL}/optimize-vrp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
        });
        if (!res.ok) {
          lastError = `Optimizer returned HTTP ${res.status}`;
          continue;
        }
        const data = (await res.json()) as MultiVehicleVRPResponse;
        if (!data || (data.status !== 'OPTIMIZED' && data.status !== 'INFEASIBLE')) {
          lastError = 'Invalid optimizer response schema';
          continue;
        }
        return data;
      } catch (err: any) {
        lastError = err?.message || 'Optimizer request failed';
      }
    }

    return {
      request_id: requestId,
      algorithm_version: 'unoptimized-fallback',
      status: 'UNOPTIMIZED',
      objective_value: null,
      runtime_ms: 0,
      routes: [],
      unserved_nodes: [],
      warnings: ['Python OR-Tools optimizer unavailable; route is UNOPTIMIZED.'],
      reason: lastError,
    };
  }

  static async getModelStatus(): Promise<Record<string, unknown>> {
    try {
      const res = await fetch(`${OPTIMIZER_BASE_URL}/models/status`, {
        signal: AbortSignal.timeout(3_000),
      });
      if (!res.ok) {
        return { status: 'UNAVAILABLE', error: `HTTP ${res.status}` };
      }
      return (await res.json()) as Record<string, unknown>;
    } catch (err: any) {
      return { status: 'UNAVAILABLE', error: err?.message || 'Python AI service unreachable' };
    }
  }

  static async predictPrice(payload: {
    commodity: string;
    market: string;
    historical_modal_prices: number[];
    horizon_days?: number;
  }): Promise<{
    status: string;
    commodity: string;
    market: string;
    baseline_naive_inr?: number | null;
    moving_avg_3d_inr?: number | null;
    model_version?: string;
    reason?: string;
  }> {
    try {
      const res = await fetch(`${OPTIMIZER_BASE_URL}/predict/price`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) {
        return {
          status: 'UNAVAILABLE',
          commodity: payload.commodity,
          market: payload.market,
          reason: `Python AI service returned HTTP ${res.status}`,
        };
      }
      return (await res.json()) as any;
    } catch (err: any) {
      return {
        status: 'UNAVAILABLE',
        commodity: payload.commodity,
        market: payload.market,
        reason: err?.message || 'Python AI service unreachable',
      };
    }
  }
}
