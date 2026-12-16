/**
 * Test login (local testing without Supabase): on-phone login, but the AI request carries the one
 * token the Python service accepts when LIFESYNC_ALLOW_MOCK_AUTH=true.
 */
jest.mock('@/auth/secureStorage', () => {
  const m = new Map<string, string>();
  return {
    chunkedSecureStorage: {
      getItem: async (k: string) => m.get(k) ?? null,
      setItem: async (k: string, v: string) => void m.set(k, v),
      removeItem: async (k: string) => void m.delete(k),
    },
  };
});
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

const KEYS = ['EXPO_PUBLIC_LIFESYNC_MODE', 'EXPO_PUBLIC_LIFESYNC_TEST_LOGIN', 'EXPO_PUBLIC_AI_BASE_URL', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'];

/** Load authService fresh with exactly these EXPO_PUBLIC_* values set (config reads them at import). */
function load(env: Record<string, string>) {
  jest.resetModules();
  const saved = { ...process.env };
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, env);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/auth/authService') as typeof import('@/auth/authService');
  } finally {
    process.env = saved;
  }
}

test('test login signs in on the phone and sends the token the AI service accepts', async () => {
  const { getAuthService, MOCK_CODE, TEST_LOGIN_TOKEN } = load({
    EXPO_PUBLIC_LIFESYNC_MODE: 'live', EXPO_PUBLIC_LIFESYNC_TEST_LOGIN: 'true', EXPO_PUBLIC_AI_BASE_URL: 'http://192.168.1.5:8000',
  });
  const auth = getAuthService();
  expect(auth.kind).toBe('mock');
  const r = await auth.verifyCode('arjun@example.com', MOCK_CODE);
  expect(r.ok && r.session.accessToken).toBe(TEST_LOGIN_TOKEN);
});

test('test login is off unless all three settings are present', () => {
  const noUrl = load({ EXPO_PUBLIC_LIFESYNC_MODE: 'live', EXPO_PUBLIC_LIFESYNC_TEST_LOGIN: 'true' });
  expect(noUrl.getAuthService().kind).toBe('mock'); // live but unconfigured: sign-in is blocked
  return noUrl.getAuthService().sendCode('a@b.co').then((res) => expect(res).toEqual({ ok: false, error: 'not_configured' }));
});

test('plain demo mode keeps per-user tokens the server rejects', async () => {
  const { getAuthService, MOCK_CODE, TEST_LOGIN_TOKEN } = load({});
  const r = await getAuthService().verifyCode('arjun@example.com', MOCK_CODE);
  expect(r.ok && r.session.accessToken).not.toBe(TEST_LOGIN_TOKEN);
});
