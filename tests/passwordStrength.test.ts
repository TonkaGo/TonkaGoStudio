import { describe, expect, test } from "bun:test";

import { assessPassword, DEFAULT_PASSWORD_POLICY } from "../src/studio/auth/passwordStrength";

describe("assessPassword mirrors the server policy", () => {
  test("rejects the classic patterned password", () => {
    const result = assessPassword("123456$abcd!", DEFAULT_PASSWORD_POLICY);
    expect(result.accepted).toBe(false);
    expect(result.problems).toContain("too_patterned");
    expect(result.score).toBe(0);
  });

  test("requires a symbol", () => {
    const result = assessPassword("KorrektPferd42Batterie", DEFAULT_PASSWORD_POLICY);
    expect(result.accepted).toBe(false);
    expect(result.problems).toContain("missing_symbol");
  });

  test("accepts a strong passphrase", () => {
    const result = assessPassword("Korrekt-Pferd-42-Batterie!", DEFAULT_PASSWORD_POLICY);
    expect(result.accepted).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(3);
  });

  test("rejects short passwords", () => {
    const result = assessPassword("Kurz1!", DEFAULT_PASSWORD_POLICY);
    expect(result.accepted).toBe(false);
    expect(result.problems).toContain("too_short");
  });
});
