import { parseDate, parseTime } from '@/domain/parse';
import { addDays, isValidLocalDate, toLocalDate, toLocalTime, zonedToInstant, formatTime12 } from '@/domain/time';
import { computeReminderPlan } from '@/domain/reminders';
import { applyAnswer, evaluateDraft, PendingDraft } from '@/domain/proposal';
import { extractInterests } from '@/domain/interests';
import { offsetLabel } from '@/domain/models';

const ZONE = 'Asia/Kolkata';
const NOW = zonedToInstant('2026-11-24', '14:00', ZONE); // Tue

const baseDraft = (over: Partial<PendingDraft> = {}): PendingDraft => ({
  draftId: 'd1', revision: 1, intent: 'future_plan', title: 'Cricket', date: '2026-11-25', time: '06:00', dateExpression: 'tomorrow',
  weekendAsked: false, timeCandidates: [], partOfDay: null, durationMinutes: null, location: null, reminderOffsets: [1440, 60],
  timeZone: ZONE, tentativeConfirmed: false, createdAt: NOW, ...over,
});

describe('time (F07 date normalisation)', () => {
  test('PRD example: 25 Nov 2026 06:00 Asia/Kolkata is 00:30 UTC', () => {
    expect(new Date(zonedToInstant('2026-11-25', '06:00', ZONE)).toISOString()).toBe('2026-11-25T00:30:00.000Z');
  });
  test('round trip through other zones incl. DST', () => {
    for (const z of ['Europe/London', 'America/New_York', 'Asia/Dubai']) {
      const i = zonedToInstant('2026-03-29', '09:30', z);
      expect([toLocalDate(i, z), toLocalTime(i, z)]).toEqual(['2026-03-29', '09:30']);
    }
  });
  test('invalid calendar dates are rejected', () => {
    expect(isValidLocalDate('2026-02-30')).toBe(false);
    expect(isValidLocalDate('2026-12-31')).toBe(true);
  });
  test('12-hour formatting', () => {
    expect(formatTime12('00:05')).toBe('12:05 AM');
    expect(formatTime12('12:00')).toBe('12:00 PM');
    expect(formatTime12('18:30')).toBe('6:30 PM');
  });
});

describe('parsers', () => {
  const today = '2026-11-24';
  test.each([
    ['tomorrow', '2026-11-25'],
    ['day after tomorrow', '2026-11-26'],
    ['on Friday', '2026-11-27'],
    ['this Tuesday', '2026-11-24'],
    ['Tuesday', '2026-12-01'],
    ['next Monday', '2026-11-30'],
    ['next Friday', '2026-12-04'],
    ['5 Dec', '2026-12-05'],
    ['Jan 3', '2027-01-03'],
    ['10/12', '2026-12-10'],
    ['in 3 days', '2026-11-27'],
  ])('date "%s" -> %s', (text, expected) => {
    const p = parseDate(text, today);
    expect(p && p.kind === 'date' && p.date).toBe(expected);
  });
  test('weekend is not a single date', () => expect(parseDate('this weekend', today)?.kind).toBe('weekend'));
  test.each([
    ['at 6 AM', 'exact', '06:00'],
    ['6.30pm', 'exact', '18:30'],
    ['at 12 am', 'exact', '00:00'],
    ['noon', 'exact', '12:00'],
    ['at 18:00', 'exact', '18:00'],
    ['tonight at 8', 'exact', '20:00'],
    ['at 6', 'ambiguous', null],
    ['at 10:30', 'ambiguous', null],
  ])('time "%s" -> %s %s', (text, kind, time) => {
    const p = parseTime(text);
    expect(p?.kind).toBe(kind);
    if (kind === 'exact' && p?.kind === 'exact') expect(p.time).toBe(time);
  });
  test('5 Dec is not read as a time', () => expect(parseTime('on 5 Dec')).toBeNull());
});

describe('F08 validation and clarification', () => {
  test('missing title asks for it', () => {
    const o = evaluateDraft(baseDraft({ title: null }), NOW);
    expect(o.kind === 'clarify' && o.question.field).toBe('title');
  });
  test('free-text answers are parsed and revalidated, with a new revision', () => {
    const o = evaluateDraft(baseDraft({ time: null }), NOW);
    if (o.kind !== 'clarify') throw new Error();
    const next = applyAnswer(o.draft, 'time', { text: '7:15 pm' }, NOW);
    expect(next.kind === 'proposal' && [next.proposal.time, next.proposal.revision]).toEqual(['19:15', 2]);
  });
  test('"at 6" typed as an answer still asks AM/PM', () => {
    const o = evaluateDraft(baseDraft({ time: null }), NOW);
    if (o.kind !== 'clarify') throw new Error();
    const next = applyAnswer(o.draft, 'time', { text: '6' }, NOW);
    expect(next.kind === 'clarify' && next.question.field).toBe('am_pm');
  });
  test('unreadable answers keep the draft and show an error', () => {
    const o = evaluateDraft(baseDraft({ date: null }), NOW);
    if (o.kind !== 'clarify') throw new Error();
    const next = applyAnswer(o.draft, 'date', { text: 'whenever' }, NOW);
    expect(next.kind === 'clarify' && next.question.error).toBeTruthy();
  });
  test('weekend asks which day', () => {
    const o = evaluateDraft(baseDraft({ date: null, weekendAsked: true }), NOW);
    expect(o.kind === 'clarify' && o.question.choices.map((c) => c.value)).toEqual(['2026-11-28', '2026-11-29']);
  });
});

describe('F11 reminder plan', () => {
  test('elapsed offsets are marked not schedulable, never shifted', () => {
    const start = zonedToInstant(addDays('2026-11-24', 0), '18:00', ZONE);
    expect(computeReminderPlan(start, [60, 1440, 60], NOW).map((r) => [r.offsetMinutes, r.schedulable])).toEqual([
      [1440, false],
      [60, true],
    ]);
  });
  test('labels', () => expect([offsetLabel(1440), offsetLabel(60), offsetLabel(30)]).toEqual(['1 day before', '1 hour before', '30 min before']));
});

test('F02 interests: proposed from a conversational answer', () => {
  expect(extractInterests('Cricket and movies')).toEqual(['Cricket', 'Movies']);
  expect(extractInterests('music, music, hiking.')).toEqual(['Music', 'Hiking']);
});
