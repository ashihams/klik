import { describe, expect, it } from "vitest";
import { ASSISTANT_GENDER, DEFAULT_LANGUAGE, languageConfig } from "../src/language.js";

describe("language", () => {
  it("defaults to Hindi and records the assistant gender for verb agreement", () => {
    expect(DEFAULT_LANGUAGE).toBe("hi");
    const hindi = languageConfig("hi");
    expect(hindi.bcp47).toBe("hi-IN");
    expect(hindi.assistantGender).toBe(ASSISTANT_GENDER);
    expect(hindi.assistantGender).toBe("female");
    expect(languageConfig("en").bcp47).toBe("en-IN");
  });
});
