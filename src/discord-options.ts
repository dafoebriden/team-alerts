import type { SeverityRenderStyle } from "./models.js";

export type MetadataUrlLinkStyle = "angle" | "markdown";

export interface AllowedMentionsOptions {
  roleIds: readonly string[];
  userIds: readonly string[];
  allowEveryone: boolean;
}

export function allowedMentionsOptionsFromEnv(): AllowedMentionsOptions | null {
  const rolesRaw = (process.env.TEAM_ALERTS_ALLOWED_ROLE_IDS ?? "").trim();
  const usersRaw = (process.env.TEAM_ALERTS_ALLOWED_USER_IDS ?? "").trim();
  const everyoneRaw = (process.env.TEAM_ALERTS_ALLOW_EVERYONE_MENTION ?? "").trim().toLowerCase();
  const allowEveryone = ["1", "true", "yes", "on"].includes(everyoneRaw);

  const roleIds = rolesRaw
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean);
  const userIds = usersRaw
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);

  if (roleIds.length === 0 && userIds.length === 0 && !allowEveryone) {
    return null;
  }
  return { roleIds, userIds, allowEveryone };
}

export interface GitHubLinkOptions {
  repository: string;
  ref: string;
  sourceRoot?: string | null;
  baseUrl: string;
  skipSitePackagesFrames: boolean;
  metadataKey: string;
}

export interface DiscordTransportOptions {
  attachExceptionOverChars: number | null;
  exceptionAttachmentFilename: string;
  messageAttachmentFilename: string;
  maxAttachmentBytes: number;
  github: GitHubLinkOptions | null;
  staticLinks: Record<string, string>;
  envMetadataKeys: readonly string[];
  metadataUrlLinkStyle: MetadataUrlLinkStyle;
  severityRenderStyle: SeverityRenderStyle;
  metadataEmbedFieldsInline: boolean;
  alertBanner: string | null;
  useEmbeds: boolean;
  allowedMentions: AllowedMentionsOptions | null;
  alertFooter: string | null;
  embedFooterText: string | null;
  embedFooterAppendServiceEnv: boolean;
  webhookMaxAttempts: number;
  webhookRetryBaseDelaySeconds: number;
  webhookRetryMaxDelaySeconds: number;
  webhookRetryJitterSeconds: number;
}

function defaultDiscordTransportOptions(): DiscordTransportOptions {
  return {
    attachExceptionOverChars: null,
    exceptionAttachmentFilename: "traceback.txt",
    messageAttachmentFilename: "message.txt",
    maxAttachmentBytes: 8_000_000,
    github: null,
    staticLinks: {},
    envMetadataKeys: [],
    metadataUrlLinkStyle: "angle",
    severityRenderStyle: "emoji",
    metadataEmbedFieldsInline: true,
    alertBanner: null,
    useEmbeds: true,
    allowedMentions: null,
    alertFooter: null,
    embedFooterText: null,
    embedFooterAppendServiceEnv: false,
    webhookMaxAttempts: 3,
    webhookRetryBaseDelaySeconds: 0.5,
    webhookRetryMaxDelaySeconds: 60,
    webhookRetryJitterSeconds: 0.25,
  };
}

function githubHtmlBaseFromEnv(): string {
  const raw = (process.env.GITHUB_SERVER_URL ?? "").trim().replace(/\/+$/, "");
  if (!raw) {
    return "https://github.com";
  }
  if (raw.endsWith("/api/v3")) {
    return raw.slice(0, -"/api/v3".length) || "https://github.com";
  }
  return raw;
}

