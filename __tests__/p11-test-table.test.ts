/**
 * PRD p.11 "Acceptance and test plan": every row of the test table as an automated test.
 * Reference time for all rows: 24 Nov 2026, 2:00 PM IST (the PRD's F07 example).
 */
import { AIProvider, createLiveProvider } from '@/ai/client';
import { mockAnalyze } from '@/ai/mockProvider';
import { createMockAuth } from '@/auth/authService';
import { DB } from '@/data/db';
import { getEvent, listReminders, listUpcomingEvents, saveProfile, updateEvent, deleteEvent, getProfile } from '@/data/repos';
import { DEFAULT_REMINDER_OFFSETS, UserProfile } from '@/domain/models';
import { applyAnswer, applyEdit, Outcome } from '@/domain/proposal';
import { HOUR, zonedToInstant } from '@/domain/time';
import { analyzeMessage, confirmDisplayedProposal, discardProposal, persistOutcome } from '@/services/assistant';
import { cancelNative, rescheduleEvent, retryUserReminders, suspendUserReminders } from '@/notifications/reminderService';
import { createFakePort } from './helpers/fakePort';
import { createTestDb } from './helpers/sqljsDb';

const ZONE = 'Asia/Kolkata';
const NOW = zonedToInstant('2026-11-24', '14:00', ZONE);
const USER_A = 'user_a';
const USER_B = 'user_b';

const profile = (userId: string): UserProfile => ({
  userId,
  onboardingComplete: true,
  timeZone: ZONE,
  reminderOffsets: DEFAULT_REMINDER_OFFSETS,
  interests: ['cricket', 'movies'],
  updatedAt: NOW,
});

let db: DB;
beforeEach(async () => {
  db = await createTestDb();
  await saveProfile(db, profile(USER_A));
  await saveProfile(db, profile(USER_B));
});

const instantProvider: AIProvider = { analyze: async (t, c) => ({ ok: true, analysis: mockAnalyze(t, c) }) };

async function analyze(text: string, userId = USER_A, provider: AIProvider = instantProvider): Promise<Outcome> {
  const res = await analyzeMessage({ db, provider, userId, accessToken: 'tok', profile: profile(userId), text, now: NOW });
  if (!res.ok) throw new Error(`analysis failed: ${res.error}`);
  return res.outcome;
}

async function confirmedEvent(text = 'Cricket on Friday at 6 AM.', userId = USER_A) {
  const out = await analyze(text, userId);
  if (out.kind !== 'proposal') throw new Error(`expected proposal, got ${out.kind}`);
  const fake = createFakePort('granted');
  const c = await confirmDisplayedProposal(db, fake.port, userId, out.proposal, NOW);
  if (!c.ok) throw new Error(c.reason);
  return { event: c.event, fake, proposal: out.proposal };
}

