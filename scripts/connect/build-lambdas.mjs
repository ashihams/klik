// Bundles the Amazon Connect Lambdas into dist/connect-lambdas/<name>.zip,
// the paths infra/environments/connect reads.
import { mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = path.join(root, "dist", "connect-lambdas");
const src = path.join(root, "services", "connect-lambdas", "src");
mkdirSync(out, { recursive: true });

function quoteWin(value) {
  if (process.platform !== "win32") return value;
  if (!/[\s"]/u.test(value)) return value;
  return `"${value.replace(/"/g, '\\"')}"`;
}

function run(command, args) {
  const result = spawnSync(quoteWin(command), args.map(quoteWin), {
    cwd: root,
    stdio: "inherit",
    shell: true,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const functions = [
  "profile-lookup",
  "agent-turn",
  "vendor-events",
  "reminder-result",
  "reminder-worker",
];

for (const name of functions) {
  const work = path.join(out, name);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  run("npx", [
    "esbuild",
    path.join(src, `${name}.ts`),
    "--bundle",
    "--platform=node",
    "--target=node20",
    "--format=cjs",
    `--outfile=${path.join(work, `${name}.js`)}`,
  ]);
  run("node", [path.join(root, "scripts", "zip-dir.mjs"), work, path.join(out, `${name}.zip`)]);
}

console.log(`Wrote ${functions.map((name) => `dist/connect-lambdas/${name}.zip`).join(", ")}`);
