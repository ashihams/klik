// Writes the contact flow templates that infra/modules/connect deploys.
// Hindi text comes from packages/shared i18n. Run after changing a flow or a string:
//   npx tsx scripts/connect/gen-flows.ts
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { t } from "../../packages/shared/src/i18n.js";
import { renderInboundFlowTemplate } from "../../services/connect-lambdas/src/flows/inbound.js";
import { renderReminderFlowTemplate } from "../../services/connect-lambdas/src/flows/reminder.js";
import { renderVendorFlowTemplate } from "../../services/connect-lambdas/src/flows/vendor.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const dir = path.join(root, "infra", "modules", "connect", "flows");
mkdirSync(dir, { recursive: true });

const templates: Record<string, string> = {
  "inbound.json.tftpl": renderInboundFlowTemplate(),
  "vendor.json.tftpl": renderVendorFlowTemplate(),
  "reminder.json.tftpl": renderReminderFlowTemplate(),
};

for (const [name, body] of Object.entries(templates)) {
  const target = path.join(dir, name);
  writeFileSync(target, body, "utf8");
  console.log(`Wrote ${path.relative(root, target)}`);
}

// Lex speaks the slot prompt only if the code hook returns no message.
const prompts = path.join(dir, "..", "slot-prompts.json");
const slotPrompts = { hi_IN: t("hi", "notUnderstood"), en_IN: t("en", "notUnderstood") };
writeFileSync(prompts, `${JSON.stringify(slotPrompts, null, 2)}\n`, "utf8");
console.log(`Wrote ${path.relative(root, prompts)}`);
