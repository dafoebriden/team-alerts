export class TeamAlertsError extends Error {
  constructor(message?: string) {
    super(message);
    this.name = "TeamAlertsError";
  }
}

export class ConfigurationError extends TeamAlertsError {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}
