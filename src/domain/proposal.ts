/**
 * F06–F09 domain pipeline: AI analysis -> pending draft -> validation/clarification -> proposal.
 * Pure functions only. The model's output is treated as a suggestion; every date and time is
 * re-checked here with deterministic rules (no invented dates or times, AM/PM always asked).
 */
import type { Analysis, Intent, MissingField } from '@/ai/schema';
import { DEFAULT_REMINDER_OFFSETS, PROPOSAL_STALE_MS } from './models';
import { parseDate, parseTime, resolveDateExpression } from './parse';
import { computeReminderPlan, normaliseOffsets, ReminderPlanItem } from './reminders';
import {
  addDays,
  formatDateShort,
  formatTime12,
  isValidLocalDate,
  isValidLocalTime,
  LocalDate,
  LocalTime,
  toLocalDate,
  weekdayOf,
  zonedToInstant,
} from './time';

export interface PendingDraft {
  draftId: string;
  revision: number;
  intent: Intent;
  title: string | null;
  date: LocalDate | null;
  time: LocalTime | null;
  dateExpression: string | null;
  weekendAsked: boolean;
  timeCandidates: LocalTime[];
  partOfDay: 'morning' | 'afternoon' | 'evening' | 'night' | null;
  durationMinutes: number | null;
  location: string | null;
  reminderOffsets: number[];
  timeZone: string;
  tentativeConfirmed: boolean;
  createdAt: number;
}

export type QuestionField = 'confirm_tentative' | 'title' | 'date' | 'time' | 'am_pm' | 'past_start';

export interface Question {
  field: QuestionField;
  prompt: string;
  choices: { label: string; value: string }[];
  allowText: boolean;
  placeholder?: string;
  error?: string;
}

export interface Proposal {
  draftId: string;
  revision: number;
  title: string;
  date: LocalDate;
  time: LocalTime;
  timeZone: string;
  startInstant: number;
  durationMinutes: number | null;
  location: string | null;
  reminders: ReminderPlanItem[];
  createdAt: number;
}

export type Outcome =
  | { kind: 'no_event'; reason: 'ordinary' | 'past' }
  | { kind: 'unsupported_change' }
  | { kind: 'choose'; options: string[] }
  | { kind: 'clarify'; draft: PendingDraft; question: Question }
  | { kind: 'proposal'; draft: PendingDraft; proposal: Proposal }
  | { kind: 'dismissed' };

export interface DraftContext {
  now: number;
  timeZone: string;
  reminderOffsets?: number[];
  newId: () => string;
}

/** Build a pending draft from a validated analysis plus the original user text. */
export function draftFromAnalysis(a: Analysis, text: string, ctx: DraftContext): PendingDraft {
  const today = toLocalDate(ctx.now, ctx.timeZone);
  const dateParse = parseDate(text, today);
  const timeParse = parseTime(text);

  // Date: deterministic resolution wins over the model; never accept a date the text doesn't support.
  let date: LocalDate | null = null;
  const fromExpression = resolveDateExpression(a.dateExpression, today);
  if (dateParse?.kind === 'date') date = dateParse.date;
  else if (fromExpression) date = fromExpression;
  else if (dateParse === null && a.localDate && isValidLocalDate(a.localDate) && a.dateExpression) date = a.localDate;
  const isWeekend = dateParse?.kind === 'weekend' || /weekend/i.test(a.dateExpression ?? '');

  // Time: an ambiguous hour always becomes an AM/PM question, even if the model picked one.
  let time: LocalTime | null = null;
  let timeCandidates: LocalTime[] = [];
  if (timeParse?.kind === 'exact') time = timeParse.time;
  else if (timeParse?.kind === 'ambiguous') timeCandidates = [...timeParse.candidates];
  else if (timeParse === null && a.timeCandidates.length === 2) timeCandidates = [...a.timeCandidates];
  else if (timeParse === null && a.localTime && /\d|noon|midnight/i.test(text) && !a.missingFields.includes('am_pm')) {
    time = a.localTime;
  }
  const partOfDay = timeParse?.kind === 'part_of_day' ? timeParse.part : a.partOfDay;

  return {
    draftId: ctx.newId(),
    revision: 1,
    intent: a.intent,
    title: a.title ? tidyTitle(a.title) : null,
    date,
    time,
    dateExpression: a.dateExpression,
    weekendAsked: isWeekend && !date,
    timeCandidates,
    partOfDay,
    durationMinutes: a.durationMinutes,
    location: a.location,
    reminderOffsets: normaliseOffsets(ctx.reminderOffsets ?? DEFAULT_REMINDER_OFFSETS),
    timeZone: ctx.timeZone,
    tentativeConfirmed: false,
    createdAt: ctx.now,
  };
}

