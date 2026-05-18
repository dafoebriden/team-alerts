import type { Severity } from "./constants.js";

export type DiscordPayloadStyle = "auto" | "embed" | "plain";

export type SeverityRenderStyle = "bar" | "label" | "emoji" | "emoji_bar";
export type AlertSeverityRenderStyle = "auto" | SeverityRenderStyle;

export interface Alert {
  message: string;
  severity: Severity;
  title?: string | null;
  exception?: Error | null;
  metadata: Record<string, unknown>;
  service?: string | null;
  environment?: string | null;
  correlationId?: string | null;
  runId?: string | null;
  dedupeKey?: string | null;
  occurredAt?: Date | null;
  discordPayloadStyle: DiscordPayloadStyle;
  discordSeverityRenderStyle: AlertSeverityRenderStyle;
}

const DEFAULT_STYLE: DiscordPayloadStyle = "auto";
const DEFAULT_SEVERITY_STYLE: AlertSeverityRenderStyle = "auto";

export type AlertInit = Omit<Alert, "metadata" | "discordPayloadStyle" | "discordSeverityRenderStyle"> & {
  metadata?: Record<string, unknown>;
  discordPayloadStyle?: DiscordPayloadStyle;
  discordSeverityRenderStyle?: AlertSeverityRenderStyle;
};

export function createAlert(init: AlertInit): Alert {
  const { metadata, discordPayloadStyle, discordSeverityRenderStyle, ...rest } = init;
  return {
    ...rest,
    metadata: { ...metadata },
    discordPayloadStyle: discordPayloadStyle ?? DEFAULT_STYLE,
    discordSeverityRenderStyle: discordSeverityRenderStyle ?? DEFAULT_SEVERITY_STYLE,
  };
}
