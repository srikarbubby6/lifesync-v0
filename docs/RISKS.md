# Risk register additions

R01–R08 are in the PRD (Rev 03, risk register). Risks found while building V0 are added here.

| ID | Risk | Impact | Likelihood | Mitigation | Owner / status |
|---|---|---|---|---|---|
| R09 | Supabase blocked or unreliable from Indian networks (ISP DNS blocks since Feb 2026; still unreachable for the team in Dec 2026). | High: email sign-in fails, so no live account, no AI calls through the Edge Function and no sync for users in the target market. | High for V0's India audience. | 1. Python AI service is the default AI path, so it doesn't depend on Supabase Functions. 2. Test login (`EXPO_PUBLIC_LIFESYNC_TEST_LOGIN`, local only) lets the team test real Claude on phones meanwhile. 3. Before release: put auth behind a custom domain or proxy we control, or move to an auth provider reachable in India, and re-run the device gates there. | Srikar. Open: decide the release auth path before V1. |