export function tidyTitle(t: string): string {
  const s = t.trim().replace(/\s+/g, ' ').replace(/[.!?,;:]+$/, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Route an analysis to an outcome (F06 decision + F08 validation). */
export function outcomeFromAnalysis(a: Analysis, text: string, ctx: DraftContext): Outcome {
  if (a.intent === 'ordinary_or_past') return { kind: 'no_event', reason: a.pastReference ? 'past' : 'ordinary' };
  if (a.intent === 'unsupported_change') return { kind: 'unsupported_change' };
  if (a.candidateCount > 1 && a.options.length > 1) return { kind: 'choose', options: a.options };
  return evaluateDraft(draftFromAnalysis(a, text, ctx), ctx.now);
}

const TIME_CHOICES: Record<string, LocalTime[]> = {
  morning: ['07:00', '08:00', '09:00', '10:00'],
  afternoon: ['13:00', '14:00', '15:00', '16:00'],
  evening: ['18:00', '19:00', '20:00', '21:00'],
  night: ['19:00', '20:00', '21:00', '22:00'],
};

/** F08: validate required fields in a fixed order and ask one targeted question at a time. */
export function evaluateDraft(draft: PendingDraft, now: number, error?: string): Outcome {
  const today = toLocalDate(now, draft.timeZone);

  if (draft.intent === 'tentative' && !draft.tentativeConfirmed) {
    return clarify(draft, {
      field: 'confirm_tentative',
      prompt: 'This sounds tentative. Do you want to plan it now?',
      choices: [
        { label: 'Yes, plan it', value: 'yes' },
        { label: 'Not now', value: 'no' },
      ],
      allowText: false,
    });
  }
  if (!draft.title) {
    return clarify(draft, { field: 'title', prompt: "What's the plan?", choices: [], allowText: true, placeholder: 'e.g. Cricket', error });
  }
  if (!draft.date || !isValidLocalDate(draft.date)) {
    return clarify(draft, {
      field: 'date',
      prompt: draft.weekendAsked ? 'Which day this weekend?' : 'Which day?',
      choices: draft.weekendAsked ? weekendChoices(today) : dayChoices(today),
      allowText: true,
      placeholder: 'e.g. Friday or 12 Dec',
      error,
    });
  }
  if (!draft.time || !isValidLocalTime(draft.time)) {
    if (draft.timeCandidates.length === 2) {
      const [am, pm] = draft.timeCandidates;
      return clarify(draft, {
        field: 'am_pm',
        prompt: `${formatTime12(am).replace(' AM', '')} in the morning or evening?`,
        choices: [
          { label: formatTime12(am), value: am },
          { label: formatTime12(pm), value: pm },
        ],
        allowText: false,
      });
    }
    const part = draft.partOfDay;
    return clarify(draft, {
      field: 'time',
      prompt: part ? `What time ${part === 'night' ? 'tonight' : `in the ${part}`}?` : 'What time?',
      choices: part ? TIME_CHOICES[part].map((t) => ({ label: formatTime12(t), value: t })) : [],
      allowText: true,
      placeholder: 'e.g. 6:30 PM',
      error,
    });
  }
  const startInstant = zonedToInstant(draft.date, draft.time, draft.timeZone);
  if (startInstant <= now) {
    return clarify(draft, {
      field: 'past_start',
      prompt: `${formatDateShort(draft.date)} at ${formatTime12(draft.time)} has already passed. When should it be?`,
      choices: dayChoices(today).slice(0, 2),
      allowText: true,
      placeholder: 'e.g. tomorrow 7 AM',
      error,
    });
  }
  return {
    kind: 'proposal',
    draft,
    proposal: {
      draftId: draft.draftId,
      revision: draft.revision,
      title: draft.title,
      date: draft.date,
      time: draft.time,
      timeZone: draft.timeZone,
      startInstant,
      durationMinutes: draft.durationMinutes,
      location: draft.location,
      reminders: computeReminderPlan(startInstant, draft.reminderOffsets, now),
      createdAt: now,
    },
  };
}

function clarify(draft: PendingDraft, question: Question): Outcome {
  return { kind: 'clarify', draft, question };
}

function dayChoices(today: LocalDate) {
  return [
    { label: 'Today', value: today },
    { label: 'Tomorrow', value: addDays(today, 1) },
    { label: formatDateShort(addDays(today, 2)).split(',')[0], value: addDays(today, 2) },
  ];
}

function weekendChoices(today: LocalDate) {
  const wd = weekdayOf(today);
  const toSat = (6 - wd + 7) % 7;
  const sat = addDays(today, toSat);
  const sun = addDays(sat, wd === 0 ? -6 : 1);
  const out = [];
  if (sat >= today && wd !== 0) out.push({ label: `Saturday, ${formatDateShort(sat).split(', ')[1]}`, value: sat });
  out.push({ label: `Sunday, ${formatDateShort(wd === 0 ? today : sun).split(', ')[1]}`, value: wd === 0 ? today : sun });
  return out;
}

/**
 * Combine a clarification answer with the pending draft and validate again (F08).
 * Returns a new revision. "Not now" on a tentative plan dismisses without saving.
 */
export function applyAnswer(
  draft: PendingDraft,
  field: QuestionField,
  answer: { value?: string; text?: string },
  now: number,
): Outcome {
  const today = toLocalDate(now, draft.timeZone);
  const next: PendingDraft = { ...draft, revision: draft.revision + 1 };
  const text = (answer.text ?? '').trim();
  const fail = (msg: string) => evaluateDraft({ ...draft }, now, msg);

  switch (field) {
    case 'confirm_tentative':
      if (answer.value === 'no') return { kind: 'dismissed' };
      next.tentativeConfirmed = true;
      break;
    case 'title':
      if (!text) return fail('Add a short name for the plan.');
      next.title = tidyTitle(text.slice(0, 80));
      break;
    case 'am_pm':
      if (!answer.value || !isValidLocalTime(answer.value)) return fail('Pick AM or PM.');
      next.time = answer.value;
      next.timeCandidates = [];
      break;
    case 'date':
    case 'time':
    case 'past_start': {
      if (answer.value) {
        if (isValidLocalDate(answer.value)) next.date = answer.value;
        else if (isValidLocalTime(answer.value)) next.time = answer.value;
        if (field === 'past_start' && isValidLocalDate(answer.value)) next.time = draft.time;
        break;
      }
      if (!text) return fail(field === 'date' ? 'Tell me which day.' : 'Tell me a time.');
      const d = parseDate(text, today);
      const t = parseTime(field === 'time' || field === 'past_start' ? text : text);
      let understood = false;
      if (d?.kind === 'date') {
        next.date = d.date;
        next.weekendAsked = false;
        understood = true;
      } else if (d?.kind === 'weekend') {
        next.date = null;
        next.weekendAsked = true;
        understood = true;
      }
      if (t?.kind === 'exact') {
        next.time = t.time;
        next.timeCandidates = [];
        understood = true;
      } else if (t?.kind === 'ambiguous' || (field !== 'date' && /^\d{1,2}([:.]\d{2})?$/.test(text))) {
        const p = t?.kind === 'ambiguous' ? t : parseTime(`at ${text}`);
        if (p?.kind === 'ambiguous') {
          next.time = null;
          next.timeCandidates = [...p.candidates];
          understood = true;
        } else if (p?.kind === 'exact') {
          next.time = p.time;
          understood = true;
        }
      }
      if (!understood) return fail("I couldn't read that. Try something like “Friday” or “6:30 PM”.");
      break;
    }
  }
  return evaluateDraft(next, now);
}

/** Apply an explicit edit from the proposal editor and revalidate (F09 "Edits revalidate"). */
export function applyEdit(
  draft: PendingDraft,
  edit: Partial<Pick<PendingDraft, 'title' | 'date' | 'time' | 'reminderOffsets' | 'durationMinutes' | 'location'>>,
  now: number,
): Outcome {
  const next: PendingDraft = {
    ...draft,
    ...edit,
    title: edit.title !== undefined ? (edit.title ? tidyTitle(edit.title) : null) : draft.title,
    reminderOffsets: edit.reminderOffsets ? normaliseOffsets(edit.reminderOffsets) : draft.reminderOffsets,
    timeCandidates: edit.time ? [] : draft.timeCandidates,
    revision: draft.revision + 1,
  };
  return evaluateDraft(next, now);
}

/** F09: a proposal must be reviewed again when it is old or its start has passed. */
export function isProposalStale(p: Proposal, now: number): boolean {
  return now - p.createdAt > PROPOSAL_STALE_MS || p.startInstant <= now;
}

export type { MissingField };
