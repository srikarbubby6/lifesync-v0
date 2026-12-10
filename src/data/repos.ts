/**
 * User-scoped repositories (F03, F10, F11). Every read and write requires a userId,
 * so account A can never read or change account B's rows (PRD acceptance criteria).
 */
import { DB } from './db';
import type { PendingDraft, Proposal } from '@/domain/proposal';
import { DEFAULT_REMINDER_OFFSETS, DRAFT_TTL_MS, DraftStatus, Event, Reminder, ReminderStatus, UserProfile } from '@/domain/models';
import { newId } from '@/lib/id';

const json = <T>(v: string | null | undefined, fallback: T): T => {
  if (!v) return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
};

/* ---------------- Profile (F02, F03) ---------------- */

interface ProfileRow {
  userId: string;
  onboardingComplete: number;
  preferredName: string | null;
  timeZone: string;
  reminderOffsets: string;
  interests: string | null;
  workHours: string | null;
  profession: string | null;
  updatedAt: number;
}

export async function getProfile(db: DB, userId: string): Promise<UserProfile | null> {
  const r = await db.getFirstAsync<ProfileRow>('SELECT * FROM user_profile WHERE userId = ?', [userId]);
  if (!r) return null;
  return {
    userId: r.userId,
    onboardingComplete: r.onboardingComplete === 1,
    preferredName: r.preferredName,
    timeZone: r.timeZone,
    reminderOffsets: json(r.reminderOffsets, DEFAULT_REMINDER_OFFSETS),
    interests: json<string[] | null>(r.interests, null),
    workHours: json(r.workHours, null),
    profession: r.profession,
    updatedAt: r.updatedAt,
  };
}

export async function saveProfile(db: DB, p: UserProfile): Promise<void> {
  await db.runAsync(
    `INSERT INTO user_profile (userId, onboardingComplete, preferredName, timeZone, reminderOffsets, interests, workHours, profession, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(userId) DO UPDATE SET onboardingComplete = excluded.onboardingComplete, preferredName = excluded.preferredName,
       timeZone = excluded.timeZone, reminderOffsets = excluded.reminderOffsets, interests = excluded.interests,
       workHours = excluded.workHours, profession = excluded.profession, updatedAt = excluded.updatedAt`,
    [
      p.userId,
      p.onboardingComplete ? 1 : 0,
      p.preferredName ?? null,
      p.timeZone,
      JSON.stringify(p.reminderOffsets),
      p.interests && p.interests.length ? JSON.stringify(p.interests) : null,
      p.workHours ? JSON.stringify(p.workHours) : null,
      p.profession ?? null,
      p.updatedAt,
    ],
  );
}

/* ---------------- Drafts (short-lived) ---------------- */

export async function saveDraft(db: DB, userId: string, draft: PendingDraft, status: DraftStatus, missing: string[], now: number) {
  await db.runAsync(
    `INSERT INTO event_draft (draftId, userId, intent, title, start, missingFields, status, revision, payload, createdAt, expiresAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(draftId) DO UPDATE SET title = excluded.title, start = excluded.start, missingFields = excluded.missingFields,
       status = excluded.status, revision = excluded.revision, payload = excluded.payload, expiresAt = excluded.expiresAt
     WHERE event_draft.userId = excluded.userId AND event_draft.status NOT IN ('confirmed', 'discarded')`,
    [
      draft.draftId,
      userId,
      draft.intent,
      draft.title,
      JSON.stringify({ date: draft.date, time: draft.time }),
      JSON.stringify(missing),
      status,
      draft.revision,
      JSON.stringify(draft),
      draft.createdAt,
      now + DRAFT_TTL_MS,
    ],
  );
}

export async function getDraftStatus(db: DB, userId: string, draftId: string) {
  return db.getFirstAsync<{ status: DraftStatus; revision: number }>(
    'SELECT status, revision FROM event_draft WHERE draftId = ? AND userId = ?',
    [draftId, userId],
  );
}

export async function discardDraft(db: DB, userId: string, draftId: string) {
  await db.runAsync("UPDATE event_draft SET status = 'discarded' WHERE draftId = ? AND userId = ? AND status != 'confirmed'", [draftId, userId]);
}

