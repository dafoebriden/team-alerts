import { describe, expect, it, vi } from "vitest";
import {
  computeRetrySleepSeconds,
  isRetriableHttpStatus,
  parseRetryAfterSeconds,
} from "../src/webhook-retry.js";

describe("webhook retry", () => {
  it("parse Retry-After integer", () => {
    const r = new Response(null, { headers: { "Retry-After": "12" } });
    expect(parseRetryAfterSeconds(r)).toBe(12);
  });

  it("parse Retry-After missing", () => {
    const r = new Response(null, { headers: {} });
    expect(parseRetryAfterSeconds(r)).toBeNull();
  });

  it.each([
    [429, true],
    [503, true],
    [400, false],
    [200, false],
  ] as const)("isRetriableHttpStatus(%i)", (code, expected) => {
    expect(isRetriableHttpStatus(code)).toBe(expected);
  });

  it("compute delay without response uses backoff", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const s = computeRetrySleepSeconds({
      attemptIndex: 1,
      response: null,
      baseDelaySeconds: 1,
      maxDelaySeconds: 100,
      jitterSeconds: 0,
    });
    expect(s).toBe(2);
    vi.restoreAllMocks();
  });

  it("compute delay for 429 with Retry-After", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const r = new Response(null, { status: 429, headers: { "Retry-After": "5" } });
    const s = computeRetrySleepSeconds({
      attemptIndex: 0,
      response: r,
      baseDelaySeconds: 1,
      maxDelaySeconds: 100,
      jitterSeconds: 0,
    });
    expect(s).toBe(5);
    vi.restoreAllMocks();
  });
});
