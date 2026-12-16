/** Matching a typed chat reply to the open clarifying question (F08), so chips and typing both work. */
import type { Question } from './proposal';

/** A typed reply to the open question, matched to its choices where it can be. */
export function typedAnswer(q: Question, text: string): { value?: string; text?: string } | null {
  const s = text.trim().toLowerCase();
  const exact = q.choices.find((c) => c.label.toLowerCase().replace(/\s+/g, '') === s.replace(/\s+/g, ''));
  if (exact) return { value: exact.value };
  if (q.field === 'am_pm') {
    const pm = /\b(pm|p\.m\.|evening|night|afternoon)\b/.test(s);
    const am = /\b(am|a\.m\.|morning)\b/.test(s);
    const pick = am !== pm ? q.choices.find((c) => /pm/i.test(c.label) === pm) : undefined;
    return pick ? { value: pick.value } : null;
  }
  if (q.field === 'confirm_tentative') {
    if (/^(yes|yeah|yep|sure|ok|okay|confirmed|it'?s on)\b/.test(s)) return { value: q.choices.find((c) => c.value !== 'no')?.value ?? 'yes' };
    if (/^(no|nope|not now|not yet|maybe later)\b/.test(s)) return { value: 'no' };
    return null;
  }
  return q.allowText ? { text } : null;
}
