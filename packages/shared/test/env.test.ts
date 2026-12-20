import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";

describe("loadEnv", () => {
  it("applies Connect stack defaults when the environment is empty", () => {
    const env = loadEnv({});
    expect(env.APP_REGION).toBe("us-east-1");
    expect(env.DEFAULT_LANGUAGE).toBe("hi");
    expect(env.DEMO_MAX_BRIDGE_SECONDS).toBe(120);
    expect(env.VENDOR_QA_MAX_SECONDS).toBe(60);
    expect(env.MAPS_PROVIDER).toBe("amazon");
  });

  it("coerces numeric limits and rejects a bad language", () => {
    const env = loadEnv({ DEMO_MAX_BRIDGE_SECONDS: "90", VENDOR_QA_MAX_SECONDS: "45" });
    expect(env.DEMO_MAX_BRIDGE_SECONDS).toBe(90);
    expect(env.VENDOR_QA_MAX_SECONDS).toBe(45);
    expect(() => loadEnv({ DEFAULT_LANGUAGE: "fr" })).toThrow(/Invalid environment/);
  });
});
