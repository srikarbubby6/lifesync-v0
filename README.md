# LifeSync AI: Prototype V0

An assistant that turns a plan written in plain language ("Cricket tomorrow at 6 AM") into an editable event proposal. It asks about anything unclear, saves only after the user taps **Confirm**, and then sends a local reminder. Built for Android and iOS with React Native + TypeScript (Expo), following **LifeSync AI: Prototype V0 and Roadmap, Rev 0.3 (24 Nov 2026)**.

## ▶ Try the live demo

**[srikarbubby6.github.io/lifesync-v0](https://srikarbubby6.github.io/lifesync-v0/)**: the real app running in your browser, in a phone frame with guided journeys. Switch between the **iOS (HIG)** and **Android (Material 3)** look.

- No sign-up needed: it opens with sample plans. "Sign up and set up" starts fresh (any email, code `123456`).
- The demo uses the built-in rules parser instead of Claude, so it's free and private. Your data stays in your browser, and reminders are set but can't ring in a browser.
- It's rebuilt and published by GitHub Actions on every push to `main` (`.github/workflows/demo.yml`). To build it locally: `npm run demo:build` (output in `dist-demo/`).

V0 deliberately uses **typed or pasted text only**. It doesn't read chats, listen to notifications or sync to the cloud (PRD p.15).

## The problem

People agree to plans in conversation, never record them, and get the details wrong when the time was vague ("at 6"). Calendars feel like forms, and people don't trust AI tools that act without asking. V0 tests the smallest complete loop: **sign in → onboard → paste a plan → AI understanding → clarification → approval → saved event → reminder.**

## Design

- **Figma:** https://www.figma.com/design/pJQyIzFXYh0qIcKD7bJwqe
- **Brand palette:** **B "Deep indigo"** is the default. It's one constant, `ACTIVE_PALETTE` in `src/ui/theme/palettes.ts`. Palette **A "Calm teal-green"** is kept there as the alternative.
- **Platform rules:**
  - **Android:** Material 3 via `react-native-paper` MD3: filled/tonal buttons, outlined text fields, chips, Material date and time dialogs, Roboto type scale.
  - **iOS:** Human Interface Guidelines: large titles, inset grouped lists, 44 pt rows, compact native pickers, a form sheet for editing, SF Symbols, SF Pro type scale.
  - Structure and flow are shared; only the components differ (`src/ui/components.tsx`).
- Calm and minimal. Light and dark mode follow the system setting.

## Architecture (PRD p.10)

```mermaid
flowchart LR
  subgraph Phone["React Native app (Expo)"]
    UI["Screens<br/>expo-router"] --> Svc["Assistant service<br/>src/services"]
    Svc --> Ctx["F04 context builder"]
    Svc --> Dom["Domain rules<br/>dates, validation,<br/>proposal state"]
    Svc --> DB[("SQLite<br/>user-scoped")]
    Svc --> Rem["Reminder adapter<br/>expo-notifications"]
    Auth["Session<br/>Keychain / Keystore"] --> Svc
  end
  Ctx -->|"JWT + minimal context + text"| Fn["Python AI service<br/>server/ (FastAPI)"]
  Fn -->|"tool-use, schema-bound"| Claude["Claude"]
  Fn -->|"validated JSON only"| Svc
  Auth <-->|"email one-time code"| SB["Supabase Auth"]
  Fn -->|"checks the token"| SB
```

The model **understands**; the app **validates, saves and schedules**. Model output is checked against a strict schema on the server and again on the phone. Relative dates and AM/PM are re-checked with deterministic rules, and the model has no write or scheduling access.

## AI service (Python)

The thin AI service from PRD p.10 is a Python FastAPI app in `server/`: it checks the user's Supabase token, uses the server clock, sends Claude only the minimal context, forces a structured answer, validates it with Pydantic (one retry), rate-limits per user and logs no message text. Setup, run and deploy: [`server/README.md`](server/README.md). The earlier Supabase Edge Function (`supabase/functions/lifesync-ai`) is kept as a fallback; the app uses it only when `EXPO_PUBLIC_AI_BASE_URL` is empty.

## Feature map (PRD F01–F12)

| PRD | Feature | Main files |
|---|---|---|
| F01 | Authentication (Supabase email one-time code; mock in demo mode) | `src/auth/authService.ts`, `src/auth/secureStorage.ts`, `src/app/(auth)/*`, `src/state/AppProvider.tsx` |
| F02 | Personalized onboarding: one question per screen (name, time zone, what you plan for, usual hours), skippable, review before save. No reminder or notification questions | `src/app/onboarding.tsx`, `src/domain/interests.ts`, `src/ui/TimeZonePicker.tsx` |
| F03 | Profile & preferences (editable, reset, delete); every world time zone, searchable by city, country or GMT offset | `src/app/(app)/(tabs)/settings.tsx`, `src/app/(app)/time-zone.tsx`, `src/domain/timeZones.ts`, `src/data/repos.ts` |
| F04 | AI context builder (data minimisation) | `src/ai/contextBuilder.ts` |
| F05 | Natural-language input in the AI chat (empty/length checks, retry) | `src/app/(app)/chat.tsx`, `src/ai/client.ts` |
| F06 | Intent detection | `server/app/` (Python AI service), `src/ai/mockProvider.ts`, `src/ai/schema.ts` |
| F07 | Event extraction (schema-bound, zone-aware) | same as F06, plus `src/domain/parse.ts`, `src/domain/time.ts` |
| F08 | Clarification & validation (one question at a time, tap or type the answer) | `src/domain/proposal.ts`, `src/domain/chatAnswer.ts`, `src/app/(app)/chat.tsx` |
| F09 | Confirmation (Confirm / Edit / Discard, revision-bound, idempotent) | `src/ui/assistant/ProposalCard.tsx`, `src/app/(app)/proposal-edit.tsx`, `src/services/assistant.ts` |
| F10 | Event storage (SQLite, ownership, no duplicates); plan sheet editable in place, any minute | `src/data/db.ts`, `src/data/repos.ts`, `src/app/(app)/event/[id].tsx` |
| F11 | Reminders (deterministic triggers, status, reconcile) | `src/domain/reminders.ts`, `src/notifications/*` |
| F12 | Today and Upcoming tabs (ordered, week strip, empty states); schedule questions answered on the phone | `src/app/(app)/(tabs)/index.tsx`, `src/app/(app)/(tabs)/upcoming.tsx`, `src/domain/scheduleQuery.ts` |

Data model (PRD p.10): `UserProfile`, `EventDraft`, `Event`, `Reminder` in `src/domain/models.ts` and `src/data/db.ts`.

## Run it

```bash
npm install
cp .env.example .env     # mock mode by default
npx expo start           # open in Expo Go on your phone
```

Demo mode accepts any email, and the code is **123456**. To use real sign-in and Claude, follow **[docs/SETUP.md](docs/SETUP.md)**: configure Supabase, deploy the function, set secrets and switch `.env` to live.

| Command | What it does |
|---|---|
| `npm test` | Unit and integration tests (Jest), including every row of the PRD p.11 test table on real SQLite (sql.js) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run eval:ai` | AI evaluation on 66 labelled messages (mock); add `-- --live` to run against the deployed function |

## Verified in this repo (not on devices)

- `npx tsc --noEmit`: no errors.
- `npm test`: **98 tests passed** (7 suites). This includes all 10 rows of the PRD p.11 test table and the safety gates: no unapproved writes, no access across accounts, and no made-up times when the time is unclear.
- `npx expo export` produced Android, iOS and web bundles (Metro build succeeds). The web demo was clicked through in Chrome at phone, small-phone and desktop sizes, in light and dark mode, with both looks.
- `npm run eval:ai` (mock provider): **intent accuracy 61/63 = 96.8%**. Extraction of title, date and time was 100% on 37 single plans. 0 times were made up when the time was unclear. Mixed-language known gaps: 0/3.
  - These numbers are for the rules-based stand-in and a hand-labelled set from the same author, so they show the pipeline works. **The real release gate is `npm run eval:ai -- --live` against Claude.**

## Known limits (V0, by design or not yet verified)

- **Not verified here:** notification delivery on physical Android or iPhone, Focus and battery behaviour, and live Claude accuracy. See the device checklist in `docs/SETUP.md`.
- **English only.** Mixed-language input ("kal 6 baje") is tagged `known_gap` in the eval set.
- "next Friday" means Friday of the following Monday-start week. The proposal always shows the exact date, so the user can correct it.
- No automatic reschedule or cancel. "Cancel cricket" creates nothing and offers a manual review (V1.2).
- Local SQLite isn't encrypted. Use synthetic data only until local data protection is chosen (PRD p.10).
- The AI service's rate limit is best-effort, per server process.
- Android exact alarms aren't requested, so alerts may arrive a few minutes late.

## Roadmap

V1.0 polished MVP → V1.1 message awareness (Android notifications opt-in, iOS share sheet) → V1.2 event intelligence (match changes to existing events) → V1.3 personal awareness. See PRD p.13.
