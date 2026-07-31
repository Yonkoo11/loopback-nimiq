// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import type { AppConfig } from "./config";
import { openDatabase } from "./db";

const config: AppConfig = {
  databasePath: ":memory:",
  origin: "https://loopback.example",
  port: 8787,
  rpcUrl: "https://rpc.example",
  networkId: 24,
  minimumConfirmations: 1,
};

afterEach(() => vi.restoreAllMocks());

describe("API security boundaries", () => {
  it("rejects a cross-origin state change before calling the chain", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const app = createApp(openDatabase(":memory:"), config);
    const response = await app.request("/api/auth/challenges", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://attacker.example",
      },
      body: "{}",
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: "Cross-origin state changes are not allowed.",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("caps API request bodies and applies production security headers", async () => {
    const app = createApp(openDatabase(":memory:"), config);
    const response = await app.request("/api/auth/challenges", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: config.origin,
      },
      body: JSON.stringify({ padding: "x".repeat(17 * 1024) }),
    });

    expect(response.status).toBe(413);
    expect(response.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'self' https://*.nimiq.com",
    );
    expect(response.headers.get("strict-transport-security")).toContain(
      "max-age=63072000",
    );
  });
});
