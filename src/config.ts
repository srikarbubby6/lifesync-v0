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
};

export function isLiveConfigured(): boolean {
  return config.mode === 'live' && /^https:\/\//.test(config.supabaseUrl) && config.supabaseAnonKey.length > 20;
}
