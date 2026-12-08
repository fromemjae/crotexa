# Cortexa setup

Everything below is free and needs no credit card. The app already runs **without** any of it:
with no Supabase keys it works fully on-device ("On this device" badge).

## 1. Run locally

```bash
npm install
npm run web          # http://localhost:8081
npm run check        # typecheck + lint + tests
```

## 2. Supabase (database + auth)

1. Create a free project at supabase.com (no card). Region: Singapore is closest to Manila.
2. **SQL Editor** → run the nine files in `supabase/migrations/` **in filename order**. Already set up from an earlier phase? Run only the ones you haven't: `20261207000500_fsrs_learning_step.sql` (Phase 3: `flashcards.learning_steps` for the review scheduler) and `20261208000600_hardening.sql` (Phase 4: relay rate limits, the `ocr` job step, the admin usage page) and `20261209000700_launch.sql` (Phase 5: web push, account deletion, answer archiving) and `20261210000800_links_and_sharing.sql` (Phase 6: web and YouTube lessons, shared decks) and `20261210000900_relay_grants.sql` (lets the relays read budgets and log jobs on newer Supabase projects).
   (Or, with the Supabase CLI: `supabase link` then `supabase db push`.)
3. **Authentication → Sign In / Providers → Email**: keep Email enabled, turn on "Confirm email".
4. **Authentication → Emails → Templates → Magic Link** (also used for OTP): make sure the body
   contains `{{ .Token }}` so students get a 6-digit code, not only a link.
5. **Authentication → URL Configuration**: Site URL = your Cloudflare Pages URL; add the GitHub
   Pages URL and `http://localhost:8081` to Redirect URLs.
6. (Recommended) **Authentication → SMTP**: add a free SMTP sender (Resend or Brevo free plan).
   The built-in sender allows only a few emails per hour; password login is the in-app fallback.
7. Copy `.env.example` to `.env` and fill `EXPO_PUBLIC_SUPABASE_URL` and
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` (Project Settings → API). **Never** put the service_role key here.
8. RLS check with two accounts: sign in as A, create a subject; sign in as B on another browser:
   B must not see it. (Automated equivalent: `tests/unit/migrations.test.ts`.)

## 3. Hosting (two free URLs)

- **Cloudflare Pages (primary):** create a Pages project named `cortexa` (Direct Upload). Create an
  API token with *Account → Cloudflare Pages → Edit*. Add GitHub secrets `CLOUDFLARE_API_TOKEN`,
  `CLOUDFLARE_ACCOUNT_ID`.
- **GitHub Pages (backup):** repo Settings → Pages → Source: **GitHub Actions**.
- Add repo **variables**: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`
  (and later `EXPO_PUBLIC_RELAY_PRIMARY_URL`, `EXPO_PUBLIC_RELAY_BACKUP_URL`, `CF_PAGES_PROJECT`).

## 4. Keep-alive, backups, alerts (GitHub Actions)

