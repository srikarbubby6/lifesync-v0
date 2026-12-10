/**
 * F11 intelligent reminders: deterministic triggers, native local notifications,
 * visible status (pending / scheduled / failed / skipped_past), reconciliation on
 * edit, delete, sign-out and app launch. The AI is never involved at delivery time.
 */
import { DB } from '@/data/db';
import { listReminders, listUserReminders, replaceReminders, setReminderState } from '@/data/repos';
import type { Event, Reminder } from '@/domain/models';
import { computeReminderPlan } from '@/domain/reminders';
import { formatInstant, zoneLabel } from '@/domain/time';
import type { NotificationPort, PermissionState } from './port';

export interface ScheduleSummary {
  permission: PermissionState;
  scheduled: number;
  pending: number;
  skipped: number;
  failed: number;
}

export function reminderTitle(event: Pick<Event, 'title'>, offsetMinutes: number): string {
  if (offsetMinutes === 1440) return `${event.title} tomorrow`;
  if (offsetMinutes % 1440 === 0) return `${event.title} in ${offsetMinutes / 1440} days`;
  if (offsetMinutes % 60 === 0) return `${event.title} in ${offsetMinutes / 60 === 1 ? '1 hour' : `${offsetMinutes / 60} hours`}`;
  return `${event.title} in ${offsetMinutes} minutes`;
}

export function reminderBody(event: Pick<Event, 'startInstant' | 'timeZone' | 'location'>): string {
  const when = `${formatInstant(event.startInstant, event.timeZone)} ${zoneLabel(event.timeZone, event.startInstant)}`;
  return event.location ? `${when} · ${event.location}` : when;
}

async function scheduleRows(db: DB, port: NotificationPort, userId: string, event: Event, rows: Reminder[], now: number): Promise<ScheduleSummary> {
  const permission = await port.getPermission();
  const summary: ScheduleSummary = { permission, scheduled: 0, pending: 0, skipped: 0, failed: 0 };
  for (const r of rows) {
    if (r.status === 'scheduled') {
      summary.scheduled++;
      continue;
    }
    if (r.triggerInstant <= now) {
      if (r.status !== 'skipped_past') await setReminderState(db, userId, r.reminderId, 'skipped_past', null);
      summary.skipped++;
      continue;
    }
    if (permission !== 'granted') {
      if (r.status !== 'pending') await setReminderState(db, userId, r.reminderId, 'pending', null);
      summary.pending++;
      continue;
    }
    try {
      const nativeId = await port.schedule({
        title: reminderTitle(event, r.offsetMinutes),
        body: reminderBody(event),
        date: r.triggerInstant,
        data: { eventId: event.eventId, userId, reminderId: r.reminderId },
      });
      await setReminderState(db, userId, r.reminderId, 'scheduled', nativeId);
      summary.scheduled++;
    } catch {
      await setReminderState(db, userId, r.reminderId, 'failed', null);
      summary.failed++;
    }
  }
  return summary;
}

/** After Confirm: register the reminder rows created in the confirm transaction. */
export async function scheduleEventReminders(db: DB, port: NotificationPort, userId: string, event: Event, now: number) {
  return scheduleRows(db, port, userId, event, await listReminders(db, userId, event.eventId), now);
}

/** After an edit: cancel old native requests, recalculate, register again (no stale alerts). */
export async function rescheduleEvent(db: DB, port: NotificationPort, userId: string, event: Event, offsets: number[], now: number) {
  const old = await listReminders(db, userId, event.eventId);
  await cancelNative(port, old);
  const plan = computeReminderPlan(event.startInstant, offsets, now);
  const rows = await replaceReminders(
    db,
    userId,
    event.eventId,
    plan.map((p) => ({ offsetMinutes: p.offsetMinutes, triggerInstant: p.triggerInstant, status: p.schedulable ? 'pending' : 'skipped_past' })),
  );
  return scheduleRows(db, port, userId, event, rows, now);
}

export async function cancelNative(port: NotificationPort, reminders: Reminder[]) {
  for (const r of reminders) {
    if (r.nativeId) await port.cancel(r.nativeId).catch(() => undefined);
  }
}

/** Retry pending/failed reminders, e.g. after notification permission is granted or on resume. */
export async function retryUserReminders(db: DB, port: NotificationPort, userId: string, now: number, getEventFn: (id: string) => Promise<Event | null>) {
  const rows = await listUserReminders(db, userId, ['pending', 'failed']);
  const byEvent = new Map<string, Reminder[]>();
  rows.forEach((r) => byEvent.set(r.eventId, [...(byEvent.get(r.eventId) ?? []), r]));
  const totals: ScheduleSummary = { permission: await port.getPermission(), scheduled: 0, pending: 0, skipped: 0, failed: 0 };
  for (const [eventId, list] of byEvent) {
    const ev = await getEventFn(eventId);
    if (!ev) continue;
    const s = await scheduleRows(db, port, userId, ev, list, now);
    totals.scheduled += s.scheduled;
    totals.pending += s.pending;
    totals.skipped += s.skipped;
    totals.failed += s.failed;
  }
  return totals;
}

/** Sign-out / account switch: no alert for account A may fire while account B is signed in. */
export async function suspendUserReminders(db: DB, port: NotificationPort, userId: string) {
  const rows = await listUserReminders(db, userId, ['scheduled']);
  await cancelNative(port, rows);
  for (const r of rows) await setReminderState(db, userId, r.reminderId, 'pending', null);
}

/**
 * App launch: cancel any OS request that the signed-in user doesn't own (leftovers from
 * another account or a deleted event) and re-register scheduled rows the OS has lost.
 */
export async function reconcileOnLaunch(db: DB, port: NotificationPort, userId: string, now: number, getEventFn: (id: string) => Promise<Event | null>) {
  const osIds = new Set(await port.listScheduledIds());
  const mine = await listUserReminders(db, userId, ['scheduled']);
  const mineIds = new Set(mine.map((r) => r.nativeId).filter(Boolean) as string[]);
  for (const id of osIds) if (!mineIds.has(id)) await port.cancel(id).catch(() => undefined);
  for (const r of mine) {
    if (r.triggerInstant > now && r.nativeId && !osIds.has(r.nativeId)) {
      await setReminderState(db, userId, r.reminderId, 'pending', null);
    }
  }
  return retryUserReminders(db, port, userId, now, getEventFn);
}
