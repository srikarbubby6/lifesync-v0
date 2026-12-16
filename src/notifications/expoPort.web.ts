/**
 * Web demo reminder adapter. Browsers can't ring a reminder at a set time when the page is closed,
 * so the demo records reminders exactly as the phone app would (same rules, same statuses)
 * without ringing. The phone app uses expoPort.ts (real local notifications).
 */
import type { NotificationPort } from './port';

export const REMINDER_CHANNEL = 'reminders';
const KEY = 'lifesync-demo:scheduled';

export function configureNotifications() {}

const load = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
};
const store = (ids: string[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {}
};

export const expoNotificationPort: NotificationPort = {
  async getPermission() {
    return 'granted';
  },
  async requestPermission() {
    return 'granted';
  },
  async schedule() {
    const id = `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    store([...load(), id]);
    return id;
  },
  async cancel(nativeId) {
    store(load().filter((x) => x !== nativeId));
  },
  async listScheduledIds() {
    return load();
  },
};

/** Tapping a reminder (phones only). */
export function onReminderTap(): () => void {
  return () => undefined;
}
