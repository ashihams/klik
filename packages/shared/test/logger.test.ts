import { describe, expect, it } from "vitest";
import { createLogger, memoryLogStream } from "../src/logger.js";

describe("logger", () => {
  it("masks phone numbers and redacts secrets", () => {
    const { stream, lines } = memoryLogStream();
    const log = createLogger({ level: "info", destination: stream });
    log.info(
      { phone: "+919876543210", pin: "1234", note: "user +919876543210" },
      "inbound +919876543210",
    );
    const text = lines().join("");
    expect(text).toContain("+91******3210");
    expect(text).not.toContain("+919876543210");
    expect(text).not.toContain("1234");
    expect(text).toContain("[redacted]");
  });
});
