// Client mirror of the server password policy
// (service.DefaultPasswordPolicy + AssessPasswordStrength). The
// server remains authoritative; this only drives the live meter so
// users see why a password is refused before submitting.
import type { LoginOptions } from "../../api/types";

export interface PasswordAssessment {
  score: number; // 0..4
  length: number;
  classes: number;
  problems: string[];
  accepted: boolean;
}

const KEYBOARD_ROWS = [
  "qwertzuiop", "qwertyuiop", "asdfghjkl", "yxcvbnm", "1234567890",
  "azertyuiop", "qsdfghjklm", "wxcvbn",
];

const COMMON = new Set([
  "password", "password1", "password123", "123456", "12345678", "123456789",
  "1234567890", "12345", "qwerty", "qwerty123", "abc123", "111111", "123123",
  "admin", "admin123", "administrator", "letmein", "welcome", "welcome123",
  "login", "changeme", "default", "secret", "secret123", "monkey", "dragon",
  "football", "baseball", "iloveyou", "princess", "sunshine", "master",
  "hello", "freedom", "whatever", "qazwsx", "trustno1", "starwars",
  "passw0rd", "p@ssw0rd", "passwort", "passwort123", "geheim", "geheimnis",
  "admin2024", "admin2025", "admin2026", "password2024", "password2025",
  "password2026", "tonkago", "tonkago123",
]);

function characterClasses(password: string): number {
  let lower = false, upper = false, digit = false, symbol = false;
  for (const ch of password) {
    if (ch >= "a" && ch <= "z") lower = true;
    else if (ch >= "A" && ch <= "Z") upper = true;
    else if (ch >= "0" && ch <= "9") digit = true;
    else symbol = true;
  }
  return [lower, upper, digit, symbol].filter(Boolean).length;
}

function hasSymbol(password: string): boolean {
  return /[^A-Za-z0-9]/.test(password);
}

function hasSequentialRun(password: string, minLen: number): boolean {
  const chars = [...password].map((ch) => ch.codePointAt(0) ?? 0);
  for (let i = 0; i + minLen - 1 < chars.length; i++) {
    const step = chars[i + 1] - chars[i];
    if (step !== 1 && step !== -1) continue;
    let ok = true;
    for (let j = 1; j < minLen; j++) {
      if (chars[i + j] - chars[i + j - 1] !== step) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}

function hasRepeatedRun(password: string): boolean {
  const chars = [...password];
  let count = 1;
  for (let i = 1; i < chars.length; i++) {
    if (chars[i] === chars[i - 1]) {
      count++;
      if (count >= 4) return true;
    } else count = 1;
  }
  for (let unit = 2; unit <= 4; unit++) {
    let reps = 0;
    for (let i = 0; i + unit <= chars.length; i += unit) {
      let same = true;
      for (let j = 0; j < unit; j++) {
        if (chars[i + j] !== chars[j]) { same = false; break; }
      }
      if (!same) break;
      reps++;
      if (reps >= 3) return true;
    }
  }
  return false;
}

function hasKeyboardWalk(password: string): boolean {
  const lowered = password.toLowerCase();
  for (const row of KEYBOARD_ROWS) {
    if (lowered.includes(row.slice(0, 5))) return true;
    const reversed = [...row].reverse().join("");
    if (lowered.includes(reversed.slice(0, 5))) return true;
  }
  return false;
}

function isCommonPassword(lowered: string): boolean {
  if (COMMON.has(lowered)) return true;
  const trimmed = lowered.replace(/[0-9!?.*]+$/, "");
  return COMMON.has(trimmed) || lowered === "tonkago" || lowered === "tonkago123";
}

function containsToken(haystack: string, needle: string): boolean {
  let start = 0;
  for (;;) {
    const idx = haystack.indexOf(needle, start);
    if (idx < 0) return false;
    const end = idx + needle.length;
    const isLetter = (ch: string): boolean => (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z");
    const beforeOK = idx === 0 || !isLetter(haystack[idx - 1]);
    const afterOK = end === haystack.length || !isLetter(haystack[end]);
    if (beforeOK && afterOK) return true;
    start = idx + 1;
    if (start >= haystack.length) return false;
  }
}

export function assessPassword(
  password: string,
  policy: LoginOptions["password_policy"] | null,
  username = "",
  email = "",
): PasswordAssessment {
  const minLength = policy?.min_length ?? 12;
  const minStrength = policy?.min_strength ?? 2;
  const requireSymbol = policy?.require_symbol ?? true;
  const length = [...password].length;
  const classes = characterClasses(password);
  const lowered = password.toLowerCase();
  const problems: string[] = [];

  if (length < minLength) problems.push("too_short");
  if (requireSymbol && !hasSymbol(password)) problems.push("missing_symbol");
  if (classes < 3) problems.push("too_few_classes");
  if (isCommonPassword(lowered)) problems.push("too_common");
  if (hasSequentialRun(password, 5) || hasRepeatedRun(password) || hasKeyboardWalk(password)) {
    problems.push("too_patterned");
  }
  for (const identifier of [username.toLowerCase(), email.toLowerCase()]) {
    const local = identifier.split("@")[0];
    if ((identifier.length >= 4 && containsToken(lowered, identifier)) ||
        (local.length >= 4 && containsToken(lowered, local))) {
      problems.push("resembles_account");
      break;
    }
  }

  let score = 0;
  if (length >= minLength) score++;
  if (length >= 16) score++;
  if (classes >= 3) score++;
  if (classes === 4) score++;
  for (const problem of problems) {
    if (problem === "too_common" || problem === "too_patterned" || problem === "resembles_account") score = 0;
    else if (problem === "too_short") score = Math.min(score, 1);
    else if (problem === "missing_symbol" || problem === "too_few_classes") score = Math.min(score, 2);
  }

  return { score, length, classes, problems, accepted: password.length > 0 && score >= minStrength && problems.length === 0 };
}

export const DEFAULT_PASSWORD_POLICY: LoginOptions["password_policy"] = {
  min_length: 12,
  require_symbol: true,
  min_strength: 2,
  max_score: 4,
};
