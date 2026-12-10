/**
 * Minimum logical data model (PRD p.10). Field names follow the PRD exactly;
 * a few implementation fields are marked "impl" and exist for idempotency and housekeeping.
 */
import type { Intent, MissingField } from '@/ai/schema';
import type { LocalDate, LocalTime } from './time';

export interface UserProfile {
  userId: string;
  onboardingComplete: boolean;
  preferredName?: string | null;
  timeZone: string;
  reminderOffsets: number[]; // minutes before start, e.g. [1440, 60]
  interests?: string[] | null;
  workHours?: { start: LocalTime; end: LocalTime } | null;
  profession?: string | null; // optional, F03
  updatedAt: number; // impl
}

export type DraftStatus = 'clarifying' | 'proposed' | 'confirmed' | 'discarded';

export interface EventDraft {
  draftId: string;
  userId: string;
  intent: Intent;
  title?: string | null;
  start?: { date: LocalDate | null; time: LocalTime | null } | null;
  missingFields: MissingField[];
  status: DraftStatus;
  revision: number;
  // short-lived (impl)
  createdAt: number;
  expiresAt: number;
}

export interface Event {
  eventId: string;
  userId: string;
  title: string;
  startInstant: number; // epoch ms
  timeZone: string;
  duration?: number | null; // minutes
  location?: string | null;
  createdAt: number;
  updatedAt: number;
  sourceDraftId?: string | null; // impl: idempotency key (one draft -> at most one event)
}

export type ReminderStatus = 'pending' | 'scheduled' | 'failed' | 'skipped_past';

export interface Reminder {
  reminderId: string;
  eventId: string;
  userId: string;
  offsetMinutes: number;
  triggerInstant: number;
  nativeId?: string | null;
  status: ReminderStatus;
}

export const DEFAULT_REMINDER_OFFSETS = [1440, 60]; // 1 day, 1 hour (PRD p.14 decision 3)
export const REMINDER_OFFSET_CHOICES = [15, 30, 60, 180, 1440];
export const DRAFT_TTL_MS = 30 * 60_000;
/** A proposal older than this must be reviewed again before Confirm (F09 "stale"). */
export const PROPOSAL_STALE_MS = 15 * 60_000;

export function offsetLabel(minutes: number): string {
  if (minutes % 1440 === 0) return minutes === 1440 ? '1 day before' : `${minutes / 1440} days before`;
  if (minutes % 60 === 0) return minutes === 60 ? '1 hour before' : `${minutes / 60} hours before`;
  return `${minutes} min before`;
}
