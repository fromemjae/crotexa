Cortexa: Expo SDK 58 (React Native Web) PWA, web-first. Plan of record: `cortexa_project_plan_v3.md`.

## Rules

- TypeScript only (`.ts` / `.tsx`), including configs, scripts (`node scripts/x.ts`) and `src/sw/sw.ts`.
- Routes only in `src/app/`; data in `src/data/`; UI primitives in `src/ui/`; tokens in `src/theme/tokens.ts`
  (Tailwind reads them; mirror colours and the few values plain CSS needs in `src/theme/global.css`; `tests/unit/tokens.test.ts` enforces it).
- Every user-data write goes through `src/data/local/mutations.ts` (row + outbox in one transaction).
- Limits, model IDs, quotas, caps: config files only (`src/config/*`, `ops/*`).
- Zero cost: no service that needs a credit card.
- Icons: add to `src/ui/icons.ts` (per-icon imports keep the bundle small), import from `@/ui/icons`.
- Use `npx expo install <pkg>` for Expo/React Native packages. Expo changes each SDK: check
  https://docs.expo.dev/versions/v58.0.0/ rather than memory.

## Before declaring done

`npm run check` (typecheck + lint + tests) and `npm run build:web`. After UI or flow changes also `npm run e2e`
(Playwright on WebKit, incl. axe accessibility checks).
