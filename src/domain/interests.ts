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
