/**
 * Get an access token for a test user, for `npm run eval:ai -- --live`.
 * Usage: EXPO_PUBLIC_SUPABASE_URL=... EXPO_PUBLIC_SUPABASE_ANON_KEY=... npx tsx scripts/eval-token.ts test@example.com
 * Sends a one-time code to the email, asks you to type it, then prints the access token.
 */
import { createInterface } from 'node:readline/promises';
import { createClient } from '@supabase/supabase-js';

async function main() {
  const email = process.argv[2];
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!email || !url || !key) throw new Error('Usage: set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY, then pass an email.');
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const sent = await supabase.auth.signInWithOtp({ email });
  if (sent.error) throw sent.error;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const code = (await rl.question('Code from the email: ')).trim();
  rl.close();
  const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
  if (error || !data.session) throw error ?? new Error('No session');
  console.log(`\nexport LIFESYNC_EVAL_ACCESS_TOKEN=${data.session.access_token}`);
}
main().catch((e) => {
  console.error(e.message ?? e);
  process.exitCode = 1;
});
