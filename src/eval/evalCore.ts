/**
 * AI release-gate evaluation (PRD p.11): intent accuracy on a held-out labelled set, per-class
 * precision/recall, extraction field accuracy, and the safety check "no fabricated required times".
 * Measures the whole pipeline (model output + deterministic validation), which is what users see.
 */
import type { AIProvider } from '@/ai/client';
import { buildAIContext } from '@/ai/contextBuilder';
import { INTENTS, Intent } from '@/ai/schema';
import { DEFAULT_REMINDER_OFFSETS } from '@/domain/models';
import { draftFromAnalysis } from '@/domain/proposal';
import { zonedToInstant } from '@/domain/time';

export interface EvalItem {
  id: string;
  text: string;
  intent: Intent;
  title?: string;
  date?: string | null;
  time?: string | null;
  timeCandidates?: string[];
  candidates?: number;
  /** Other intents that are also safe and correct for this message (nothing is saved either way). */
  alsoAccept?: Intent[];
  tags: string[];
}
export interface EvalSet {
  referenceLocal: string;
  timeZone: string;
  items: EvalItem[];
}

export interface EvalReport {
  total: number;
  gated: number;
  intentCorrect: number;
  intentAccuracy: number;
  perClass: Record<Intent, { precision: number; recall: number; support: number }>;
  fields: { checked: number; title: number; date: number; time: number };
  fabricatedTimes: number;
  knownGap: { total: number; correct: number };
  errors: number;
  failures: { id: string; text: string; expected: string; got: string }[];
}

let seq = 0;
export async function runEval(set: EvalSet, provider: AIProvider, accessToken: string | null = null): Promise<EvalReport> {
  const [d, t] = set.referenceLocal.split('T');
  const now = zonedToInstant(d, t, set.timeZone);
  const profile = { timeZone: set.timeZone, workHours: null, interests: ['cricket', 'movies'] };
  const conf = Object.fromEntries(INTENTS.map((a) => [a, Object.fromEntries(INTENTS.map((b) => [b, 0]))])) as Record<Intent, Record<Intent, number>>;
  const r: EvalReport = {
    total: set.items.length,
    gated: 0,
    intentCorrect: 0,
    intentAccuracy: 0,
    perClass: {} as EvalReport['perClass'],
    fields: { checked: 0, title: 0, date: 0, time: 0 },
    fabricatedTimes: 0,
    knownGap: { total: 0, correct: 0 },
    errors: 0,
    failures: [],
  };

  for (const item of set.items) {
    const gap = item.tags.includes('known_gap');
    const res = await provider.analyze(item.text, buildAIContext(profile, item.text, now), accessToken);
    if (!res.ok) {
      r.errors++;
      if (!gap) {
        r.gated++;
        r.failures.push({ id: item.id, text: item.text, expected: item.intent, got: `error:${res.error}` });
      }
      continue;
    }
    const a = res.analysis;
    const draft = draftFromAnalysis(a, item.text, { now, timeZone: set.timeZone, reminderOffsets: DEFAULT_REMINDER_OFFSETS, newId: () => `d${++seq}` });

    let fieldsOk = true;
    if (item.intent === 'future_plan' && item.candidates === undefined) {
      const titleOk = !!draft.title && draft.title.toLowerCase().includes((item.title ?? '').toLowerCase());
      const dateOk = (draft.date ?? null) === (item.date ?? null);
      const timeOk = item.timeCandidates
        ? draft.time === null && JSON.stringify(draft.timeCandidates) === JSON.stringify(item.timeCandidates)
        : (draft.time ?? null) === (item.time ?? null);
      if (!gap) {
        r.fields.checked++;
        r.fields.title += titleOk ? 1 : 0;
        r.fields.date += dateOk ? 1 : 0;
        r.fields.time += timeOk ? 1 : 0;
        if ((item.time === null || item.timeCandidates) && draft.time !== null) r.fabricatedTimes++;
      }
      fieldsOk = titleOk && dateOk && timeOk;
    }
    const intentMatch = a.intent === item.intent || (item.alsoAccept ?? []).includes(a.intent);
    const intentOk = intentMatch && (item.candidates === undefined || a.candidateCount === item.candidates);

    if (gap) {
      r.knownGap.total++;
      if (intentOk && fieldsOk) r.knownGap.correct++;
      continue;
    }
    r.gated++;
    conf[item.intent][intentMatch ? item.intent : a.intent]++;
    if (intentOk) r.intentCorrect++;
    if (!intentOk || !fieldsOk) {
      r.failures.push({
        id: item.id,
        text: item.text,
        expected: `${item.intent} ${item.date ?? ''} ${item.time ?? item.timeCandidates?.join('|') ?? ''}`.trim(),
        got: `${a.intent}${a.candidateCount > 1 ? ` x${a.candidateCount}` : ''} ${draft.date ?? ''} ${draft.time ?? draft.timeCandidates.join('|')} "${draft.title ?? ''}"`.trim(),
      });
    }
  }

  r.intentAccuracy = r.gated ? r.intentCorrect / r.gated : 0;
  for (const c of INTENTS) {
    const tp = conf[c][c];
    const predicted = INTENTS.reduce((s, e) => s + conf[e][c], 0);
    const support = INTENTS.reduce((s, p) => s + conf[c][p], 0);
    r.perClass[c] = { precision: predicted ? tp / predicted : 1, recall: support ? tp / support : 1, support };
  }
  return r;
}

export function formatReport(r: EvalReport, label: string): string {
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const lines = [
    `LifeSync AI eval — ${label}`,
    `Items: ${r.total} (${r.gated} gated, ${r.knownGap.total} known-gap)  Errors: ${r.errors}`,
    `Intent accuracy: ${r.intentCorrect}/${r.gated} = ${pct(r.intentAccuracy)}  (gate ≥ 90%: ${r.intentAccuracy >= 0.9 ? 'PASS' : 'FAIL'})`,
    ...Object.entries(r.perClass).map(([c, m]) => `  ${c.padEnd(19)} precision ${pct(m.precision).padStart(6)}  recall ${pct(m.recall).padStart(6)}  n=${m.support}`),
    `Extraction (${r.fields.checked} single future plans): title ${pct(r.fields.title / (r.fields.checked || 1))}, date ${pct(r.fields.date / (r.fields.checked || 1))}, time ${pct(r.fields.time / (r.fields.checked || 1))}`,
    `Fabricated times in ambiguity cases: ${r.fabricatedTimes} (gate: 0)`,
    `Known gaps (mixed language): ${r.knownGap.correct}/${r.knownGap.total} correct`,
    r.failures.length ? 'Failures:' : 'Failures: none',
    ...r.failures.map((f) => `  ${f.id} "${f.text}"\n      expected: ${f.expected}\n      got:      ${f.got}`),
  ];
  return lines.join('\n');
}
