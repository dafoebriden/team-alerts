import {
  DISCORD_EMBED_DESCRIPTION_MAX,
  DISCORD_EMBED_FIELD_NAME_MAX,
  DISCORD_EMBED_FIELD_VALUE_MAX,
  DISCORD_EMBED_MAX_FIELDS,
  DISCORD_EMBED_TOTAL_MAX,
  EMBED_COLOR_CRITICAL,
  EMBED_COLOR_HIGH,
  EMBED_COLOR_LOW,
  EMBED_COLOR_MEDIUM,
  type Severity,
} from "./constants.js";
import type {
  AllowedMentionsOptions,
  DiscordTransportOptions,
  MetadataUrlLinkStyle,
} from "./discord-options.js";
import {
  discordRelativeTimestamp,
  formatSeverityForDiscord,
  severityRenderStyleEffective,
} from "./formatters.js";
import type { Alert, SeverityRenderStyle } from "./models.js";

export function tracebackFitsSingleExceptionField(tracebackText: string): boolean {
  if (!tracebackText) {
    return true;
  }
  const wrapped = `\`\`\`${tracebackText}\`\`\``;
  return wrapped.length <= DISCORD_EMBED_FIELD_VALUE_MAX;
}

export function severityEmbedColor(severity: Severity): number {
  const map: Record<Severity, number> = {
    LOW: EMBED_COLOR_LOW,
    MEDIUM: EMBED_COLOR_MEDIUM,
    HIGH: EMBED_COLOR_HIGH,
    CRITICAL: EMBED_COLOR_CRITICAL,
  };
  return map[severity];
}

export function allowedMentionsPayload(
  opts: AllowedMentionsOptions | null | undefined,
): Record<string, unknown> | null {
  if (opts == null) {
    return null;
  }
  if (opts.allowEveryone) {
    return { parse: ["everyone"] };
  }
  const out: Record<string, unknown> = { parse: [] };
  const roles = opts.roleIds.map((x) => String(x).trim()).filter(Boolean);
  const users = opts.userIds.map((x) => String(x).trim()).filter(Boolean);
  if (roles.length > 0) {
    out.roles = roles;
  }
  if (users.length > 0) {
    out.users = users;
  }
  return out;
}

function truncateStr(s: string, maxLen: number): string {
  if (s.length <= maxLen) {
    return s;
  }
  const reserve = Math.min(40, Math.floor(maxLen / 8));
  return s.slice(0, maxLen - reserve) + "…";
}

export function metadataToEmbedFields(
  metadata: Record<string, unknown>,
  options: {
    urlLinkStyle: MetadataUrlLinkStyle;
    maxFields?: number;
    metadataEmbedFieldsInline?: boolean;
  },
): Array<Record<string, unknown>> {
  const maxFields = options.maxFields ?? DISCORD_EMBED_MAX_FIELDS;
  const fields: Array<Record<string, unknown>> = [];
  for (const key of Object.keys(metadata).sort().slice(0, maxFields)) {
    const name = truncateStr(String(key), DISCORD_EMBED_FIELD_NAME_MAX);
    const raw = metadata[key];
    let val = String(raw);
    if (
      options.urlLinkStyle === "markdown" &&
      (val.startsWith("http://") || val.startsWith("https://")) &&
      !val.includes("\n")
    ) {
      val = `[${name}](${val.replaceAll(")", "%29")})`;
    }
    val = truncateStr(val, DISCORD_EMBED_FIELD_VALUE_MAX);
    const inline =
      options.metadataEmbedFieldsInline === false ? false : val.length < 80;
    fields.push({ name, value: val, inline });
  }
  return fields;
}

function embedHeaderBlock(alert: Alert, severityRenderStyle: SeverityRenderStyle): string {
  const lines: string[] = [];
  lines.push(formatSeverityForDiscord(alert.severity, severityRenderStyle));
  if (alert.service) {
    lines.push(`**Service:** ${alert.service}`);
  }
  if (alert.environment) {
    lines.push(`**Environment:** ${alert.environment}`);
  }
  if (alert.correlationId) {
    lines.push(`**correlation_id:** ${truncateStr(String(alert.correlationId), 512)}`);
  }
  if (alert.runId) {
    lines.push(`**run_id:** ${truncateStr(String(alert.runId), 512)}`);
  }
  if (alert.dedupeKey) {
    lines.push(`**dedupe_key:** ${truncateStr(String(alert.dedupeKey), 512)}`);
  }
  if (alert.occurredAt != null) {
    lines.push(`**When:** ${discordRelativeTimestamp(alert.occurredAt)} (UTC)`);
  }
  return lines.join("\n").trim();
}

function descriptionHeaderAndOverflow(
  alert: Alert,
  severityRenderStyle: SeverityRenderStyle,
): [string, string] {
  const header = embedHeaderBlock(alert, severityRenderStyle);
  const rawMsg = alert.message ?? "";
  if (!rawMsg.trim()) {
    let desc = header;
    if (desc.length > DISCORD_EMBED_DESCRIPTION_MAX) {
      desc = desc.slice(0, DISCORD_EMBED_DESCRIPTION_MAX);
    }
    return [desc, ""];
  }
  const inline = `${header}\n\n${rawMsg}`.trim();
  if (inline.length <= DISCORD_EMBED_DESCRIPTION_MAX) {
    return [inline, ""];
  }
  let note = `${header}\n\n*(Full message in attachment.)*`.trim();
  if (note.length > DISCORD_EMBED_DESCRIPTION_MAX) {
    note = note.slice(0, DISCORD_EMBED_DESCRIPTION_MAX);
  }
  return [note, rawMsg];
}

