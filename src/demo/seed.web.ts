/**
 * Web demo shortcut. Opening the demo with ?demo=sample signs in a demo visitor and fills in a
 * profile and a few plans, by running the real flow: the same AI parser, the same proposal and
 * Confirm code. Visitors can skip sign-up and see a lived-in app straight away; ?demo=fresh
 * clears everything so they can try sign-up and setup themselves.
 */
import type { AuthService } from '@/auth/authService';
import { MOCK_CODE } from '@/auth/authService';
import { getProvider } from '@/ai/client';
import type { DB } from '@/data/db';
import { getProfile, saveProfile } from '@/data/repos';
import { DEFAULT_REMINDER_OFFSETS, type UserProfile } from '@/domain/models';
import { deviceTimeZone } from '@/domain/time';
import { canonicalZone } from '@/domain/timeZones';
import type { NotificationPort } from '@/notifications/port';
import { analyzeMessage, confirmDisplayedProposal } from '@/services/assistant';

const SAMPLE_PLANS = [
  'Gym tomorrow at 7 am',
  'Team stand-up on Friday at 10:30 am',
  'Dinner with Priya on Saturday at 8:15 pm at Toit',
  'Cricket with office friends on Sunday at 6:30 am at Gymkhana',
];

function mode(): 'sample' | 'fresh' | null {
  try {
    const q = new URLSearchParams(window.location.search).get('demo');
    return q === 'sample' || q === 'fresh' ? q : null;
  } catch {
    return null;
  }
}

/** Runs once per demo link click; afterwards the URL loses ?demo= so a reload keeps the visitor's changes. */
export async function maybeSeedDemo(db: DB, auth: AuthService, _port: NotificationPort): Promise<void> {
  const m = mode();
  if (!m) return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('demo');
    window.history.replaceState(null, '', url.toString());
  } catch {}

  const existing = await auth.getSession();
  if (existing) {
    // Start over: sign out and wipe this browser's demo data.
    await auth.signOut();
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('lifesync-demo'))
        .forEach((k) => localStorage.removeItem(k));
    } catch {}
    await db.execAsync('DELETE FROM reminder; DELETE FROM event; DELETE FROM event_draft; DELETE FROM user_profile;').catch(() => undefined);
  }
  if (m === 'fresh') return;

  const res = await auth.verifyCode('demo@lifesync.app', MOCK_CODE);
  if (!res.ok) return;
  const userId = res.session.userId;
  if (await getProfile(db, userId)) return;
  const now = Date.now();
  const profile: UserProfile = {
    userId,
    onboardingComplete: true,
    preferredName: 'Arjun',
    timeZone: canonicalZone(deviceTimeZone()),
    reminderOffsets: DEFAULT_REMINDER_OFFSETS,
    interests: ['Work meetings', 'Gym', 'Cricket', 'Friends'],
    workHours: { start: '09:00', end: '18:00' },
    profession: null,
    updatedAt: now,
  };
  await saveProfile(db, profile);
  for (const text of SAMPLE_PLANS) {
    const r = await analyzeMessage({ db, provider: getProvider(), userId, accessToken: res.session.accessToken, profile, text, now });
    if (r.ok && r.outcome.kind === 'proposal') await confirmDisplayedProposal(db, _port, userId, r.outcome.proposal, now);
  }
}
