/**
 * Questions about the user's own schedule ("What's on Friday?", "Am I free tomorrow evening?").
 * Recognised and answered entirely on the phone from saved plans: nothing about the calendar
 * is sent to the AI (PRD F04 data minimisation). Anything else goes to the AI as a plan.
 */
import type { Event } from './models';
import { parseDate } from './parse';
import { addDays, formatDateLong, formatTime12, LocalDate, toLocalDate, toLocalTime } from './time';

export type PartOfDay = 'morning' | 'afternoon' | 'evening' | 'night';

export type ScheduleQuery =
  | { kind: 'day'; date: LocalDate; part: PartOfDay | null; ask: 'list' | 'free' }
  | { kind: 'next' }
  | { kind: 'week' };

/** Local hours (inclusive start, exclusive end) for each part of the day. */
export const PART_HOURS: Record<PartOfDay, [number, number]> = {
  morning: [5, 12],
  afternoon: [12, 17],
  evening: [17, 21],
  night: [21, 24],
};

const FREE = /^(?:am i|are we|will i be|i'?m)\s+(?:free|busy|available)\b/;
const LIST = /^(?:what(?:'s| is| do i have| have i got| are my plans| plans do i have)|whats|show(?: me)?(?: my)?(?: plans)?|list(?: my)?(?: plans)?|any(?:thing| plans)?|do i have(?: anything| any plans)?|is there anything|my plans|plans)\b/;

/** Returns a schedule question, or null when the message should be read as a plan. */
export function parseScheduleQuery(input: string, today: LocalDate): ScheduleQuery | null {
  const text = input.trim().toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ');
  if (!text || text.length > 120) return null;
  if (/^(?:what'?s|what is|when'?s|when is) (?:my )?next\b/.test(text) || /^next (?:plan|thing)\b/.test(text)) return { kind: 'next' };

  const free = FREE.test(text);
  const list = !free && LIST.test(text);
  if (!free && !list) return null;
  // "What's the plan for cricket tomorrow at 6" reads like a plan; only plain questions count.
  if (/\b(?:at|@)\s*\d/.test(text) || /\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/.test(text)) return null;

  if (/\b(?:this|the) week\b|\bnext 7 days\b|\bthis weekend\b/.test(text) && !/\bnext week\b/.test(text)) return { kind: 'week' };

  const part = (text.match(/\b(morning|afternoon|evening|tonight|night)\b/)?.[1] ?? null) as string | null;
  const partOfDay: PartOfDay | null = part === 'tonight' ? 'evening' : (part as PartOfDay | null);
  const d = parseDate(text, today);
  const date = d?.kind === 'date' ? d.date : part === 'tonight' || /\btoday\b/.test(text) || !d ? today : null;
  if (!date) return null;
  return { kind: 'day', date, part: partOfDay, ask: free ? 'free' : 'list' };
}

export interface ScheduleAnswer {
  text: string;
  events: Event[];
}

function dayName(date: LocalDate, today: LocalDate): string {
  if (date === today) return 'today';
  if (date === addDays(today, 1)) return 'tomorrow';
  return `on ${formatDateLong(date)}`;
}

const at = (e: Event) => formatTime12(toLocalTime(e.startInstant, e.timeZone));
const hourOf = (e: Event) => Number(toLocalTime(e.startInstant, e.timeZone).slice(0, 2));
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Answers from the user's saved, upcoming plans only. */
export function answerScheduleQuery(q: ScheduleQuery, events: Event[], today: LocalDate, now: number): ScheduleAnswer {
  const upcoming = events.filter((e) => e.startInstant > now).sort((a, b) => a.startInstant - b.startInstant);
  if (q.kind === 'next') {
    const e = upcoming[0];
    if (!e) return { text: 'You have no upcoming plans yet.', events: [] };
    return { text: `Your next plan is ${e.title}, ${dayName(toLocalDate(e.startInstant, e.timeZone), today)} at ${at(e)}.`, events: [e] };
  }
  if (q.kind === 'week') {
    const end = addDays(today, 7);
    const list = upcoming.filter((e) => toLocalDate(e.startInstant, e.timeZone) < end);
    return list.length
      ? { text: `You have ${plural(list.length, 'plan')} in the next 7 days:`, events: list }
      : { text: 'Nothing is planned for the next 7 days.', events: [] };
  }
  const day = upcoming.filter((e) => toLocalDate(e.startInstant, e.timeZone) === q.date);
  const when = dayName(q.date, today);
  const capital = when.charAt(0).toUpperCase() + when.slice(1);
  if (!q.part) {
    if (q.ask === 'free') {
      return day.length
        ? { text: `You have ${plural(day.length, 'plan')} ${when}:`, events: day }
        : { text: `Yes, nothing is planned ${when}.`, events: [] };
    }
    const head = when.startsWith('on ') ? `${formatDateLong(q.date)} has` : `${capital} you have`;
    return day.length
      ? { text: `${head} ${plural(day.length, 'plan')}:`, events: day }
      : { text: `Nothing is planned ${when}.`, events: [] };
  }
  const [from, to] = PART_HOURS[q.part];
  const inPart = day.filter((e) => hourOf(e) >= from && hourOf(e) < to);
  const slot = `${when === 'today' ? 'this' : when} ${q.part}`.replace(/^on /, '');
  if (inPart.length) {
    return { text: q.ask === 'free' ? `No, you have ${plural(inPart.length, 'plan')} ${slot}:` : `${slot.charAt(0).toUpperCase() + slot.slice(1)} you have:`, events: inPart };
  }
  const others = day.length === 1 ? ` Your only plan ${when} is ${day[0].title} at ${at(day[0])}.` : day.length > 1 ? ` You have ${plural(day.length, 'other plan')} ${when}.` : '';
  return { text: `${q.ask === 'free' ? 'Yes, ' : 'Nothing is planned '}${q.ask === 'free' ? `${slot} is free.` : `${slot}.`}${others}`, events: day.length > 1 ? day : [] };
}
