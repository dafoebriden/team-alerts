import {
  DEFAULT_CHUNK_SIZE,
  DISCORD_CONTENT_MAX_CHARS,
  type Severity,
} from "./constants.js";
import type { MetadataUrlLinkStyle } from "./discord-options.js";
import type {
  Alert,
  AlertSeverityRenderStyle,
  SeverityRenderStyle,
} from "./models.js";

export function formatSeverityLabel(severity: Severity): string {
  return severity;
}

const SEVERITY_BAR_FILLED: Record<Severity, number> = {
  LOW: 2,
  MEDIUM: 4,
  HIGH: 7,
  CRITICAL: 10,
};

const LEVEL_BAR_WIDTH = 10;

export function formatSeverityWithLevelBar(severity: Severity): string {
  const label = formatSeverityLabel(severity);
  const filled = SEVERITY_BAR_FILLED[severity];
  const bar = "\u2588".repeat(filled) + "\u2591".repeat(LEVEL_BAR_WIDTH - filled);
  return `**${label}**  \`${bar}\``;
}

const SEVERITY_EMOJI: Record<Severity, string> = {
  LOW: "\u{1F7E2}",
  MEDIUM: "\u{1F7E1}",
  HIGH: "\u{1F7E0}",
  CRITICAL: "\u{1F534}",
};

export function formatSeverityForDiscord(
  severity: Severity,
  renderStyle: SeverityRenderStyle = "emoji",
): string {
  const label = formatSeverityLabel(severity);
  if (renderStyle === "label") {
    return `**${label}**`;
  }
  if (renderStyle === "emoji") {
    return `${SEVERITY_EMOJI[severity]} **${label}**`;
  }
  if (renderStyle === "emoji_bar") {
    return `${SEVERITY_EMOJI[severity]} ${formatSeverityWithLevelBar(severity)}`;
  }
  return formatSeverityWithLevelBar(severity);
}

export function severityRenderStyleEffective(
  transportStyle: SeverityRenderStyle,
  alertStyle: AlertSeverityRenderStyle | undefined,
): SeverityRenderStyle {
  if (alertStyle == null || alertStyle === "auto") {
    return transportStyle;
  }
  return alertStyle;
}

export function discordRelativeTimestamp(dt: Date): string {
  const ts = Math.floor(dt.getTime() / 1000);
  return `<t:${ts}:R>`;
}

export function formatException(err: unknown, options?: { limit?: number }): string {
  if (err instanceof Error && err.stack) {
    const lines = err.stack.split("\n");
    const limited =
      options?.limit != null ? lines.slice(0, options.limit).join("\n") : err.stack;
    return limited.replace(/\s+$/, "");
  }
  return String(err);
}

export function formatMetadataMarkdown(
  metadata: Record<string, unknown>,
  options: { urlLinkStyle?: MetadataUrlLinkStyle } = {},
): string {
  const urlLinkStyle = options.urlLinkStyle ?? "angle";
  if (!metadata || Object.keys(metadata).length === 0) {
    return "";
  }
  const lines: string[] = ["**Metadata**"];
  for (const key of Object.keys(metadata).sort()) {
    const value = metadata[key];
    const raw = String(value);
    if (looksLikeSingleHttpUrl(raw)) {
      const url = raw.trim();
      if (urlLinkStyle === "markdown") {
        const label = markdownLinkLabel(key);
        const safe = escapeUrlForMarkdownLink(url);
        lines.push(`- **${key}**: [${label}](${safe})`);
      } else {
        lines.push(`- **${key}**: <${url}>`);
      }
    } else {
      lines.push(`- **${key}**: \`${escapeBackticks(raw)}\``);
    }
  }
  return lines.join("\n");
}

function markdownLinkLabel(key: string): string {
  const k = (key.trim() || "link").slice(0, 200);
  const cleaned = [...k].filter((ch) => !"[]()".includes(ch)).join("");
  return cleaned || "link";
}

function escapeUrlForMarkdownLink(url: string): string {
  return url.replaceAll(")", "%29");
}

function looksLikeSingleHttpUrl(text: string): boolean {
  const s = text.trim();
  if (!s.startsWith("http://") && !s.startsWith("https://")) {
    return false;
  }
  if ([...s].some((c) => /\s/.test(c))) {
    return false;
  }
  if (s.includes("`")) {
    return false;
  }
  return true;
}

function escapeBackticks(text: string): string {
  return text.replaceAll("`", "'");
}

export function alertHasIdentityFields(alert: Alert): boolean {
  return Boolean(alert.correlationId || alert.runId || alert.dedupeKey);
}

