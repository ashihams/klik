import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "packages/**/test/**/*.test.ts",
      "services/**/test/**/*.test.ts",
      "apps/**/test/**/*.test.ts",
    ],
  },
  resolve: {
    alias: {
      "@klikn/shared/phone": fileURLToPath(
        new URL("./packages/shared/src/phone.ts", import.meta.url),
      ),
    },
  },
});