describe('PRD p.11 test table', () => {
  test('"Cricket tomorrow at 6 AM." -> one draft with correct title, exact date, 06:00 and time zone', async () => {
    const out = await analyze('Cricket tomorrow at 6 AM.');
    expect(out.kind).toBe('proposal');
    if (out.kind !== 'proposal') return;
    expect(out.proposal.title).toBe('Cricket');
    expect(out.proposal.date).toBe('2026-11-25');
    expect(out.proposal.time).toBe('06:00');
    expect(out.proposal.timeZone).toBe('Asia/Kolkata');
    expect(out.proposal.startInstant).toBe(Date.parse('2026-11-25T00:30:00Z'));
    expect(out.proposal.location).toBeNull(); // no location or end time invented (F07)
    expect(out.proposal.durationMinutes).toBeNull();
    expect(await listUpcomingEvents(db, USER_A, NOW)).toHaveLength(0); // nothing saved before Confirm
  });

  test('"Maybe cricket this weekend." -> tentative; asks day/time and does not commit', async () => {
    const out = await analyze('Maybe cricket this weekend.');
    expect(out.kind).toBe('clarify');
    if (out.kind !== 'clarify') return;
    expect(out.question.field).toBe('confirm_tentative');
    const next = applyAnswer(out.draft, 'confirm_tentative', { value: 'yes' }, NOW);
    expect(next.kind).toBe('clarify');
    if (next.kind === 'clarify') expect(next.question.field).toBe('date');
    expect(await listUpcomingEvents(db, USER_A, NOW)).toHaveLength(0);
    expect(applyAnswer(out.draft, 'confirm_tentative', { value: 'no' }, NOW).kind).toBe('dismissed');
  });

  test('"We played cricket yesterday." -> no future event or reminder', async () => {
    const out = await analyze('We played cricket yesterday.');
    expect(out).toEqual({ kind: 'no_event', reason: 'past' });
    expect(await listUpcomingEvents(db, USER_A, 0)).toHaveLength(0);
  });

  test('"Meet tomorrow at 6." -> asks AM/PM; no guessed time', async () => {
    const out = await analyze('Meet tomorrow at 6.');
    expect(out.kind).toBe('clarify');
    if (out.kind !== 'clarify') return;
    expect(out.question.field).toBe('am_pm');
    expect(out.draft.time).toBeNull();
    expect(out.question.choices.map((c) => c.value)).toEqual(['06:00', '18:00']);
    const answered = applyAnswer(out.draft, 'am_pm', { value: '18:00' }, NOW);
    expect(answered.kind).toBe('proposal');
    if (answered.kind === 'proposal') expect(answered.proposal.time).toBe('18:00');
  });

  test('"Cancel cricket." -> no new event; unsupported automatic change, manual review offered', async () => {
    await confirmedEvent();
    const out = await analyze('Cancel cricket.');
    expect(out.kind).toBe('unsupported_change');
    const events = await listUpcomingEvents(db, USER_A, NOW);
    expect(events).toHaveLength(1); // the existing event is untouched, no duplicate
  });

  test('Discard / double tap Confirm -> zero saved events on discard; one event on repeated approval', async () => {
    const first = await analyze('Dinner tomorrow at 8 PM');
    if (first.kind !== 'proposal') throw new Error('expected proposal');
    await discardProposal(db, USER_A, first.proposal.draftId);
    const fake = createFakePort('granted');
    const afterDiscard = await confirmDisplayedProposal(db, fake.port, USER_A, first.proposal, NOW);
    expect(afterDiscard.ok).toBe(false);
    expect(await listUpcomingEvents(db, USER_A, NOW)).toHaveLength(0);
    expect(fake.scheduled.size).toBe(0); // discard creates no notification

    const second = await analyze('Dinner tomorrow at 8 PM');
    if (second.kind !== 'proposal') throw new Error('expected proposal');
    const [a, b] = [
      await confirmDisplayedProposal(db, fake.port, USER_A, second.proposal, NOW),
      await confirmDisplayedProposal(db, fake.port, USER_A, second.proposal, NOW),
    ];
    expect(a.ok && a.created).toBe(true);
    expect(b.ok && !b.created).toBe(true);
    expect(a.ok && b.ok && a.event.eventId === b.event.eventId).toBe(true);
    expect(await listUpcomingEvents(db, USER_A, NOW)).toHaveLength(1);
    expect(fake.scheduled.size).toBe(2); // 1 day + 1 hour, not doubled
  });

  test('Confirm binds to the latest displayed proposal: an older revision is rejected after an edit', async () => {
    const out = await analyze('Cricket tomorrow at 6 AM');
    if (out.kind !== 'proposal') throw new Error('expected proposal');
    const edited = applyEdit(out.draft, { time: '07:00' }, NOW);
    if (edited.kind !== 'proposal') throw new Error('expected proposal');
    await persistOutcome(db, USER_A, edited, NOW);
    const fake = createFakePort();
    const stale = await confirmDisplayedProposal(db, fake.port, USER_A, out.proposal, NOW);
    expect(stale).toEqual({ ok: false, reason: 'stale_revision' });
    const ok = await confirmDisplayedProposal(db, fake.port, USER_A, edited.proposal, NOW);
    expect(ok.ok && ok.event.startInstant).toBe(Date.parse('2026-11-25T01:30:00Z'));
  });

  test('Edit or delete confirmed event -> reconciles affected notifications; no stale alerts', async () => {
    const { event, fake } = await confirmedEvent();
    expect(fake.scheduled.size).toBe(2);
    const oldIds = [...fake.scheduled.keys()];
    const moved = await updateEvent(db, USER_A, event.eventId, { startInstant: event.startInstant + HOUR }, NOW);
    expect(moved).not.toBeNull();
    await rescheduleEvent(db, fake.port, USER_A, moved!, DEFAULT_REMINDER_OFFSETS, NOW);
    expect(oldIds.some((id) => fake.scheduled.has(id))).toBe(false);
    expect(fake.scheduled.size).toBe(2);
    expect([...fake.scheduled.values()].map((r) => r.date).sort()).toEqual([moved!.startInstant - 24 * HOUR, moved!.startInstant - HOUR]);

    const removed = await deleteEvent(db, USER_A, event.eventId);
    await cancelNative(fake.port, removed ?? []);
    expect(fake.scheduled.size).toBe(0);
    expect(await getEvent(db, USER_A, event.eventId)).toBeNull();
    expect(await listReminders(db, USER_A, event.eventId)).toHaveLength(0);
  });

  test('Switch account / invalid token -> no cross-account data access; protected actions blocked', async () => {
    const { event, fake } = await confirmedEvent('Cricket on Friday at 6 AM', USER_A);
    expect(await listUpcomingEvents(db, USER_B, NOW)).toHaveLength(0);
    expect(await getEvent(db, USER_B, event.eventId)).toBeNull();
    expect(await updateEvent(db, USER_B, event.eventId, { title: 'Hacked' }, NOW)).toBeNull();
    expect(await deleteEvent(db, USER_B, event.eventId)).toBeNull();
    expect((await getEvent(db, USER_A, event.eventId))?.title).toBe('Cricket');
    expect((await getProfile(db, USER_B))?.userId).toBe(USER_B);

    // Signing out A cancels A's pending alerts so none fire while B is signed in.
    await suspendUserReminders(db, fake.port, USER_A);
    expect(fake.scheduled.size).toBe(0);

    // An invalid token: the service rejects the request and nothing is written.
    const rejecting: AIProvider = { analyze: async () => ({ ok: false, error: 'unauthorized' }) };
    const res = await analyzeMessage({ db, provider: rejecting, userId: USER_B, accessToken: 'bad', profile: profile(USER_B), text: 'Gym tomorrow at 7 AM', now: NOW });
    expect(res).toEqual({ ok: false, error: 'unauthorized' });
    expect(await listUpcomingEvents(db, USER_B, NOW)).toHaveLength(0);

    // Mock auth: wrong code is refused.
    const mem = new Map<string, string>();
    const storage = { getItem: async (k: string) => mem.get(k) ?? null, setItem: async (k: string, v: string) => void mem.set(k, v), removeItem: async (k: string) => void mem.delete(k) };
    const auth = createMockAuth(storage as never);
    expect(await auth.verifyCode('a@example.com', '000000')).toEqual({ ok: false, error: 'invalid_code' });
    expect(await auth.getSession()).toBeNull();
  });

  test('Permission denied / app restart -> event remains saved; alert status reported; retry works', async () => {
    const out = await analyze('Cricket on Friday at 6 AM');
    if (out.kind !== 'proposal') throw new Error('expected proposal');
    const fake = createFakePort('denied');
    const c = await confirmDisplayedProposal(db, fake.port, USER_A, out.proposal, NOW);
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    expect(c.reminders).toMatchObject({ permission: 'denied', pending: 2, scheduled: 0 });
    expect(fake.scheduled.size).toBe(0);
    // "Restart": state is read back from the database.
    expect(await getEvent(db, USER_A, c.event.eventId)).not.toBeNull();
    expect((await listReminders(db, USER_A, c.event.eventId)).map((r) => r.status)).toEqual(['pending', 'pending']);
    // User enables notifications in Settings, then retries.
    fake.setPermission('granted');
    const retry = await retryUserReminders(db, fake.port, USER_A, NOW, (id) => getEvent(db, USER_A, id));
    expect(retry.scheduled).toBe(2);
    expect((await listReminders(db, USER_A, c.event.eventId)).every((r) => r.status === 'scheduled')).toBe(true);
  });

  test('AI timeout / invalid response -> clear error; safe retry; no unauthorized event or reminder', async () => {
    for (const error of ['timeout', 'invalid_response'] as const) {
      const failing: AIProvider = { analyze: async () => ({ ok: false, error }) };
      const res = await analyzeMessage({ db, provider: failing, userId: USER_A, accessToken: 'tok', profile: profile(USER_A), text: 'Cricket tomorrow at 6 AM', now: NOW });
      expect(res).toEqual({ ok: false, error });
    }
    // Malformed model output is rejected by the schema before reaching the domain.
    const live = createLiveProvider((async () => ({ ok: true, status: 200, json: async () => ({ analysis: { intent: 'book_it_now' } }) })) as never);
    const bad = await analyzeMessage({ db, provider: live, userId: USER_A, accessToken: 'tok', profile: profile(USER_A), text: 'Cricket tomorrow at 6 AM', now: NOW });
    expect(bad).toEqual({ ok: false, error: 'invalid_response' });
    expect(await listUpcomingEvents(db, USER_A, NOW)).toHaveLength(0);
    // Retry succeeds with the same input.
    const retry = await analyze('Cricket tomorrow at 6 AM');
    expect(retry.kind).toBe('proposal');
  });
});

