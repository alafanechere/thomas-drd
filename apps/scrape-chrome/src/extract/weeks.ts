/** ISO week number 1–53 for a Date (UTC-ish local calendar date). */
export function isoWeekParts(date = new Date()): { year: number; week: number } {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  // Thursday in current week decides the year.
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return { year: d.getUTCFullYear(), week };
}

export function formatWeekInterval(year: number, week: number): string {
  return `${year}${String(week).padStart(2, "0")}`;
}

export function parseWeekInterval(interval: string): { year: number; week: number } | null {
  const m = String(interval).match(/^(\d{4})(\d{2})$/);
  if (!m) return null;
  return { year: Number(m[1]), week: Number(m[2]) };
}

/** Previous ISO-ish week label (treat max week as 53 so we never skip late Dec). */
export function prevWeekInterval(year: number, week: number): { year: number; week: number } {
  if (week > 1) return { year, week: week - 1 };
  return { year: year - 1, week: 53 };
}

export function nextWeekInterval(year: number, week: number): { year: number; week: number } {
  if (week < 53) return { year, week: week + 1 };
  return { year: year + 1, week: 1 };
}

export function approximateDateFromInterval(intervalLabel: string): string | undefined {
  const parts = parseWeekInterval(intervalLabel);
  if (!parts) return undefined;
  // Monday of ISO week (good enough when activity page enrich fails).
  const simple = new Date(Date.UTC(parts.year, 0, 1 + (parts.week - 1) * 7));
  return simple.toISOString().slice(0, 10);
}
