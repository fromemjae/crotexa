# Cortexa

> Smart subject folders, instant reviewers, real mastery.

A zero-cost, local-first, installable PWA (iPhone Safari first) that turns lecture files into
reviewers, flashcards and quizzes. The plan of record is [`cortexa_project_plan_v3.md`](cortexa_project_plan_v3.md).

**Status:** Phase 1 (foundation, auth, local-first DB, app shell). See [`docs/SETUP.md`](docs/SETUP.md).

## Stack

Expo SDK 58 (React Native Web) · Expo Router · TypeScript · NativeWind 4 · Dexie (IndexedDB) ·
Supabase (Postgres, Auth) · Zod · Vitest + PGlite. All code is TypeScript, including configs,
build scripts and the service worker; the only exceptions are the generated `dist/` output and
`public/index.html`.

## Commands

| Command | What it does |
| :--- | :--- |
| `npm run web` | Dev server (web) |
| `npm run typecheck` | `tsc` for the app and the service worker |
| `npm run lint` | ESLint (Expo config) |
| `npm test` | Vitest: tokens, outbox, sync engine, SQL migrations + RLS on PGlite |
| `npm run check` | All three of the above |
| `npm run build:web` | Static SPA export to `dist/` + service worker/precache (`scripts/postexport.ts`) |
| `npm run icons` | Regenerates every icon (`scripts/make-icons.ts`) |

Node ≥ 22.18 is required (the `.ts` build scripts run with Node's built-in type stripping).

## Layout

```
src/
  app/            routes only (Expo Router): (tabs)/, subject/[id], lesson/[id], sign-in
  config/         env, app constants, limits, sync tuning, subject colours: no magic numbers elsewhere
  data/
    types.ts      row types mirroring supabase/migrations
    local/        Dexie schema (db.ts) + transactional writes that also queue the outbox (mutations.ts)
    repos/        subjects, lessons, account (claim local data / wipe on sign-out)
    sync/         outbox push + cursor pull engine, controller, status store, table registry
    remote/       Supabase client + SyncRemote implementation
    seed/         preloaded sample subject
  features/       auth/, subjects/, lessons/, shell/ (sync badge, fallback banners)
  lib/            id, time, tiny store, platform (network, storage.persist, service worker)
  theme/          tokens.ts (source of truth), global.css (CSS variables), fonts, ThemeProvider
  ui/             design-system primitives: Text, Button, Card, TextField, Sheet, StatusBadge…
  sw/             service worker (TypeScript, compiled at export)
supabase/migrations/   schema (18 tables + sync_tombstones), sync triggers, RLS
.github/workflows/     ci, deploy (CF Pages + GitHub Pages), keep-alive, backup, usage alert
ops/free-tier-caps.json  caps for the 80% alert (edit here, not in the workflow)
tests/unit/            Vitest suites
```
