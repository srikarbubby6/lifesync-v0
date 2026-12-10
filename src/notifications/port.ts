/** Native reminder adapter interface (PRD p.10). The device implementation lives in expoPort.ts. */
export type PermissionState = 'granted' | 'denied' | 'undetermined';

export interface ScheduleRequest {
  title: string;
  body: string;
  date: number; // epoch ms
  data: { eventId: string; userId: string; reminderId: string };
}

export interface NotificationPort {
  getPermission(): Promise<PermissionState>;
  requestPermission(): Promise<PermissionState>;
  schedule(req: ScheduleRequest): Promise<string>;
  cancel(nativeId: string): Promise<void>;
  listScheduledIds(): Promise<string[]>;
}