function alertIdentityLines(alert: Alert): string[] {
  const lines: string[] = [];
  if (alert.correlationId) {
    lines.push(`**correlation_id:** \`${escapeBackticks(alert.correlationId)}\``);
  }
  if (alert.runId) {
    lines.push(`**run_id:** \`${escapeBackticks(alert.runId)}\``);
  }
  if (alert.dedupeKey) {
    lines.push(`**dedupe_key:** \`${escapeBackticks(alert.dedupeKey)}\``);
  }
  return lines;
}

function compactIdentityMarker(alert: Alert): string {
  const bits: string[] = [];
  if (alert.correlationId) {
    bits.push(`correlation_id=\`${escapeBackticks(alert.correlationId)}\``);
  }
  if (alert.runId) {
    bits.push(`run_id=\`${escapeBackticks(alert.runId)}\``);
  }
  if (alert.dedupeKey) {
    bits.push(`dedupe_key=\`${escapeBackticks(alert.dedupeKey)}\``);
  }
  return bits.join(" · ");
}

export function effectiveSplitChunkSizeForIdentityMarkers(
  alert: Alert,
  requestedChunkSize: number,
  options: { prefixOnEveryChunk: boolean },
): number {
  if (!alertHasIdentityFields(alert)) {
    return requestedChunkSize;
  }
  const marker = compactIdentityMarker(alert);
  const headerReserve = options.prefixOnEveryChunk ? 40 : 36;
  const overhead = marker.length + headerReserve;
  const limit = DISCORD_CONTENT_MAX_CHARS - overhead;
  return Math.min(requestedChunkSize, Math.max(200, limit));
}

export function applyIdentityMarkersToSplitChunks(
  chunks: string[],
  alert: Alert,
  options: { leadingChunkIncludesIdentity: boolean },
): string[] {
  if (chunks.length === 0) {
    return [];
  }
  if (!alertHasIdentityFields(alert)) {
    return [...chunks];
  }
  const marker = compactIdentityMarker(alert);
  const total = chunks.length;
  if (total === 1 && !options.leadingChunkIncludesIdentity) {
    return [`**[1/1]** ${marker}\n\n${chunks[0]}`];
  }
  if (options.leadingChunkIncludesIdentity) {
    if (total <= 1) {
      return [...chunks];
    }
    const out = [chunks[0]];
    for (let i = 1; i < total; i++) {
      out.push(`**[${i + 1}/${total}]** ${marker}\n\n${chunks[i]}`);
    }
    return out;
  }
  return chunks.map((c, i) => `**[${i + 1}/${total}]** ${marker}\n\n${c}`);
}

function normalizeBannerLine(alertBanner: string): string {
  if (!alertBanner) {
    return "";
  }
  let line = alertBanner.split("\n", 2)[0].trim();
  if (line.length > 400) {
    line = line.slice(0, 400);
  }
  return line;
}

export function formatAlertDiscordText(
  alert: Alert,
  options: {
    maxChars?: number;
    chunkSize?: number;
    includeExceptionInBody?: boolean;
    exceptionAttachmentFilename?: string;
    metadataUrlLinkStyle?: MetadataUrlLinkStyle;
    alertBanner?: string;
    severityRenderStyle?: SeverityRenderStyle;
  } = {},
): string {
  const maxChars = options.maxChars ?? DISCORD_CONTENT_MAX_CHARS;
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const includeExceptionInBody = options.includeExceptionInBody ?? true;
  const exceptionAttachmentFilename = options.exceptionAttachmentFilename ?? "traceback.txt";
  const metadataUrlLinkStyle = options.metadataUrlLinkStyle ?? "angle";
  const alertBanner = options.alertBanner ?? "";
  const severityRenderStyle = options.severityRenderStyle ?? "emoji";

  const parts = alertBodyParts(alert, {
    includeExceptionInBody,
    exceptionAttachmentFilename,
    metadataUrlLinkStyle,
    severityRenderStyle,
  });
  let body = parts.join("\n");
  const line = normalizeBannerLine(alertBanner);
  if (line) {
    const reserve = line.length + 1;
    const capped = Math.max(1, maxChars - reserve);
    body = truncateText(body, { maxChars: capped, chunkSize });
    return `${line}\n${body}`;
  }
  return truncateText(body, { maxChars, chunkSize });
}

