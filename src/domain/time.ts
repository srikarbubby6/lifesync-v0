/**
 * Deterministic date/time helpers (F07, F08, F11).
 * All calendar maths happens on "local" values (YYYY-MM-DD, HH:mm) in an IANA zone,
 * and is converted to an absolute instant (epoch ms) only at the edges.
 * Uses Intl only, so it runs the same in Hermes (device) and Node (tests).
 */

export type LocalDate = string; // YYYY-MM-DD
export type LocalTime = string; // HH:mm (24h)

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = Sunday
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dtfCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = dtfCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    });
    dtfCache.set(timeZone, f);
  }
  return f;
}

export function isValidTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function zonedParts(instant: number, timeZone: string): ZonedParts {
  const parts = formatter(timeZone).formatToParts(new Date(instant));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '0';
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')) % 24,
    minute: Number(get('minute')),
    weekday: WEEKDAYS.indexOf(get('weekday')),
  };
}

export function offsetMs(instant: number, timeZone: string): number {
  const p = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  const truncated = instant - (instant % 60000);
  return asUtc - truncated;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function toLocalDate(instant: number, timeZone: string): LocalDate {
  const p = zonedParts(instant, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function toLocalTime(instant: number, timeZone: string): LocalTime {
  const p = zonedParts(instant, timeZone);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

export function isValidLocalDate(d: string | null | undefined): d is LocalDate {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === day;
}

export function isValidLocalTime(t: string | null | undefined): t is LocalTime {
  if (!t || !/^\d{2}:\d{2}$/.test(t)) return false;
  const [h, m] = t.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

/** Convert a wall-clock date + time in a zone to an absolute instant. */
export function zonedToInstant(date: LocalDate, time: LocalTime, timeZone: string): number {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let instant = guess - offsetMs(guess, timeZone);
  // Second pass corrects across DST boundaries.
  const second = guess - offsetMs(instant, timeZone);
  if (second !== instant) instant = second;
  return instant;
}

export function addDays(date: LocalDate, n: number): LocalDate {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function weekdayOf(date: LocalDate): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function formatTime12(time: LocalTime): string {
  const [h, m] = time.split(':').map(Number);
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${suffix}`;
}

/** "Wed, 25 Nov" */
export function formatDateShort(date: LocalDate): string {
  const [, m, d] = date.split('-').map(Number);
  return `${WEEKDAYS[weekdayOf(date)]}, ${d} ${MONTHS_SHORT[m - 1]}`;
}

/** "Wednesday, 25 Nov 2026" */
export function formatDateLong(date: LocalDate): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${WEEKDAYS_LONG[weekdayOf(date)]}, ${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

export function formatInstant(instant: number, timeZone: string): string {
  return `${formatDateShort(toLocalDate(instant, timeZone))}, ${formatTime12(toLocalTime(instant, timeZone))}`;
}

/** Short zone label such as "IST" or "GMT+5:30"; falls back to the IANA name. */
export function zoneLabel(timeZone: string, instant = Date.now()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone, timeZoneName: 'short' }).formatToParts(
      new Date(instant),
    );
    const name = parts.find((p) => p.type === 'timeZoneName')?.value;
    if (timeZone === 'Asia/Kolkata') return 'IST';
    return name ?? timeZone;
  } catch {
    return timeZone;
  }
}

export function relativeDayLabel(date: LocalDate, today: LocalDate): string | null {
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return null;
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
