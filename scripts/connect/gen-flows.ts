// Writes the contact flow templates that infra/modules/connect deploys.
// Hindi text comes from packages/shared i18n. Run after changing a flow or a string:
//   npx tsx scripts/connect/gen-flows.ts
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderInboundFlowTemplate } from "../../services/connect-lambdas/src/flows/inbound.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const target = path.join(root, "infra", "modules", "connect", "flows", "inbound.json.tftpl");
mkdirSync(path.dirname(target), { recursive: true });
writeFileSync(target, renderInboundFlowTemplate(), "utf8");
console.log(`Wrote ${path.relative(root, target)}`);
