// Live strength meter for new passwords: score bar (0-4) plus the
// concrete checklist from the server policy. Read-only display —
// the server stays authoritative on submit.
import { useT } from "../i18n";
import type { LoginOptions } from "../../api/types";
import { assessPassword } from "./passwordStrength";

const STRENGTH_KEYS = [
  "profile.password_strength_very_weak",
  "profile.password_strength_weak",
  "profile.password_strength_medium",
  "profile.password_strength_good",
  "profile.password_strength_strong",
];

export function PasswordStrengthMeter({
  password,
  policy,
  username = "",
  email = "",
}: {
  password: string;
  policy: LoginOptions["password_policy"] | null;
  username?: string;
  email?: string;
}) {
  const t = useT();
  const assessment = assessPassword(password, policy, username, email);
  const empty = password.length === 0;
  const minLength = policy?.min_length ?? 12;
  const checks: Array<{ ok: boolean; label: string }> = [
    { ok: assessment.length >= minLength, label: t("profile.password_check_length", { min: String(minLength) }) },
    { ok: !assessment.problems.includes("missing_symbol"), label: t("profile.password_check_symbol") },
    { ok: assessment.classes >= 3, label: t("profile.password_check_classes") },
    { ok: !assessment.problems.includes("too_common"), label: t("profile.password_check_common") },
    { ok: !assessment.problems.includes("too_patterned"), label: t("profile.password_check_pattern") },
  ];
  if (assessment.problems.includes("resembles_account")) {
    checks.push({ ok: false, label: t("profile.password_check_account") });
  }
  const label = t(STRENGTH_KEYS[assessment.score] ?? STRENGTH_KEYS[0]);
  return (
    <div className="password-strength" data-score={assessment.score}>
      <div className="password-strength-bar" role="presentation">
        {[0, 1, 2, 3].map((index) => (
          <span key={index} className={index < assessment.score ? "is-filled" : ""} />
        ))}
      </div>
      {!empty && <span className="password-strength-label">{label}</span>}
      <ul className="password-strength-checks">
        {checks.map((check) => (
          <li key={check.label} className={check.ok ? "is-ok" : "is-missing"}>
            {check.ok ? "✓" : "•"} {check.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
