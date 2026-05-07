import type { Alert } from "../models.js";
import type { SendResult } from "../result.js";

export interface BaseTransport {
  send(alert: Alert): Promise<SendResult>;
}
