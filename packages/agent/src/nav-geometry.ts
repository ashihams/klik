import { distanceMeters, type LatLng } from "@klikn/maps";

export const DEFAULT_OFF_ROUTE_METERS = 150;

export function roundDistanceM(distanceM: number): number {
  if (distanceM < 100) return Math.max(10, Math.round(distanceM / 10) * 10);
  return Math.round(distanceM / 50) * 50;
}

export function condenseStep(instruction: string, distanceM: number): string {
  const rounded = roundDistanceM(distanceM);
  const words = instruction.replace(/[.]/g, " ").split(/\s+/).filter(Boolean).slice(0, 10);
  const spoken = `${words.join(" ")} ${rounded} m`.trim();
  return spoken.split(/\s+/).slice(0, 14).join(" ");
}

export function distanceToPolylineM(point: LatLng, line: LatLng[]): number {
  if (line.length === 0) return Number.POSITIVE_INFINITY;
  if (line.length === 1) return distanceMeters(point, line[0] ?? point);
  let best = Number.POSITIVE_INFINITY;
  for (let index = 0; index < line.length - 1; index += 1) {
    const start = line[index];
    const end = line[index + 1];
    if (!start || !end) continue;
    best = Math.min(best, distanceToSegmentM(point, start, end));
  }
  return Math.round(best);
}

export function isOffRoute(
  point: LatLng,
  line: LatLng[],
  maxMeters = DEFAULT_OFF_ROUTE_METERS,
): boolean {
  return distanceToPolylineM(point, line) > maxMeters;
}

function distanceToSegmentM(point: LatLng, start: LatLng, end: LatLng): number {
  const startXY = toXY(start, point.lat);
  const endXY = toXY(end, point.lat);
  const pointXY = toXY(point, point.lat);
  const dx = endXY.x - startXY.x;
  const dy = endXY.y - startXY.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return distanceMeters(point, start);
  const t = Math.max(
    0,
    Math.min(1, ((pointXY.x - startXY.x) * dx + (pointXY.y - startXY.y) * dy) / lengthSq),
  );
  const projected = {
    lat: start.lat + (end.lat - start.lat) * t,
    lng: start.lng + (end.lng - start.lng) * t,
  };
  return distanceMeters(point, projected);
}

function toXY(point: LatLng, originLat: number): { x: number; y: number } {
  const metersPerDegLat = 111_320;
  const metersPerDegLng = 111_320 * Math.cos((originLat * Math.PI) / 180);
  return { x: point.lng * metersPerDegLng, y: point.lat * metersPerDegLat };
}
