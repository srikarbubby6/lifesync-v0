# LifeSync AI service (Python)

This is the "thin AI API / service" layer from PRD p.10, written in Python with FastAPI. The phone app sends one pasted message plus a minimal context. The service checks who is asking, asks Claude to classify the message and extract the plan, validates the answer and returns it. It can't save, change or schedule anything: the app validates the result again, shows a proposal, and saves only when the user taps Confirm.

```
App ──(Supabase access token + text + minimal context)──▶ POST /v1/analyze
        1. Check the token with Supabase Auth            → 401 if invalid
        2. Per-user rate limit (20/min by default)       → 429
        3. Validate the request (strict, ≤1,000 chars)   → 400
        4. Replace the phone clock with the server clock (time zone kept)
        5. Claude, forced through one tool, temperature 0
        6. Validate with Pydantic; retry once            → 502 if still invalid
App ◀──────────────────────────────── {"analysis": {...}}
```

| PRD item | Where |
|---|---|
| F04 context builder (data minimisation, server clock) | `app/services.py` → `server_context`, `app/models.py` → `AIContext` (extra fields refused) |
| F06 intent, F07 extraction (schema-constrained) | `app/prompt.py` (system prompt + tool), `app/models.py` → `AnalysisModel` |
| Authenticated requests, secrets server-side | `app/services.py` → `verify_user`, `app/config.py` |
| Rate limits, sanitized diagnostics | `app/services.py` → `RateLimiter`, `app/main.py` → `_event` (no message text, no user id) |
| R08 prompt injection | message fenced as untrusted data; the model has no tools that act |
| R09 Supabase unreachable in India | test login for local testing only; see `docs/RISKS.md` |

Error responses match the app's client exactly: `400 invalid_request`, `401 unauthorized`, `429 rate_limited`, `500 server_misconfigured`, `502 invalid_model_output`, `504 timeout`.

## Run it on your Mac (for testing on your phones)

Python 3.11 or later.

```bash
cd server
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env        # then fill in ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY
set -a && source .env && set +a
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Check it: open `http://localhost:8000/healthz`. It should show `"keyConfigured": true`.

Then in the app's `.env` (project root) set `EXPO_PUBLIC_LIFESYNC_MODE=live` and `EXPO_PUBLIC_AI_BASE_URL=http://YOUR-MAC-IP:8000` (find the IP with `ipconfig getifaddr en0`). Your phones must be on the same Wi-Fi. Restart Expo with `npx expo start --clear`.

Plain `http://` only works for local testing in Expo Go. A real build needs the service on `https://`.

## Tests

```bash
pytest -q
```

19 tests, offline: Supabase and Claude are faked. They cover sign-in rejection, bad and oversized input, extra profile fields being refused, the server clock replacing the phone clock, unknown time zones, the forced tool call and fenced message, retry then reject on invalid model output, extra model fields, timeouts, a missing key, the rate limit, and that logs never contain the message, extracted content or user id.

## Deploy

The `Dockerfile` runs on any container host (Render, Railway, Fly.io, Google Cloud Run). Set these as the host's secret environment variables, never in the repo: `ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and optionally `CLAUDE_MODEL` (default `claude-haiku-5-5`). Keep `LIFESYNC_ALLOW_MOCK_AUTH` unset in production.

```bash
docker build -t lifesync-ai ./server
docker run --env-file server/.env -p 8000:8000 lifesync-ai
```

## Live accuracy check (PRD release gate: ≥90% intent)

With the service running and the app's `.env` pointing at it, run the evaluation set against real Claude from the project root:

```bash
LIFESYNC_EVAL_ACCESS_TOKEN=... npm run eval:ai -- --live
```

`scripts/eval-token.ts` explains how to get a test user's access token.

## Known limits

- The rate limit lives in memory, so it is per process and resets on restart. Use one instance for V0, or a shared store later.
- Each request makes one call to Supabase Auth to check the token. That adds a little latency but needs no signing secret on the server.
