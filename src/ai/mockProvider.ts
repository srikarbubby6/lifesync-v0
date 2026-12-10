/**
 * Deterministic, rules-based stand-in for the Claude model (mock mode).
 * Returns exactly the same schema as the live Edge Function so the rest of the app
 * cannot tell the difference. English only (V0); mixed-language input is a known gap.
 */
import { parseDate, parseTime } from '@/domain/parse';
import { toLocalDate } from '@/domain/time';
import type { AIContext, Analysis, MissingField } from './schema';

const CHANGE_RE =
  /\b(cancel(l?ed)?|call(ed)? (it )?off|reschedul\w*|postpone\w*|push(ed)? (it|this|back)|move (it|the|our|this)|moved|shift (it|the)|is off|not happening|instead)\b/;
const TENTATIVE_RE =
  /\b(maybe|might|perhaps|possibly|probably|not sure|let'?s see|tentative(ly)?|if (possible|free|you'?re free)|sometime|someday|soon|one of these days|thinking of|planning to maybe)\b/;
const PAST_MARKER_RE = /\b(yesterday|last (night|week|weekend|month|year|sunday|monday|tuesday|wednesday|thursday|friday|saturday)|ago|earlier today)\b/;
const PAST_VERB_RE =
  /\b(played|went|watched|met|had|did|was|were|saw|finished|visited|attended|enjoyed|ate|came|happened|got back)\b/;
const FUTURE_CUE_RE = /\b(will|going to|gonna|let'?s|shall|plan|meet|see you|join|come|book(ed)?)\b/;

const LEAD_FILLER = [
  /^(hey|hi|hello|ok(ay)?|so|guys|bro|da|re|yo|all)\b[,!.\s]*/i,
  /^(reminder:?|remind me to|remind me|don'?t forget( to)?|dont forget( to)?|note:?|plan:?)\s*/i,
  /^(let'?s|let us|shall we|should we|we should|can we|could we|how about|wanna|want to|we'?ll|we will|i'?ll|i will|i have( a| an)?|i'?ve got( a| an)?|we have( a| an)?|there'?s( a| an)?|there is( a| an)?|we'?re|i'?m)\s+/i,
  /^(play|playing|go for|going for|go to|going to|have|having|do|doing|grab)\s+(?=\w)/i,
];

function extractDuration(text: string): number | null {
  const m = text.match(/\bfor (\d{1,2}|an?|one|two|half an?) ?(hours?|hrs?|h|minutes?|mins?)\b/i);
  if (!m) return null;
  const words: Record<string, number> = { a: 1, an: 1, one: 1, two: 2 };
  if (/half/.test(m[1])) return 30;
  const n = words[m[1].toLowerCase()] ?? Number(m[1]);
  return /^h/i.test(m[2]) ? n * 60 : n;
}

function extractLocation(text: string): string | null {
  const m = text.match(/\b(?:at|@|in)\s+((?:the\s+)?[A-Z][\w'&-]*(?:\s+[A-Z][\w'&-]*){0,3})/);
  if (!m) return null;
  const loc = m[1].trim();
  if (/^(AM|PM|Noon|Midnight|Today|Tomorrow|Tonight|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/i.test(loc)) return null;
  return loc;
}

export function extractTitle(text: string, removals: string[]): string | null {
  let t = ` ${text} `;
  for (const r of removals.filter(Boolean)) t = t.replace(new RegExp(escapeRe(r), 'i'), ' ');
  t = t
    .replace(/\bfor (\d{1,2}|an?|one|two|half an?) ?(hours?|hrs?|h|minutes?|mins?)\b/gi, ' ')
    .replace(/\b(on|at|by|around|this|next|from|till|until|@)\s*(?=[\s,.!?]*$)/gi, ' ')
    .replace(/[?!.]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  t = t.replace(/^[,\-–:\s]+|[,\-–:\s]+$/g, '');
  for (const re of LEAD_FILLER) t = t.replace(re, '').trim();
  t = t.replace(/\b(then|ok|okay|yeah|guys|bro|na|right|please|pls|on|at|by|around)\s*$/i, '').trim();
  t = t.replace(/^[,\-–:\s]+|[,\-–:\s]+$/g, '');
  if (!t || !/[a-z]/i.test(t)) return null;
  if (t.split(' ').length > 8) t = t.split(' ').slice(0, 8).join(' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitCandidates(text: string, today: string): string[] {
  const parts = text
    .split(/\s*(?:;|\n|\balso\b|,\s*and\b|\band then\b|\bplus\b|\band\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return [];
  const withCue = parts.filter((p) => (parseDate(p, today) || parseTime(p)) && extractTitle(p, [parseDate(p, today)?.matched ?? '', parseTime(p)?.matched ?? '']));
  return withCue.length >= 2 ? withCue.map((p) => p.replace(/[.!?]+$/, '')) : [];
}

const empty = (intent: Analysis['intent'], pastReference = false): Analysis => ({
  intent,
  pastReference,
  candidateCount: 0,
  options: [],
  title: null,
  dateExpression: null,
  localDate: null,
  localTime: null,
  timeCandidates: [],
  partOfDay: null,
  durationMinutes: null,
  location: null,
  missingFields: [],
});

export function mockAnalyze(text: string, context: AIContext): Analysis {
  const lower = text.toLowerCase();
  const today = context.localDate ?? toLocalDate(Date.parse(context.referenceInstant), context.timeZone);
  const dateP = parseDate(text, today);
  const timeP = parseTime(text);

  if (CHANGE_RE.test(lower)) {
    return { ...empty('unsupported_change'), title: extractTitle(text.replace(CHANGE_RE, ' '), [dateP?.matched ?? '', timeP?.matched ?? '']) };
  }

  const pastMarker = PAST_MARKER_RE.test(lower);
  const futureDate = dateP && !(dateP.kind === 'date' && /^(today|this morning|this afternoon)$/.test(dateP.expression) && PAST_VERB_RE.test(lower));
  if (pastMarker || (PAST_VERB_RE.test(lower) && !futureDate && !FUTURE_CUE_RE.test(lower))) {
    return empty('ordinary_or_past', true);
  }

  const tentative = TENTATIVE_RE.test(lower);
  if (!tentative && !dateP && !timeP) return empty('ordinary_or_past', false);

  const options = splitCandidates(text, today);
  if (!tentative && options.length >= 2) {
    return { ...empty('future_plan'), candidateCount: options.length, options: options.slice(0, 5) };
  }

  const location = extractLocation(text);
  const title = extractTitle(text.replace(TENTATIVE_RE, ' '), [dateP?.matched ?? '', timeP?.matched ?? '', location ? location : '']);
  const missing: MissingField[] = [];
  const localDate = dateP?.kind === 'date' ? dateP.date : null;
  const localTime = timeP?.kind === 'exact' ? timeP.time : null;
  const timeCandidates = timeP?.kind === 'ambiguous' ? [...timeP.candidates] : [];
  if (!title) missing.push('title');
  if (!localDate) missing.push('date');
  if (!localTime) missing.push(timeCandidates.length ? 'am_pm' : 'time');

  return {
    intent: tentative ? 'tentative' : 'future_plan',
    pastReference: false,
    candidateCount: 1,
    options: [],
    title,
    dateExpression: dateP?.expression ?? null,
    localDate,
    localTime,
    timeCandidates,
    partOfDay: timeP?.kind === 'part_of_day' ? timeP.part : null,
    durationMinutes: extractDuration(text),
    location,
    missingFields: missing,
  };
}
