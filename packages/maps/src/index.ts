import { AmazonLocationProvider } from "./amazon.js";
import { TtlCache } from "./cache.js";
import { GoogleMapsProvider } from "./google.js";
import { rankPlaces } from "./rank.js";
import type { MapsProvider, PlaceBias, PlaceSummary } from "./types.js";

export { TtlCache, cacheKey } from "./cache.js";
export { distanceMeters, rankPlaces } from "./rank.js";
export { AmazonLocationProvider } from "./amazon.js";
export { GoogleMapsProvider } from "./google.js";
export type {
  LatLng,
  MapsProvider,
  PlaceBias,
  PlaceDetails,
  PlaceSummary,
  RouteMatrixCell,
  RouteResult,
  RouteStep,
} from "./types.js";

// Place names and route steps stay in the provider's language. The Hindi
// system prompt tells the model to say them in Hindi.
export interface MapsRuntime {
  provider: MapsProvider;
  bias: PlaceBias;
}

export function createMapsProvider(options: {
  provider: "amazon" | "google";
  region: string;
  googleKey?: string;
  cache?: TtlCache;
}): MapsProvider {
  const cache = options.cache ?? new TtlCache();
  if (options.provider === "google") {
    if (!options.googleKey) {
      throw new Error("MAPS_GOOGLE_KEY is required when MAPS_PROVIDER=google");
    }
    return new GoogleMapsProvider(options.googleKey, cache);
  }
  return new AmazonLocationProvider(options.region, cache);
}

export async function findRankedPlaces(
  runtime: MapsRuntime,
  query: string,
  nearLandmark?: string,
): Promise<PlaceSummary[]> {
  const bias = await resolveBias(runtime, nearLandmark);
  const found = await runtime.provider.searchPlaces(query, bias);
  return rankPlaces(found, 3);
}

async function resolveBias(runtime: MapsRuntime, nearLandmark?: string): Promise<PlaceBias> {
  if (!nearLandmark) return runtime.bias;
  const hits = await runtime.provider.geocode(nearLandmark, runtime.bias);
  const position = hits[0]?.position ?? runtime.bias.position;
  return { ...runtime.bias, position };
}
