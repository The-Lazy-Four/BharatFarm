import { RoadMatrix, RoutePoint } from './roadRouting.service.js';

export interface ExactPickupResult {
  status: 'OPTIMIZED' | 'INFEASIBLE';
  orderedStops: RoutePoint[];
  distanceKm: number | null;
  durationMin: number | null;
  evaluatedPermutations: number;
  candidates: Array<{ orderedStops: RoutePoint[]; distanceKm: number; durationMin: number }>;
  reason?: string;
}

export function* permutations<T>(items: T[]): Generator<T[]> {
  if (items.length <= 1) { yield [...items]; return; }
  for (let i = 0; i < items.length; i += 1) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const tail of permutations(rest)) yield [items[i], ...tail];
  }
}

export function optimizeExactPickupOrder(
  origin: RoutePoint,
  stops: RoutePoint[],
  destination: RoutePoint,
  matrix: RoadMatrix,
  vehicleCapacityKg: number,
): ExactPickupResult {
  const totalLoad = stops.reduce((sum, stop) => sum + Number(stop.quantityKg || 0), 0);
  if (!stops.length) return { status: 'INFEASIBLE', orderedStops: [], distanceKm: null, durationMin: null, evaluatedPermutations: 0, candidates: [], reason: 'No reachable pickup stops.' };
  if (stops.some((stop) => !Number.isFinite(Number(stop.quantityKg)) || Number(stop.quantityKg) <= 0)) {
    return { status: 'INFEASIBLE', orderedStops: [], distanceKm: null, durationMin: null, evaluatedPermutations: 0, candidates: [], reason: 'Pickup quantities must be positive.' };
  }
  if (totalLoad > vehicleCapacityKg) return { status: 'INFEASIBLE', orderedStops: [], distanceKm: null, durationMin: null, evaluatedPermutations: 0, candidates: [], reason: `Cargo ${totalLoad} kg exceeds vehicle capacity ${vehicleCapacityKg} kg.` };

  // Matrix order is [origin, stops..., destination].
  const candidates: Array<{ orderedStops: RoutePoint[]; distanceKm: number; durationMin: number }> = [];
  let evaluated = 0;
  for (const order of permutations(stops)) {
    const indices = [0, ...order.map((stop) => 1 + stops.findIndex((candidate) => candidate.id === stop.id)), stops.length + 1];
    let distance = 0; let duration = 0; let feasible = true;
    for (let i = 0; i < indices.length - 1; i += 1) {
      const from = indices[i]; const to = indices[i + 1];
      const edgeDistance = matrix.distancesKm[from]?.[to];
      const edgeDuration = matrix.durationsMin[from]?.[to];
      if (edgeDistance == null || edgeDuration == null || !Number.isFinite(edgeDistance) || !Number.isFinite(edgeDuration)) { feasible = false; break; }
      distance += edgeDistance; duration += edgeDuration;
    }
    if (!feasible) continue;
    evaluated += 1;
    candidates.push({ orderedStops: order, distanceKm: distance, durationMin: duration });
  }
  if (!candidates.length) return { status: 'INFEASIBLE', orderedStops: [], distanceKm: null, durationMin: null, evaluatedPermutations: evaluated, candidates: [], reason: 'No feasible road-connected pickup sequence.' };
  candidates.sort((a, b) => a.distanceKm - b.distanceKm || a.durationMin - b.durationMin);
  for (let start = 0; start < candidates.length;) {
    let end = start + 1;
    while (end < candidates.length && candidates[end].distanceKm - candidates[start].distanceKm <= 0.01) end += 1;
    candidates.splice(start, end - start, ...candidates.slice(start, end).sort((a, b) => a.durationMin - b.durationMin || a.distanceKm - b.distanceKm));
    start = end;
  }
  const best = candidates[0];
  return { status: 'OPTIMIZED', orderedStops: best.orderedStops, distanceKm: best.distanceKm, durationMin: best.durationMin, evaluatedPermutations: evaluated, candidates };
}
