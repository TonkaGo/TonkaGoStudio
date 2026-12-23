import { describe, expect, test } from "bun:test";

import { parseTyped } from "../src/studio/ui/DateTimePicker";

const shown = (date: Date | null) =>
  date && [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes()];

describe("parseTyped", () => {
  test("reads the shown format with the day first", () => {
    expect(shown(parseTyped("06.12.2027 07:30"))).toEqual([2027, 12, 6, 7, 30]);
    expect(shown(parseTyped("06.12.2027"))).toEqual([2027, 12, 6, 0, 0]);
    expect(shown(parseTyped("31.1.2027"))).toEqual([2027, 1, 31, 0, 0]);
  });
  test("reads ISO dates", () => {
    expect(shown(parseTyped("2027-12-06T07:30"))).toEqual([2027, 12, 6, 7, 30]);
  });
  test("keeps the chosen time when only the date is typed", () => {
    expect(shown(parseTyped("06.12.2027", 7, 30))).toEqual([2027, 12, 6, 7, 30]);
  });
  test("refuses incomplete and impossible dates", () => {
    for (const text of ["", "06.12", "06.12.20", "0.12.2027", "31.02.2027", "12.13.2027", "06.12.2027 25:00", "06.12.2027 7"]) {
      expect(parseTyped(text)).toBeNull();
    }
  });
});
