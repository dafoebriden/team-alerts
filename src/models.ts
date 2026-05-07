import type { Severity } from "./constants.js";

export type DiscordPayloadStyle = "auto" | "embed" | "plain";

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
}

const DEFAULT_STYLE: DiscordPayloadStyle = "auto";

export type AlertInit = Omit<Alert, "metadata" | "discordPayloadStyle"> & {
  metadata?: Record<string, unknown>;
  discordPayloadStyle?: DiscordPayloadStyle;
};

export function createAlert(init: AlertInit): Alert {
  const { metadata, discordPayloadStyle, ...rest } = init;
  return {
    ...rest,
    metadata: { ...metadata },
    discordPayloadStyle: discordPayloadStyle ?? DEFAULT_STYLE,
  };
}
