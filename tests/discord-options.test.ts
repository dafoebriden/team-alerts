import { describe, expect, it } from "vitest";
import {
  defaultDiscordTransportOptions,
  discordTransportOptionsFromEnv,
  mergeDiscordTransportOptions,
  nondefaultOptionOverrides,
  type DiscordTransportOptions,
} from "../src/discord-options.js";

describe("DiscordTransportOptions", () => {
  it("fromEnv github and threshold", () => {
    process.env.GITHUB_REPOSITORY = "org/repo";
    process.env.GITHUB_SHA = "deadbeef";
    process.env.TEAM_ALERTS_GITHUB_SOURCE_ROOT = "/src";
    process.env.TEAM_ALERTS_ATTACH_EXCEPTION_OVER = "500";
    process.env.TEAM_ALERTS_ENV_METADATA = "CI_JOB_URL,MISSING";

    const opts = discordTransportOptionsFromEnv();
    expect(opts.github).not.toBeNull();
    expect(opts.github!.repository).toBe("org/repo");
    expect(opts.github!.ref).toBe("deadbeef");
    expect(opts.github!.sourceRoot).toBe("/src");
    expect(opts.attachExceptionOverChars).toBe(500);
    expect(opts.envMetadataKeys).toContain("CI_JOB_URL");
  });

  it("fromEnv without github when repo missing", () => {
    const opts = discordTransportOptionsFromEnv();
    expect(opts.github).toBeNull();
  });

  it("fromEnv alert banner disable", () => {
    process.env.TEAM_ALERTS_ALERT_BANNER = "0";
    expect(discordTransportOptionsFromEnv().alertBanner).toBe("");
  });

  it("fromEnv alert banner custom", () => {
    process.env.TEAM_ALERTS_ALERT_BANNER = "~~~ staging ~~~";
    expect(discordTransportOptionsFromEnv().alertBanner).toBe("~~~ staging ~~~");
  });

  it("fromEnv useEmbeds defaults true", () => {
    expect(discordTransportOptionsFromEnv().useEmbeds).toBe(true);
  });

  it("fromEnv useEmbeds plain disables", () => {
    process.env.TEAM_ALERTS_USE_EMBEDS = "plain";
    expect(discordTransportOptionsFromEnv().useEmbeds).toBe(false);
  });

  it("fromEnv webhook max attempts", () => {
    process.env.TEAM_ALERTS_WEBHOOK_MAX_ATTEMPTS = "1";
    expect(discordTransportOptionsFromEnv().webhookMaxAttempts).toBe(1);
    process.env.TEAM_ALERTS_WEBHOOK_MAX_ATTEMPTS = "7";
    expect(discordTransportOptionsFromEnv().webhookMaxAttempts).toBe(7);
  });

  it("fromEnv metadata url link style", () => {
    process.env.TEAM_ALERTS_METADATA_URL_STYLE = "markdown";
    expect(discordTransportOptionsFromEnv().metadataUrlLinkStyle).toBe("markdown");
    process.env.TEAM_ALERTS_METADATA_URL_STYLE = "labeled";
    expect(discordTransportOptionsFromEnv().metadataUrlLinkStyle).toBe("markdown");
    process.env.TEAM_ALERTS_METADATA_URL_STYLE = "angle";
    expect(discordTransportOptionsFromEnv().metadataUrlLinkStyle).toBe("angle");
  });

  it("nondefaultOptionOverrides only differs from defaults", () => {
    const opts: DiscordTransportOptions = {
      ...defaultDiscordTransportOptions(),
      useEmbeds: false,
      webhookMaxAttempts: 5,
    };
    const keys = new Set(Object.keys(nondefaultOptionOverrides(opts)));
    expect(keys.has("useEmbeds")).toBe(true);
    expect(keys.has("webhookMaxAttempts")).toBe(true);
    expect(keys.has("github")).toBe(false);
  });

  it("merge env only when no explicit options", () => {
    process.env.GITHUB_REPOSITORY = "org/repo";
    process.env.GITHUB_SHA = "abc";
    process.env.TEAM_ALERTS_WEBHOOK_MAX_ATTEMPTS = "9";
    const merged = mergeDiscordTransportOptions(discordTransportOptionsFromEnv(), null, {});
    expect(merged.github).not.toBeNull();
    expect(merged.github!.repository).toBe("org/repo");
    expect(merged.webhookMaxAttempts).toBe(9);
  });

  it("merge explicit options patch env", () => {
    process.env.TEAM_ALERTS_USE_EMBEDS = "1";
    process.env.TEAM_ALERTS_WEBHOOK_MAX_ATTEMPTS = "9";
    const merged = mergeDiscordTransportOptions(discordTransportOptionsFromEnv(), { useEmbeds: false, webhookMaxAttempts: 2 }, {});
    expect(merged.useEmbeds).toBe(false);
    expect(merged.webhookMaxAttempts).toBe(2);
  });

  it("merge env keeps field when options matches default", () => {
    process.env.TEAM_ALERTS_WEBHOOK_MAX_ATTEMPTS = "9";
    const merged = mergeDiscordTransportOptions(
      discordTransportOptionsFromEnv(),
      { webhookMaxAttempts: 3 },
      {},
    );
    expect(merged.webhookMaxAttempts).toBe(9);
  });

  it("merge env keeps field when options value equals default useEmbeds", () => {
    process.env.TEAM_ALERTS_USE_EMBEDS = "plain";
    const merged = mergeDiscordTransportOptions(
      discordTransportOptionsFromEnv(),
      { useEmbeds: true },
      {},
    );
    expect(merged.useEmbeds).toBe(false);
  });

  it("merge kwargs override env even when options matches default", () => {
    process.env.TEAM_ALERTS_USE_EMBEDS = "plain";
    const merged = mergeDiscordTransportOptions(
      discordTransportOptionsFromEnv(),
      { useEmbeds: true },
      { useEmbeds: true },
    );
    expect(merged.useEmbeds).toBe(true);
  });
});
