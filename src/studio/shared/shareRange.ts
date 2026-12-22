// Days a time-limited link may end on. Core enforces the same limit.
const MAX_DAYS = 90;
const SUGGESTED_DAYS = 7;

const pad = (value: number) => String(value).padStart(2, "0");

function dayAfter(now: Date, days: number): string {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function shareRange(now: Date) {
  return { min: dayAfter(now, 0), max: dayAfter(now, MAX_DAYS), suggested: dayAfter(now, SUGGESTED_DAYS), days: MAX_DAYS };
}

/** The chosen day counts completely, in the time zone of the user. */
export function shareEnd(day: string): string {
  return new Date(`${day}T23:59:59`).toISOString();
}
