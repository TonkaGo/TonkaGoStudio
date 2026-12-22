export const emptyFilters = { name: "", user: "", bundle: "", site: "", from: "", to: "" };

// API timestamps use a half-open interval. Step by a calendar day in the
// browser time zone so the last day includes clock changes.
export function logQuery(filters: { from: string; to: string } & Record<string, string>): string | null {
  const params = new URLSearchParams();
  for (const [key, text] of Object.entries(filters)) {
    const value = text.trim();
    if (value && key !== "from" && key !== "to") params.set(key, value);
  }
  if (filters.from && filters.to && filters.to < filters.from) return null;
  for (const key of ["from", "to"] as const) {
    if (!filters[key]) continue;
    const day = new Date(filters[key] + "T00:00:00");
    if (Number.isNaN(day.getTime())) return null;
    if (key === "to") day.setDate(day.getDate() + 1);
    params.set(key === "to" ? "until" : "from", day.toISOString());
  }
  return params.toString();
}

export function eventTone(name: string) {
  if (/[._](denied|failed)$/.test(name)) return "is-danger";
  if (/^(document|object|asset)\.(create|save|publish|unpublish|move|rename|delete|convert)$/.test(name) ||
      ["security.login", "security.user_create", "security.role_create", "security.passkey_add", "security.password_change", "security.bundle_theme", "security.bundle_draft", "security.recycle_restore", "security.recycle_purge", "mail.sent", "form.submitted"].includes(name)) {
    return "is-success";
  }
  return "is-info";
}
