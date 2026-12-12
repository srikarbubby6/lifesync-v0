/**
 * F05 request handling + thin AI service client.
 * The app never talks to Anthropic directly: live mode calls the authenticated
 * Python AI service (server/, EXPO_PUBLIC_AI_BASE_URL) or, if that isn't set, the
 * Supabase Edge Function; mock mode runs the rules-based provider on-device.
 * Every response is validated against the schema before the domain sees it.
 */
import { config } from '@/config';
import { mockAnalyze } from './mockProvider';
import { AIContext, Analysis, MAX_MESSAGE_LENGTH, parseAnalysis } from './schema';

export type AIErrorKind = 'empty' | 'too_long' | 'timeout' | 'network' | 'unauthorized' | 'rate_limited' | 'invalid_response' | 'server';

export type AIResult = { ok: true; analysis: Analysis } | { ok: false; error: AIErrorKind };

export interface AIProvider {
  analyze(text: string, context: AIContext, accessToken: string | null): Promise<AIResult>;
}

export const AI_ERROR_COPY: Record<AIErrorKind, string> = {
  empty: 'Type or paste a plan first.',
  too_long: `Keep it under ${MAX_MESSAGE_LENGTH} characters: paste just the message with the plan.`,
  timeout: 'That took too long. Your message is still here, so you can try again.',
  network: "Couldn't reach LifeSync. Check your connection and try again.",
  unauthorized: 'Your session has expired. Sign in again to continue.',
  rate_limited: 'Too many requests in a short time. Wait a minute and try again.',
  invalid_response: "Something went wrong reading that message. Nothing was saved. Try again.",
  server: 'LifeSync had a problem. Nothing was saved. Try again.',
};

export function validateInput(text: string): AIErrorKind | null {
  const t = text.trim();
  if (!t) return 'empty';
  if (t.length > MAX_MESSAGE_LENGTH) return 'too_long';
  return null;
}

export const mockProvider: AIProvider = {
  async analyze(text, context) {
    await new Promise((r) => setTimeout(r, 450)); // feels like a real request; keeps loading UI honest
    return validated(mockAnalyze(text, context));
  },
};

function validated(raw: unknown): AIResult {
  const parsed = parseAnalysis(raw);
  return parsed.ok ? { ok: true, analysis: parsed.value } : { ok: false, error: 'invalid_response' };
}

export function createLiveProvider(fetchImpl: typeof fetch = fetch, timeoutMs = config.aiTimeoutMs): AIProvider {
  return {
    async analyze(text, context, accessToken) {
      if (!accessToken) return { ok: false, error: 'unauthorized' };
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const url = config.aiBaseUrl
          ? `${config.aiBaseUrl}/v1/analyze`
          : `${config.supabaseUrl}/functions/v1/${config.aiFunctionName}`;
        const res = await fetchImpl(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
            apikey: config.supabaseAnonKey,
          },
          body: JSON.stringify({ text: text.trim(), context }),
          signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) return { ok: false, error: 'unauthorized' };
        if (res.status === 429) return { ok: false, error: 'rate_limited' };
        if (res.status === 504) return { ok: false, error: 'timeout' };
        if (!res.ok) return { ok: false, error: res.status === 502 ? 'invalid_response' : 'server' };
        const body = await res.json().catch(() => null);
        return validated(body?.analysis);
      } catch (e: unknown) {
        if ((e as { name?: string })?.name === 'AbortError') return { ok: false, error: 'timeout' };
        return { ok: false, error: 'network' };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export function getProvider(): AIProvider {
  return config.mode === 'live' ? createLiveProvider() : mockProvider;
}
