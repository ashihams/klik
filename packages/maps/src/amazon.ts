import {
  GeoPlacesClient,
  GeocodeCommand,
  GetPlaceCommand,
  SearchTextCommand,
} from "@aws-sdk/client-geo-places";
import {
  CalculateRouteMatrixCommand,
  CalculateRoutesCommand,
  GeoRoutesClient,
} from "@aws-sdk/client-geo-routes";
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

const positionSchema = z.tuple([z.number(), z.number()]);

const placeItemSchema = z
  .object({
    PlaceId: z.string().min(1).optional(),
    Title: z.string().optional(),
    Distance: z.number().optional(),
    Position: positionSchema.optional(),
    Address: z.object({ Label: z.string().optional() }).optional(),
    OpeningHours: z.array(z.object({ OpenNow: z.boolean().optional() })).optional(),
    Contacts: z
      .object({
        Phones: z.array(z.object({ Value: z.string().optional() })).optional(),
      })
      .optional(),
  })
  .passthrough();

export class AmazonLocationProvider implements MapsProvider {
  private readonly places: GeoPlacesClient;
  private readonly routes: GeoRoutesClient;

  constructor(
    region: string,
    private readonly cache = new TtlCache(),
  ) {
    this.places = new GeoPlacesClient({ region });
    this.routes = new GeoRoutesClient({ region });
  }

  async searchPlaces(query: string, bias?: PlaceBias): Promise<PlaceSummary[]> {
    const key = cacheKey(["amazon", "search", query, bias]);
    const cached = this.cache.get<PlaceSummary[]>(key);
    if (cached) return cached;
    const response = await withRetry(
      () =>
        this.places.send(
          new SearchTextCommand({
            QueryText: withBiasText(query, bias),
            BiasPosition: toPosition(bias?.position),
            MaxResults: 8,
            AdditionalFeatures: ["Contact"],
            IntendedUse: "Storage",
            Language: "en",
          }),
        ),
      { timeoutMs: 5000, retries: 2 },
    );
    const places = (response.ResultItems ?? [])
      .map((item) => placeItemSchema.parse(item))
      .filter((item) => item.PlaceId)
      .map((item) => toSummary(item, bias?.position));
    this.cache.set(key, places);
    return places;
  }

  async getPlace(placeId: string): Promise<PlaceDetails | undefined> {
    const key = cacheKey(["amazon", "get", placeId]);
    const cached = this.cache.get<PlaceDetails>(key);
    if (cached) return cached;
    const response = await withRetry(
      () =>
        this.places.send(
          new GetPlaceCommand({
            PlaceId: placeId,
            AdditionalFeatures: ["Contact"],
            IntendedUse: "Storage",
          }),
        ),
      { timeoutMs: 5000, retries: 2 },
    );
    if (!response.PlaceId) return undefined;
    const details = toDetails(placeItemSchema.parse({ ...response, PlaceId: response.PlaceId }));
    this.cache.set(key, details);
    return details;
  }

  async geocode(text: string, bias?: PlaceBias): Promise<PlaceSummary[]> {
    const key = cacheKey(["amazon", "geocode", text, bias]);
    const cached = this.cache.get<PlaceSummary[]>(key);
    if (cached) return cached;
    const response = await withRetry(
      () =>
        this.places.send(
          new GeocodeCommand({
            QueryText: withBiasText(text, bias),
            BiasPosition: toPosition(bias?.position),
            MaxResults: 5,
            IntendedUse: "Storage",
          }),
        ),
      { timeoutMs: 5000, retries: 2 },
    );
    const places = (response.ResultItems ?? [])
      .map((item) => placeItemSchema.parse(item))
      .filter((item) => item.PlaceId)
      .map((item) => toSummary(item, bias?.position));
    this.cache.set(key, places);
    return places;
  }

  async route(origin: LatLng, destination: LatLng): Promise<RouteResult> {
    const response = await withRetry(
      () =>
        this.routes.send(
          new CalculateRoutesCommand({
            Origin: [origin.lng, origin.lat],
            Destination: [destination.lng, destination.lat],
            TravelMode: "Pedestrian",
            LegAdditionalFeatures: ["TravelStepInstructions"],
          }),
        ),
      { timeoutMs: 8000, retries: 2 },
    );
    const first = response.Routes?.[0];
    const summary = first?.Summary;
    return {
      distanceM: Math.round(summary?.Distance ?? 0),
      durationSec: Math.round(summary?.Duration ?? 0),
      steps: (first?.Legs ?? []).flatMap((leg) =>
        (leg.PedestrianLegDetails?.TravelSteps ?? []).map((step) => ({
          instruction: step.Instruction ?? "",
          distanceM: Math.round(step.Distance ?? 0),
        })),
      ),
      polyline: (first?.Legs ?? []).flatMap((leg) =>
        (leg.Geometry?.LineString ?? [])
          .filter((pair) => pair.length >= 2)
          .map((pair) => ({ lng: pair[0] ?? 0, lat: pair[1] ?? 0 })),
      ),
    };
  }

  async routeMatrix(origins: LatLng[], destinations: LatLng[]): Promise<RouteMatrixCell[][]> {
    const response = await withRetry(
      () =>
        this.routes.send(
          new CalculateRouteMatrixCommand({
            Origins: origins.map((point) => ({ Position: [point.lng, point.lat] })),
            Destinations: destinations.map((point) => ({ Position: [point.lng, point.lat] })),
            TravelMode: "Pedestrian",
          }),
        ),
      { timeoutMs: 8000, retries: 2 },
    );
    return (response.RouteMatrix ?? []).map((row) =>
      row.map((cell) => ({
        distanceM: cell.Distance ?? null,
        durationSec: cell.Duration ?? null,
      })),
    );
  }
}

function withBiasText(query: string, bias?: PlaceBias): string {
  return [query, bias?.area, bias?.city].filter(Boolean).join(", ");
}

function toPosition(position?: LatLng): [number, number] | undefined {
  return position ? [position.lng, position.lat] : undefined;
}

function toSummary(item: z.infer<typeof placeItemSchema>, bias?: LatLng): PlaceSummary {
  const position = item.Position ? { lng: item.Position[0], lat: item.Position[1] } : undefined;
  return {
    placeId: item.PlaceId ?? "",
    name: item.Title ?? item.Address?.Label ?? item.PlaceId ?? "",
    distanceM: item.Distance ?? (bias && position ? distanceMeters(bias, position) : null),
    rating: null,
    openNow: item.OpeningHours?.[0]?.OpenNow ?? null,
    address: item.Address?.Label ?? "",
    position,
  };
}

function toDetails(item: z.infer<typeof placeItemSchema>): PlaceDetails {
  return {
    ...toSummary(item),
    phone: item.Contacts?.Phones?.[0]?.Value ?? null,
  };
}
