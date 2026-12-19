import { describe, expect, it } from "vitest";
import { TtlCache } from "../src/cache.js";
import { GoogleMapsProvider } from "../src/google.js";
import { rankPlaces } from "../src/rank.js";
import type { PlaceSummary } from "../src/types.js";

const sample: PlaceSummary[] = [
  {
    placeId: "far-open",
    name: "Far open shop",
    distanceM: 900,
    rating: 4.1,
    openNow: true,
    address: "Area",
  },
  {
    placeId: "near-closed",
    name: "Near closed shop",
    distanceM: 100,
    rating: 4.9,
    openNow: false,
    address: "Area",
  },
  {
    placeId: "near-open",
    name: "Near open shop",
    distanceM: 200,
    rating: 4.8,
    openNow: true,
    address: "Area",
  },
  {
    placeId: "mid-open",
    name: "Mid open shop",
    distanceM: 400,
    rating: 4.2,
    openNow: true,
    address: "Area",
  },
];

describe("rankPlaces", () => {
  it("prefers open places, then rating, then distance, and keeps three", () => {
    expect(rankPlaces(sample).map((place) => place.placeId)).toEqual([
      "near-open",
      "mid-open",
      "far-open",
    ]);
  });
});

describe("TtlCache", () => {
  it("expires entries after 24 hours", () => {
    let now = 0;
    const cache = new TtlCache(24 * 60 * 60 * 1000, () => now);
    cache.set("k", "v");
    expect(cache.get("k")).toBe("v");
    now = 24 * 60 * 60 * 1000 + 1;
    expect(cache.get("k")).toBeUndefined();
  });
});

describe("GoogleMapsProvider", () => {
  it("maps a text search into place summaries", async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          places: [
            {
              id: "places/abc",
              displayName: { text: "City Plumber" },
              formattedAddress: "Main Road",
              rating: 4.5,
              currentOpeningHours: { openNow: true },
              location: { latitude: 12.97, longitude: 77.59 },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    const provider = new GoogleMapsProvider("test-key", new TtlCache(), fetchImpl);
    const places = await provider.searchPlaces("plumber", {
      position: { lat: 12.97, lng: 77.59 },
    });
    expect(places).toHaveLength(1);
    expect(places[0]?.name).toBe("City Plumber");
    expect(places[0]?.openNow).toBe(true);
    expect(places[0]?.distanceM).toBe(0);
  });
});
