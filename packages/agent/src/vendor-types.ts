import type { VendorState } from "./vendor-fsm.js";

export interface VendorAnswers {
  available: "yes" | "no" | "unclear";
  price: string | null;
  delivery: "yes" | "no" | "unclear";
  eta: string | null;
  notes: string;
  confidence: number;
}

export interface VendorCandidate {
  placeId: string;
  name: string;
  phone: string | null;
}

export interface VendorCheck {
  checkId: string;
  phone: string;
  query: string;
  language: "hi" | "en";
  candidates: VendorCandidate[];
  chosenPlaceId: string;
  userContactId: string;
  vendorContactId?: string;
  vendorNumber?: string;
  dialedAt?: number;
  answeredAt?: number;
  answers?: VendorAnswers;
  status: VendorState;
  ttl: number;
}

export type PendingAction =
  | {
      type: "propose_vendor_check" | "bridge_to_vendor";
      checkId: string;
      promptKey: "confirmVendorCheck" | "confirmBridge";
    }
  | {
      type: "call_contact";
      contactId: string;
      candidates: Array<{ contactId: string; name: string; relation: string; number: string }>;
      index: number;
      promptKey: "confirmCallContact";
      promptVars: { name: string };
    }
  | {
      type: "emergency";
      contactId: string;
      number: string;
      name: string;
      promptKey: "confirmEmergency";
    }
  | {
      type: "create_reminder";
      reminderId: string;
      text: string;
      fireAtUtc: string;
      when: string;
      promptKey: "confirmReminder";
      promptVars: { text: string; when: string };
    }
  | {
      type: "cancel_reminder";
      reminderId: string;
      promptKey: "confirmCancelReminder";
    }
  | {
      type: "confirm_destination";
      candidateId: string;
      candidates: Array<{ candidateId: string; name: string }>;
      index: number;
      promptKey: "confirmDestination";
      promptVars: { name: string };
    }
  | {
      type: "confirm_location";
      candidateId: string;
      candidates: Array<{ candidateId: string; name: string }>;
      index: number;
      promptKey: "confirmLandmark";
      promptVars: { name: string };
    };

export interface VendorStore {
  put(check: VendorCheck): Promise<void>;
  get(checkId: string): Promise<VendorCheck | undefined>;
}

export class MemoryVendorStore implements VendorStore {
  private readonly byId = new Map<string, VendorCheck>();

  async put(check: VendorCheck): Promise<void> {
    this.byId.set(check.checkId, structuredClone(check));
  }

  async get(checkId: string): Promise<VendorCheck | undefined> {
    const found = this.byId.get(checkId);
    return found ? structuredClone(found) : undefined;
  }
}
