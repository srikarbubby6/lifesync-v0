/**
 * F04 AI context builder: send the model only what this request needs.
 * Included: reference instant, time zone, local date/time/weekday, working hours (if set),
 * and interests that the message itself mentions. Excluded: name, profession, email,
 * tokens, other events and chat history. The user's text is sent separately, never merged in.
 */
import type { UserProfile } from '@/domain/models';
import { toLocalDate, toLocalTime, zonedParts } from '@/domain/time';
import type { AIContext } from './schema';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function buildAIContext(profile: Pick<UserProfile, 'timeZone' | 'workHours' | 'interests'>, text: string, now: number): AIContext {
  const zone = profile.timeZone;
  const lower = text.toLowerCase();
  const relevantInterests = (profile.interests ?? [])
    .filter((i) => i && lower.includes(i.toLowerCase()))
    .slice(0, 5);
  return {
    referenceInstant: new Date(now).toISOString(),
    timeZone: zone,
    localDate: toLocalDate(now, zone),
    localTime: toLocalTime(now, zone),
    weekday: WEEKDAYS[zonedParts(now, zone).weekday],
    workingHours: profile.workHours ?? null,
    relevantInterests,
  };
}
