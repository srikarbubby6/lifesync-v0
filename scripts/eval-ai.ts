/**
 * Run the AI evaluation.
 *   npm run eval:ai                 -> mock provider (rules-based, offline)
 *   npm run eval:ai -- --live       -> Python AI service if EXPO_PUBLIC_AI_BASE_URL is set, else the Edge Function; needs EXPO_PUBLIC_SUPABASE_URL,
 *                                      EXPO_PUBLIC_SUPABASE_ANON_KEY and LIFESYNC_EVAL_ACCESS_TOKEN
 *                                      (a signed-in test user's access token) in the environment.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AIProvider, createLiveProvider } from '../src/ai/client';
import { mockAnalyze } from '../src/ai/mockProvider';
import { config } from '../src/config';
import { formatReport, runEval, EvalSet } from '../src/eval/evalCore';

async function main() {
  const live = process.argv.includes('--live');
  const set = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'eval', 'messages.json'), 'utf8')) as EvalSet;
  const base: AIProvider = live ? createLiveProvider(fetch, 30_000) : { analyze: async (t, c) => ({ ok: true, analysis: mockAnalyze(t, c) }) };
  // The AI service rate-limits each user; wait and retry instead of counting a 429 as a wrong answer.
  const provider: AIProvider = {
    async analyze(t, c, tok) {
      for (let attempt = 0; ; attempt++) {
        const res = await base.analyze(t, c, tok);
        if (res.ok || res.error !== 'rate_limited' || attempt >= 6) return res;
        await new Promise((r) => setTimeout(r, 15_000));
      }
    },
  };
  const token = live ? process.env.LIFESYNC_EVAL_ACCESS_TOKEN ?? null : null;
  if (live && !token) throw new Error('Set LIFESYNC_EVAL_ACCESS_TOKEN for --live');
  const report = await runEval(set, provider, token);
  console.log(formatReport(report, live ? (config.aiBaseUrl ? `live (Claude via Python AI service at ${config.aiBaseUrl})` : 'live (Claude via Edge Function)') : 'mock provider'));
  process.exitCode = report.intentAccuracy >= 0.9 && report.fabricatedTimes === 0 ? 0 : 1;
}
main();
