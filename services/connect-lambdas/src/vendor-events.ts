import { newConversation, type TurnEngine, type VendorCheckManager } from "@klikn/agent";
import { createLogger, t } from "@klikn/shared";
import { z } from "zod";
import { parseConnectEvent, type ConnectEvent, type StringMap } from "./connect-event.js";
import { agentRuntime } from "./runtime.js";
import type { ConversationStore } from "./stores.js";

const logger = createLogger({ bindings: { fn: "vendor-events" } });

const paramsSchema = z.object({ action: z.enum(["answered", "status"]) });

export interface VendorEventDeps {
  vendor: VendorCheckManager;
  conversations: ConversationStore;
  engineFor(phone: string | undefined): Promise<TurnEngine>;
  armCap(contactId: string, seconds: number): Promise<void>;
  vendorQaMaxSeconds: number;
  defaultLanguage: "hi" | "en";
}

/**
 * answered: the shop picked up (vendor flow). Marks the check, caps the call,
 * returns the disclosure. status: the hold loop on the caller's contact polls
 * this until the shop's answers are in or the check failed.
 */
export async function handleVendorEvent(
  event: ConnectEvent,
  deps: VendorEventDeps,
): Promise<StringMap> {
  const params = paramsSchema.parse(event.Details.Parameters ?? {});
  const contactId = event.Details.ContactData.ContactId;

  if (params.action === "answered") {
    const checkId = event.Details.ContactData.Attributes?.checkId;
    if (!checkId) throw new Error("vendor contact has no checkId attribute");
    const check = await deps.vendor.markAnswered(checkId, contactId);
    await deps.armCap(contactId, deps.vendorQaMaxSeconds);
    return { prompt: t(check.language, "vendorDisclose") };
  }

  const state =
    (await deps.conversations.get(contactId)) ??
    newConversation({ contactId, language: deps.defaultLanguage, role: "user" });
  const engine = await deps.engineFor(state.phone);
  const update = await engine.vendorUpdate(state);
  if (update.status !== "pending") await deps.conversations.put(update.state);
  return { status: update.status, say: update.say };
}

export async function handler(input: unknown): Promise<StringMap> {
  const event = parseConnectEvent(input);
  const rt = agentRuntime();
  try {
    const result = await handleVendorEvent(event, {
      vendor: rt.vendor,
      conversations: rt.conversations,
      engineFor: (phone) => rt.engineFor(phone),
      armCap: (contactId, seconds) => rt.cap.arm(contactId, seconds),
      vendorQaMaxSeconds: rt.env.VENDOR_QA_MAX_SECONDS,
      defaultLanguage: rt.env.DEFAULT_LANGUAGE,
    });
    logger.info(
      { contactId: event.Details.ContactData.ContactId, status: result.status ?? "answered" },
      "vendor event",
    );
    return result;
  } catch (error) {
    logger.error(
      {
        contactId: event.Details.ContactData.ContactId,
        err: error instanceof Error ? error.name : "unknown",
        message: error instanceof Error ? error.message : undefined,
      },
      "vendor event failed",
    );
    throw error;
  }
}
