/**
 * App session state: identity (F01), approved profile (F03), notification permission (F11).
 * Order on launch: restore + validate session -> load that user's profile -> reconcile that
 * user's reminders. Nothing user-specific loads without a valid session.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { AuthService, getAuthService, Session } from '@/auth/authService';
import { DB } from '@/data/db';
import { getEvent, getProfile, purgeExpiredDrafts, saveProfile, wipeUserData } from '@/data/repos';
import type { UserProfile } from '@/domain/models';
import { expoNotificationPort } from '@/notifications/expoPort';
import type { NotificationPort, PermissionState } from '@/notifications/port';
import { cancelNative, reconcileOnLaunch, retryUserReminders, suspendUserReminders } from '@/notifications/reminderService';

export function adaptDb(db: SQLiteDatabase): DB {
  return {
    execAsync: (sql) => db.execAsync(sql),
    runAsync: (sql, params) => db.runAsync(sql, params),
    getAllAsync: <T,>(sql: string, params: (string | number | null)[]) => db.getAllAsync<T>(sql, params),
    getFirstAsync: <T,>(sql: string, params: (string | number | null)[]) => db.getFirstAsync<T>(sql, params),
    withTransactionAsync: (fn) => db.withTransactionAsync(fn),
  };
}

interface AppCtx {
  ready: boolean;
  db: DB;
  port: NotificationPort;
  auth: AuthService;
  session: Session | null;
  profile: UserProfile | null;
  permission: PermissionState;
  completeSignIn(s: Session): Promise<void>;
  updateProfile(p: UserProfile): Promise<void>;
  requestNotificationPermission(): Promise<PermissionState>;
  refreshPermission(): Promise<PermissionState>;
  retryReminders(): Promise<void>;
  signOut(reason?: 'expired'): Promise<void>;
  deleteLocalData(): Promise<void>;
  signOutReason: 'expired' | null;
}

const Ctx = createContext<AppCtx | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const sqlite = useSQLiteContext();
  const db = useMemo(() => adaptDb(sqlite), [sqlite]);
  const auth = useMemo(() => getAuthService(), []);
  const port = expoNotificationPort;
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [permission, setPermission] = useState<PermissionState>('undetermined');
  const [signOutReason, setSignOutReason] = useState<'expired' | null>(null);
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;

  const loadUser = useCallback(
    async (s: Session | null) => {
      setSession(s);
      if (!s) {
        setProfile(null);
        return;
      }
      setProfile(await getProfile(db, s.userId));
      setPermission(await port.getPermission());
      await reconcileOnLaunch(db, port, s.userId, Date.now(), (id) => getEvent(db, s.userId, id)).catch(() => undefined);
    },
    [db, port],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      await purgeExpiredDrafts(db, Date.now()).catch(() => undefined);
      const s = await auth.getSession().catch(() => null);
      if (alive) {
        await loadUser(s);
        setReady(true);
      }
    })();
    const off = auth.onChange((s) => {
      if (!s && sessionRef.current) loadUser(null);
      if (s && s.accessToken && sessionRef.current?.userId === s.userId) setSession(s); // token refresh
    });
    return () => {
      alive = false;
      off();
    };
  }, [auth, db, loadUser]);

  // Resume: permission may have changed in system Settings; retry pending alerts.
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (state) => {
      const s = sessionRef.current;
      if (state !== 'active' || !s) return;
      setPermission(await port.getPermission());
      await retryUserReminders(db, port, s.userId, Date.now(), (id) => getEvent(db, s.userId, id)).catch(() => undefined);
    });
    return () => sub.remove();
  }, [db, port]);

  // Tapping a reminder opens its event, only for the signed-in owner.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const data = resp.notification.request.content.data as { eventId?: string; userId?: string } | undefined;
      if (data?.eventId && data.userId === sessionRef.current?.userId) router.push(`/event/${data.eventId}`);
    });
    return () => sub.remove();
  }, [router]);

  const value: AppCtx = {
    ready,
    db,
    port,
    auth,
    session,
    profile,
    permission,
    signOutReason,
    async completeSignIn(s) {
      setSignOutReason(null);
      await loadUser(s);
    },
    async updateProfile(p) {
      await saveProfile(db, p);
      setProfile(p);
    },
    async requestNotificationPermission() {
      const p = await port.requestPermission();
      setPermission(p);
      if (p === 'granted' && session) await retryUserReminders(db, port, session.userId, Date.now(), (id) => getEvent(db, session.userId, id));
      return p;
    },
    async refreshPermission() {
      const p = await port.getPermission();
      setPermission(p);
      return p;
    },
    async retryReminders() {
      if (!session) return;
      setPermission(await port.getPermission());
      await retryUserReminders(db, port, session.userId, Date.now(), (id) => getEvent(db, session.userId, id));
    },
    async signOut(reason) {
      if (session) await suspendUserReminders(db, port, session.userId).catch(() => undefined);
      await auth.signOut();
      setSignOutReason(reason ?? null);
      await loadUser(null);
    },
    async deleteLocalData() {
      if (!session) return;
      const reminders = await wipeUserData(db, session.userId);
      await cancelNative(port, reminders);
      await auth.signOut();
      await loadUser(null);
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}
