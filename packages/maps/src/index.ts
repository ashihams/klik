import { AmazonLocationProvider } from "./amazon.js";
import { TtlCache } from "./cache.js";
import { GoogleMapsProvider } from "./google.js";
import { rankPlaces } from "./rank.js";
import { TranslateHelper } from "./translate.js";
import type { MapsProvider, PlaceBias, PlaceDetails, PlaceSummary } from "./types.js";

export { TtlCache, cacheKey } from "./cache.js";
export { distanceMeters, rankPlaces } from "./rank.js";
export { TranslateHelper } from "./translate.js";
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

export interface MapsRuntime {
  provider: MapsProvider;
  translate: TranslateHelper;
  language: "hi" | "en";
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
  const ranked = rankPlaces(found, 3);
  if (runtime.language !== "hi") return ranked;
  return Promise.all(ranked.map((place) => translatePlace(runtime.translate, place)));
}

export async function getTranslatedPlace(
  runtime: MapsRuntime,
  placeId: string,
): Promise<PlaceDetails | undefined> {
  const place = await runtime.provider.getPlace(placeId);
  if (!place || runtime.language !== "hi") return place;
  const translated = await translatePlace(runtime.translate, place);
  return { ...translated, phone: place.phone };
}

async function resolveBias(runtime: MapsRuntime, nearLandmark?: string): Promise<PlaceBias> {
  if (!nearLandmark) return runtime.bias;
  const hits = await runtime.provider.geocode(nearLandmark, runtime.bias);
  const position = hits[0]?.position ?? runtime.bias.position;
  return { ...runtime.bias, position };
}

async function translatePlace(
  translate: TranslateHelper,
  place: PlaceSummary,
): Promise<PlaceSummary> {
  return {
    ...place,
    name: await translate.toHindi(place.name),
    address: place.address ? await translate.toHindi(place.address) : "",
  };
}
