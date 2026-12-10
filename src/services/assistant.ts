/**
 * The V0 decision loop (PRD p.2): input -> context + AI -> validation -> proposal ->
 * user approval -> persistence -> reminder. UI screens call these functions; they hold
 * no React state, so the whole loop is covered by automated tests.
 */
import { AIErrorKind, AIProvider, validateInput } from '@/ai/client';
import { buildAIContext } from '@/ai/contextBuilder';
import { DB } from '@/data/db';
import { confirmProposal, discardDraft, getEvent, saveDraft } from '@/data/repos';
import type { Event, UserProfile } from '@/domain/models';
import { isProposalStale, Outcome, outcomeFromAnalysis, Proposal } from '@/domain/proposal';
import { newId } from '@/lib/id';
import type { NotificationPort } from '@/notifications/port';
import { scheduleEventReminders, ScheduleSummary } from '@/notifications/reminderService';

export interface AnalyzeArgs {
  db: DB;
  provider: AIProvider;
  userId: string;
  accessToken: string | null;
  profile: UserProfile;
  text: string;
  now: number;
}

export type AnalyzeResult = { ok: true; outcome: Outcome } | { ok: false; error: AIErrorKind };

export async function analyzeMessage(a: AnalyzeArgs): Promise<AnalyzeResult> {
  const inputError = validateInput(a.text);
  if (inputError) return { ok: false, error: inputError };
  const context = buildAIContext(a.profile, a.text, a.now);
  const res = await a.provider.analyze(a.text.trim(), context, a.accessToken);
  if (!res.ok) return res; // nothing is written on failure; input stays in the composer
  const outcome = outcomeFromAnalysis(res.analysis, a.text, {
    now: a.now,
    timeZone: a.profile.timeZone,
    reminderOffsets: a.profile.reminderOffsets,
    newId,
  });
  await persistOutcome(a.db, a.userId, outcome, a.now);
  return { ok: true, outcome };
}

/** Keep the short-lived draft row in sync with what the user is looking at. */
export async function persistOutcome(db: DB, userId: string, outcome: Outcome, now: number) {
  if (outcome.kind === 'clarify') {
    await saveDraft(db, userId, outcome.draft, 'clarifying', [outcome.question.field], now);
  } else if (outcome.kind === 'proposal') {
    await saveDraft(db, userId, outcome.draft, 'proposed', [], now);
  }
}

export type ConfirmOutcome =
  | { ok: true; event: Event; created: boolean; reminders: ScheduleSummary | null }
  | { ok: false; reason: 'stale' | 'stale_revision' | 'not_found' | 'not_proposed' };

/** F09: only an explicit Confirm on the latest displayed, non-stale proposal creates an event. */
export async function confirmDisplayedProposal(db: DB, port: NotificationPort, userId: string, proposal: Proposal, now: number): Promise<ConfirmOutcome> {
  if (isProposalStale(proposal, now)) return { ok: false, reason: 'stale' };
  const res = await confirmProposal(db, userId, proposal, now);
  if (!res.ok) return res;
  const reminders = res.created ? await scheduleEventReminders(db, port, userId, res.event, now) : null;
  return { ok: true, event: res.event, created: res.created, reminders };
}

export async function discardProposal(db: DB, userId: string, draftId: string) {
  await discardDraft(db, userId, draftId);
}

export const eventLoader = (db: DB, userId: string) => (eventId: string) => getEvent(db, userId, eventId);
