import { config } from './config';

/**
 * Draw periods are ISO weeks in the museum's time zone, written as "2026-W50".
 * Zero-padded, so periods compare correctly as plain strings.
 */

const DAY_MS = 86_400_000;

function localDate(date: Date): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: config.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { y: get('year'), m: get('month'), d: get('day') };
}

function isoWeekOf(y: number, m: number, d: number): { year: number; week: number } {
  const date = new Date(Date.UTC(y, m - 1, d));
  const dayNum = date.getUTCDay() || 7; // Mon=1 … Sun=7
  date.setUTCDate(date.getUTCDate() + 4 - dayNum); // Thursday of this week decides the year
  const year = date.getUTCFullYear();
  const week = Math.ceil(((date.getTime() - Date.UTC(year, 0, 1)) / DAY_MS + 1) / 7);
  return { year, week };
}

const format = (year: number, week: number) => `${year}-W${String(week).padStart(2, '0')}`;

export function periodOf(date: Date = new Date()): string {
  const { y, m, d } = localDate(date);
  const { year, week } = isoWeekOf(y, m, d);
  return format(year, week);
}

export const currentPeriod = () => periodOf(new Date());

export function isValidPeriod(period: string): boolean {
  return /^\d{4}-W\d{2}$/.test(period);
}

/** Monday (UTC date object at 00:00) of an ISO week. */
function mondayOf(period: string): Date {
  const [yearStr, weekStr] = period.split('-W');
  const year = Number(yearStr);
  const week = Number(weekStr);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  return new Date(jan4.getTime() + ((1 - jan4Day) + (week - 1) * 7) * DAY_MS);
}

const ymd = (date: Date) => date.toISOString().slice(0, 10);

/** Calendar dates (museum time zone) for display: first day, last day, and the day the draw can happen. */
export function periodRange(period: string): { start: string; end: string; drawFrom: string } {
  const monday = mondayOf(period);
  return {
    start: ymd(monday),
    end: ymd(new Date(monday.getTime() + 6 * DAY_MS)),
    drawFrom: ymd(new Date(monday.getTime() + 7 * DAY_MS)),
  };
}

export function nextPeriod(period: string): string {
  const nextMonday = new Date(mondayOf(period).getTime() + 7 * DAY_MS);
  const { year, week } = isoWeekOf(
    nextMonday.getUTCFullYear(),
    nextMonday.getUTCMonth() + 1,
    nextMonday.getUTCDate()
  );
  return format(year, week);
}

export const isEnded = (period: string) => period < currentPeriod();