describe('Release gate: safety', () => {
  test('past start and already-elapsed reminder offsets are handled explicitly', async () => {
    const past = await analyze('Lunch today at 1 PM');
    expect(past.kind).toBe('clarify');
    if (past.kind === 'clarify') expect(past.question.field).toBe('past_start');

    const soon = await analyze('Call with Ravi today at 5 PM');
    if (soon.kind !== 'proposal') throw new Error('expected proposal');
    expect(soon.proposal.reminders.map((r) => [r.offsetMinutes, r.schedulable])).toEqual([
      [1440, false],
      [60, true],
    ]);
    const fake = createFakePort();
    const c = await confirmDisplayedProposal(db, fake.port, USER_A, soon.proposal, NOW);
    expect(c.ok && c.reminders).toMatchObject({ scheduled: 1, skipped: 1 });
  });

  test('a stale proposal must be reviewed again before Confirm', async () => {
    const out = await analyze('Cricket tomorrow at 6 AM');
    if (out.kind !== 'proposal') throw new Error('expected proposal');
    const fake = createFakePort();
    const res = await confirmDisplayedProposal(db, fake.port, USER_A, out.proposal, NOW + 20 * 60_000);
    expect(res).toEqual({ ok: false, reason: 'stale' });
    expect(await listUpcomingEvents(db, USER_A, NOW)).toHaveLength(0);
  });

  test('empty input is rejected without calling the AI', async () => {
    const spy = jest.fn();
    const res = await analyzeMessage({ db, provider: { analyze: spy }, userId: USER_A, accessToken: 't', profile: profile(USER_A), text: '   ', now: NOW });
    expect(res).toEqual({ ok: false, error: 'empty' });
    expect(spy).not.toHaveBeenCalled();
  });

  test('profile changes affect future drafts only; existing reminders do not silently change', async () => {
    const { event } = await confirmedEvent();
    const before = (await listReminders(db, USER_A, event.eventId)).map((r) => r.offsetMinutes);
    await saveProfile(db, { ...profile(USER_A), reminderOffsets: [30] });
    expect((await listReminders(db, USER_A, event.eventId)).map((r) => r.offsetMinutes)).toEqual(before);
    const res = await analyzeMessage({ db, provider: instantProvider, userId: USER_A, accessToken: 't', profile: { ...profile(USER_A), reminderOffsets: [30] }, text: 'Movie on Friday at 7 PM', now: NOW });
    expect(res.ok && res.outcome.kind === 'proposal' && res.outcome.proposal.reminders.map((r) => r.offsetMinutes)).toEqual([30]);
  });
});
