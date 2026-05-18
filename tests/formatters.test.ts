import { describe, expect, it } from "vitest";
import {
  DEFAULT_ALERT_BANNER_LINE,
  DISCORD_CONTENT_MAX_CHARS,
  Severity,
} from "../src/constants.js";
import {
  alertHasIdentityFields,
  appendFooterToLastChunk,
  applyIdentityMarkersToSplitChunks,
  discordRelativeTimestamp,
  formatAlertDiscordChunks,
  formatAlertDiscordText,
  formatException,
  formatMetadataMarkdown,
  formatSeverityLabel,
  formatSeverityWithLevelBar,
  splitLongText,
  truncateText,
} from "../src/formatters.js";
import { createAlert } from "../src/models.js";

describe("formatters", () => {
  it("formatSeverityLabel", () => {
    expect(formatSeverityLabel(Severity.HIGH)).toBe("HIGH");
  });

  it("formatSeverityWithLevelBar", () => {
    const low = formatSeverityWithLevelBar(Severity.LOW);
    const crit = formatSeverityWithLevelBar(Severity.CRITICAL);
    const filledLow = (low.match(/\u2588/g) ?? []).length;
    const filledCrit = (crit.match(/\u2588/g) ?? []).length;
    expect(filledLow).toBeLessThan(filledCrit);
    expect(low).toContain("**LOW**");
    expect(crit).toContain("**CRITICAL**");
  });

  it("formatMetadataMarkdown empty", () => {
    expect(formatMetadataMarkdown({})).toBe("");
  });

  it("formatMetadataMarkdown sorted keys", () => {
    const md = formatMetadataMarkdown({ b: 2, a: 1 });
    expect(md).toContain("**Metadata**");
    expect(md).toContain("**a**");
    expect(md).toContain("**b**");
    expect(md.indexOf("**a**")).toBeLessThan(md.indexOf("**b**"));
  });

  it("formatMetadata http urls angle brackets", () => {
    const url = "https://github.com/acme/repo/blob/deadbeef/src/app.py#L10";
    const md = formatMetadataMarkdown({ GitHub: url, count: 3 });
    expect(md).toContain(`<${url}>`);
    expect(md).not.toContain("`https://");
    expect(md).toContain("`3`");
  });

  it("formatMetadata markdown visible link", () => {
    const url = "https://github.com/acme/repo/actions/runs/99";
    const md = formatMetadataMarkdown({ "CI run": url }, { urlLinkStyle: "markdown" });
    expect(md).toContain("- **CI run**: [CI run](");
    expect(md).toContain(")");
    expect(md).toContain(`](${url})`);
    expect(md).not.toContain("<https://");
  });

  it("formatMetadata escapes close paren in url", () => {
    const url = "https://example.com/a)b";
    const md = formatMetadataMarkdown({ link: url }, { urlLinkStyle: "markdown" });
    expect(md).toContain("](https://example.com/a%29b)");
  });

  it("formatMetadata url with whitespace stays code", () => {
    const md = formatMetadataMarkdown({ bad: "https://a.com ok" });
    expect(md).toContain("`");
    expect(md).not.toContain("<https://");
  });

  it("formatException includes message and type", () => {
    try {
      throw new Error("nope");
    } catch (exc) {
      const text = formatException(exc);
      expect(text).toContain("Error");
      expect(text).toContain("nope");
    }
  });

  it("formatAlertDiscordText no banner by default", () => {
    const alert = createAlert({ message: "x", severity: Severity.LOW });
    const out = formatAlertDiscordText(alert);
    expect(out.startsWith("\u{1F7E2} **LOW**")).toBe(true);
  });

  it("formatAlertDiscordText with banner", () => {
    const alert = createAlert({
      message: "Something happened",
      severity: Severity.LOW,
      title: "Job failed",
    });
    const banner = "━━━━ prod alert ━━━━";
    const out = formatAlertDiscordText(alert, { alertBanner: banner });
    expect(out.startsWith(`${banner}\n`)).toBe(true);
    expect(out).toContain("LOW");
    expect(out.startsWith(`${banner}\n\n`)).toBe(false);
  });

  it("formatAlertDiscordChunks banner only on first segment", () => {
    const alert = createAlert({ message: "LINE\n".repeat(400), severity: Severity.HIGH });
    const chunks = formatAlertDiscordChunks(alert, {
      chunkSize: 200,
      alertBanner: DEFAULT_ALERT_BANNER_LINE,
    });
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].startsWith(`${DEFAULT_ALERT_BANNER_LINE}\n`)).toBe(true);
    expect(chunks[1]).not.toContain(DEFAULT_ALERT_BANNER_LINE);
  });

  it("formatAlertDiscordText basic", () => {
    const alert = createAlert({
      message: "Something happened",
      severity: Severity.LOW,
      title: "Job failed",
      service: "worker",
      environment: "prod",
      metadata: { request_id: "abc" },
    });
    const out = formatAlertDiscordText(alert);
    expect(out).toContain("LOW");
    expect(out).toContain("Something happened");
    expect(out).toContain("Job failed");
    expect(out).toContain("**Service:**");
    expect(out).toContain("worker");
    expect(out).toContain("**Environment:**");
    expect(out).toContain("prod");
    expect(out).toContain("request_id");
  });

  it("formatAlert exception attachment mode", () => {
    try {
      throw new Error("bad");
    } catch (exc) {
      const alert = createAlert({ message: "m", severity: Severity.HIGH, exception: exc as Error });
      const out = formatAlertDiscordText(alert, {
        includeExceptionInBody: false,
        exceptionAttachmentFilename: "err.txt",
      });
      expect(out).toContain("Exception");
      expect(out).toContain("err.txt");
      expect(out).not.toContain("bad");
    }
  });

  it("formatAlert with exception block", () => {
    try {
      throw new Error("bad");
    } catch (exc) {
      const alert = createAlert({ message: "m", severity: Severity.HIGH, exception: exc as Error });
      const out = formatAlertDiscordText(alert);
      expect(out).toContain("Exception");
      expect(out).toContain("bad");
    }
  });

  it("truncateText short", () => {
    expect(truncateText("hi", { maxChars: 100 })).toBe("hi");
  });

  it("truncateText long", () => {
    const long = "x".repeat(5000);
    const out = truncateText(long, { maxChars: 200, chunkSize: 50 });
    expect(out.length).toBeLessThanOrEqual(200);
    expect(out).toContain("truncated");
  });

  it("splitLongText single", () => {
    expect([...splitLongText("abc", { chunkSize: 100 })]).toEqual(["abc"]);
  });

  it("splitLongText empty", () => {
    expect([...splitLongText("", { chunkSize: 10 })]).toEqual([""]);
  });

  it("splitLongText multiple", () => {
    const body = "a".repeat(100) + "\n" + "b".repeat(100);
    const chunks = [...splitLongText(body, { chunkSize: 120 })];
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks.join("")).toBe(body);
  });

  it("splitLongText invalid chunk size", () => {
    expect(() => [...splitLongText("x", { chunkSize: 0 })]).toThrow();
  });

  it("formatAlert respects discord max length", () => {
    const alert = createAlert({
      message: "m".repeat(DISCORD_CONTENT_MAX_CHARS + 500),
      severity: Severity.CRITICAL,
    });
    const out = formatAlertDiscordText(alert);
    expect(out.length).toBeLessThanOrEqual(DISCORD_CONTENT_MAX_CHARS);
  });

  it("discordRelativeTimestamp utc", () => {
    const dt = new Date(Date.UTC(2020, 0, 1, 0, 0, 0));
    expect(discordRelativeTimestamp(dt)).toBe("<t:1577836800:R>");
  });

  it("formatAlert includes occurredAt", () => {
    const dt = new Date(Date.UTC(2020, 0, 1, 0, 0, 0));
    const alert = createAlert({ message: "m", severity: Severity.LOW, occurredAt: dt });
    const out = formatAlertDiscordText(alert);
    expect(out).toContain("When:");
    expect(out).toContain("<t:1577836800:R>");
  });

  it("appendFooterToLastChunk", () => {
    const out = appendFooterToLastChunk(["a", "b"], "footer");
    expect(out).toEqual(["a", "b\nfooter"]);
  });

  it("alertHasIdentityFields", () => {
    expect(
      alertHasIdentityFields(createAlert({ message: "x", severity: Severity.LOW, correlationId: "c" })),
    ).toBe(true);
    expect(alertHasIdentityFields(createAlert({ message: "x", severity: Severity.LOW }))).toBe(false);
  });

  it("formatAlertDiscordChunks continuation identity marker", () => {
    const msg = "Z".repeat(3000);
    const alert = createAlert({
      message: msg,
      severity: Severity.HIGH,
      correlationId: "corr-1",
      runId: "run-9",
    });
    const chunks = formatAlertDiscordChunks(alert, { chunkSize: 400, alertBanner: "" });
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0]).toContain("**correlation_id:**");
    expect(chunks[0]).toContain("corr-1");
    expect(chunks[1].startsWith("**[2/")).toBe(true);
    expect(chunks[1]).toContain("corr-1");
    expect(chunks[1]).toContain("run-9");
  });

  it("applyIdentityMarkers all chunks when not in leading", () => {
    const alert = createAlert({ message: "x", severity: Severity.LOW, dedupeKey: "d1" });
    const chunks = applyIdentityMarkersToSplitChunks(["part-a", "part-b"], alert, {
      leadingChunkIncludesIdentity: false,
    });
    expect(chunks[0].startsWith("**[1/2]**")).toBe(true);
    expect(chunks[0]).toContain("dedupe_key");
    expect(chunks[1].startsWith("**[2/2]**")).toBe(true);
  });

  it("appendFooterToLastChunk new chunk when full", () => {
    const base = "x".repeat(DISCORD_CONTENT_MAX_CHARS - 1);
    const out = appendFooterToLastChunk([base], "tail");
    expect(out.length).toBe(2);
    expect(out[0]).toBe(base);
    expect(out[1]).toContain("tail");
  });
});
