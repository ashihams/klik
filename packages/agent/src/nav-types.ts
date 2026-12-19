import type { LatLng } from "@klikn/maps";
import type { NavState } from "./nav-fsm.js";

export interface NavCandidate {
  candidateId: string;
  name: string;
  position: LatLng;
}

export interface NavStep {
  instruction: string;
  distanceM: number;
  spoken: string;
}

export interface NavSession {
  phone: string;
  state: NavState;
  destCandidates: NavCandidate[];
  dest?: NavCandidate;
  locationCandidates: NavCandidate[];
  position?: LatLng;
  steps: NavStep[];
  stepIndex: number;
  polyline: LatLng[];
  ttl: number;
}

export interface NavStore {
  put(session: NavSession): Promise<void>;
  get(phone: string): Promise<NavSession | undefined>;
}

export class MemoryNavStore implements NavStore {
  private readonly rows = new Map<string, NavSession>();

  async put(session: NavSession): Promise<void> {
    this.rows.set(session.phone, clone(session));
  }

  async get(phone: string): Promise<NavSession | undefined> {
    const found = this.rows.get(phone);
    return found ? clone(found) : undefined;
  }
}

function clone(session: NavSession): NavSession {
  return {
    ...session,
    destCandidates: session.destCandidates.map((item) => ({
      ...item,
      position: { ...item.position },
    })),
    locationCandidates: session.locationCandidates.map((item) => ({
      ...item,
      position: { ...item.position },
    })),
    dest: session.dest ? { ...session.dest, position: { ...session.dest.position } } : undefined,
    position: session.position ? { ...session.position } : undefined,
    steps: session.steps.map((step) => ({ ...step })),
    polyline: session.polyline.map((point) => ({ ...point })),
  };
}
