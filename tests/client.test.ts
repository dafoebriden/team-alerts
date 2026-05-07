import { describe, expect, it, vi } from "vitest";
import { AlertClient } from "../src/client.js";
import { Severity } from "../src/constants.js";
import { ConfigurationError } from "../src/exceptions.js";
import { createAlert } from "../src/models.js";
import type { Alert } from "../src/models.js";
import type { SendResult } from "../src/result.js";
import type { BaseTransport } from "../src/transports/base.js";

class DummyTransport implements BaseTransport {
  calls: Alert[] = [];

  async send(alert: Alert): Promise<SendResult> {
    this.calls.push(alert);
    return { success: true, statusCode: 200, responseText: "ok" };
  }
}

describe("AlertClient", () => {
  it("send delegates to transport", async () => {
    const dummy = new DummyTransport();
    const client = new AlertClient(dummy);
    const alert = createAlert({ message: "x", severity: Severity.LOW });
    const result = await client.send(alert);
    expect(result.success).toBe(true);
    expect(dummy.calls).toEqual([alert]);
  });

  it("severity helpers", async () => {
    const dummy = new DummyTransport();
    const client = new AlertClient(dummy);

    await client.low("a", { title: "t" });
    await client.high("b", { metadata: { k: "v" } });
    await client.critical("c", { service: "s", environment: "e" });

    expect(dummy.calls.length).toBe(3);
    expect(dummy.calls[0].severity).toBe(Severity.LOW);
    expect(dummy.calls[1].severity).toBe(Severity.HIGH);
    expect(dummy.calls[1].metadata).toEqual({ k: "v" });
    expect(dummy.calls[2].severity).toBe(Severity.CRITICAL);
    expect(dummy.calls[2].service).toBe("s");
    expect(dummy.calls[2].environment).toBe("e");
  });

  it("fromDiscordWebhookEnv success", async () => {
    process.env.DISCORD_WEBHOOK = "https://discord.com/api/webhooks/test/token";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
    const client = AlertClient.fromDiscordWebhookEnv();
    const result = await client.low("hi");
    expect(result.success).toBe(true);
  });

  it("fromDiscordWebhookEnv missing", () => {
    expect(() => AlertClient.fromDiscordWebhookEnv()).toThrow(ConfigurationError);
  });

  it("fromDiscordWebhookEnv custom var", async () => {
    process.env.MY_HOOK = "https://discord.com/api/webhooks/x/y";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
    const client = AlertClient.fromDiscordWebhookEnv("MY_HOOK");
    await client.low("x");
    expect(globalThis.fetch).toHaveBeenCalled();
  });
});
