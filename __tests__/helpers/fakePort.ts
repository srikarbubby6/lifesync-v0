import type { NotificationPort, PermissionState, ScheduleRequest } from '@/notifications/port';

export function createFakePort(initial: PermissionState = 'granted') {
  let permission = initial;
  let seq = 0;
  const scheduled = new Map<string, ScheduleRequest>();
  let failNext = false;
  const port: NotificationPort = {
    async getPermission() {
      return permission;
    },
    async requestPermission() {
      return permission;
    },
    async schedule(req) {
      if (failNext) {
        failNext = false;
        throw new Error('OS refused');
      }
      const id = `n${++seq}`;
      scheduled.set(id, req);
      return id;
    },
    async cancel(id) {
      scheduled.delete(id);
    },
    async listScheduledIds() {
      return [...scheduled.keys()];
    },
  };
  return {
    port,
    scheduled,
    setPermission: (p: PermissionState) => (permission = p),
    failNextSchedule: () => (failNext = true),
  };
}
