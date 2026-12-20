import { describe, expect, it } from "vitest";
import type { MapsRuntime } from "@klikn/maps";
import { runTool } from "../src/tools.js";

const runtime: MapsRuntime = {
  bias: { city: "Demo City", area: "Demo Area" },
  provider: {
    searchPlaces: async () => [
      {
        placeId: "p1",
        name: "One",
        distanceM: 100,
        rating: 4,
        openNow: true,
        address: "A",
      },
      {
        placeId: "p2",
        name: "Two",
        distanceM: 200,
        rating: 5,
        openNow: true,
        address: "B",
      },
      {
        placeId: "p3",
        name: "Three",
        distanceM: 300,
        rating: 3,
        openNow: true,
        address: "C",
      },
      {
        placeId: "p4",
        name: "Four",
        distanceM: 50,
        rating: 1,
        openNow: false,
        address: "D",
      },
    ],
    getPlace: async (placeId: string) => ({
      placeId,
      name: "One",
      distanceM: 100,
      rating: 4,
      openNow: true,
      address: "A",
      phone: "+910000000000",
    }),
    geocode: async () => [],
    route: async () => ({ distanceM: 0, durationSec: 0, steps: [], polyline: [] }),
    routeMatrix: async () => [],
  },
};

describe("stage 4 tools", () => {
  it("returns at most three ranked places", async () => {
    const result = (await runTool("find_places", { query: "plumber" }, { maps: runtime })) as {
      ok: boolean;
      places: Array<{ placeId: string }>;
    };
    expect(result.ok).toBe(true);
    expect(result.places).toHaveLength(3);
    expect(result.places.map((place) => place.placeId)).toEqual(["p2", "p1", "p3"]);
  });

  it("passes provider place names through unchanged", async () => {
    const result = (await runTool("find_places", { query: "plumber" }, { maps: runtime })) as {
      places: Array<{ name: string; address: string }>;
    };
    expect(result.places.map((place) => place.name)).toEqual(["Two", "One", "Three"]);
    expect(result.places[0]?.address).toBe("B");
  });

  it("returns place details from get_place", async () => {
    const result = (await runTool("get_place", { placeId: "p1" }, { maps: runtime })) as {
      ok: boolean;
      place: { phone: string };
    };
    expect(result.place.phone).toBe("+910000000000");
  });
});