export function discordTransportOptionsFromEnv(params?: {
  attachExceptionOverChars?: number | null;
  exceptionAttachmentFilename?: string;
}): DiscordTransportOptions {
  const exceptionAttachmentFilename =
    params?.exceptionAttachmentFilename ?? "traceback.txt";

  const repo = (process.env.GITHUB_REPOSITORY ?? "").trim();
  const ref =
    (process.env.GITHUB_SHA ?? "").trim() ||
    (process.env.GIT_COMMIT ?? "").trim() ||
    (process.env.GITHUB_REF_NAME ?? "").trim();
  const sourceRoot = (process.env.TEAM_ALERTS_GITHUB_SOURCE_ROOT ?? "").trim() || null;

  let github: GitHubLinkOptions | null = null;
  if (repo && ref) {
    const base = githubHtmlBaseFromEnv();
    github = {
      repository: repo,
      ref,
      sourceRoot,
      baseUrl: base,
      skipSitePackagesFrames: true,
      metadataKey: "GitHub",
    };
  }

  const threshRaw = (process.env.TEAM_ALERTS_ATTACH_EXCEPTION_OVER ?? "").trim();
  let threshold = params?.attachExceptionOverChars ?? null;
  if (threshold == null && /^\d+$/.test(threshRaw)) {
    threshold = Number.parseInt(threshRaw, 10);
  }

  const envKeysRaw = (process.env.TEAM_ALERTS_ENV_METADATA ?? "").trim();
  const envKeys = envKeysRaw
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);

  const styleRaw = (process.env.TEAM_ALERTS_METADATA_URL_STYLE ?? "").trim().toLowerCase();
  let linkStyle: MetadataUrlLinkStyle = "angle";
  if (["markdown", "md", "labeled"].includes(styleRaw)) {
    linkStyle = "markdown";
  }

  const bannerRaw = (process.env.TEAM_ALERTS_ALERT_BANNER ?? "").trim();
  let alertBanner: string | null = null;
  if (["0", "false", "no", "off"].includes(bannerRaw.toLowerCase())) {
    alertBanner = "";
  } else if (bannerRaw) {
    alertBanner = bannerRaw;
  }

  const embedsRaw = (process.env.TEAM_ALERTS_USE_EMBEDS ?? "").trim().toLowerCase();
  let useEmbeds = true;
  if (["0", "false", "no", "off", "plain", "raw"].includes(embedsRaw)) {
    useEmbeds = false;
  } else if (["1", "true", "yes", "on", "embed"].includes(embedsRaw)) {
    useEmbeds = true;
  }

  const alertFooter = (process.env.TEAM_ALERTS_ALERT_FOOTER ?? "").trim() || null;
  const embedFooter = (process.env.TEAM_ALERTS_EMBED_FOOTER ?? "").trim() || null;

  const severityStyleRaw = (process.env.TEAM_ALERTS_SEVERITY_RENDER_STYLE ?? "").trim().toLowerCase();
  let severityRenderStyle: SeverityRenderStyle = "emoji";
  if (["bar", "label", "emoji", "emoji_bar"].includes(severityStyleRaw)) {
    severityRenderStyle = severityStyleRaw as SeverityRenderStyle;
  }

  const inlineRaw = (process.env.TEAM_ALERTS_METADATA_EMBED_FIELDS_INLINE ?? "").trim().toLowerCase();
  let metadataEmbedFieldsInline = true;
  if (["0", "false", "no", "off"].includes(inlineRaw)) {
    metadataEmbedFieldsInline = false;
  } else if (["1", "true", "yes", "on"].includes(inlineRaw)) {
    metadataEmbedFieldsInline = true;
  }

  const allowed = allowedMentionsOptionsFromEnv();

  const maxAttemptsRaw = (process.env.TEAM_ALERTS_WEBHOOK_MAX_ATTEMPTS ?? "").trim();
  let webhookMaxAttempts = 3;
  if (/^\d+$/.test(maxAttemptsRaw) && Number.parseInt(maxAttemptsRaw, 10) >= 1) {
    webhookMaxAttempts = Number.parseInt(maxAttemptsRaw, 10);
  }

  return {
    attachExceptionOverChars: threshold,
    exceptionAttachmentFilename,
    messageAttachmentFilename: "message.txt",
    maxAttachmentBytes: 8_000_000,
    github,
    staticLinks: {},
    envMetadataKeys: envKeys,
    metadataUrlLinkStyle: linkStyle,
    severityRenderStyle,
    metadataEmbedFieldsInline,
    alertBanner,
    useEmbeds,
    allowedMentions: allowed,
    alertFooter,
    embedFooterText: embedFooter,
    embedFooterAppendServiceEnv: false,
    webhookMaxAttempts,
    webhookRetryBaseDelaySeconds: 0.5,
    webhookRetryMaxDelaySeconds: 60,
    webhookRetryJitterSeconds: 0.25,
  };
}

export function nondefaultOptionOverrides(
  options: DiscordTransportOptions,
): Partial<DiscordTransportOptions> {
  const baseline = defaultDiscordTransportOptions();
  const out: Partial<DiscordTransportOptions> = {};
  (Object.keys(baseline) as (keyof DiscordTransportOptions)[]).forEach((key) => {
    if (!optionsEqualField(key, options[key], baseline[key])) {
      (out as Record<string, unknown>)[key] = options[key];
    }
  });
  return out;
}

function optionsEqualField(
  key: keyof DiscordTransportOptions,
  a: unknown,
  b: unknown,
): boolean {
  if (key === "github") {
    if (a === b) return true;
    if (a == null || b == null) return a === b;
    const ga = a as GitHubLinkOptions;
    const gb = b as GitHubLinkOptions;
    return (
      ga.repository === gb.repository &&
      ga.ref === gb.ref &&
      ga.sourceRoot === gb.sourceRoot &&
      ga.baseUrl === gb.baseUrl &&
      ga.skipSitePackagesFrames === gb.skipSitePackagesFrames &&
      ga.metadataKey === gb.metadataKey
    );
  }
  if (key === "allowedMentions") {
    if (a === b) return true;
    if (a == null || b == null) return a === b;
    const ma = a as AllowedMentionsOptions;
    const mb = b as AllowedMentionsOptions;
    return (
      JSON.stringify([...ma.roleIds]) === JSON.stringify([...mb.roleIds]) &&
      JSON.stringify([...ma.userIds]) === JSON.stringify([...mb.userIds]) &&
      ma.allowEveryone === mb.allowEveryone
    );
  }
  if (key === "staticLinks" || key === "envMetadataKeys") {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return a === b;
}

export function mergeDiscordTransportOptions(
  envBase: DiscordTransportOptions,
  explicit: Partial<DiscordTransportOptions> | null | undefined,
  kw: Partial<DiscordTransportOptions>,
): DiscordTransportOptions {
  let merged: DiscordTransportOptions = { ...envBase };
  if (explicit) {
    const full = { ...defaultDiscordTransportOptions(), ...explicit };
    merged = { ...merged, ...nondefaultOptionOverrides(full) };
  }
  if (Object.keys(kw).length > 0) {
    merged = { ...merged, ...kw };
  }
  return merged;
}

export { defaultDiscordTransportOptions };
