export interface ScheduledBlockInterval {
  visible_from?: string;
  visible_until?: string;
}

export function localDateTimeValue(value: string | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function scheduledBlockInterval(start: string, end: string):
  | { interval: ScheduledBlockInterval }
  | { error: string } {
  const startDate = start ? new Date(start) : null;
  const endDate = end ? new Date(end) : null;
  if ((startDate && Number.isNaN(startDate.getTime())) || (endDate && Number.isNaN(endDate.getTime()))) {
    return { error: "Bitte gültige Zeitpunkte eingeben." };
  }
  if (startDate && endDate && startDate.getTime() >= endDate.getTime()) {
    return { error: "Das Enddatum muss nach dem Startdatum liegen." };
  }
  return {
    interval: {
      visible_from: startDate?.toISOString(),
      visible_until: endDate?.toISOString(),
    },
  };
}
