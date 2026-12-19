import { afterEach, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

describe("voice server", () => {
  const servers: Array<Awaited<ReturnType<typeof buildServer>>> = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.close()));
  });

  it("answers /healthz", async () => {
    process.env.NODE_ENV = "test";
    process.env.ECHO_MODE = "1";
    const server = await buildServer();
    servers.push(server);
    const response = await server.inject({ method: "GET", url: "/healthz" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
  });
});
