import {
  DEFAULT_ALERT_BANNER_LINE,
  DISCORD_CONTENT_MAX_CHARS,
  DISCORD_REQUEST_TIMEOUT_MS,
} from "../constants.js";
import {
  allowedMentionsPayload,
  buildAlertEmbed,
  tracebackFitsSingleExceptionField,
} from "../discord-embeds.js";
import {
  discordTransportOptionsFromEnv,
  mergeDiscordTransportOptions,
  type DiscordTransportOptions,
  type GitHubLinkOptions,
} from "../discord-options.js";
import { ConfigurationError } from "../exceptions.js";
import {
  appendFooterToLastChunk,
  formatAlertDiscordChunks,
  formatException,
  severityRenderStyleEffective,
} from "../formatters.js";
import { githubBlobUrl, pickGithubFrame, repoRelativePath } from "../links.js";
import { createAlert, type Alert } from "../models.js";
import type { SendResult } from "../result.js";
import { computeRetrySleepSeconds, isRetriableHttpStatus } from "../webhook-retry.js";
import type { BaseTransport } from "./base.js";

export type DiscordTransportInit = Partial<DiscordTransportOptions> & {
  options?: Partial<DiscordTransportOptions>;
};

function useEmbedsEffective(options: DiscordTransportOptions, alert: Alert): boolean {
  const style = alert.discordPayloadStyle ?? "auto";
  if (style === "embed") {
    return true;
  }
  if (style === "plain") {
    return false;
  }
  return options.useEmbeds;
}

function alertBannerLine(opts: DiscordTransportOptions): string {
  const raw = opts.alertBanner;
  if (raw === "") {
    return "";
  }
  if (raw == null) {
    return DEFAULT_ALERT_BANNER_LINE;
  }
  const line = raw.split("\n", 2)[0].trim();
  return line ? line.slice(0, 400) : DEFAULT_ALERT_BANNER_LINE;
}

function tracebackAttachmentBytes(text: string, maxBytes: number): Uint8Array {
  const enc = new TextEncoder();
  const raw = enc.encode(text);
  if (raw.length <= maxBytes) {
    return raw;
  }
  const note = enc.encode("\n\n… (traceback truncated for Discord attachment size cap)\n");
  const budget = maxBytes - note.length;
  if (budget <= 0) {
    return note.slice(0, maxBytes);
  }
  const head = raw.slice(0, budget);
  const out = new Uint8Array(head.length + note.length);
  out.set(head, 0);
  out.set(note, head.length);
  if (out.length > maxBytes) {
    return out.slice(0, maxBytes);
  }
  return out;
}

function embedTracebackAsFile(tbText: string, attachExceptionOverChars: number | null): boolean {
  if (!tbText) {
    return false;
  }
  if (attachExceptionOverChars != null && tbText.length > attachExceptionOverChars) {
    return true;
  }
  return !tracebackFitsSingleExceptionField(tbText);
}

function embedJsonPayload(embed: Record<string, unknown>, footer: string | null | undefined): Record<
  string,
  unknown
> {
  const out: Record<string, unknown> = { embeds: [embed] };
  if (footer) {
    out.content = footer;
  }
  return out;
}

function mergeMentions(
  payload: Record<string, unknown>,
  mentions: Record<string, unknown> | null,
): Record<string, unknown> {
  if (!mentions) {
    return payload;
  }
  return { ...payload, allowed_mentions: mentions };
}

function githubUrlForException(exc: Error, gh: GitHubLinkOptions): string | null {
  if (!gh.sourceRoot) {
    return null;
  }
  const frame = pickGithubFrame(exc, { skipSitePackages: gh.skipSitePackagesFrames });
  if (frame == null) {
    return null;
  }
  const [filePath, lineno] = frame;
  const rel = repoRelativePath(filePath, gh.sourceRoot);
  if (rel == null) {
    return null;
  }
  return githubBlobUrl({
    repository: gh.repository,
    ref: gh.ref,
    repoPath: rel,
    line: lineno,
    baseUrl: gh.baseUrl,
  });
}

function enrichAlert(alert: Alert, options: DiscordTransportOptions): Alert {
  const meta = { ...alert.metadata };
  let changed = false;
  for (const [key, url] of Object.entries(options.staticLinks)) {
    if (!(key in meta)) {
      meta[key] = url;
      changed = true;
    }
  }
  for (const envName of options.envMetadataKeys) {
    const val = process.env[envName];
    if (val != null && val !== "" && !(envName in meta)) {
      meta[envName] = val;
      changed = true;
    }
  }
  if (options.github && alert.exception != null) {
    const url = githubUrlForException(alert.exception, options.github);
    if (url && !(options.github.metadataKey in meta)) {
      meta[options.github.metadataKey] = url;
      changed = true;
    }
  }
  if (!changed) {
    return alert;
  }
  return createAlert({ ...alert, metadata: meta });
}

