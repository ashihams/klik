import { spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(root, ".env");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const index = trimmed.indexOf("=");
    const key = trimmed.slice(0, index);
    const value = trimmed.slice(index + 1);
    if (!(key in process.env)) process.env[key] = value;
  }
}

process.env.ECHO_MODE = "1";
process.env.PORT = process.env.PORT ?? "8080";

if (!process.env.PUBLIC_API_URL || !process.env.PUBLIC_VOICE_WSS_URL) {
  console.error("Set PUBLIC_API_URL and PUBLIC_VOICE_WSS_URL to the ngrok HTTPS and WSS URLs.");
  process.exit(1);
}

const child = spawn(process.execPath, ["services/voice-server/dist/index.js"], {
  cwd: root,
  stdio: "inherit",
  env: process.env,
});
child.on("exit", (code) => process.exit(code ?? 1));