| Workflow | Needs |
| :--- | :--- |
| `keepalive.yml` (daily) | the two `EXPO_PUBLIC_SUPABASE_*` variables |
| `backup.yml` (weekly, encrypted, 4 copies kept) | secrets `SUPABASE_DB_URL` (Session pooler URI), `BACKUP_PASSPHRASE` (store it somewhere safe too: without it backups can't be opened) |
| `usage-alert.yml` (daily, issue at ≥ 80%; archives quiz answers older than 180 days if the database is that full) | secret `SUPABASE_DB_URL` |

Run each once from the Actions tab ("Run workflow") to confirm.

## 5. AI relay (Phase 2)

The phone never holds provider keys. Two relays run the same handler (`src/llm/relay/handler.ts`);
the app tries the primary, then the backup. Both read and write the same usage tables, so the
free budgets are shared.

**Free API keys (none needs a card):**

| Secret | Where | Notes |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | aistudio.google.com → Get API key | first in the chain; free tier may use content to improve Google products (disclosed in the upload screen) |
| `GROQ_API_KEY` | console.groq.com → API Keys | |
| `OPENROUTER_API_KEY` | openrouter.ai → Keys | `:free` models, 50 requests/day |
| `CF_ACCOUNT_ID`, `CF_AI_TOKEN` | Cloudflare dashboard → Workers AI → Use REST API | token with *Workers AI: Read* + *Edit* |
| (`CEREBRAS_API_KEY`) | not used | Cerebras has no renewing free tier and its trial needs a card; disabled in `src/llm/providers.config.ts` |

Missing keys are fine: that provider is skipped. Models, order and budgets live in
`src/llm/providers.config.ts`; override without a code change with `PROVIDER_ORDER`,
`PROVIDER_<ID>_MODEL` or `PROVIDER_<ID>_ENABLED` secrets.

**Primary: Supabase Edge Function**

```bash
npx supabase login && npx supabase link --project-ref <ref>
npx supabase secrets set GEMINI_API_KEY=... GROQ_API_KEY=... OPENROUTER_API_KEY=... \
  CF_ACCOUNT_ID=... CF_AI_TOKEN=... ALLOWED_ORIGINS=https://cortexa.pages.dev,https://<you>.github.io,http://localhost:8081
npm run relay:deploy:supabase      # deploys with --no-verify-jwt; the handler checks the session itself
```

URL: `https://<ref>.supabase.co/functions/v1/ai-relay` (`SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions automatically).

**Backup: Cloudflare Worker (Workers Free plan)**

```bash
npx wrangler login
# set ALLOWED_ORIGINS in workers/ai-relay/wrangler.toml, then:
for s in SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY GEMINI_API_KEY GROQ_API_KEY OPENROUTER_API_KEY CF_ACCOUNT_ID CF_AI_TOKEN; do
  npx wrangler secret put $s --config workers/ai-relay/wrangler.toml; done
npm run relay:deploy:worker
```

**Point the app at them:** in `.env` (and the GitHub repo variables for deploys) set
`EXPO_PUBLIC_RELAY_PRIMARY_URL` (Supabase function URL) and `EXPO_PUBLIC_RELAY_BACKUP_URL` (the
`*.workers.dev` URL). Check either relay with `curl <url>`: it answers `{"ok":true,"providers":[…]}`.

Limits per student (shared quota): 3 uploads and 30 AI actions per UTC day (`src/config/relay.ts`).
When every provider is out for the day, lessons show "Your reviewer will be ready tomorrow
morning" and generate automatically after 8:00 AM Manila the next time the app is open.

## 6. Fallbacks and hardening (Phase 4)

Everything here is optional except the migration in §2: the app works without any of it.

**Bring your own key (students).** Settings → *Your own free AI key*. A student pastes a free Gemini
key from Google AI Studio; the phone then calls Gemini directly (no Cortexa limits). The key stays in
that phone's IndexedDB, is never synced or logged, and is deleted on sign-out. Nothing to configure.

**No-AI (Basic) mode.** Automatic: when AI is off, unavailable, signed out or failing, Cortexa builds
a basic reviewer, cloze cards and fill-in-the-blank questions on the phone. *Upgrade with AI* replaces
them later (the student's own edits are kept).

**Bot protection on sign-in (Cloudflare Turnstile, free, no card).**
1. Cloudflare dashboard → Turnstile → Add widget → hostnames: your Pages domain, the GitHub Pages
   domain, `localhost`. Mode: Managed.
2. Put the **site key** in `.env` / the deploy workflow as `EXPO_PUBLIC_TURNSTILE_SITE_KEY`.
3. Supabase → Authentication → Attack Protection → enable CAPTCHA → Turnstile → paste the **secret
   key**. (Supabase checks the token; no server code.) Set both at the same time, or sign-in breaks.

**Monitoring (optional, free plans without a card).** Set `EXPO_PUBLIC_SENTRY_DSN` (Sentry → Project
Settings → Client Keys) and/or `EXPO_PUBLIC_POSTHOG_KEY` + `EXPO_PUBLIC_POSTHOG_HOST`. Unset, or when
their free quota runs out, errors and events go to Supabase's `client_errors` / `events` tables.
Reports never include file text, notes, answers, emails or keys; students can turn them off in
Settings → Privacy.

**Admin usage page.** Make your own account an admin (SQL Editor, once):
```sql
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'
where email = 'you@example.com';
```
Sign out and in again; Settings shows **Admin → Free-tier usage**: AI provider usage today against
each budget, generation jobs and the "queued until tomorrow" rate, client errors, and database /
storage / monthly-user usage against `ops/free-tier-caps.json`, with warnings at 80%. Only
`app_metadata` (server-set) grants this; students can't edit it.

**Relay rate limits.** Both relays now allow 12 requests/minute per student and 30 per IP (hashed;
raw IPs are never stored), set in `src/config/relay.ts`. Redeploy both relays after pulling Phase 4:
`npm run relay:deploy:supabase` and `npm run relay:deploy:worker`.

**Content-Security-Policy.** Generated at build time (`scripts/csp.ts`) from your `EXPO_PUBLIC_*`
values: it allows exactly Supabase, both relays, Gemini (for BYOK) and any monitoring / Turnstile
host you configured. If you add a new service, rebuild; don't edit `_headers` by hand.

## 7. Notifications and launch (Phase 5)

**Web push (optional, free, no push service account).** The Cloudflare Worker that hosts the backup
relay also sends notifications, every 5 minutes, from its free cron trigger.

1. `npm run push:keys` prints a key pair. Make it once: new keys unsubscribe every phone.
2. Public key: `EXPO_PUBLIC_VAPID_PUBLIC_KEY` in `.env` **and** the GitHub repository variables.
3. Worker secrets:
   ```bash
   for s in VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY VAPID_SUBJECT; do
     npx wrangler secret put $s --config workers/ai-relay/wrangler.toml; done
   npm run relay:deploy:worker
   ```
   `VAPID_SUBJECT` is `mailto:` plus your address, or your site's https URL. `SUPABASE_URL` and
   `SUPABASE_SERVICE_ROLE_KEY` must be set on the Worker too (§5).
4. Check: `npx wrangler tail --config workers/ai-relay/wrangler.toml` shows a `push_run` line every
   5 minutes. `"skipped"` means a secret is missing.

Each run notifies up to 20 students on up to 2 devices (Workers Free allows 50 outgoing requests per
run), so about 240 students an hour; later ones wait for the next run, up to 3 hours. Change the numbers
in `src/config/push.ts`.

**Privacy contact (do this before sharing the link).** Set `EXPO_PUBLIC_PRIVACY_CONTACT` to an email
address you read, in `.env` and the GitHub variables. It appears in the Privacy Notice and Terms.

**End-to-end tests.** `npx playwright install webkit` once, then `npm run e2e`. They build the app into
`dist-e2e/` against a fake backend on this machine and never touch your real project.

**Launch:** [BETA.md](BETA.md) (checklists, capacity, the message to send) and
[FALLBACK_DRILL.md](FALLBACK_DRILL.md) (before every release).

## 8. Links and shared lessons (Phase 6)

No new accounts or keys. **Order matters:** run migration 0008, then `npm run relay:deploy:worker`, then
deploy the app. A new app on the old database can't sync lessons made from links.

**Web articles.** The Cloudflare Worker (`EXPO_PUBLIC_RELAY_BACKUP_URL` + `/page`) opens the page for
signed-in students and the phone extracts the text. It must be the Worker: the Supabase relay has no such
route on purpose, since the address comes from users and Workers have no private network to reach.
Sites that block readers, need a login or build the page with scripts lead to "paste the text". Limits:
`src/config/webpage.ts`.

**YouTube.** Students paste the transcript. There is no free, permitted way to fetch captions of other
people's videos (the official API serves only the owner).

**Shared lessons.** Lesson → Share → link. Signed-in classmates get their own copy. Links last 120 days,
20 per student. Three different students' reports hide a lesson; **Admin → Reported shared lessons** is
where you keep it up or take it down, so check it during the beta. The limits are in migration 0008 and
mirrored in `src/config/sharing.ts`.

## 9. Test on a real iPhone

1. Open the Cloudflare Pages URL in **Safari** → Share → **Add to Home Screen**.
2. Open from the Home Screen: no browser bars, status bar matches the theme.
3. Sign in with the email code; if it doesn't arrive, use "Use password instead".
4. Turn on Airplane Mode, reopen the app: your subjects load, edits queue ("Offline" badge),
   then sync when you reconnect.
5. Subject → **Add lesson**: try a PDF from Files, a .docx, a .pptx and a camera photo of notes.
   The first photo downloads the text reader once (about 6 MB); later scans work offline.
6. With the relays set up and signed in: keep the app open on the lesson screen until the
   reviewer, cards and questions appear (usually under a minute).
