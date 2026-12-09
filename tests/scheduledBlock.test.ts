import { describe, expect, it } from "bun:test";
import { localDateTimeValue, scheduledBlockInterval } from "../src/studio/features/documents/scheduledBlock";

describe("scheduled block interval", () => {
  it("converts local date-time inputs to explicit UTC instants", () => {
    const result = scheduledBlockInterval("2026-12-09T10:00", "2026-12-09T11:00");
    expect("error" in result).toBe(false);
    if ("interval" in result) {
      expect(Date.parse(result.interval.visible_from ?? "")).toBe(new Date("2026-12-09T10:00").getTime());
      expect(Date.parse(result.interval.visible_until ?? "")).toBe(new Date("2026-12-09T11:00").getTime());
      expect(localDateTimeValue(result.interval.visible_from)).toBe("2026-12-09T10:00");
    }
  });

  it("allows open-ended intervals and rejects reversed or invalid limits", () => {
    const empty = scheduledBlockInterval("", "");
    expect("interval" in empty ? empty.interval : null).toEqual({});
    expect(scheduledBlockInterval("2026-12-09T11:00", "2026-12-09T10:00")).toEqual({
      error: "Das Enddatum muss nach dem Startdatum liegen.",
    });
    expect(scheduledBlockInterval("invalid", "")).toEqual({
      error: "Bitte gültige Zeitpunkte eingeben.",
    });
  });
});
