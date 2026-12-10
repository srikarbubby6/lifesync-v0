/** Runtime configuration. Only public values live here; the Anthropic key is server-side only. */
export type AppMode = 'mock' | 'live';

export const config = {
  mode: (process.env.EXPO_PUBLIC_LIFESYNC_MODE === 'live' ? 'live' : 'mock') as AppMode,
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  aiFunctionName: 'lifesync-ai',
  aiTimeoutMs: 15_000,
};

export function isLiveConfigured(): boolean {
  return config.mode === 'live' && /^https:\/\//.test(config.supabaseUrl) && config.supabaseAnonKey.length > 20;
}