export async function purgeExpiredDrafts(db: DB, now: number) {
  await db.runAsync("DELETE FROM event_draft WHERE expiresAt < ? OR status IN ('discarded')", [now]);
}

/* ---------------- Events (F10) ---------------- */

interface EventRow extends Omit<Event, 'duration' | 'location' | 'sourceDraftId'> {
  duration: number | null;
  location: string | null;
  sourceDraftId: string | null;
}
const toEvent = (r: EventRow): Event => ({ ...r });

export async function listUpcomingEvents(db: DB, userId: string, now: number): Promise<Event[]> {
  const rows = await db.getAllAsync<EventRow>(
    'SELECT * FROM event WHERE userId = ? AND startInstant > ? ORDER BY startInstant ASC',
    [userId, now],
  );
  return rows.map(toEvent);
}

export async function getEvent(db: DB, userId: string, eventId: string): Promise<Event | null> {
  const r = await db.getFirstAsync<EventRow>('SELECT * FROM event WHERE eventId = ? AND userId = ?', [eventId, userId]);
  return r ? toEvent(r) : null;
}

export type ConfirmResult =
  | { ok: true; event: Event; created: boolean }
  | { ok: false; reason: 'not_found' | 'not_proposed' | 'stale_revision' };

/**
 * F09 + F10: Confirm saves exactly one event matching the displayed proposal.
 * - binds to the displayed revision (a newer edit invalidates an older Confirm)
 * - repeated taps / retries return the same event (UNIQUE sourceDraftId + draft status)
 */
