import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ALERT_BANNER_LINE,
  EMBED_COLOR_CRITICAL,
  Severity,
} from "../src/constants.js";
import { tracebackFitsSingleExceptionField } from "../src/discord-embeds.js";
import * as formatters from "../src/formatters.js";
import { createAlert } from "../src/models.js";
import { DiscordTransport } from "../src/transports/discord.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("DiscordTransport", () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("tracebackFitsSingleExceptionField boundary", () => {
    expect(tracebackFitsSingleExceptionField("x".repeat(1018))).toBe(true);
    expect(tracebackFitsSingleExceptionField("x".repeat(1019))).toBe(false);
  });

  it("rejects empty url", () => {
    expect(() => new DiscordTransport("")).toThrow();
    expect(() => new DiscordTransport("   ")).toThrow();
  });

  it("keyword overrides merge into options", () => {
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      options: { useEmbeds: true, webhookMaxAttempts: 3 },
      useEmbeds: false,
      webhookMaxAttempts: 7,
    });
    expect(transport.getOptions().useEmbeds).toBe(false);
    expect(transport.getOptions().webhookMaxAttempts).toBe(7);
  });

  it("keyword overrides without base options", () => {
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      useEmbeds: false,
    });
    expect(transport.getOptions().useEmbeds).toBe(false);
  });

  it("send success embed", async () => {
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y");
    const alert = createAlert({ message: "hello", severity: Severity.LOW });
    const result = await transport.send(alert);
    expect(result.success).toBe(true);
    expect(result.statusCode).toBe(200);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect((init.headers as Record<string, string>)["Content-Type"]).toContain("application/json");
    const payload = JSON.parse(init.body as string);
    expect(payload.embeds?.length).toBeGreaterThan(0);
    const desc = payload.embeds[0].description as string;
    expect(desc).toContain("hello");
    expect(desc).toContain("\u{1F7E2}");
  });

  it("plain payload style overrides default embed", async () => {
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y");
    const result = await transport.send(
      createAlert({
        message: "plain body",
        severity: Severity.HIGH,
        discordPayloadStyle: "plain",
      }),
    );
    expect(result.success).toBe(true);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const payload = JSON.parse(init.body as string);
    expect(payload.embeds == null || payload.embeds.length === 0).toBe(true);
    expect(payload.content).toContain("plain body");
    expect(payload.content).toContain("\u{1F7E0}");
  });

  it("send http error retries", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    globalThis.fetch = vi.fn().mockImplementation(() => {
      const headers = new Headers();
      headers.set("Retry-After", "0");
      return Promise.resolve(new Response("rate limited", { status: 429, headers }));
    });

    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      useEmbeds: false,
    });
    const result = await transport.send(createAlert({ message: "m", severity: Severity.HIGH }));
    expect(result.success).toBe(false);
    expect(result.statusCode).toBe(429);
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    vi.restoreAllMocks();
  });

  it("long plain alert single multipart file", async () => {
    const huge = "LINE\n".repeat(1500);
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      useEmbeds: false,
    });
    const result = await transport.send(
      createAlert({ message: huge, severity: Severity.LOW, title: "long" }),
    );
    expect(result.success).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    const payload = JSON.parse(form.get("payload_json") as string);
    expect(payload.attachments.length).toBe(1);
  });

  it("includes github url in content", async () => {
    const testsDir = __dirname;
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      useEmbeds: false,
      github: {
        repository: "org/repo",
        ref: "deadbeef",
        sourceRoot: testsDir,
        baseUrl: "https://github.com",
        skipSitePackagesFrames: true,
        metadataKey: "GitHub",
      },
    });

    let caught: Error | null = null;
    try {
      throw new Error("fail");
    } catch (e) {
      caught = e as Error;
    }

    const result = await transport.send(
      createAlert({ message: "m", severity: Severity.CRITICAL, exception: caught }),
    );
    expect(result.success).toBe(true);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const payload = JSON.parse(init.body as string);
    const content = payload.content as string;
    expect(content.replace(/\\/g, "/")).toContain("github.com/org/repo/blob/deadbeef");
    expect(content).toContain("discord-transport.test.ts");
  });

  it("long exception uses multipart", async () => {
    const spy = vi.spyOn(formatters, "formatException").mockReturnValue("E".repeat(200));
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      attachExceptionOverChars: 50,
      useEmbeds: false,
    });
    const result = await transport.send(
      createAlert({ message: "short", severity: Severity.HIGH, exception: new Error("x") }),
    );
    expect(result.success).toBe(true);
    spy.mockRestore();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    expect(form.get("payload_json")).toBeTruthy();
    expect(form.get("files[0]")).toBeTruthy();
  });

  it("banner disabled when blank option", async () => {
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      alertBanner: "",
      useEmbeds: false,
    });
    await transport.send(createAlert({ message: "m", severity: Severity.LOW }));
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const payload = JSON.parse(init.body as string);
    const content = payload.content as string;
    expect(content.startsWith(DEFAULT_ALERT_BANNER_LINE)).toBe(false);
    expect(content.startsWith("\u{1F7E2} **LOW**")).toBe(true);
  });

  it("request exception retries", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("timed out"));
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      useEmbeds: false,
    });
    const result = await transport.send(createAlert({ message: "m", severity: Severity.LOW }));
    expect(result.success).toBe(false);
    expect(result.statusCode).toBeNull();
    expect(result.errorMessage).toContain("timed out");
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    vi.restoreAllMocks();
  });

  it("retries until success after 429", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const h429 = new Headers();
    h429.set("Retry-After", "0");
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("wait", { status: 429, headers: h429 }))
      .mockResolvedValueOnce(new Response("", { status: 200 }));

    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      useEmbeds: false,
    });
    const result = await transport.send(createAlert({ message: "m", severity: Severity.LOW }));
    expect(result.success).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });

  it("no retry on 400", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response("bad", { status: 400 }));
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      useEmbeds: false,
    });
    const result = await transport.send(createAlert({ message: "m", severity: Severity.LOW }));
    expect(result.success).toBe(false);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("embed mode posts embed", async () => {
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y");
    const result = await transport.send(
      createAlert({
        message: "hello",
        severity: Severity.CRITICAL,
        title: "T",
        correlationId: "trace-99",
      }),
    );
    expect(result.success).toBe(true);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const payload = JSON.parse(init.body as string);
    expect(payload.embeds.length).toBe(1);
    expect(payload.embeds[0].color).toBe(EMBED_COLOR_CRITICAL);
    expect(payload.embeds[0].title).toBe("T");
    expect(payload.embeds[0].description).toContain("hello");
    expect(payload.embeds[0].description).toContain("trace-99");
    expect(payload.embeds[0].description).toContain("\u{1F534}");
  });

  it("allowed mentions roles", async () => {
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      useEmbeds: false,
      allowedMentions: { roleIds: ["111", "222"], userIds: [], allowEveryone: false },
    });
    await transport.send(createAlert({ message: "m", severity: Severity.LOW }));
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const payload = JSON.parse(init.body as string);
    expect(payload.allowed_mentions).toEqual({ parse: [], roles: ["111", "222"] });
  });

  it("alert footer on last chunk", async () => {
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      alertBanner: "",
      alertFooter: "— end —",
      useEmbeds: false,
    });
    const huge = "LINE\n".repeat(1500);
    const result = await transport.send(createAlert({ message: huge, severity: Severity.LOW }));
    expect(result.success).toBe(true);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const form = init.body as FormData;
    const file0 = form.get("files[0]") as Blob;
    const text = await file0.text();
    expect(text.trim().endsWith("— end —")).toBe(true);
  });

  it("embed mode multipart with embed", async () => {
    vi.spyOn(formatters, "formatException").mockReturnValue("E".repeat(200));
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y", {
      attachExceptionOverChars: 50,
    });
    const result = await transport.send(
      createAlert({ message: "short", severity: Severity.HIGH, exception: new Error("x") }),
    );
    expect(result.success).toBe(true);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const form = init.body as FormData;
    const payload = JSON.parse(form.get("payload_json") as string);
    expect(payload.embeds?.length).toBe(1);
    expect(payload.embeds[0].color).not.toBeNull();
    expect(payload.attachments.length).toBe(1);
    expect(payload.attachments.map((a: { filename: string }) => a.filename)).toEqual([
      "traceback.txt",
    ]);
    expect(payload.embeds[0].description).toContain("short");
    const fields = (payload.embeds[0].fields ?? []) as Array<{ name?: string }>;
    expect(fields.some((f) => f.name === "Exception")).toBe(false);
    vi.restoreAllMocks();
  });

  it("embed overflow and traceback two attachments", async () => {
    vi.spyOn(formatters, "formatException").mockReturnValue(("Z".repeat(100) + "\n").repeat(20));
    const body = ("X".repeat(120) + "\n").repeat(400);
    let err: Error | null = null;
    try {
      throw new Error("boom");
    } catch (e) {
      err = e as Error;
    }
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y");
    const result = await transport.send(
      createAlert({
        message: body,
        severity: Severity.HIGH,
        title: "T",
        exception: err,
        service: "s",
        environment: "e",
      }),
    );
    expect(result.success).toBe(true);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const form = init.body as FormData;
    const payload = JSON.parse(form.get("payload_json") as string);
    const names = payload.attachments.map((a: { filename: string }) => a.filename);
    expect(names).toEqual(["message.txt", "traceback.txt"]);
    vi.restoreAllMocks();
  });

  it("embed overflow long message short traceback one file", async () => {
    vi.spyOn(formatters, "formatException").mockReturnValue("RuntimeError: boom\n  at short");
    const body = ("X".repeat(120) + "\n").repeat(400);
    let err: Error | null = null;
    try {
      throw new Error("boom");
    } catch (e) {
      err = e as Error;
    }
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y");
    const result = await transport.send(
      createAlert({
        message: body,
        severity: Severity.HIGH,
        title: "T",
        exception: err,
        service: "s",
        environment: "e",
      }),
    );
    expect(result.success).toBe(true);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const form = init.body as FormData;
    const payload = JSON.parse(form.get("payload_json") as string);
    expect(payload.attachments.map((a: { filename: string }) => a.filename)).toEqual([
      "message.txt",
    ]);
    const fields = (payload.embeds[0].fields ?? []) as Array<{ name?: string }>;
    expect(fields.some((f) => f.name === "Exception")).toBe(true);
    vi.restoreAllMocks();
  });

  it("embed short traceback json exception field", async () => {
    vi.spyOn(formatters, "formatException").mockReturnValue("Error: x\n  short");
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y");
    const result = await transport.send(
      createAlert({ message: "ok", severity: Severity.HIGH, exception: new Error("x") }),
    );
    expect(result.success).toBe(true);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.body).not.toBeInstanceOf(FormData);
    const payload = JSON.parse(init.body as string);
    const fields = (payload.embeds[0].fields ?? []) as Array<{ name?: string; value?: string }>;
    const exc = fields.find((f) => f.name === "Exception");
    expect(exc?.value).toContain("Error");
    vi.restoreAllMocks();
  });

  it("embed overflow message as attachment", async () => {
    const body = ("Lorem line ".repeat(500) + "\n").repeat(30);
    const transport = new DiscordTransport("https://discord.com/api/webhooks/x/y");
    const result = await transport.send(
      createAlert({
        message: body,
        severity: Severity.LOW,
        title: "Bulk export",
        service: "etl",
        environment: "prod",
      }),
    );
    expect(result.success).toBe(true);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const form = init.body as FormData;
    const payload = JSON.parse(form.get("payload_json") as string);
    expect(payload.attachments[0].filename).toBe("message.txt");
    const file0 = form.get("files[0]") as Blob;
    const buf = new Uint8Array(await file0.arrayBuffer());
    expect(new TextDecoder().decode(buf)).toContain("Lorem line");
  });
});
