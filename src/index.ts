export { AlertClient } from "./client.js";
export {
  DISCORD_CONTENT_MAX_CHARS,
  DEFAULT_ALERT_BANNER_LINE,
  DEFAULT_CHUNK_SIZE,
  DISCORD_REQUEST_TIMEOUT_MS,
  EMBED_COLOR_CRITICAL,
  EMBED_COLOR_HIGH,
  EMBED_COLOR_LOW,
  EMBED_COLOR_MEDIUM,
  Severity,
} from "./constants.js";
export {
  allowedMentionsOptionsFromEnv,
  discordTransportOptionsFromEnv,
  mergeDiscordTransportOptions,
  nondefaultOptionOverrides,
  type AllowedMentionsOptions,
  type DiscordTransportOptions,
  type GitHubLinkOptions,
  type MetadataUrlLinkStyle,
} from "./discord-options.js";
export { ConfigurationError, TeamAlertsError } from "./exceptions.js";
export {
  alertHasIdentityFields,
  appendFooterToLastChunk,
  applyIdentityMarkersToSplitChunks,
  discordRelativeTimestamp,
  effectiveSplitChunkSizeForIdentityMarkers,
  formatAlertDiscordChunks,
  formatAlertDiscordText,
  formatException,
  formatMetadataMarkdown,
  formatSeverityForDiscord,
  formatSeverityLabel,
  formatSeverityWithLevelBar,
  severityRenderStyleEffective,
  splitLongText,
  truncateText,
} from "./formatters.js";
export { githubBlobUrl, iterTracebackFrames, pickGithubFrame, repoRelativePath } from "./links.js";
export {
  createAlert,
  type Alert,
  type AlertInit,
  type AlertSeverityRenderStyle,
  type DiscordPayloadStyle,
  type SeverityRenderStyle,
} from "./models.js";
export type { SendResult } from "./result.js";
export type { BaseTransport } from "./transports/base.js";
export { DiscordTransport, type DiscordTransportInit } from "./transports/discord.js";
export {
  allowedMentionsPayload,
  buildAlertEmbed,
  metadataToEmbedFields,
  severityEmbedColor,
  tracebackFitsSingleExceptionField,
} from "./discord-embeds.js";
export {
  computeRetrySleepSeconds,
  isRetriableHttpStatus,
  parseRetryAfterSeconds,
} from "./webhook-retry.js";
