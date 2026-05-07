import { describe, expect, it } from "vitest";
import { Severity } from "../src/constants.js";
import { createAlert } from "../src/models.js";

describe("Alert", () => {
  it("defaults", () => {
    const alert = createAlert({ message: "hello", severity: Severity.LOW });
    expect(alert.message).toBe("hello");
    expect(alert.severity).toBe(Severity.LOW);
    expect(alert.title).toBeUndefined();
    expect(alert.exception).toBeUndefined();
    expect(alert.metadata).toEqual({});
    expect(alert.service).toBeUndefined();
    expect(alert.environment).toBeUndefined();
  });

  it("metadata is isolated per instance", () => {
    const a = createAlert({ message: "a", severity: Severity.HIGH });
    const b = createAlert({ message: "b", severity: Severity.HIGH });
    a.metadata["k"] = 1;
    expect(b.metadata).toEqual({});
  });

  it("identity fields", () => {
    const alert = createAlert({
      message: "m",
      severity: Severity.HIGH,
      correlationId: "c-1",
      runId: "r-2",
      dedupeKey: "d-3",
    });
    expect(alert.correlationId).toBe("c-1");
    expect(alert.runId).toBe("r-2");
    expect(alert.dedupeKey).toBe("d-3");
  });

  it("optional fields", () => {
    const err = new Error("boom");
    const alert = createAlert({
      message: "m",
      severity: Severity.CRITICAL,
      title: "T",
      exception: err,
      metadata: { x: 1 },
      service: "api",
      environment: "staging",
    });
    expect(alert.title).toBe("T");
    expect(alert.exception).toBe(err);
    expect(alert.metadata).toEqual({ x: 1 });
    expect(alert.service).toBe("api");
    expect(alert.environment).toBe("staging");
  });

  it("severity values", () => {
    expect(Severity.LOW).toBe("LOW");
    expect(Severity.HIGH).toBe("HIGH");
    expect(Severity.CRITICAL).toBe("CRITICAL");
  });
});
