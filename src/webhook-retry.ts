export function parseRetryAfterSeconds(response: { headers: Headers }): number | null {
  const raw = (response.headers.get("Retry-After") ?? "").trim();
  if (!raw) {
    return null;
  }
  if (/^\d+$/.test(raw)) {
    return Number.parseFloat(raw);
  }
  const t = Date.parse(raw);
  if (Number.isNaN(t)) {
    return null;
  }
  const delay = t / 1000 - Date.now() / 1000;
  return Math.max(0, delay);
}

export function isRetriableHttpStatus(statusCode: number): boolean {
  return [408, 429, 502, 503, 504].includes(statusCode);
}

export function computeRetrySleepSeconds(params: {
  attemptIndex: number;
  response: { headers: Headers; status: number } | null;
  baseDelaySeconds: number;
  maxDelaySeconds: number;
  jitterSeconds: number;
}): number {
  const jitter = Math.random() * Math.max(0, params.jitterSeconds);
  if (params.response == null) {
    const base = Math.max(0, params.baseDelaySeconds);
    const cap = Math.max(0, params.maxDelaySeconds);
    return Math.min(cap, base * 2 ** params.attemptIndex) + jitter;
  }
  if (params.response.status === 429) {
    const ra = parseRetryAfterSeconds(params.response);
    if (ra != null) {
      return Math.min(params.maxDelaySeconds, ra + jitter);
    }
  }
  const base = Math.max(0, params.baseDelaySeconds);
  const cap = Math.max(0, params.maxDelaySeconds);
  return Math.min(cap, base * 2 ** params.attemptIndex) + jitter;
}
