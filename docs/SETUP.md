# LifeSync V0 setup

Two ways to run it:

| Mode | What you need | What runs |
|---|---|---|
| `mock` (default) | Nothing | Demo sign-in (any email, code `123456`) and a rules-based AI on the phone |
| `live` | A Supabase project and an Anthropic API key | Supabase email one-time code, and Claude via the Python AI service (`server/`) |

Never put secrets in the app or in `.env`: only public values go there. The Anthropic key lives only on the AI server (`server/.env` or your host's secret settings).

## 1. Run in mock mode (2 minutes)

```bash
npm install
cp .env.example .env          # leaves EXPO_PUBLIC_LIFESYNC_MODE=mock
npx expo start
```

Scan the QR code with **Expo Go** on your Android phone, or with the Camera app on your iPhone. Your phone and MacBook must be on the same Wi-Fi network. Use `npx expo start --tunnel` if they aren't. This project uses Expo SDK 58, so install the matching Expo Go from the App Store or Play Store.

## 2. Supabase: email one-time code

1. Go to Supabase dashboard → **Authentication → Sign In / Providers** and enable **Email**.
2. Go to **Authentication → Email Templates → Magic Link**. Make the email show the code by including `{{ .Token }}`. For example:
   ```html
   <h2>Your LifeSync code</h2>
   <p>Enter this code in the app: <strong>{{ .Token }}</strong></p>
   <p>It expires in a few minutes. If you didn't ask for it, ignore this email.</p>
   ```
3. Optional: under **Authentication → Settings**, check the OTP expiry and length. The app accepts 6–10 digit codes.
4. The built-in email sender has a low hourly limit. For repeated testing, add your own SMTP under **Project Settings → Authentication → SMTP**.
5. Copy **Project URL** and the **anon public** key from **Project Settings → API**.

## 3. Run the AI service (Python, recommended)

Follow [`server/README.md`](../server/README.md): run it on your Mac for testing, or deploy it with the Dockerfile. Then set `EXPO_PUBLIC_AI_BASE_URL` in `.env` (step 4).

## 3b. Alternative: deploy the Supabase Edge Function

You need the Supabase CLI (`brew install supabase/tap/supabase`).

```bash
supabase login
supabase link --project-ref YOUR-PROJECT-REF
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...        # typed in your terminal, never committed
supabase secrets set CLAUDE_MODEL=claude-haiku-5-5        # optional; this is the default
supabase functions deploy lifesync-ai
```

`supabase/config.toml` keeps `verify_jwt = true`, so the gateway rejects any request without a signed-in user's token.

## 4. Switch the app to live

Edit `.env`:

```
EXPO_PUBLIC_LIFESYNC_MODE=live
EXPO_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJ...
EXPO_PUBLIC_AI_BASE_URL=http://192.168.1.20:8000   # your Mac's IP, or your deployed https URL
```

Restart with `npx expo start --clear`.

## 4b. Test login: real Claude on your phones without Supabase

Use this while Supabase can't be reached (see risk R09 in `docs/RISKS.md`). Sign-in stays on the phone (any email,
code `123456`), and plans are read by real Claude through the Python service on your Mac. **Local testing only.**

**Shortcut:** `npm run phone` does steps 1–4 for you (finds your Mac's Wi-Fi address, starts the AI service for
your Wi-Fi, writes `.env.local`, starts Expo). Press Control+C once to stop both.

1. Start the AI service so phones on your Wi-Fi can reach it (in `server/`, with `.env` holding
   `LIFESYNC_ALLOW_MOCK_AUTH=true`):
   ```bash
   source .venv/bin/activate && set -a && source .env && set +a && uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
2. Find your Mac's Wi-Fi address: `ipconfig getifaddr en0` (for example `192.168.1.20`).
3. In the app's `.env` (project root):
   ```
   EXPO_PUBLIC_LIFESYNC_MODE=live
   EXPO_PUBLIC_LIFESYNC_TEST_LOGIN=true
   EXPO_PUBLIC_AI_BASE_URL=http://192.168.1.20:8000
   ```
4. `npx expo start --clear`, then scan the QR code with Expo Go (Android) or the Camera app (iPhone).
   Phone and Mac must be on the same Wi-Fi.

Settings shows "Test login" so you always know which mode you're in. Never set `EXPO_PUBLIC_LIFESYNC_TEST_LOGIN`
or `LIFESYNC_ALLOW_MOCK_AUTH` in a build or server for real users.

## 5. Physical-device checks (PRD release gates, p.11)

Run these on a real Android phone **and** a real iPhone. Record the results: they can't be verified from code alone.

| Check | How |
|---|---|
| Reminder delivery | Paste "Test today at <now + 20 min>". Edit the reminders to "15 min before". Confirm, allow notifications, then lock the phone and wait. |
| Permission denied | Deny notifications at the prompt and confirm a plan. The plan stays saved, Home shows "Reminders are off", and the event shows "Alerts off". Turn notifications on in Settings, return to the app and tap Retry. |
| App restart | Confirm a plan, force-quit, reopen. The plan and reminder status are unchanged. |
| Edit / delete | Change a plan's time. The old alert must not fire. Delete a plan and check that no alert fires. |
| Account switch | Sign out of account A, sign in as B. B sees none of A's plans, and A's alerts don't fire. |
| Focus / Doze | Note what happens with Do Not Disturb or Focus on (iOS) and battery saver on (Android). The PRD does not promise exact delivery here. |

Android 12+ may deliver alerts a few minutes late without the exact-alarm permission. V0 doesn't request it.

## 6. Live AI evaluation (90% intent gate)

```bash
export EXPO_PUBLIC_SUPABASE_URL=... EXPO_PUBLIC_SUPABASE_ANON_KEY=...
npx tsx scripts/eval-token.ts test-user@example.com      # prints LIFESYNC_EVAL_ACCESS_TOKEN=...
export LIFESYNC_EVAL_ACCESS_TOKEN=...
npm run eval:ai -- --live
```

Without Supabase (test login), run the AI service with `LIFESYNC_ALLOW_MOCK_AUTH=true`, then:

```bash
EXPO_PUBLIC_LIFESYNC_MODE=live EXPO_PUBLIC_AI_BASE_URL=http://localhost:8000 LIFESYNC_EVAL_ACCESS_TOKEN=mock-token npm run eval:ai -- --live
```

With test login only, the service uses the eval's own date (24 Nov 2026, the date the messages were labelled
against) instead of today, so "5 Dec" is still in the future. Real users always get the server clock.

The same 66 labelled messages run through the deployed function and the app's own validation. The command exits non-zero if intent accuracy is below 90% or any ambiguous time is filled in by guesswork.

## 7. Development builds (if Expo Go is not enough)

```bash
npx expo run:ios       # needs Xcode on the MacBook
npx expo run:android   # needs Android Studio, or use:
npx eas-cli@latest build --profile development --platform all
```
