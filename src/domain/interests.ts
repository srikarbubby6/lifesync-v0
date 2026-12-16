/** F02: turn a conversational answer into proposed, editable interests (shown before saving). */
export function extractInterests(text: string): string[] {
  const parts = text
    .split(/,|\band\b|&|\/|\n/i)
    .map((s) => s.trim().replace(/[.!]+$/, ''))
    .filter((s) => s.length > 1 && s.length <= 30);
  const seen = new Set<string>();
  return parts
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .filter((p) => (seen.has(p.toLowerCase()) ? false : (seen.add(p.toLowerCase()), true)))
    .slice(0, 8);
}

/**
 * Quick picks for "What do you make plans for?" (onboarding and Settings). The label is what's
 * stored; the emoji is only decoration. Chosen to cover a young professional's usual week.
 */
export const INTEREST_OPTIONS: { label: string; emoji: string }[] = [
  { label: 'Work meetings', emoji: '💼' },
  { label: 'Classes & study', emoji: '📚' },
  { label: 'Gym', emoji: '🏋️' },
  { label: 'Running', emoji: '🏃' },
  { label: 'Cricket', emoji: '🏏' },
  { label: 'Football', emoji: '⚽' },
  { label: 'Badminton', emoji: '🏸' },
  { label: 'Yoga', emoji: '🧘' },
  { label: 'Movies', emoji: '🎬' },
  { label: 'Concerts', emoji: '🎵' },
  { label: 'Eating out', emoji: '🍽️' },
  { label: 'Family time', emoji: '👨‍👩‍👧' },
  { label: 'Friends', emoji: '🎉' },
  { label: 'Travel', emoji: '✈️' },
  { label: 'Appointments', emoji: '🗓️' },
  { label: 'Bills & payments', emoji: '💳' },
];

/** Most interests a profile keeps (the AI prompt stays short). */
export const MAX_INTERESTS = 12;
