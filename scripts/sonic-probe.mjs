import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wav = process.argv[2];
if (!wav) {
  console.error("usage: node scripts/sonic-probe.mjs <file.wav>");
  process.exit(1);
}

const child = spawn(
  process.execPath,
  ["--import", "tsx", path.join(root, "scripts", "sonic-probe.ts"), wav],
  { cwd: root, stdio: "inherit", env: process.env },
);
child.on("exit", (code) => process.exit(code ?? 1));