export async function confirmProposal(db: DB, userId: string, proposal: Proposal, now: number): Promise<ConfirmResult> {
  let result: ConfirmResult = { ok: false, reason: 'not_found' };
  await db.withTransactionAsync(async () => {
    const draft = await getDraftStatus(db, userId, proposal.draftId);
    if (!draft) {
      result = { ok: false, reason: 'not_found' };
      return;
    }
    if (draft.status === 'confirmed') {
      const existing = await db.getFirstAsync<EventRow>('SELECT * FROM event WHERE sourceDraftId = ? AND userId = ?', [proposal.draftId, userId]);
      result = existing ? { ok: true, event: toEvent(existing), created: false } : { ok: false, reason: 'not_found' };
      return;
    }
    if (draft.status !== 'proposed') {
      result = { ok: false, reason: 'not_proposed' };
      return;
    }
    if (draft.revision !== proposal.revision) {
      result = { ok: false, reason: 'stale_revision' };
      return;
    }
    const event: Event = {
      eventId: newId(),
      userId,
      title: proposal.title,
      startInstant: proposal.startInstant,
      timeZone: proposal.timeZone,
      duration: proposal.durationMinutes,
      location: proposal.location,
      createdAt: now,
      updatedAt: now,
      sourceDraftId: proposal.draftId,
    };
    const ins = await db.runAsync(
      `INSERT OR IGNORE INTO event (eventId, userId, title, startInstant, timeZone, duration, location, createdAt, updatedAt, sourceDraftId)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [event.eventId, userId, event.title, event.startInstant, event.timeZone, event.duration ?? null, event.location ?? null, now, now, proposal.draftId],
    );
    if (ins.changes === 0) {
      const existing = await db.getFirstAsync<EventRow>('SELECT * FROM event WHERE sourceDraftId = ? AND userId = ?', [proposal.draftId, userId]);
      result = existing ? { ok: true, event: toEvent(existing), created: false } : { ok: false, reason: 'not_found' };
      return;
    }
    for (const r of proposal.reminders) {
      await db.runAsync(
        'INSERT INTO reminder (reminderId, eventId, userId, offsetMinutes, triggerInstant, nativeId, status) VALUES (?, ?, ?, ?, ?, NULL, ?)',
        [newId(), event.eventId, userId, r.offsetMinutes, r.triggerInstant, r.schedulable ? 'pending' : 'skipped_past'],
      );
    }
    await db.runAsync("UPDATE event_draft SET status = 'confirmed' WHERE draftId = ? AND userId = ?", [proposal.draftId, userId]);
    result = { ok: true, event, created: true };
  });
  return result;
}

export async function updateEvent(
  db: DB,
  userId: string,
  eventId: string,
  patch: Partial<Pick<Event, 'title' | 'startInstant' | 'duration' | 'location'>>,
  now: number,
): Promise<Event | null> {
  const current = await getEvent(db, userId, eventId);
  if (!current) return null;
  const next = { ...current, ...patch, updatedAt: now };
  const res = await db.runAsync(
    'UPDATE event SET title = ?, startInstant = ?, duration = ?, location = ?, updatedAt = ? WHERE eventId = ? AND userId = ?',
    [next.title, next.startInstant, next.duration ?? null, next.location ?? null, now, eventId, userId],
  );
  return res.changes === 1 ? next : null;
}

/** Deletes the event and its reminder rows; returns the reminders so native alerts can be cancelled. */
export async function deleteEvent(db: DB, userId: string, eventId: string): Promise<Reminder[] | null> {
  let removed: Reminder[] | null = null;
  await db.withTransactionAsync(async () => {
    const ev = await getEvent(db, userId, eventId);
    if (!ev) return;
    removed = await listReminders(db, userId, eventId);
    await db.runAsync('DELETE FROM reminder WHERE eventId = ? AND userId = ?', [eventId, userId]);
    await db.runAsync('DELETE FROM event WHERE eventId = ? AND userId = ?', [eventId, userId]);
  });
  return removed;
}

/* ---------------- Reminders (F11) ---------------- */

export async function listReminders(db: DB, userId: string, eventId: string): Promise<Reminder[]> {
  return db.getAllAsync<Reminder>('SELECT * FROM reminder WHERE userId = ? AND eventId = ? ORDER BY triggerInstant ASC', [userId, eventId]);
}

export async function listUserReminders(db: DB, userId: string, statuses?: ReminderStatus[]): Promise<Reminder[]> {
  if (!statuses?.length) return db.getAllAsync<Reminder>('SELECT * FROM reminder WHERE userId = ?', [userId]);
  const marks = statuses.map(() => '?').join(', ');
  return db.getAllAsync<Reminder>(`SELECT * FROM reminder WHERE userId = ? AND status IN (${marks})`, [userId, ...statuses]);
}

export async function replaceReminders(
  db: DB,
  userId: string,
  eventId: string,
  items: { offsetMinutes: number; triggerInstant: number; status: ReminderStatus }[],
): Promise<Reminder[]> {
  const created: Reminder[] = [];
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM reminder WHERE eventId = ? AND userId = ?', [eventId, userId]);
    for (const it of items) {
      const r: Reminder = { reminderId: newId(), eventId, userId, offsetMinutes: it.offsetMinutes, triggerInstant: it.triggerInstant, nativeId: null, status: it.status };
      await db.runAsync(
        'INSERT INTO reminder (reminderId, eventId, userId, offsetMinutes, triggerInstant, nativeId, status) VALUES (?, ?, ?, ?, ?, NULL, ?)',
        [r.reminderId, eventId, userId, r.offsetMinutes, r.triggerInstant, r.status],
      );
      created.push(r);
    }
  });
  return created;
}

export async function setReminderState(db: DB, userId: string, reminderId: string, status: ReminderStatus, nativeId: string | null) {
  await db.runAsync('UPDATE reminder SET status = ?, nativeId = ? WHERE reminderId = ? AND userId = ?', [status, nativeId, reminderId, userId]);
}

/** Settings > "Delete my data on this device": removes everything for this account only. */
export async function wipeUserData(db: DB, userId: string): Promise<Reminder[]> {
  const reminders = await listUserReminders(db, userId);
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM reminder WHERE userId = ?', [userId]);
    await db.runAsync('DELETE FROM event WHERE userId = ?', [userId]);
    await db.runAsync('DELETE FROM event_draft WHERE userId = ?', [userId]);
    await db.runAsync('DELETE FROM user_profile WHERE userId = ?', [userId]);
  });
  return reminders;
}
