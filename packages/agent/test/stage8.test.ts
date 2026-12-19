import { describe, expect, it } from "vitest";
import type { LatLng, MapsProvider, MapsRuntime, PlaceSummary } from "@klikn/maps";
import { NavManager } from "../src/nav-manager.js";
import { condenseStep, distanceToPolylineM, isOffRoute } from "../src/nav-geometry.js";
import { transitionNav } from "../src/nav-fsm.js";
import { MemoryNavStore } from "../src/nav-types.js";
import { runTool } from "../src/tools.js";

const phone = "+919800000010";

const places: Record<string, PlaceSummary[]> = {
  clinic: [
    {
      placeId: "clinic",
      name: "City Clinic",
      distanceM: 400,
      rating: null,
      openNow: null,
      address: "Clinic Road",
      position: { lat: 12.972, lng: 77.595 },
    },
  ],
  temple: [
    {
      placeId: "temple-a",
      name: "Old Temple",
      distanceM: 80,
      rating: null,
      openNow: null,
      address: "Temple Street",
      position: { lat: 12.97, lng: 77.59 },
    },
    {
      placeId: "temple-b",
      name: "New Temple",
      distanceM: 90,
      rating: null,
      openNow: null,
      address: "Temple Street",
      position: { lat: 12.9704, lng: 77.5904 },
    },
  ],
  market: [
    {
      placeId: "market",
      name: "Main Market",
      distanceM: 200,
      rating: null,
      openNow: null,
      address: "Market Road",
      position: { lat: 12.9712, lng: 77.592 },
    },
  ],
  pharmacy: [
    {
      placeId: "pharm-1",
      name: "Near Pharmacy",
      distanceM: 50,
      rating: null,
      openNow: true,
      address: "Lane",
      position: { lat: 12.9705, lng: 77.5905 },
    },
    {
      placeId: "pharm-2",
      name: "Far Pharmacy",
      distanceM: 300,
      rating: null,
      openNow: true,
      address: "Road",
      position: { lat: 12.973, lng: 77.596 },
    },
  ],
};

class FakeMaps implements MapsProvider {
  async searchPlaces(query: string): Promise<PlaceSummary[]> {
    return places[query] ?? [];
  }
  async getPlace(): Promise<undefined> {
    return undefined;
  }
  async geocode(text: string): Promise<PlaceSummary[]> {
    return places[text] ?? [];
  }
  async route(origin: LatLng, destination: LatLng) {
    return {
      distanceM: 400,
      durationSec: 300,
      polyline: [origin, destination],
      steps: [
        {
          instruction: "Walk toward the market gate and keep the temple on your left",
          distanceM: 120,
        },
        { instruction: "Continue straight past the bus stop", distanceM: 180 },
        { instruction: "Arrive at the clinic", distanceM: 40 },
      ],
    };
  }
  async routeMatrix(_origins: LatLng[], destinations: LatLng[]) {
    return [
      destinations.map((_, index) => ({
        distanceM: 80 + index * 200,
        durationSec: 60 + index * 180,
      })),
    ];
  }
}

function runtime(): MapsRuntime {
  return {
    provider: new FakeMaps(),
    translate: { toHindi: async (text: string) => text } as MapsRuntime["translate"],
    language: "en",
    bias: {},
  };
}

describe("stage 8 navigation", () => {
  it("condenses a step to under 15 words and rounds distance", () => {
    const spoken = condenseStep(
      "Walk toward the market gate and keep the old temple on your left side now",
      123,
    );
    expect(spoken.split(/\s+/).length).toBeLessThan(15);
    expect(spoken).toContain("100 m");
  });

  it("measures distance to a polyline and flags a 150 m off-route point", () => {
    const line = [
      { lat: 12.97, lng: 77.59 },
      { lat: 12.972, lng: 77.595 },
    ];
    expect(distanceToPolylineM({ lat: 12.971, lng: 77.5925 }, line)).toBeLessThan(150);
    expect(isOffRoute({ lat: 12.98, lng: 77.61 }, line, 150)).toBe(true);
  });

  it("moves the nav FSM through destination, landmark, guiding, and arrived", () => {
    expect(transitionNav("ASK_DEST", "propose_dest")).toBe("CONFIRM_DEST");
    expect(transitionNav("CONFIRM_DEST", "confirm_dest")).toBe("ASK_LANDMARK");
    expect(transitionNav("ASK_LANDMARK", "propose_location")).toBe("CONFIRM_LANDMARK");
    expect(transitionNav("CONFIRM_LANDMARK", "confirm_location")).toBe("GUIDING");
    expect(transitionNav("GUIDING", "arrive")).toBe("ARRIVED");
  });

  it("runs a 3-landmark walk with an ambiguous landmark and a wrong-match correction", async () => {
    const nav = new NavManager({
      store: new MemoryNavStore(),
      maps: runtime(),
      language: "en",
    });
    const dest = (await runTool("set_destination", { text: "clinic" }, { nav, phone })) as {
      pendingAction: { type: string; candidateId: string };
    };
    expect(dest.pendingAction.type).toBe("confirm_destination");
    await nav.confirmDestination(phone, dest.pendingAction.candidateId);

    const landmark = (await runTool(
      "set_location",
      { landmarkText: "temple" },
      { nav, phone },
    )) as {
      candidates: Array<{ candidateId: string }>;
      pendingAction: { candidateId: string };
    };
    expect(landmark.candidates).toHaveLength(2);
    const corrected = await nav.nextLocation(phone);
    expect(corrected?.candidateId).toBe("temple-b");
    const afterTemple = await nav.confirmLocation(phone, "temple-b");
    expect(afterTemple.state).toBe("GUIDING");
    expect(afterTemple.steps[0]?.spoken.split(/\s+/).length).toBeLessThan(15);

    await nav.nextStep(phone);
    await nav.setLocation(phone, "market");
    await nav.confirmLocation(phone, "market");
    await nav.nextStep(phone);
    await nav.setLocation(phone, "clinic");
    const last = await nav.confirmLocation(phone, "clinic");
    const arrived = await nav.nextStep(phone);
    await nav.nextStep(phone);
    const done = await nav.nextStep(phone);
    expect(last.state).toBe("GUIDING");
    expect(arrived.stepIndex).toBeGreaterThan(0);
    expect(done.state).toBe("ARRIVED");
  });

  it("returns the closest two facilities with minutes", async () => {
    const nav = new NavManager({
      store: new MemoryNavStore(),
      maps: runtime(),
      language: "en",
    });
    await nav.setDestination(phone, "clinic");
    await nav.confirmDestination(phone, "clinic");
    await nav.setLocation(phone, "temple");
    await nav.confirmLocation(phone, "temple-b");
    const nearest = (await runTool("nearest_facility", { type: "pharmacy" }, { nav, phone })) as {
      facilities: Array<{ name: string; minutes: number }>;
    };
    expect(nearest.facilities).toHaveLength(2);
    expect(nearest.facilities[0]?.name).toBe("Near Pharmacy");
  });
});