export function formatAlertDiscordChunks(
  alert: Alert,
  options: {
    chunkSize?: number;
    includeExceptionInBody?: boolean;
    exceptionAttachmentFilename?: string;
    metadataUrlLinkStyle?: MetadataUrlLinkStyle;
    alertBanner?: string;
    severityRenderStyle?: SeverityRenderStyle;
  } = {},
): string[] {
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const includeExceptionInBody = options.includeExceptionInBody ?? true;
  const exceptionAttachmentFilename = options.exceptionAttachmentFilename ?? "traceback.txt";
  const metadataUrlLinkStyle = options.metadataUrlLinkStyle ?? "angle";
  const severityRenderStyle = options.severityRenderStyle ?? "emoji";
  const alertBanner = options.alertBanner ?? "";

  const parts = alertBodyParts(alert, {
    includeExceptionInBody,
    exceptionAttachmentFilename,
    metadataUrlLinkStyle,
    severityRenderStyle,
  });
  let body = parts.join("\n");
  const line = normalizeBannerLine(alertBanner);
  if (line) {
    body = `${line}\n${body}`;
  }
  const eff = effectiveSplitChunkSizeForIdentityMarkers(alert, chunkSize, {
    prefixOnEveryChunk: false,
  });
  const chunks = [...splitLongText(body, { chunkSize: eff })];
  return applyIdentityMarkersToSplitChunks(chunks, alert, {
    leadingChunkIncludesIdentity: true,
  });
}

export function appendFooterToLastChunk(chunks: string[], footer: string | null | undefined): string[] {
  if (!footer || !footer.trim()) {
    return [...chunks];
  }
  const f = footer.trim();
  if (chunks.length === 0) {
    return [...splitLongText(f, { chunkSize: DISCORD_CONTENT_MAX_CHARS })];
  }
  const out = [...chunks];
  const last = out[out.length - 1];
  const candidate = last ? `${last}\n${f}` : f;
  if (candidate.length <= DISCORD_CONTENT_MAX_CHARS) {
    out[out.length - 1] = candidate;
    return out;
  }
  for (const piece of splitLongText(f, { chunkSize: DISCORD_CONTENT_MAX_CHARS })) {
    out.push(piece);
  }
  return out;
}

function alertBodyParts(
  alert: Alert,
  options: {
    includeExceptionInBody: boolean;
    exceptionAttachmentFilename: string;
    metadataUrlLinkStyle: MetadataUrlLinkStyle;
    severityRenderStyle: SeverityRenderStyle;
  },
): string[] {
  const lines: string[] = [];
  lines.push(formatSeverityForDiscord(alert.severity, options.severityRenderStyle));
  if (alert.service) {
    lines.push(`**Service:** \`${escapeBackticks(alert.service)}\``);
  }
  if (alert.environment) {
    lines.push(`**Environment:** \`${escapeBackticks(alert.environment)}\``);
  }
  lines.push(...alertIdentityLines(alert));

  if (alert.title) {
    lines.push(`**${escapeBackticks(alert.title)}**`);
  }

  if (alert.occurredAt != null) {
    const when = discordRelativeTimestamp(alert.occurredAt);
    lines.push(`**When:** ${when} (UTC)`);
  }

  lines.push(escapeBackticks(alert.message));

  const meta = formatMetadataMarkdown(alert.metadata, {
    urlLinkStyle: options.metadataUrlLinkStyle,
  });
  if (meta) {
    lines.push(meta);
  }

  if (alert.exception != null) {
    lines.push("**Exception**");
    if (options.includeExceptionInBody) {
      const tb = formatException(alert.exception);
      lines.push("```");
      lines.push(tb);
      lines.push("```");
    } else {
      const fn = escapeBackticks(options.exceptionAttachmentFilename);
      lines.push(`(full traceback attached as \`${fn}\`)`);
    }
  }

  return lines;
}

export function truncateText(
  text: string,
  options: { maxChars?: number; chunkSize?: number } = {},
): string {
  const maxChars = options.maxChars ?? DISCORD_CONTENT_MAX_CHARS;
  if (text.length <= maxChars) {
    return text;
  }
  let cut = maxChars;
  while (cut > 0) {
    const omitted = text.length - cut;
    const suffix = `\n\n… (truncated, ${omitted} chars omitted)`;
    if (cut + suffix.length <= maxChars) {
      return text.slice(0, cut) + suffix;
    }
    cut -= 1;
  }
  return text.slice(0, maxChars);
}

export function* splitLongText(
  text: string,
  options: { chunkSize: number },
): Generator<string, void, unknown> {
  const chunkSize = options.chunkSize;
  if (chunkSize <= 0) {
    throw new Error("chunk_size must be positive");
  }
  if (text === "") {
    yield "";
    return;
  }
  if (text.length <= chunkSize) {
    yield text;
    return;
  }

  let start = 0;
  const n = text.length;
  while (start < n) {
    let end = Math.min(start + chunkSize, n);
    let chunk = text.slice(start, end);
    if (end < n) {
      const nl = chunk.lastIndexOf("\n");
      if (nl > chunkSize / 4) {
        chunk = chunk.slice(0, nl + 1);
        end = start + chunk.length;
      }
    }
    yield chunk;
    start = end;
  }
}
