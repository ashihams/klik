import { NavManager, MemoryNavStore } from "@klikn/agent";
import type { LatLng, MapsProvider, MapsRuntime, PlaceSummary } from "@klikn/maps";

const phone = "+919800000010";

const places: Record<string, PlaceSummary[]> = {
  clinic: [place("clinic", "City Clinic", 12.972, 77.595)],
  temple: [
    place("temple-a", "Old Temple", 12.97, 77.59),
    place("temple-b", "New Temple", 12.9704, 77.5904),
  ],
  market: [place("market", "Main Market", 12.9712, 77.592)],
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
        { instruction: "Walk toward the market", distanceM: 120 },
        { instruction: "Continue straight", distanceM: 180 },
        { instruction: "Arrive at the clinic", distanceM: 40 },
      ],
    };
  }
  async routeMatrix() {
    return [[]];
  }
}

const maps: MapsRuntime = {
  provider: new FakeMaps(),
  translate: { toHindi: async (text: string) => text } as MapsRuntime["translate"],
  language: "en",
  bias: {},
};

const nav = new NavManager({ store: new MemoryNavStore(), maps, language: "en" });

await nav.setDestination(phone, "clinic");
await nav.confirmDestination(phone, "clinic");
console.log("destination confirmed: City Clinic");

const temples = await nav.setLocation(phone, "temple");
console.log(`ambiguous landmark candidates: ${temples.map((item) => item.name).join(", ")}`);
const corrected = await nav.nextLocation(phone);
console.log(`wrong-match correction: ${corrected?.name ?? "none"}`);
let session = await nav.confirmLocation(phone, "temple-b");
console.log(`step: ${nav.currentSpoken(session)}`);

session = await nav.nextStep(phone);
console.log(`pahunch gaya -> ${nav.currentSpoken(session)}`);

await nav.setLocation(phone, "market");
session = await nav.confirmLocation(phone, "market");
console.log(`re-anchor market: ${nav.currentSpoken(session)}`);

await nav.setLocation(phone, "clinic");
session = await nav.confirmLocation(phone, "clinic");
console.log(`re-anchor clinic: ${nav.currentSpoken(session)}`);

session = await nav.nextStep(phone);
session = await nav.nextStep(phone);
session = await nav.nextStep(phone);
console.log(`final state: ${session.state}`);
if (session.state !== "ARRIVED") {
  process.exit(1);
}

function place(placeId: string, name: string, lat: number, lng: number): PlaceSummary {
  return {
    placeId,
    name,
    distanceM: null,
    rating: null,
    openNow: null,
    address: name,
    position: { lat, lng },
  };
}
