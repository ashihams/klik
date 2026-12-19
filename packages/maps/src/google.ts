import { withRetry } from "@klikn/shared";
import { z } from "zod";
import { cacheKey, TtlCache } from "./cache.js";
import { distanceMeters } from "./rank.js";
import type {
  LatLng,
  MapsProvider,
  PlaceBias,
  PlaceDetails,
  PlaceSummary,
  RouteMatrixCell,
  RouteResult,
} from "./types.js";

const googlePlaceSchema = z
  .object({
    id: z.string().min(1),
    displayName: z.object({ text: z.string().optional() }).optional(),
    formattedAddress: z.string().optional(),
    rating: z.number().optional(),
    nationalPhoneNumber: z.string().optional(),
    currentOpeningHours: z.object({ openNow: z.boolean().optional() }).optional(),
    location: z.object({ latitude: z.number(), longitude: z.number() }).optional(),
  })
  .passthrough();

export class GoogleMapsProvider implements MapsProvider {
  constructor(
    private readonly apiKey: string,
    private readonly cache = new TtlCache(),
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async searchPlaces(query: string, bias?: PlaceBias): Promise<PlaceSummary[]> {
    const key = cacheKey(["google", "search", query, bias]);
    const cached = this.cache.get<PlaceSummary[]>(key);
    if (cached) return cached;
    const body = {
      textQuery: withBiasText(query, bias),
      maxResultCount: 8,
      locationBias: bias?.position
        ? {
            circle: {
              center: { latitude: bias.position.lat, longitude: bias.position.lng },
              radius: 8000,
            },
          }
        : undefined,
    };
    const json = await this.postJson(
      "https://places.googleapis.com/v1/places:searchText",
      body,
      "places.id,places.displayName,places.formattedAddress,places.rating,places.currentOpeningHours.openNow,places.location",
    );
    const parsed = z.object({ places: z.array(googlePlaceSchema).optional() }).parse(json);
    const places = (parsed.places ?? []).map((place) => toSummary(place, bias?.position));
    this.cache.set(key, places);
    return places;
  }

  async getPlace(placeId: string): Promise<PlaceDetails | undefined> {
    const key = cacheKey(["google", "get", placeId]);
    const cached = this.cache.get<PlaceDetails>(key);
    if (cached) return cached;
    const json = await this.getJson(
      `https://places.googleapis.com/v1/${encodeURIComponent(placeId)}`,
      "id,displayName,formattedAddress,rating,currentOpeningHours.openNow,location,nationalPhoneNumber",
    );
    const place = googlePlaceSchema.parse(json);
    const details = { ...toSummary(place), phone: place.nationalPhoneNumber ?? null };
    this.cache.set(key, details);
    return details;
  }

  async geocode(text: string, bias?: PlaceBias): Promise<PlaceSummary[]> {
    const key = cacheKey(["google", "geocode", text, bias]);
    const cached = this.cache.get<PlaceSummary[]>(key);
    if (cached) return cached;
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("address", withBiasText(text, bias));
    url.searchParams.set("key", this.apiKey);
    const json = await this.fetchJson(url);
    const parsed = z
      .object({
        results: z
          .array(
            z.object({
              place_id: z.string(),
              formatted_address: z.string().optional(),
              geometry: z
                .object({
                  location: z.object({ lat: z.number(), lng: z.number() }),
                })
                .optional(),
            }),
          )
          .optional(),
      })
      .parse(json);
    const places = (parsed.results ?? []).map((result) => {
      const position = result.geometry
        ? { lat: result.geometry.location.lat, lng: result.geometry.location.lng }
        : undefined;
      return {
        placeId: result.place_id,
        name: result.formatted_address ?? result.place_id,
        distanceM: bias?.position && position ? distanceMeters(bias.position, position) : null,
        rating: null,
        openNow: null,
        address: result.formatted_address ?? "",
        position,
      };
    });
    this.cache.set(key, places);
    return places;
  }

  async route(origin: LatLng, destination: LatLng): Promise<RouteResult> {
    const json = await this.postJson(
      "https://routes.googleapis.com/directions/v2:computeRoutes",
      {
        origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
        destination: {
          location: { latLng: { latitude: destination.lat, longitude: destination.lng } },
        },
        travelMode: "WALK",
      },
      "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters",
    );
    const parsed = z
      .object({
        routes: z
          .array(
            z.object({
              distanceMeters: z.number().optional(),
              duration: z.string().optional(),
              polyline: z.object({ encodedPolyline: z.string().optional() }).optional(),
              legs: z
                .array(
                  z.object({
                    steps: z
                      .array(
                        z.object({
                          distanceMeters: z.number().optional(),
                          navigationInstruction: z
                            .object({ instructions: z.string().optional() })
                            .optional(),
                        }),
                      )
                      .optional(),
                  }),
                )
                .optional(),
            }),
          )
          .optional(),
      })
      .parse(json);
    const first = parsed.routes?.[0];
    return {
      distanceM: first?.distanceMeters ?? 0,
      durationSec: parseDurationSec(first?.duration),
      steps: (first?.legs ?? []).flatMap((leg) =>
        (leg.steps ?? []).map((step) => ({
          instruction: step.navigationInstruction?.instructions ?? "",
          distanceM: step.distanceMeters ?? 0,
        })),
      ),
      polyline: decodePolyline(first?.polyline?.encodedPolyline ?? ""),
    };
  }

  async routeMatrix(origins: LatLng[], destinations: LatLng[]): Promise<RouteMatrixCell[][]> {
    const json = await this.postJson(
      "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix",
      {
        origins: origins.map((point) => ({
          waypoint: { location: { latLng: { latitude: point.lat, longitude: point.lng } } },
        })),
        destinations: destinations.map((point) => ({
          waypoint: { location: { latLng: { latitude: point.lat, longitude: point.lng } } },
        })),
        travelMode: "WALK",
      },
      "originIndex,destinationIndex,distanceMeters,duration",
    );
    const rows: RouteMatrixCell[][] = origins.map(() =>
      destinations.map(() => ({ distanceM: null, durationSec: null })),
    );
    const cells = z
      .array(
        z.object({
          originIndex: z.number(),
          destinationIndex: z.number(),
          distanceMeters: z.number().optional(),
          duration: z.string().optional(),
        }),
      )
      .parse(json);
    for (const cell of cells) {
      const row = rows[cell.originIndex];
      if (!row) continue;
      row[cell.destinationIndex] = {
        distanceM: cell.distanceMeters ?? null,
        durationSec: parseDurationSec(cell.duration),
      };
    }
    return rows;
  }

  private async postJson(url: string, body: unknown, fieldMask: string): Promise<unknown> {
    return this.fetchJson(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask": fieldMask,
      },
      body: JSON.stringify(body),
    });
  }

  private async getJson(url: string, fieldMask: string): Promise<unknown> {
    return this.fetchJson(url, {
      headers: {
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask": fieldMask,
      },
    });
  }

  private async fetchJson(url: string | URL, init?: RequestInit): Promise<unknown> {
    return withRetry(
      async () => {
        const response = await this.fetchImpl(url, {
          ...init,
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) {
          throw new Error(`Google Maps HTTP ${response.status}`);
        }
        return (await response.json()) as unknown;
      },
      { timeoutMs: 6000, retries: 2 },
    );
  }
}

