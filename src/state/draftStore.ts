/**
 * In-memory holder for the outcome currently shown on Home, shared with the
 * proposal editor modal. The persisted copy lives in the event_draft table.
 */
import { useSyncExternalStore } from 'react';
import type { Outcome } from '@/domain/proposal';

let current: Outcome | null = null;
const listeners = new Set<() => void>();

export const draftStore = {
  get: () => current,
  set(next: Outcome | null) {
    current = next;
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useCurrentOutcome(): Outcome | null {
  return useSyncExternalStore(draftStore.subscribe, draftStore.get, draftStore.get);
}
