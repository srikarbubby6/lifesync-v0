/** F12: confirmed, upcoming plans with their reminder status; refreshed whenever a screen gains focus. */
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { listReminders, listUpcomingEvents } from '@/data/repos';
import type { Event, ReminderStatus } from '@/domain/models';
import { useApp } from './AppProvider';

export interface UpcomingEvent extends Event {
  reminderStatus: ReminderStatus | null;
  /** Offset of the next reminder still to fire, for the row's "1 hour before" hint. */
  nextReminderOffset: number | null;
}

export function useUpcoming() {
  const app = useApp();
  const { db, session } = app;
  const userId = session!.userId;
  const [events, setEvents] = useState<UpcomingEvent[] | null>(null);

  const reload = useCallback(async () => {
    const now = Date.now();
    const list = await listUpcomingEvents(db, userId, now);
    const withStatus = await Promise.all(
      list.map(async (e) => {
        const rs = (await listReminders(db, userId, e.eventId)).filter((r) => r.triggerInstant > now);
        const status: ReminderStatus | null =
          rs.length === 0 ? null : rs.every((r) => r.status === 'scheduled') ? 'scheduled' : rs.some((r) => r.status === 'failed') ? 'failed' : 'pending';
        const next = [...rs].sort((a, b) => a.triggerInstant - b.triggerInstant)[0];
        return { ...e, reminderStatus: status, nextReminderOffset: next ? next.offsetMinutes : null };
      }),
    );
    setEvents(withStatus);
    return withStatus;
  }, [db, userId]);

  useFocusEffect(
    useCallback(() => {
      reload();
      app.refreshPermission();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reload]),
  );

  return { events, reload };
}
