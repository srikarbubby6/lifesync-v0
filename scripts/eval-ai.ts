/**
 * Run the AI evaluation.
 *   npm run eval:ai                 -> mock provider (rules-based, offline)
 *   npm run eval:ai -- --live       -> deployed Edge Function; needs EXPO_PUBLIC_SUPABASE_URL,
 *                                      EXPO_PUBLIC_SUPABASE_ANON_KEY and LIFESYNC_EVAL_ACCESS_TOKEN
 *                                      (a signed-in test user's access token) in the environment.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AIProvider, createLiveProvider } from '../src/ai/client';
import { mockAnalyze } from '../src/ai/mockProvider';
import { formatReport, runEval, EvalSet } from '../src/eval/evalCore';

async function main() {
  const live = process.argv.includes('--live');
  const set = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'eval', 'messages.json'), 'utf8')) as EvalSet;
  const provider: AIProvider = live ? createLiveProvider(fetch, 30_000) : { analyze: async (t, c) => ({ ok: true, analysis: mockAnalyze(t, c) }) };
  const token = live ? process.env.LIFESYNC_EVAL_ACCESS_TOKEN ?? null : null;
  if (live && !token) throw new Error('Set LIFESYNC_EVAL_ACCESS_TOKEN for --live');
  const report = await runEval(set, provider, token);
  console.log(formatReport(report, live ? 'live (Claude via Edge Function)' : 'mock provider'));
  process.exitCode = report.intentAccuracy >= 0.9 && report.fabricatedTimes === 0 ? 0 : 1;
}
main();