function withBiasText(query: string, bias?: PlaceBias): string {
  return [query, bias?.area, bias?.city].filter(Boolean).join(", ");
}

function toSummary(place: z.infer<typeof googlePlaceSchema>, bias?: LatLng): PlaceSummary {
  const position = place.location
    ? { lat: place.location.latitude, lng: place.location.longitude }
    : undefined;
  return {
    placeId: place.id,
    name: place.displayName?.text ?? place.formattedAddress ?? place.id,
    distanceM: bias && position ? distanceMeters(bias, position) : null,
    rating: place.rating ?? null,
    openNow: place.currentOpeningHours?.openNow ?? null,
    address: place.formattedAddress ?? "",
    position,
  };
}

function decodePolyline(encoded: string): Array<{ lat: number; lng: number }> {
  const points: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    const nextLat = nextDelta(encoded, index);
    index = nextLat.index;
    lat += nextLat.delta;
    const nextLng = nextDelta(encoded, index);
    index = nextLng.index;
    lng += nextLng.delta;
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

function nextDelta(encoded: string, start: number): { delta: number; index: number } {
  let result = 0;
  let shift = 0;
  let index = start;
  let byte = 0;
  do {
    byte = encoded.charCodeAt(index) - 63;
    index += 1;
    result |= (byte & 0x1f) << shift;
    shift += 5;
  } while (byte >= 0x20 && index < encoded.length);
  const delta = result & 1 ? ~(result >> 1) : result >> 1;
  return { delta, index };
}

function parseDurationSec(value: string | undefined): number {
  if (!value) return 0;
  const match = /^(\d+)s$/.exec(value);
  return match ? Number(match[1]) : 0;
}
