/** F11: reminder trigger times are calculated deterministically, never by the AI. */
import { MINUTE } from './time';

export interface ReminderPlanItem {
  offsetMinutes: number;
  triggerInstant: number;
  /** False when the trigger time has already passed: skipped and shown as "couldn't be scheduled". */
  schedulable: boolean;
}

export function normaliseOffsets(offsets: number[]): number[] {
  return [...new Set(offsets.filter((o) => Number.isInteger(o) && o > 0 && o <= 7 * 1440))].sort((a, b) => b - a);
}

export function computeReminderPlan(startInstant: number, offsets: number[], now: number): ReminderPlanItem[] {
  return normaliseOffsets(offsets).map((offsetMinutes) => {
    const triggerInstant = startInstant - offsetMinutes * MINUTE;
    return { offsetMinutes, triggerInstant, schedulable: triggerInstant > now };
  });
}
