/**
 * Schema-constrained AI result (F06 intent + F07 extraction).
 * The same shape is enforced server-side in server/app/models.py (Python AI service).
 * Model output that fails this schema is rejected and never becomes a draft or event.
 */
import { z } from 'zod';

export const INTENTS = ['future_plan', 'tentative', 'ordinary_or_past', 'unsupported_change'] as const;
export type Intent = (typeof INTENTS)[number];

export const MISSING_FIELDS = ['title', 'date', 'time', 'am_pm'] as const;
export type MissingField = (typeof MISSING_FIELDS)[number];

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const localTime = z.string().regex(/^\d{2}:\d{2}$/);

export const analysisSchema = z.object({
  intent: z.enum(INTENTS),
  /** True when the message refers to something that already happened. */
  pastReference: z.boolean(),
  /** How many distinct possible events the message contains. */
  candidateCount: z.number().int().min(0).max(10),
  /** Short labels for each candidate when candidateCount > 1. */
  options: z.array(z.string().min(1).max(80)).max(5),
  title: z.string().min(1).max(80).nullable(),
  /** The date words as written, e.g. "tomorrow" or "next Friday". */
  dateExpression: z.string().max(60).nullable(),
  localDate: localDate.nullable(),
  localTime: localTime.nullable(),
  /** Both readings when AM/PM is unclear, e.g. ["06:00", "18:00"]. */
  timeCandidates: z.array(localTime).max(2),
  partOfDay: z.enum(['morning', 'afternoon', 'evening', 'night']).nullable(),
  durationMinutes: z.number().int().min(1).max(24 * 60).nullable(),
  location: z.string().min(1).max(120).nullable(),
  missingFields: z.array(z.enum(MISSING_FIELDS)),
});

export type Analysis = z.infer<typeof analysisSchema>;

export function parseAnalysis(raw: unknown): { ok: true; value: Analysis } | { ok: false; error: string } {
  const r = analysisSchema.safeParse(raw);
  if (r.success) return { ok: true, value: r.data };
  return { ok: false, error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
}

/** Context sent to the model (F04): bounded and minimal. */
export const aiContextSchema = z.object({
  referenceInstant: z.string(), // ISO 8601 UTC
  timeZone: z.string(),
  localDate: localDate,
  localTime: localTime,
  weekday: z.string(),
  workingHours: z.object({ start: localTime, end: localTime }).nullable(),
  relevantInterests: z.array(z.string()).max(5),
});
export type AIContext = z.infer<typeof aiContextSchema>;

export const MAX_MESSAGE_LENGTH = 1000;
