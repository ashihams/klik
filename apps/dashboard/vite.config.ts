import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Only the phone helpers are shared: the package index pulls in pino and node:stream.
const sharedPhone = fileURLToPath(new URL("../../packages/shared/src/phone.ts", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@klikn/shared/phone": sharedPhone },
  },
  server: { host: "127.0.0.1", port: 5173 },
});
