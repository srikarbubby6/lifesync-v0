/**
 * F01 Authentication: managed identity (Supabase email one-time code) with a mock
 * implementation for offline use. The app validates the session before loading any
 * profile or event, and blocks protected requests when the session is missing or invalid.
 */
import 'react-native-url-polyfill/auto';
import { AppState } from 'react-native';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { config, isLiveConfigured, isTestLoginMode } from '@/config';
import { chunkedSecureStorage } from './secureStorage';

export interface Session {
  userId: string;
  email: string;
  accessToken: string | null;
}

export type AuthError = 'invalid_email' | 'invalid_code' | 'rate_limited' | 'network' | 'not_configured' | 'unknown';

export const AUTH_ERROR_COPY: Record<AuthError, string> = {
  invalid_email: 'Enter a valid email address.',
  invalid_code: "That code didn't work. Check it, or send a new one.",
  rate_limited: 'Too many attempts. Wait a minute, then try again.',
  network: "Couldn't connect. Check your internet and try again.",
  not_configured: 'Live mode is on but Supabase is not configured. See docs/SETUP.md.',
  unknown: 'Something went wrong. Try again.',
};

export interface AuthService {
  kind: 'mock' | 'supabase';
  getSession(): Promise<Session | null>;
  sendCode(email: string): Promise<{ ok: true } | { ok: false; error: AuthError }>;
  verifyCode(email: string, code: string): Promise<{ ok: true; session: Session } | { ok: false; error: AuthError }>;
  signOut(): Promise<void>;
  onChange(cb: (s: Session | null) => void): () => void;
}

export const isValidEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());
export const isValidCode = (c: string) => /^\d{6,10}$/.test(c.trim());

/* ---------------- Mock ---------------- */
export const MOCK_CODE = '123456';
const MOCK_KEY = 'lifesync.mock.session';

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}

/** The only token the Python AI service accepts for test login (LIFESYNC_ALLOW_MOCK_AUTH=true). */
export const TEST_LOGIN_TOKEN = 'mock-token';

export function createMockAuth(storage = chunkedSecureStorage, fixedToken: string | null = null): AuthService {
  const listeners = new Set<(s: Session | null) => void>();
  const emit = (s: Session | null) => listeners.forEach((l) => l(s));
  return {
    kind: 'mock',
    async getSession() {
      const raw = await storage.getItem(MOCK_KEY);
      return raw ? (JSON.parse(raw) as Session) : null;
    },
    async sendCode(email) {
      if (!isValidEmail(email)) return { ok: false, error: 'invalid_email' };
      return { ok: true };
    },
    async verifyCode(email, code) {
      if (!isValidEmail(email)) return { ok: false, error: 'invalid_email' };
      if (code.trim() !== MOCK_CODE) return { ok: false, error: 'invalid_code' };
      const e = email.trim().toLowerCase();
      const session: Session = { userId: `mock_${hash(e)}`, email: e, accessToken: fixedToken ?? `mock-token-${hash(e)}` };
      await storage.setItem(MOCK_KEY, JSON.stringify(session));
      emit(session);
      return { ok: true, session };
    },
    async signOut() {
      await storage.removeItem(MOCK_KEY);
      emit(null);
    },
    onChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}

/* ---------------- Supabase ---------------- */
let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { storage: chunkedSecureStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    });
    AppState.addEventListener('change', (state) => {
      if (state === 'active') client?.auth.startAutoRefresh();
      else client?.auth.stopAutoRefresh();
    });
  }
  return client;
}

function mapError(e: { status?: number; message?: string } | null): AuthError {
  if (!e) return 'unknown';
  if (e.status === 429) return 'rate_limited';
  if (/token|otp|expired|invalid/i.test(e.message ?? '')) return 'invalid_code';
  if (/network|fetch/i.test(e.message ?? '')) return 'network';
  return 'unknown';
}

export function createSupabaseAuth(): AuthService {
  return {
    kind: 'supabase',
    async getSession() {
      const { data, error } = await supabase().auth.getSession();
      if (error || !data.session) return null;
      // Validate with the server before trusting a cached session.
      const { data: u, error: uErr } = await supabase().auth.getUser(data.session.access_token);
      if (uErr || !u.user) {
        await supabase().auth.signOut().catch(() => undefined);
        return null;
      }
      return { userId: u.user.id, email: u.user.email ?? '', accessToken: data.session.access_token };
    },
    async sendCode(email) {
      if (!isValidEmail(email)) return { ok: false, error: 'invalid_email' };
      const { error } = await supabase().auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } });
      return error ? { ok: false, error: mapError(error) } : { ok: true };
    },
    async verifyCode(email, code) {
      if (!isValidCode(code)) return { ok: false, error: 'invalid_code' };
      const { data, error } = await supabase().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
      if (error || !data.session || !data.user) return { ok: false, error: mapError(error) };
      return { ok: true, session: { userId: data.user.id, email: data.user.email ?? email, accessToken: data.session.access_token } };
    },
    async signOut() {
      await supabase().auth.signOut().catch(() => undefined);
    },
    onChange(cb) {
      const { data } = supabase().auth.onAuthStateChange((_evt, s) => {
        cb(s ? { userId: s.user.id, email: s.user.email ?? '', accessToken: s.access_token } : null);
      });
      return () => data.subscription.unsubscribe();
    },
  };
}

export function getAuthService(): AuthService {
  // Local testing without Supabase: on-phone login, real Claude through the Python service.
  if (isTestLoginMode()) return createMockAuth(chunkedSecureStorage, TEST_LOGIN_TOKEN);
  if (config.mode === 'live') {
    if (!isLiveConfigured()) {
      const mock = createMockAuth();
      return {
        ...mock,
        async sendCode() {
          return { ok: false, error: 'not_configured' };
        },
      };
    }
    return createSupabaseAuth();
  }
  return createMockAuth();
}
