import type { LatLng, PlaceSummary } from "./types.js";

export function distanceMeters(from: LatLng, to: LatLng): number {
  const earthM = 6_371_000;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * earthM * Math.asin(Math.min(1, Math.sqrt(a))));
}

export function rankPlaces(places: PlaceSummary[], limit = 3): PlaceSummary[] {
  return [...places]
    .sort((left, right) => {
      const open = Number(right.openNow === true) - Number(left.openNow === true);
      if (open !== 0) return open;
      const rating = (right.rating ?? 0) - (left.rating ?? 0);
      if (rating !== 0) return rating;
      return (
        (left.distanceM ?? Number.POSITIVE_INFINITY) - (right.distanceM ?? Number.POSITIVE_INFINITY)
      );
    })
    .slice(0, limit);
}

function toRad(value: number): number {
  return (value * Math.PI) / 180;
}
