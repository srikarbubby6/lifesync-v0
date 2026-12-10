/**
 * Deterministic English parsers for dates and times.
 * Used by: the mock AI provider, clarification answers (F08), and the validator,
 * which re-resolves relative date expressions instead of trusting the model (F07).
 */
import { addDays, LocalDate, LocalTime, weekdayOf } from './time';

const pad = (n: number) => String(n).padStart(2, '0');

export type TimeParse =
  | { kind: 'exact'; time: LocalTime; matched: string }
  | { kind: 'ambiguous'; hour: number; minute: number; candidates: [LocalTime, LocalTime]; matched: string }
  | { kind: 'part_of_day'; part: 'morning' | 'afternoon' | 'evening' | 'night'; matched: string };

export type DateParse =
  | { kind: 'date'; date: LocalDate; expression: string; matched: string }
  | { kind: 'weekend'; expression: string; matched: string };

const WEEKDAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_RE = '(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|sday|urday|rsday)?';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';

function weekdayIndex(token: string): number {
  const t = token.toLowerCase().slice(0, 3);
  return WEEKDAY_NAMES.findIndex((w) => w.startsWith(t));
}

function nextOccurrence(today: LocalDate, weekday: number, allowToday: boolean): LocalDate {
  const current = weekdayOf(today);
  let diff = (weekday - current + 7) % 7;
  if (diff === 0 && !allowToday) diff = 7;
  return addDays(today, diff);
}

/**
 * "next <weekday>": the occurrence in the following Monday-start week.
 * Documented rule; the proposal always shows the exact date so the user can correct it.
 */
function nextWeekOccurrence(today: LocalDate, weekday: number): LocalDate {
  const current = weekdayOf(today);
  const mondayOffset = (current + 6) % 7; // days since Monday
  const nextMonday = addDays(today, 7 - mondayOffset);
  return addDays(nextMonday, (weekday + 6) % 7);
}

export function parseTime(input: string): TimeParse | null {
  const text = input.toLowerCase();
  let m: RegExpMatchArray | null;

  if ((m = text.match(/\b(noon|midday)\b/))) return { kind: 'exact', time: '12:00', matched: m[0] };
  if ((m = text.match(/\bmidnight\b/))) return { kind: 'exact', time: '00:00', matched: m[0] };

  // 6am, 6 am, 6:30pm, 6.30 p.m.
  if ((m = text.match(/\b(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?![a-z])/))) {
    let h = Number(m[1]);
    const min = Number(m[2] ?? 0);
    if (h < 1 || h > 12 || min > 59) return null;
    const pm = m[3].startsWith('p');
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
    return { kind: 'exact', time: `${pad(h)}:${pad(min)}`, matched: m[0] };
  }

  // 24h clock: 18:00, 06:30 (two-digit hour or hour >= 13 is unambiguous)
  if ((m = text.match(/\b(?:at\s+)?([01]\d|2[0-3]):([0-5]\d)\b/))) {
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h >= 13 || m[1].startsWith('0') || h === 0) return { kind: 'exact', time: `${pad(h)}:${pad(min)}`, matched: m[0] };
    // e.g. "10:30" -> still ambiguous between AM and PM
    return ambiguous(h, min, m[0], text);
  }
  if ((m = text.match(/\b(?:at\s+)?(1[3-9]|2[0-3])(?:[:.]([0-5]\d))?\s*(?:hrs|hours|h)?\b/)) && /\bat\s/.test(m[0])) {
    return { kind: 'exact', time: `${pad(Number(m[1]))}:${pad(Number(m[2] ?? 0))}`, matched: m[0] };
  }

  // "at 6", "at 6:30", "by 7", "around 8"
  if ((m = text.match(/\b(?:at|by|around|@)\s*(\d{1,2})(?:[:.]([0-5]\d))?(?!\s*(?:st|nd|rd|th|\/|-|%|days?|hours?|mins?))\b/))) {
    const h = Number(m[1]);
    const min = Number(m[2] ?? 0);
    if (h >= 1 && h <= 12) return ambiguous(h, min, m[0], text);
    if (h >= 13 && h <= 23) return { kind: 'exact', time: `${pad(h)}:${pad(min)}`, matched: m[0] };
  }

  if ((m = text.match(/\b(tonight|this evening|in the evening|evening)\b/))) return { kind: 'part_of_day', part: m[1] === 'tonight' ? 'night' : 'evening', matched: m[0] };
  if ((m = text.match(/\b(this morning|in the morning|morning)\b/))) return { kind: 'part_of_day', part: 'morning', matched: m[0] };
  if ((m = text.match(/\b(this afternoon|in the afternoon|afternoon)\b/))) return { kind: 'part_of_day', part: 'afternoon', matched: m[0] };
  return null;
}

