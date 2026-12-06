import crypto from 'crypto';
import { RoutePoint } from './roadRouting.service.js';

export interface DemoFarmerStop extends RoutePoint {
  demo: true;
  displayName: string;
  farmLabel: string;
  crop: string;
  provisionalOrder: number;
}

const haversineMeters = (a: [number, number], b: [number, number]) => {
  const rad = (n: number) => n * Math.PI / 180;
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const q = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(q), Math.sqrt(1 - q));
};

export function buildDemoFarmerStops(
  coordinates: number[][],
  routeDistanceKm: number,
  totalCapacityKg: number,
  scenarioKey: string,
  nearbyRoadPaths: number[][][] = [],
): DemoFarmerStop[] {
  if (coordinates.length < 2 || !Number.isFinite(routeDistanceKm) || routeDistanceKm <= 0) return [];
  const count = routeDistanceKm < 120 ? 3 : 4;
  const fractions = count === 3 ? [0.18, 0.42, 0.75] : [0.17, 0.4, 0.63, 0.77];
  const segments: Array<{ a: number[]; b: number[]; start: number; length: number }> = [];
  let cumulative = 0;
  for (let i = 1; i < coordinates.length; i += 1) {
    const a = coordinates[i - 1]; const b = coordinates[i];
    if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || b.length < 2
      || !Number.isFinite(a[0]) || !Number.isFinite(a[1]) || !Number.isFinite(b[0]) || !Number.isFinite(b[1])
      || Math.abs(a[0]) > 180 || Math.abs(b[0]) > 180 || Math.abs(a[1]) > 90 || Math.abs(b[1]) > 90) continue;
    const length = haversineMeters([a[0], a[1]], [b[0], b[1]]);
    if (length <= 0) continue;
    segments.push({ a, b, start: cumulative, length }); cumulative += length;
  }
  if (!segments.length || cumulative <= 0) return [];
  const eachLoad = Math.min(500, Math.floor(Math.max(0, totalCapacityKg) / count));
  if (eachLoad < 1) return [];
  const digest = crypto.createHash('sha256').update(scenarioKey).digest('hex').slice(0, 12);
  return fractions.map((fraction, index) => {
    const target = cumulative * fraction;
    const segment = segments.find((part) => target <= part.start + part.length) || segments[segments.length - 1];
    const ratio = Math.max(0, Math.min(1, (target - segment.start) / segment.length));
    const branch = nearbyRoadPaths[index];
    const branchSegments: Array<{ a: number[]; b: number[]; start: number; length: number }> = [];
    let branchLength = 0;
    if (branch?.length >= 2) {
      for (let pathIndex = 1; pathIndex < branch.length; pathIndex += 1) {
        const a = branch[pathIndex - 1]; const b = branch[pathIndex];
        const length = haversineMeters([a[0], a[1]], [b[0], b[1]]);
        if (!Number.isFinite(length) || length <= 0) continue;
        branchSegments.push({ a, b, start: branchLength, length });
        branchLength += length;
      }
    }
    let latitude: number;
    let longitude: number;
    if (branchSegments.length && branchLength > 0) {
      const branchTarget = branchLength * 0.5;
      const branchSegment = branchSegments.find((part) => branchTarget <= part.start + part.length) || branchSegments[branchSegments.length - 1];
      const branchRatio = (branchTarget - branchSegment.start) / branchSegment.length;
      latitude = branchSegment.a[1] + (branchSegment.b[1] - branchSegment.a[1]) * branchRatio;
      longitude = branchSegment.a[0] + (branchSegment.b[0] - branchSegment.a[0]) * branchRatio;
    } else {
      // If the local area has no distinct ORS alternative, place the demo farm
      // on alternating sides within the verified road snap radius.
      const latitudeOnRoute = segment.a[1] + (segment.b[1] - segment.a[1]) * ratio;
      const longitudeOnRoute = segment.a[0] + (segment.b[0] - segment.a[0]) * ratio;
      const latitudeRad = latitudeOnRoute * Math.PI / 180;
      const tangentX = (segment.b[0] - segment.a[0]) * Math.cos(latitudeRad);
      const tangentY = segment.b[1] - segment.a[1];
      const tangentLength = Math.hypot(tangentX, tangentY) || 1;
      const side = index % 2 === 0 ? 1 : -1;
      const offsetMeters = 260;
      longitude = longitudeOnRoute + side * (-tangentY / tangentLength) * offsetMeters / (111_320 * Math.max(0.2, Math.cos(latitudeRad)));
      latitude = latitudeOnRoute + side * (tangentX / tangentLength) * offsetMeters / 111_320;
    }
    const letter = String.fromCharCode(65 + index);
    return {
      id: `demo-${digest}-${letter.toLowerCase()}`,
      label: `Demo Farmer ${letter}`,
      latitude,
      longitude,
      quantityKg: eachLoad,
      demo: true,
      displayName: `Demo Farmer ${letter}`,
      farmLabel: `Demonstration farm ${letter}`,
      crop: 'Tomato',
      provisionalOrder: index + 1,
    };
  });
}
