# Cortexa

> Smart subject folders, instant reviewers, real mastery.

A zero-cost, local-first, installable PWA (iPhone Safari first) that turns lecture files into
reviewers, flashcards and quizzes. The plan of record is [`cortexa_project_plan_v3.md`](cortexa_project_plan_v3.md).

**Status:** Phase 4 (no-AI Basic mode, bring-your-own Gemini key, Gemini vision OCR with Tesseract fallback, relay rate limits, Turnstile, generated CSP, Sentry/PostHog with Supabase fallback, admin usage page) on top of Phases 1–3. See [`docs/SETUP.md`](docs/SETUP.md).

## Stack

Expo SDK 58 (React Native Web) · Expo Router · TypeScript · NativeWind 4 · Dexie (IndexedDB) ·
Supabase (Postgres, Auth, Edge Functions) · Cloudflare Workers · Zod · pdf.js · mammoth · JSZip ·
Tesseract.js · marked + DOMPurify · ts-fsrs · react-native-svg · Vitest + PGlite + jsdom. All code is TypeScript, including configs,
build scripts and the service worker; the only exceptions are the generated `dist/` output and
`public/index.html`.

## Commands

| Command | What it does |
| :--- | :--- |
| `npm run web` | Dev server (web) |
| `npm run typecheck` | `tsc` for the app, the service worker and the AI relay |
| `npm run lint` | ESLint (Expo config) |
| `npm test` | Vitest: tokens, outbox, sync, SQL + RLS on PGlite, parsers/chunker, router, pipeline, relay, Markdown sanitiser, study engine (FSRS, queue, grading, mastery, exam mix), no-AI mode, BYOK, telemetry, CSP, RLS sweep |
| `npm run check` | All three of the above |
| `npm run build:web` | Static SPA export to `dist/` + service worker/precache (`scripts/postexport.ts`) |
| `npm run icons` | Regenerates every icon (`scripts/make-icons.ts`) |
| `npm run vendor` | Copies pdf.js / mammoth / Tesseract into `public/vendor/` (runs on install and build) |
| `npm run relay:deploy:supabase` | Syncs `src/llm` into `supabase/functions/_shared` and deploys the primary relay |
| `npm run relay:deploy:worker` | Deploys the backup relay to Cloudflare Workers |

Node ≥ 22.18 is required (the `.ts` build scripts run with Node's built-in type stripping).

## Layout

```
src/
  app/            routes only (Expo Router): (tabs)/{index,subjects,progress,settings},
                  subject/[id]/{index,upload}, lesson/[id]/{index,reviewer,cards,questions,source},
                  review, quiz, attempt/[id], sign-in
  config/         env, app constants, limits, sync tuning, subject colours, ingest caps,
                  AI client settings, relay quotas, FSRS/queue/quiz/mastery settings (study.ts):
                  no magic numbers elsewhere
  data/
    types.ts      row types mirroring supabase/migrations
    local/        Dexie schema (db.ts) + transactional writes that also queue the outbox (mutations.ts)
    repos/        subjects, lessons, account (claim local data / wipe on sign-out), study (reviews, quiz attempts)
    sync/         outbox push + cursor pull engine, controller, status store, table registry
    remote/       Supabase client + SyncRemote implementation
    seed/         preloaded sample subject
  features/       auth/, subjects/, lessons/, shell/, ingest/ (upload pipeline),
                  generation/ (relay client with failover, job runner), study/ (edit/flag/regenerate, deck),
                  review/ (session), quiz/ (builder, setup sheet), progress/ (stats loaders, charts),
                  byok/ (own Gemini key), admin/ (usage page)
  ingest/         on-device parsers: pdf.js (+ OCR for scans), mammoth, JSZip PPTX, Tesseract;
                  text cleaning, heading chunker, SHA-256
  llm/            platform-neutral AI code shared by app + relays: provider config, adapters,
                  router (budgets, cooldowns, JSON repair), Zod schemas, citation check, prompts,
                  2-call pipeline; relay/ = the one HTTP handler both relays run
  noai/           Basic mode on the phone: heading reviewer, cloze cards, fill-in-the-blank questions
  study/          pure study engine: ts-fsrs wrapper, daily queue, answer grading, mastery maths,
                  quiz/exam builders, quote locator for View in source
  lib/            id, time, tiny store, telemetry (scrubbed; Sentry/PostHog → Supabase fallback),
                  platform (network, storage.persist, service worker)
  theme/          tokens.ts (source of truth), global.css (CSS variables), fonts, ThemeProvider
  ui/             design-system primitives: Text, Button, Card, TextField, Sheet, StatusBadge…
  sw/             service worker (TypeScript, compiled at export)
supabase/migrations/   schema (18 tables + sync_tombstones), sync triggers, RLS, AI relay functions + originals bucket, FSRS learning step, relay rate limits + admin overview
supabase/functions/ai-relay/   primary relay host (Deno.serve → src/llm/relay/handler.ts)
workers/ai-relay/      backup relay host (Cloudflare Worker, same handler)
.github/workflows/     ci, deploy (CF Pages + GitHub Pages), keep-alive, backup, usage alert
ops/free-tier-caps.json  caps for the 80% alert (edit here, not in the workflow)
tests/unit/            Vitest suites
```
