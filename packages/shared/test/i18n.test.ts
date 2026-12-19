import { describe, expect, it } from "vitest";
import { t } from "../src/i18n.js";

describe("i18n", () => {
  it("keeps Hindi and English greetings short and offers press 9", () => {
    expect(t("hi", "greeting")).toContain("9");
    expect(t("en", "greeting")).toContain("Press 9");
    expect(t("hi", "greeting").split(/\s+/).length).toBeLessThanOrEqual(25);
    expect(t("en", "repeatPrompt").length).toBeGreaterThan(0);
    expect(t("hi", "vendorSummary")).toContain("दुकान ने बताया");
    expect(t("hi", "confirmVendorCheck").split(/\s+/).length).toBeLessThanOrEqual(25);
    expect(t("hi", "confirmEmergency").split(/\s+/).length).toBeLessThanOrEqual(25);
    expect(t("hi", "offer112")).toContain("1 1 2");
  });
});
