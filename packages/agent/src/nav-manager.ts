import type { LatLng, MapsRuntime, PlaceSummary } from "@klikn/maps";
import type { SupportedLanguage } from "@klikn/shared";
import { condenseStep, isOffRoute } from "./nav-geometry.js";
import { transitionNav } from "./nav-fsm.js";
import type { NavCandidate, NavSession, NavStore } from "./nav-types.js";

const TTL_SECONDS = 6 * 60 * 60;

export interface NavManagerOptions {
  store: NavStore;
  maps: MapsRuntime;
  language: SupportedLanguage;
  offRouteMeters?: number;
}

export class NavManager {
  constructor(private readonly options: NavManagerOptions) {}

  async setDestination(phone: string, text: string): Promise<NavCandidate[]> {
    const candidates = await this.lookup(text);
    const session = emptySession(phone);
    session.destCandidates = candidates;
    session.state = transitionNav(session.state, "propose_dest");
    await this.options.store.put(session);
    return candidates;
  }

  async confirmDestination(phone: string, candidateId: string): Promise<NavSession> {
    const session = await this.require(phone);
    const chosen =
      session.destCandidates.find((item) => item.candidateId === candidateId) ??
      session.destCandidates[0];
    if (!chosen) throw new Error("destination not found");
    session.dest = chosen;
    session.state = transitionNav(session.state, "confirm_dest");
    await this.options.store.put(session);
    return session;
  }

  async nextDestination(phone: string): Promise<NavCandidate | undefined> {
    const session = await this.require(phone);
    const currentId = session.destCandidates[0]?.candidateId;
    session.destCandidates = session.destCandidates.slice(1);
    session.state = transitionNav(session.state, "reject_dest");
    await this.options.store.put(session);
    void currentId;
    return session.destCandidates[0];
  }

  async setLocation(phone: string, landmarkText: string): Promise<NavCandidate[]> {
    const session = (await this.options.store.get(phone)) ?? emptySession(phone);
    const candidates = await this.lookup(landmarkText);
    session.locationCandidates = candidates;
    session.state = transitionNav(session.state, "propose_location");
    await this.options.store.put(session);
    return candidates;
  }

  async confirmLocation(phone: string, candidateId: string): Promise<NavSession> {
    const session = await this.require(phone);
    const chosen =
      session.locationCandidates.find((item) => item.candidateId === candidateId) ??
      session.locationCandidates[0];
    if (!chosen) throw new Error("landmark not found");
    session.position = chosen.position;
    const dest = session.dest?.position;
    if (dest) {
      const offRoute =
        session.polyline.length > 0 &&
        isOffRoute(chosen.position, session.polyline, this.options.offRouteMeters);
      if (session.steps.length === 0 || offRoute) {
        await this.recompute(session, chosen.position, dest);
      }
    }
    session.state = transitionNav(session.state, "confirm_location");
    await this.options.store.put(session);
    return session;
  }

  async nextLocation(phone: string): Promise<NavCandidate | undefined> {
    const session = await this.require(phone);
    session.locationCandidates = session.locationCandidates.slice(1);
    session.state = transitionNav(session.state, "reject_location");
    await this.options.store.put(session);
    return session.locationCandidates[0];
  }

  async nextStep(phone: string): Promise<NavSession> {
    const session = await this.require(phone);
    if (session.stepIndex >= session.steps.length - 1) {
      session.state = transitionNav(session.state, "arrive");
    } else {
      session.stepIndex += 1;
    }
    await this.options.store.put(session);
    return session;
  }

  async repeatStep(phone: string): Promise<NavSession> {
    return this.require(phone);
  }

  async nearestFacility(
    phone: string,
    type: string,
  ): Promise<Array<{ name: string; minutes: number }>> {
    const session = await this.options.store.get(phone);
    const origin = session?.position;
    if (!origin) throw new Error("location unknown");
    const places = (await this.options.maps.provider.searchPlaces(type, this.options.maps.bias))
      .filter((place) => place.position)
      .slice(0, 5);
    if (places.length === 0) return [];
    const matrix = await this.options.maps.provider.routeMatrix(
      [origin],
      places.map((place) => place.position as LatLng),
    );
    const ranked = places
      .map((place, index) => ({
        name: place.name,
        minutes: Math.max(1, Math.round((matrix[0]?.[index]?.durationSec ?? 0) / 60)),
        durationSec: matrix[0]?.[index]?.durationSec ?? Number.POSITIVE_INFINITY,
      }))
      .sort((left, right) => left.durationSec - right.durationSec)
      .slice(0, 2);
    if (this.options.language !== "hi") {
      return ranked.map((item) => ({ name: item.name, minutes: item.minutes }));
    }
    return Promise.all(
      ranked.map(async (item) => ({
        name: await this.options.maps.translate.toHindi(item.name),
        minutes: item.minutes,
      })),
    );
  }

  currentSpoken(session: NavSession): string | undefined {
    return session.steps[session.stepIndex]?.spoken;
  }

  async getSession(phone: string): Promise<NavSession | undefined> {
    return this.options.store.get(phone);
  }

  private async recompute(session: NavSession, origin: LatLng, dest: LatLng): Promise<void> {
    const route = await this.options.maps.provider.route(origin, dest);
    session.polyline = route.polyline.length > 0 ? route.polyline : [origin, dest];
    session.steps = [];
    for (const step of route.steps) {
      const condensed = condenseStep(step.instruction, step.distanceM);
      const spoken =
        this.options.language === "hi"
          ? await this.options.maps.translate.toHindi(condensed)
          : condensed;
      session.steps.push({
        instruction: step.instruction,
        distanceM: step.distanceM,
        spoken,
      });
    }
    session.stepIndex = 0;
  }

  private async lookup(text: string): Promise<NavCandidate[]> {
    const found = await this.options.maps.provider.geocode(text, this.options.maps.bias);
    const withPosition = found.filter((place) => place.position).slice(0, 3);
    return Promise.all(withPosition.map((place) => this.toCandidate(place)));
  }

  private async toCandidate(place: PlaceSummary): Promise<NavCandidate> {
    const name =
      this.options.language === "hi"
        ? await this.options.maps.translate.toHindi(place.name)
        : place.name;
    return {
      candidateId: place.placeId,
      name,
      position: place.position ?? { lat: 0, lng: 0 },
    };
  }

  private async require(phone: string): Promise<NavSession> {
    const session = await this.options.store.get(phone);
    if (!session) throw new Error("nav session missing");
    return session;
  }
}

function emptySession(phone: string): NavSession {
  return {
    phone,
    state: "ASK_DEST",
    destCandidates: [],
    locationCandidates: [],
    steps: [],
    stepIndex: 0,
    polyline: [],
    ttl: Math.floor(Date.now() / 1000) + TTL_SECONDS,
  };
}