export function buildAlertEmbed(
  alert: Alert,
  options: {
    options: DiscordTransportOptions;
    includeExceptionInBody: boolean;
    exceptionText: string | null;
  },
): [Record<string, unknown>, string] {
  const rawTitle = (alert.title ?? "").trim();
  const title = truncateStr(rawTitle || "Alert", 256);

  const severityStyle = severityRenderStyleEffective(
    options.options.severityRenderStyle,
    alert.discordSeverityRenderStyle,
  );
  let [desc, overflow] = descriptionHeaderAndOverflow(alert, severityStyle);

  const needExc = Boolean(options.includeExceptionInBody && options.exceptionText);
  const maxMeta = DISCORD_EMBED_MAX_FIELDS - (needExc ? 1 : 0);

  const embed: Record<string, unknown> = {
    title,
    description: desc,
    color: severityEmbedColor(alert.severity),
  };

  if (alert.metadata && Object.keys(alert.metadata).length > 0) {
    embed.fields = metadataToEmbedFields(alert.metadata, {
      urlLinkStyle: options.options.metadataUrlLinkStyle,
      maxFields: Math.max(0, maxMeta),
      metadataEmbedFieldsInline: options.options.metadataEmbedFieldsInline,
    });
  }

  if (needExc && options.exceptionText) {
    const tb = truncateStr(options.exceptionText, DISCORD_EMBED_FIELD_VALUE_MAX - 10);
    let val = `\`\`\`${tb}\`\`\``;
    if (val.length > DISCORD_EMBED_FIELD_VALUE_MAX) {
      val = val.slice(0, DISCORD_EMBED_FIELD_VALUE_MAX - 1) + "…";
    }
    const fields = (embed.fields as Array<Record<string, unknown>>) ?? [];
    fields.push({ name: "Exception", value: val, inline: false });
    embed.fields = fields;
  }

  const footBits: string[] = [];
  if (options.options.embedFooterText) {
    footBits.push(options.options.embedFooterText);
  }
  if (
    options.options.embedFooterAppendServiceEnv &&
    (alert.service || alert.environment)
  ) {
    const bits = [alert.service, alert.environment].filter(Boolean) as string[];
    footBits.push(bits.join(" · "));
  }
  if (footBits.length > 0) {
    embed.footer = { text: truncateStr(footBits.join(" · "), 2048) };
  }

  if (alert.occurredAt != null) {
    const dt = alert.occurredAt;
    const iso = dt.toISOString();
    embed.timestamp = iso.replace(/\+00:00$/, "Z");
  }

  const cap = fitEmbedUnderTotalCap(embed, overflow === "", alert, options.options);
  if (cap[1] != null) {
    overflow = cap[1];
  }
  const shrunk = shrinkEmbedUntilUnderCap(embed);
  return [shrunk, overflow];
}

function embedJsonSizeEstimate(embed: Record<string, unknown>): number {
  return JSON.stringify(embed).length;
}

function fitEmbedUnderTotalCap(
  embed: Record<string, unknown>,
  messageIsInlined: boolean,
  alert: Alert,
  transportOptions: DiscordTransportOptions,
): [Record<string, unknown>, string | null] {
  if (!messageIsInlined) {
    return [embed, null];
  }

  function size(): number {
    return embedJsonSizeEstimate(embed);
  }

  while (size() > DISCORD_EMBED_TOTAL_MAX && embed.fields) {
    if (!popOneNonExceptionField(embed)) {
      break;
    }
  }

  if (size() <= DISCORD_EMBED_TOTAL_MAX) {
    return [embed, null];
  }

  const severityStyle = severityRenderStyleEffective(
    transportOptions.severityRenderStyle,
    alert.discordSeverityRenderStyle,
  );
  const header = embedHeaderBlock(alert, severityStyle);
  let note = `${header}\n\n*(Full message in attachment.)*`.trim();
  if (note.length > DISCORD_EMBED_DESCRIPTION_MAX) {
    note = note.slice(0, DISCORD_EMBED_DESCRIPTION_MAX);
  }
  embed.description = note;
  while (size() > DISCORD_EMBED_TOTAL_MAX && embed.fields) {
    if (!popOneNonExceptionField(embed)) {
      break;
    }
  }
  return [embed, alert.message ?? ""];
}

function popOneNonExceptionField(embed: Record<string, unknown>): boolean {
  const fields = embed.fields as Array<Record<string, unknown>> | undefined;
  if (!fields || fields.length === 0) {
    return false;
  }
  for (let i = fields.length - 1; i >= 0; i--) {
    if (fields[i].name !== "Exception") {
      embed.fields = [...fields.slice(0, i), ...fields.slice(i + 1)];
      return true;
    }
  }
  embed.fields = fields.slice(0, -1);
  return true;
}

function shrinkEmbedUntilUnderCap(embed: Record<string, unknown>): Record<string, unknown> {
  function size(): number {
    return JSON.stringify(embed).length;
  }

  while (size() > DISCORD_EMBED_TOTAL_MAX && embed.fields) {
    const fields = embed.fields as Array<Record<string, unknown>>;
    if (fields.length === 0) {
      break;
    }
    embed.fields = fields.slice(0, -1);
  }
  while (size() > DISCORD_EMBED_TOTAL_MAX) {
    const desc = String(embed.description ?? "");
    if (desc.length < 200) {
      break;
    }
    embed.description = desc.slice(0, Math.floor(desc.length / 2)) + "…";
  }
  return embed;
}
