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
import {
  buildReminderFlow,
  REMINDER_FLOW_VARS,
  renderReminderFlowTemplate,
} from "../src/flows/reminder.js";
import {
  buildVendorFlow,
  renderVendorFlowTemplate,
  VENDOR_FLOW_VARS,
} from "../src/flows/vendor.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const flowsDir = path.join(root, "infra", "modules", "connect", "flows");

interface Action {
  Identifier: string;
  Type: string;
  Parameters: Record<string, unknown>;
  Transitions: {
    NextAction?: string;
    Conditions?: { NextAction: string; Condition: { Operands: string[] } }[];
    Errors?: { NextAction: string; ErrorType: string }[];
  };
}

interface Flow {
  Version: string;
  StartAction: string;
  Actions: Action[];
}

const flows = [
  {
    name: "inbound",
    flow: buildInboundFlow("hi") as Flow,
    render: renderInboundFlowTemplate,
    vars: INBOUND_FLOW_VARS,
  },
  {
    name: "vendor",
    flow: buildVendorFlow() as Flow,
    render: renderVendorFlowTemplate,
    vars: VENDOR_FLOW_VARS,
  },
  {
    name: "reminder",
    flow: buildReminderFlow() as Flow,
    render: renderReminderFlowTemplate,
    vars: REMINDER_FLOW_VARS,
  },
] as const;

describe.each(flows)("$name flow", ({ name, flow, render, vars }) => {
  it("matches the committed Terraform template (run scripts/connect/gen-flows.ts)", () => {
    const file = path.join(flowsDir, `${name}.json.tftpl`);
    expect(readFileSync(file, "utf8").replace(/\r\n/g, "\n")).toBe(render());
  });

  it("uses only Terraform placeholders the module passes", () => {
    const found = [...render().matchAll(/\$\{(\w+)\}/g)].map((m) => m[1]);
    expect(new Set(found)).toEqual(new Set(vars));
  });

  it("is a valid graph with an error branch on every action", () => {
    const ids = new Set(flow.Actions.map((action) => action.Identifier));
    expect(flow.Version).toBe("2019-10-30");
    expect(ids.has(flow.StartAction)).toBe(true);
    expect(ids.size).toBe(flow.Actions.length);
    for (const action of flow.Actions) {
      const targets = [
        action.Transitions.NextAction,
        ...(action.Transitions.Conditions ?? []).map((c) => c.NextAction),
        ...(action.Transitions.Errors ?? []).map((e) => e.NextAction),
      ].filter(Boolean);
      for (const target of targets) expect(ids.has(target as string)).toBe(true);
      if (action.Type !== "DisconnectParticipant") {
        expect(action.Transitions.Errors?.some((e) => e.ErrorType === "NoMatchingError")).toBe(
          true,
        );
      }
    }
  });
});

describe("inbound flow behaviour", () => {
  const flow = flows[0].flow;
  const byType = (type: string) => flow.Actions.filter((a) => a.Type === type);

  it("greets once, inside the first bot block, in under 25 words with press 9", () => {
    const greetings = flow.Actions.filter((a) => a.Parameters.Text === t("hi", "greeting"));
    expect(greetings).toHaveLength(1);
    expect(greetings[0]?.Type).toBe("ConnectParticipantWithLexBot");
    expect(t("hi", "greeting")).toContain("9");
    expect(t("hi", "greeting").split(/\s+/).length).toBeLessThanOrEqual(25);
  });

  it("branches on the Lex action attribute to transfer, hold and hangup", () => {
    const compare = flow.Actions.find(
      (a) =>
        a.Type === "Compare" && a.Parameters.ComparisonValue === "$.Lex.SessionAttributes.action",
    );
    const operands = compare?.Transitions.Conditions?.map((c) => c.Condition.Operands[0]);
    expect(operands).toEqual(["transfer", "hold", "hangup"]);
  });

  it("transfers only to the number the code hook approved, with a ring limit", () => {
    const [transfer] = byType("TransferParticipantToThirdParty");
    expect(transfer?.Parameters.ThirdPartyPhoneNumber).toBe("$.Lex.SessionAttributes.transferTo");
    expect(transfer?.Parameters.ThirdPartyConnectionTimeLimitSeconds).toBe(
      "${transfer_ring_seconds}",
    );
  });

  it("caps the hold loop and every bot block allows barge-in", () => {
    const loops = byType("Loop").map((a) => Number(a.Parameters.LoopCount));
    expect(Math.max(...loops)).toBeLessThanOrEqual(40);
    for (const bot of byType("ConnectParticipantWithLexBot")) {
      const attrs = bot.Parameters.LexSessionAttributes as Record<string, string>;
      expect(attrs["x-amz-lex:allow-interrupt:*:*"]).toBe("true");
      expect(attrs.contactId).toBe("$.ContactId");
      expect(attrs.role).toBe("user");
    }
  });
});

describe("outbound flows", () => {
  it("vendor flow runs the bot as the vendor role for the check", () => {
    const bot = flows[1].flow.Actions.find((a) => a.Type === "ConnectParticipantWithLexBot");
    const attrs = bot?.Parameters.LexSessionAttributes as Record<string, string>;
    expect(attrs.role).toBe("vendor");
    expect(attrs.checkId).toBe("$.Attributes.checkId");
    expect(bot?.Parameters.Text).toBe("$.External.prompt");
  });

  it("reminder flow reads the prompt and reports 1, 2 or none", () => {
    const actions = flows[2].flow.Actions;
    const input = actions.find((a) => a.Type === "GetParticipantInput");
    expect(input?.Parameters.Text).toBe("$.Attributes.prompt");
    expect(input?.Transitions.Conditions?.map((c) => c.Condition.Operands[0])).toEqual([
      "1",
      "2",
      "9",
    ]);
    const digits = actions
      .filter((a) => a.Type === "InvokeLambdaFunction")
      .map((a) => (a.Parameters.LambdaInvocationAttributes as Record<string, string>).digit);
    expect(digits).toEqual(["1", "2", "none"]);
  });
});
