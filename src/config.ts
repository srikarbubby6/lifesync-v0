/** Runtime configuration. Only public values live here; the Anthropic key is server-side only. */
export type AppMode = 'mock' | 'live';

export const config = {
  mode: (process.env.EXPO_PUBLIC_LIFESYNC_MODE === 'live' ? 'live' : 'mock') as AppMode,
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  aiFunctionName: 'lifesync-ai',
  /** Python AI service (server/). When set, the app calls `${aiBaseUrl}/v1/analyze` instead of the Edge Function. */
  aiBaseUrl: (process.env.EXPO_PUBLIC_AI_BASE_URL ?? '').replace(/\/+$/, ''),
  aiTimeoutMs: 15_000,
  /**
   * Local testing only: live AI (real Claude through the Python service) with the on-phone test login,
   * for when Supabase can't be reached. The server must run with LIFESYNC_ALLOW_MOCK_AUTH=true.
   * Never set this in a build for real users.
   */
  testLogin: process.env.EXPO_PUBLIC_LIFESYNC_TEST_LOGIN === 'true',
};

/** Live AI + test login: real Claude via the Python service, no Supabase. */
export function isTestLoginMode(): boolean {
  return config.mode === 'live' && config.testLogin && config.aiBaseUrl.length > 0;
}

export function isLiveConfigured(): boolean {
  return config.mode === 'live' && /^https:\/\//.test(config.supabaseUrl) && config.supabaseAnonKey.length > 20;
}