function ambiguous(h: number, min: number, matched: string, text: string): TimeParse {
  const am = `${pad(h === 12 ? 0 : h)}:${pad(min)}`;
  const pm = `${pad(h === 12 ? 12 : h + 12)}:${pad(min)}`;
  // A part-of-day word in the same message resolves the ambiguity deterministically.
  if (/\b(tonight|evening|night)\b/.test(text) && h >= 5 && h <= 11) return { kind: 'exact', time: pm, matched };
  if (/\bafternoon\b/.test(text) && h >= 1 && h <= 6) return { kind: 'exact', time: pm, matched };
  if (/\bmorning\b/.test(text) && h >= 4 && h <= 11) return { kind: 'exact', time: am, matched };
  return { kind: 'ambiguous', hour: h, minute: min, candidates: [am, pm], matched };
}

export function parseDate(input: string, today: LocalDate): DateParse | null {
  const text = input.toLowerCase();
  let m: RegExpMatchArray | null;

  if ((m = text.match(/\bday after (tomorrow|tmrw|tmr)\b/))) return { kind: 'date', date: addDays(today, 2), expression: 'day after tomorrow', matched: m[0] };
  if ((m = text.match(/\b(tomorrow|tmrw|tmr|tomorow|2moro)\b/))) return { kind: 'date', date: addDays(today, 1), expression: 'tomorrow', matched: m[0] };
  if ((m = text.match(/\b(today|tonight|this evening|this afternoon|this morning)\b/))) return { kind: 'date', date: today, expression: m[1], matched: m[0] };
  if ((m = text.match(/\bin (\d{1,2}|a|one|two|three) (day|days|week|weeks)\b/))) {
    const words: Record<string, number> = { a: 1, one: 1, two: 2, three: 3 };
    const n = words[m[1]] ?? Number(m[1]);
    const days = m[2].startsWith('week') ? n * 7 : n;
    return { kind: 'date', date: addDays(today, days), expression: m[0], matched: m[0] };
  }
  if ((m = text.match(new RegExp(`\\bnext\\s+${WEEKDAY_RE}\\b`)))) {
    return { kind: 'date', date: nextWeekOccurrence(today, weekdayIndex(m[1])), expression: m[0], matched: m[0] };
  }
  if ((m = text.match(new RegExp(`\\bthis\\s+${WEEKDAY_RE}\\b`)))) {
    return { kind: 'date', date: nextOccurrence(today, weekdayIndex(m[1]), true), expression: m[0], matched: m[0] };
  }
  if ((m = text.match(/\b(this|next)?\s*weekend\b/))) return { kind: 'weekend', expression: m[0].trim(), matched: m[0] };
  // 25 Dec, 25th December
  if ((m = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\b`)))) {
    return explicitDate(Number(m[1]), monthIndex(m[2]), today, m[0]);
  }
  // Dec 25, December 25th
  if ((m = text.match(new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`)))) {
    return explicitDate(Number(m[2]), monthIndex(m[1]), today, m[0]);
  }
  // 25/12 or 25-12 (day first, as used in India and the UK)
  if ((m = text.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/))) {
    const yearRaw = m[3] ? Number(m[3]) : undefined;
    const year = yearRaw === undefined ? undefined : yearRaw < 100 ? 2000 + yearRaw : yearRaw;
    return explicitDate(Number(m[1]), Number(m[2]) - 1, today, m[0], year);
  }
  if ((m = text.match(new RegExp(`\\b(?:on\\s+)?${WEEKDAY_RE}\\b`)))) {
    return { kind: 'date', date: nextOccurrence(today, weekdayIndex(m[1]), false), expression: m[0].replace(/^on\s+/, ''), matched: m[0] };
  }
  return null;
}

function monthIndex(token: string): number {
  return MONTHS.indexOf(token.toLowerCase().slice(0, 3));
}

function explicitDate(day: number, month: number, today: LocalDate, matched: string, year?: number): DateParse | null {
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  const [ty] = today.split('-').map(Number);
  let y = year ?? ty;
  let date = `${y}-${pad(month + 1)}-${pad(day)}`;
  if (year === undefined && date < today) {
    y += 1;
    date = `${y}-${pad(month + 1)}-${pad(day)}`;
  }
  return { kind: 'date', date, expression: matched.trim(), matched };
}

/** Re-resolve a relative date expression deterministically; null when not recognised. */
export function resolveDateExpression(expression: string | null | undefined, today: LocalDate): LocalDate | null {
  if (!expression) return null;
  const p = parseDate(expression, today);
  return p && p.kind === 'date' ? p.date : null;
}

/** Resolve a part of day with a stated hour: "evening" + 7 -> 19:00. */
export function partOfDayDefaultLabel(part: 'morning' | 'afternoon' | 'evening' | 'night'): string {
  return part === 'night' ? 'tonight' : `in the ${part}`;
}
