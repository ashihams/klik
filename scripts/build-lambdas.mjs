import { mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "dist", "lambdas");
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

function bundle(name, entry) {
  const work = path.join(out, name);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  run("npx", [
    "esbuild",
    entry,
    "--bundle",
    "--platform=node",
    "--target=node20",
    "--format=cjs",
    `--outfile=${path.join(work, `${name}.js`)}`,
  ]);
  run("node", [path.join(root, "scripts", "zip-dir.mjs"), work, path.join(out, `${name}.zip`)]);
}

bundle("twilio-voice", path.join(root, "services", "api", "src", "twilio-voice.ts"));
bundle("twilio-status", path.join(root, "services", "api", "src", "twilio-status.ts"));
bundle("reminder-worker", path.join(root, "services", "reminder-worker", "src", "handler.ts"));
console.log(
  `Wrote ${path.join(out, "twilio-voice.zip")}, ${path.join(out, "twilio-status.zip")}, and ${path.join(out, "reminder-worker.zip")}`,
);