async function sleepSeconds(seconds: number): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, Math.max(0, seconds) * 1000);
  });
}

export class DiscordTransport implements BaseTransport {
  private readonly webhookUrl: string;
  private readonly options: DiscordTransportOptions;

  constructor(webhookUrl: string, init: DiscordTransportInit = {}) {
    const stripped = (webhookUrl ?? "").trim();
    if (!stripped) {
      throw new ConfigurationError("Discord webhook URL is missing or empty.");
    }
    this.webhookUrl = stripped;
    const { options, ...kw } = init;
    this.options = mergeDiscordTransportOptions(discordTransportOptionsFromEnv(), options ?? null, kw);
  }

  getWebhookUrl(): string {
    return this.webhookUrl;
  }

  getOptions(): DiscordTransportOptions {
    return this.options;
  }

  async send(alert: Alert): Promise<SendResult> {
    const prepared = enrichAlert(alert, this.options);
    const mentions = allowedMentionsPayload(this.options.allowedMentions);

    const tbText =
      prepared.exception != null ? formatException(prepared.exception) : "";
    const threshold = this.options.attachExceptionOverChars;
    const useFile =
      threshold != null &&
      prepared.exception != null &&
      tbText.length > 0 &&
      tbText.length > threshold;

    if (useEmbedsEffective(this.options, prepared)) {
      return this.sendEmbedMode(prepared, tbText, mentions);
    }

    const severityStyle = severityRenderStyleEffective(
      this.options.severityRenderStyle,
      prepared.discordSeverityRenderStyle,
    );

    if (useFile) {
      let chunks = [
        ...formatAlertDiscordChunks(prepared, {
          includeExceptionInBody: false,
          exceptionAttachmentFilename: this.options.exceptionAttachmentFilename,
          metadataUrlLinkStyle: this.options.metadataUrlLinkStyle,
          alertBanner: alertBannerLine(this.options),
          severityRenderStyle: severityStyle,
        }),
      ];
      chunks = appendFooterToLastChunk(chunks, this.options.alertFooter);
      const fullPlain = chunks.join("\n");
      const tbBytes = tracebackAttachmentBytes(tbText, this.options.maxAttachmentBytes);
      const bodyBytes = tracebackAttachmentBytes(fullPlain, this.options.maxAttachmentBytes);
      return this.postMultipartFiles({
        content: "*(Traceback and full alert are attached.)*",
        embeds: null,
        files: [
          { filename: this.options.exceptionAttachmentFilename, bytes: tbBytes, description: "Python traceback" },
          { filename: this.options.messageAttachmentFilename, bytes: bodyBytes, description: "Full alert text" },
        ],
        mentions,
      });
    }

    let chunksPlain = [
      ...formatAlertDiscordChunks(prepared, {
        metadataUrlLinkStyle: this.options.metadataUrlLinkStyle,
        alertBanner: alertBannerLine(this.options),
        severityRenderStyle: severityStyle,
      }),
    ];
    chunksPlain = appendFooterToLastChunk(chunksPlain, this.options.alertFooter);
    const fullPlain2 = chunksPlain.join("\n");
    if (fullPlain2.length <= DISCORD_CONTENT_MAX_CHARS) {
      return this.postPayload({ content: fullPlain2 }, { mentions });
    }
    return this.postMultipartFiles({
      content: "*(Full alert attached.)*",
      embeds: null,
      files: [
        {
          filename: this.options.messageAttachmentFilename,
          bytes: tracebackAttachmentBytes(fullPlain2, this.options.maxAttachmentBytes),
          description: "Full alert text",
        },
      ],
      mentions,
    });
  }

