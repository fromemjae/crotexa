# Cortexa setup (Phase 1)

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
2. **SQL Editor** → run the three files in `supabase/migrations/` **in filename order**.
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
| `usage-alert.yml` (daily, issue at ≥ 80%) | secret `SUPABASE_DB_URL` |

Run each once from the Actions tab ("Run workflow") to confirm.

## 5. Test on a real iPhone

1. Open the Cloudflare Pages URL in **Safari** → Share → **Add to Home Screen**.
2. Open from the Home Screen: no browser bars, status bar matches the theme.
3. Sign in with the email code; if it doesn't arrive, use "Use password instead".
4. Turn on Airplane Mode, reopen the app: your subjects load, edits queue ("Offline" badge),
   then sync when you reconnect.
