import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";

describe("loadEnv", () => {
  it("applies demo defaults when the environment is empty", () => {
    const env = loadEnv({});
    expect(env.APP_REGION).toBe("ap-northeast-1");
    expect(env.BEDROCK_REGION).toBe("ap-northeast-1");
    expect(env.NOVA_SONIC_MODEL_ID).toBe("amazon.nova-2-sonic-v1:0");
    expect(env.VOICE_ENGINE).toBe("sonic");
    expect(env.DEFAULT_LANGUAGE).toBe("hi");
    expect(env.DEMO_MAX_BRIDGE_SECONDS).toBe(120);
    expect(env.VENDOR_QA_MAX_SECONDS).toBe(60);
    expect(env.ECHO_MODE).toBe("0");
    expect(env.SSM_PREFIX).toBe("/klikn");
  });

  it("coerces numeric limits and rejects a bad Bedrock region", () => {
    const env = loadEnv({ DEMO_MAX_BRIDGE_SECONDS: "90", VENDOR_QA_MAX_SECONDS: "45" });
    expect(env.DEMO_MAX_BRIDGE_SECONDS).toBe(90);
    expect(env.VENDOR_QA_MAX_SECONDS).toBe(45);
    expect(() => loadEnv({ BEDROCK_REGION: "eu-west-1" })).toThrow(/Invalid environment/);
  });
});
