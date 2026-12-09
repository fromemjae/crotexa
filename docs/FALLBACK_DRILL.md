# Fallback drill

Run before every release (plan §14, §17). Automated rows: `npm run check` and `npm run e2e`. The
manual rows need your real deployment; do them on a test account.

## Automated

| If this fails (plan §4) | Checked by |
| :--- | :--- |
| One AI provider: rate-limited, down, unreachable, broken JSON, model removed | `tests/unit/fallbackDrill.test.ts`: each provider off in turn, five ways |
| All but one provider | same file (Cloudflare is for single-item fixes only, by config) |
| All AI out of quota → basic lesson now, AI tomorrow | same file; `tests/e2e/study.spec.ts` |
| No AI at all → Basic mode | `noai.test.ts`; `study.spec.ts` |
| AI returns broken JSON / made-up quotes | `llm.test.ts` (repair, citation check) |
| Own key refused or out of quota | `hardening.test.ts` |
| Primary relay down → backup relay | `study.spec.ts` |
| Usage tables unreachable | `fallbackDrill.test.ts`, `relay.test.ts` |
| Supabase unreachable → study offline, sync later | `syncEngine.test.ts`; `study.spec.ts` |
| PPTX can't be read → "export as PDF" | `ingest.test.ts` |
| Web page blocked, missing, a PDF, or the fetcher is down → paste the text | `links.test.ts`; `tests/e2e/links.spec.ts` |
| Expired push subscription; push not configured | `push.test.ts` |
| Sentry / PostHog over quota → Supabase tables | `hardening.test.ts` |
| Database near its cap → old answers archived, phones keep theirs | `migrations.test.ts` |
| Data lost → restore from a backup file | `backup.test.ts`; `tests/e2e/account.spec.ts` |

## Manual

| Switch off | How | Expect |
| :--- | :--- | :--- |
| One AI provider | `npx supabase secrets set PROVIDER_GEMINI_ENABLED=false`, make a reviewer, unset it | Works; Admin page shows another provider |
| Primary relay | Set `ALLOWED_ORIGINS` to a wrong value on the Supabase function only | The reviewer still arrives, through the Worker |
| Supabase | Pause the project in its dashboard, use the app, then restore it | "Offline mode" banner, studying works, changes sync after |
| Primary hosting | Open the GitHub Pages URL | Same app; sign in to get your library |
| Sign-in email | Wait for a code, tap "Didn't get a code? Use password instead" | Password login works |
| Notifications | Block them in iOS Settings, finish a reviewer, reopen the app | "Reviewer ready" banner on the Dashboard |
| Gemini photo reading | Turn off "Read photos and scans with AI", add a photo of notes | Read on the phone, slower |
| Photo quality | Add a dark, blurry photo | "We couldn't read this" |
| Backups | Download the latest artifact, decrypt it, restore into a local Postgres | It opens, and has rows |