  private async sendEmbedMode(
    alert: Alert,
    tbText: string,
    mentions: Record<string, unknown> | null,
  ): Promise<SendResult> {
    const threshold = this.options.attachExceptionOverChars;
    const useTbFile = embedTracebackAsFile(tbText, threshold);
    const [embed, overflow] = buildAlertEmbed(alert, {
      options: this.options,
      includeExceptionInBody: Boolean(tbText) && !useTbFile,
      exceptionText: useTbFile ? null : tbText,
    });

    const footer = (this.options.alertFooter ?? "").trim();
    const overflowText = overflow.trim();
    const files: Array<{ filename: string; bytes: Uint8Array; description: string }> = [];

    if (overflowText) {
      let body = overflowText;
      if (footer && !useTbFile) {
        body = `${body}\n\n${footer}`;
      }
      files.push({
        filename: this.options.messageAttachmentFilename,
        bytes: tracebackAttachmentBytes(body, this.options.maxAttachmentBytes),
        description: "Full message text",
      });
    }
    if (useTbFile) {
      let tbBody = tbText;
      if (footer) {
        tbBody = `${tbText}\n\n${footer}`;
      }
      files.push({
        filename: this.options.exceptionAttachmentFilename,
        bytes: tracebackAttachmentBytes(tbBody, this.options.maxAttachmentBytes),
        description: "Python traceback",
      });
    }

    if (files.length > 0) {
      return this.postMultipartFiles({
        content: "",
        embeds: [embed],
        files,
        mentions,
      });
    }

    const payload = embedJsonPayload(embed, footer || null);
    return this.postPayload(payload, { mentions });
  }

  private async postPayload(
    payload: Record<string, unknown>,
    options: { mentions: Record<string, unknown> | null },
  ): Promise<SendResult> {
    const body = mergeMentions(payload, options.mentions);
    return this.executeWebhookAttempts(async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), DISCORD_REQUEST_TIMEOUT_MS);
      try {
        return await fetch(this.webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }
    });
  }

  private async postMultipartFiles(params: {
    content: string;
    embeds: Array<Record<string, unknown>> | null;
    files: Array<{ filename: string; bytes: Uint8Array; description: string }>;
    mentions: Record<string, unknown> | null;
  }): Promise<SendResult> {
    const attachments = params.files.map((f, i) => {
      const desc =
        f.description.length <= 100 ? f.description : `${f.description.slice(0, 99)}…`;
      return { id: i, filename: f.filename, description: desc };
    });

    const payload: Record<string, unknown> = {};
    if (params.content) {
      payload.content = params.content;
    }
    if (params.embeds != null) {
      payload.embeds = params.embeds;
    }
    payload.attachments = attachments;
    const body = mergeMentions(payload, params.mentions);

    return this.executeWebhookAttempts(async () => {
      const form = new FormData();
      form.append("payload_json", JSON.stringify(body));
      for (let i = 0; i < params.files.length; i++) {
        const f = params.files[i];
        const blob = new Blob([f.bytes], { type: "text/plain; charset=utf-8" });
        form.append(`files[${i}]`, blob, f.filename);
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), DISCORD_REQUEST_TIMEOUT_MS);
      try {
        return await fetch(this.webhookUrl, {
          method: "POST",
          body: form,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }
    });
  }

  private async executeWebhookAttempts(
    doFetch: () => Promise<Response>,
  ): Promise<SendResult> {
    const maxAttempts = Math.max(1, this.options.webhookMaxAttempts);
    const opts = this.options;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const response = await doFetch();
        const text = await response.text();
        if (response.ok) {
          return { success: true, statusCode: response.status, responseText: text };
        }
        const last: SendResult = {
          success: false,
          statusCode: response.status,
          responseText: text,
          errorMessage: `HTTP ${response.status}`,
        };
        if (attempt >= maxAttempts - 1 || !isRetriableHttpStatus(response.status)) {
          return last;
        }
        const delay = computeRetrySleepSeconds({
          attemptIndex: attempt,
          response,
          baseDelaySeconds: opts.webhookRetryBaseDelaySeconds,
          maxDelaySeconds: opts.webhookRetryMaxDelaySeconds,
          jitterSeconds: opts.webhookRetryJitterSeconds,
        });
        await sleepSeconds(delay);
      } catch (exc) {
        const msg = exc instanceof Error ? exc.message : String(exc);
        const last: SendResult = {
          success: false,
          statusCode: null,
          responseText: "",
          errorMessage: msg,
        };
        if (attempt >= maxAttempts - 1) {
          return last;
        }
        const delay = computeRetrySleepSeconds({
          attemptIndex: attempt,
          response: null,
          baseDelaySeconds: opts.webhookRetryBaseDelaySeconds,
          maxDelaySeconds: opts.webhookRetryMaxDelaySeconds,
          jitterSeconds: opts.webhookRetryJitterSeconds,
        });
        await sleepSeconds(delay);
      }
    }
    return { success: false, statusCode: null, responseText: "", errorMessage: "send failed" };
  }
}
