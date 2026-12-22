// Days a time-limited link may end on. Core enforces the same limit.
const MAX_DAYS = 90;
const SUGGESTED_DAYS = 7;

const pad = (value: number) => String(value).padStart(2, "0");

function dayAfter(now: Date, days: number): string {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function shareRange(now: Date) {
  return { min: dayAfter(now, 0), max: dayAfter(now, MAX_DAYS), suggested: `${dayAfter(now, SUGGESTED_DAYS)}T23:59`, days: MAX_DAYS };
}

/** Whether the chosen time (YYYY-MM-DDTHH:mm) is ahead and within the limit. */
export function shareEndValid(value: string, now: Date): boolean {
  const end = new Date(value);
  return end.getTime() > now.getTime() && value.slice(0, 10) <= dayAfter(now, MAX_DAYS);
}

/** The chosen time in the time zone of the user. */
export function shareEnd(value: string): string {
  return new Date(value).toISOString();
}
