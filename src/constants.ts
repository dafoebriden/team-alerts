export enum Severity {
  LOW = "LOW",
  MEDIUM = "MEDIUM",
  HIGH = "HIGH",
  CRITICAL = "CRITICAL",
}

export const DISCORD_CONTENT_MAX_CHARS = 2000;

export const DEFAULT_CHUNK_SIZE = 1900;

export const DISCORD_REQUEST_TIMEOUT_MS = 15_000;

export const DEFAULT_ALERT_BANNER_LINE = "▬".repeat(28);

export const DISCORD_EMBED_DESCRIPTION_MAX = 4096;
export const DISCORD_EMBED_FIELD_NAME_MAX = 256;
export const DISCORD_EMBED_FIELD_VALUE_MAX = 1024;
export const DISCORD_EMBED_MAX_FIELDS = 25;
export const DISCORD_EMBED_TOTAL_MAX = 6000;

export const EMBED_COLOR_LOW = 0x57f287;
export const EMBED_COLOR_MEDIUM = 0xfee75c;
export const EMBED_COLOR_HIGH = 0xf26522;
export const EMBED_COLOR_CRITICAL = 0xed4245;
