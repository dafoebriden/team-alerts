import { Severity } from "./constants.js";
import { ConfigurationError } from "./exceptions.js";
import { createAlert, type Alert, type AlertInit } from "./models.js";
import type { SendResult } from "./result.js";
import type { BaseTransport } from "./transports/base.js";
import { DiscordTransport, type DiscordTransportInit } from "./transports/discord.js";

export class AlertClient {
  constructor(private readonly transport: BaseTransport) {}

  static fromDiscordWebhookEnv(
    envVar = "DISCORD_WEBHOOK",
    init: DiscordTransportInit = {},
  ): AlertClient {
    const url = (process.env[envVar] ?? "").trim();
    if (!url) {
      throw new ConfigurationError(
        `Environment variable ${envVar} is not set or is empty; cannot create Discord transport.`,
      );
    }
    return new AlertClient(new DiscordTransport(url, init));
  }

  send(alert: Alert): Promise<SendResult> {
    return this.transport.send(alert);
  }

  low(
    message: string,
    extra: Omit<AlertInit, "message" | "severity"> = {},
  ): Promise<SendResult> {
    return this.send(createAlert({ ...extra, message, severity: Severity.LOW }));
  }

  high(
    message: string,
    extra: Omit<AlertInit, "message" | "severity"> = {},
  ): Promise<SendResult> {
    return this.send(createAlert({ ...extra, message, severity: Severity.HIGH }));
  }

  critical(
    message: string,
    extra: Omit<AlertInit, "message" | "severity"> = {},
  ): Promise<SendResult> {
    return this.send(createAlert({ ...extra, message, severity: Severity.CRITICAL }));
  }
}
