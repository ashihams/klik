import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { t } from "@klikn/shared";
import { describe, expect, it } from "vitest";
import {
  buildInboundFlow,
  INBOUND_FLOW_VARS,
  renderInboundFlowTemplate,
} from "../src/flows/inbound.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const template = path.join(root, "infra", "modules", "connect", "flows", "inbound.json.tftpl");

interface Action {
  Identifier: string;
  Type: string;
  Parameters: Record<string, unknown>;
  Transitions: { NextAction?: string; Errors?: { NextAction: string; ErrorType: string }[] };
}

const flow = buildInboundFlow("hi") as { Version: string; StartAction: string; Actions: Action[] };

describe("inbound flow", () => {
  it("matches the committed Terraform template (run scripts/connect/gen-flows.ts)", () => {
    expect(readFileSync(template, "utf8").replace(/\r\n/g, "\n")).toBe(renderInboundFlowTemplate());
  });

  it("uses only Terraform placeholders the module passes", () => {
    const found = [...renderInboundFlowTemplate().matchAll(/\$\{(\w+)\}/g)].map((m) => m[1]);
    expect(new Set(found)).toEqual(new Set(INBOUND_FLOW_VARS));
  });

  it("is a valid graph: every transition targets an action and every action has a NoMatchingError branch", () => {
    const ids = new Set(flow.Actions.map((action) => action.Identifier));
    expect(flow.Version).toBe("2019-10-30");
    expect(ids.has(flow.StartAction)).toBe(true);
    for (const action of flow.Actions) {
      const targets = [
        action.Transitions.NextAction,
        ...(action.Transitions.Errors ?? []).map((error) => error.NextAction),
      ].filter(Boolean);
      for (const target of targets) expect(ids.has(target as string)).toBe(true);
      if (action.Type !== "DisconnectParticipant") {
        expect(action.Transitions.Errors?.some((e) => e.ErrorType === "NoMatchingError")).toBe(
          true,
        );
      }
    }
  });

  it("greets once in Hindi with feminine first person, inside the bot block", () => {
    const spoken = flow.Actions.filter((a) => typeof a.Parameters.Text === "string");
    const greetings = spoken.filter((a) => a.Parameters.Text === t("hi", "connectGreeting"));
    expect(greetings).toHaveLength(1);
    expect(greetings[0]?.Type).toBe("ConnectParticipantWithLexBot");
    expect(t("hi", "connectGreeting")).toContain("सकती हूँ");
    expect(t("hi", "connectGreeting")).toContain("9");
    expect(t("hi", "connectGreeting").split(/\s+/).length).toBeLessThanOrEqual(25);
  });
});
