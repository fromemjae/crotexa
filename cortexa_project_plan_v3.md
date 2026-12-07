# Cortexa — Project Plan v3 (Zero-Cost Edition)

> **Smart subject folders, instant reviewers, real mastery.**
> *Clean, sharp, and academic. Free forever.*

**What changed from v2:**
* Every service runs on a **free tier with no credit card**, or on the student's own device.
* The AI agent uses a **chain of free AI providers** with automatic fallback, plus an optional **"Bring Your Own Free Key"** mode and a **no-AI mode** as the last resort.
* File reading (PDF, DOCX, PPTX, OCR) moves **onto the student's phone**, so the server stays tiny and free.
* The app is **local-first**: it keeps working offline and when the backend is down or paused.
* A **Fallback Matrix** (Section 4) lists the backup for every component.

> ⚠️ Free-tier limits change without notice. All numbers below were checked in December 2026. Re-check each provider's dashboard before building, and keep every limit in config, not in code.

---

## 1. App Identity

* **App Name:** Cortexa
* **Tagline:** Smart subject folders, instant reviewers, real mastery.
* **Price:** Free. No ads, no subscriptions.
* **Platform:** Installable web app (PWA), optimized for iPhone Safari. Also works on Android, iPad, and desktop.
* **Elevator Pitch:** Turn lecture files into ready-to-study reviewers, flashcards, and quizzes, with per-lesson mastery tracking, at no cost.

### Install on iPhone
Open the link in **Safari** → tap **Share** → **Add to Home Screen**.

---

## 2. Zero-Cost Principles

1. **No credit card on any account.** If a service needs a card to sign up, it's not used, even if it has a free tier. This guarantees you can never be charged by accident.
2. **The phone does the heavy lifting.** Parsing files, OCR fallback, spaced-repetition math, and analytics all run in the browser.
3. **The server is a thin relay.** It stores data and forwards AI requests. It never parses files.
4. **Never depend on one free tier.** Every external service has a fallback (Section 4).
5. **Degrade, don't break.** If all AI is unavailable, the app still works: study existing content, create cards manually, or use no-AI generation.
6. **Spend tokens carefully.** Fewer, smarter AI calls per upload (Section 6) so free quotas go further.

---

## 3. Free Tech Stack

| Layer | Primary (Free) | Fallback (Free) | Notes |
| :--- | :--- | :--- | :--- |
| **Frontend** | Expo (React Native Web) + Expo Router + TypeScript | Same code; Next.js port only if Expo web blocks you | Exported as static files. |
| **Styling** | NativeWind + Lucide Icons | Plain Tailwind | |
| **Hosting** | Cloudflare Pages (free, `*.pages.dev` subdomain) | GitHub Pages or Netlify (free) | Static site, so any host works. Deploy to two so a backup URL always exists. |
| **Database & Auth** | Supabase Free (Postgres, Auth, Realtime, Storage) | Local-first IndexedDB keeps the app usable; export/import JSON | Supabase pauses after ~7 days of low activity; see Section 9. |
| **File storage** | Supabase Storage (free tier) | Don't keep originals at all (default; see Section 8) | |
| **Server functions** | Supabase Edge Functions (free tier) | Cloudflare Workers (free tier) | Thin AI relay only. Same handler code deployed to both. |
| **Job scheduling** | `pg_cron` + `pgmq` inside Supabase (free) | Client-driven pipeline (phone runs the steps while app is open) | |
| **AI (text)** | Chain of free providers (Section 5) | BYOK free key → no-AI mode | |
| **OCR** | Gemini free tier (multimodal) | **Tesseract.js** on the phone | |
| **PDF parsing** | **pdf.js** (`pdfjs-dist`) in the browser | — | |
| **DOCX parsing** | **mammoth.js** in the browser | — | |
| **PPTX parsing** | **JSZip** + read slide XML in the browser | Ask user to export slides as PDF | |
| **Validation** | Zod | — | |
| **Spaced repetition** | ts-fsrs (on device) | — | |
| **Local storage** | IndexedDB via Dexie | — | |
| **Push notifications** | Web Push with self-generated VAPID keys (`web-push` library) | In-app banner + realtime status | No third-party push service needed. |
| **Login emails (OTP)** | Free SMTP tier (e.g., Resend or Brevo free plan) | Supabase built-in email (very low hourly limit, testing only) → password login | |
| **Charts** | Victory Native (web) | Recharts or plain SVG | |
| **Error tracking** | Sentry free developer plan | `client_errors` table in Supabase | |
| **Product analytics** | PostHog free tier | Simple `events` table in Supabase | |
| **CI/CD** | GitHub Actions (free for public repos; free minutes for private) | Manual deploy via Wrangler / Supabase CLI | |
| **Backups** | Weekly encrypted `pg_dump` via GitHub Actions | Users' own JSON export | |

---

## 4. Fallback Matrix

| If this fails… | The app does this… | User sees… |
| :--- | :--- | :--- |
| AI provider #1 rate-limited or down | Tries the next provider in the chain (Section 5) | Nothing; just a slightly longer wait |
| **All** free AI providers exhausted for the day | Queues the job for after the daily reset (UTC midnight = 8:00 AM Manila) | "Your reviewer will be ready tomorrow morning. Want to add your own free key to generate now?" |
| User has added their own free key | Calls AI directly from the phone with the user's key | Generation continues immediately |
| No AI available at all | **No-AI mode** (Section 7): heading-based reviewer, auto cloze cards from definitions, manual card editor | "Basic mode: AI is busy. You can upgrade this lesson later." Button: *Upgrade with AI* when available |
| AI returns broken JSON | Repair attempt (one retry with "fix this JSON" prompt) → next provider | Nothing |
| AI makes up quotes | Citation check drops the item; regenerates once; otherwise discards | Fewer but trustworthy questions |
| Gemini OCR unavailable | Tesseract.js OCR on the phone | Slower processing message |
| OCR text is too poor | Stops and asks for a clearer photo | "We couldn't read this. Try better lighting." |
| PPTX parsing fails | Asks user to export as PDF | Short instructions |
| Supabase paused or down | App runs from IndexedDB: study, quiz, review offline; queues changes | "Offline mode. Your progress will sync later." |
| Supabase Edge Function down | Client switches to the Cloudflare Worker relay URL | Nothing |
| Hosting on Cloudflare Pages down | Backup URL on GitHub Pages / Netlify | Share both links with users |
| OTP email doesn't arrive | Resend option → switch to password login or Google login | "Didn't get a code? Use password instead." |
| Web push fails / not allowed | Realtime status in app + banner on next open | Status badge on the lesson card |
| Storage quota near full | Deletes original files after processing (keeps only extracted text) | Nothing |
| Database near free-tier cap | Archive old quiz answers into summary rows; warn admin | Nothing |
| Sentry/PostHog limits hit | Write to Supabase `client_errors` / `events` tables | Nothing |
| A free provider shuts down its free tier | Remove it from config; chain keeps working with the rest | Nothing |

---

## 5. The Free AI Agent

### 5.1 Provider Chain
All providers below have a free tier with no credit card (as of Dec 2026; verify before building).

| Order | Provider | Use for | Free limit (approx.) | Notes |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Google Gemini API** (free tier, current Flash or Flash-Lite model) | Everything, including images/scanned PDFs | Per-model limits shown in AI Studio | Best quality + multimodal. Gemini 2.5 Flash is deprecated; use the current model listed in AI Studio. |
| 2 | **Groq** (free tier) | Text generation | Per-model RPM / daily token caps in console | Very fast. Text only. |
| 3 | **Cerebras** (free tier) | Text generation | Daily token cap | Good for larger batches. |
| 4 | **OpenRouter** `:free` models | Text generation | 50 requests/day, 20/min | Small, but adds variety. Failed requests count against the limit. |
| 5 | **Cloudflare Workers AI** | Small tasks (explanations, repairs) | 10,000 Neurons/day | Smaller models; use for light work. |
| BYOK | **User's own free Gemini key** | Everything | That user's own free quota | Called directly from the phone. Scales with users. |
| Last | **No-AI mode** | Basic reviewer + cloze cards | Unlimited | Section 7. |

**Important privacy note:** free tiers of some providers (including Gemini's free tier) may use submitted content to improve their products. Disclose this clearly in the privacy policy and in the upload screen ("Your file's text is sent to a free AI service"). Check each provider's current terms.

### 5.2 Router Rules
* Each provider has a config entry: model ID, daily request/token budget, per-minute limit, supports-images flag, and enabled flag.
* Track usage per provider per UTC day in a `provider_usage` table.
* Skip providers that are over budget or in **cooldown** (after a 429 or 5xx: 60 seconds, doubling up to 1 hour).
* Images and scanned pages go only to providers with `supportsImages: true`; if none are available, use Tesseract.js first, then send the text.
* Every response is validated with Zod. Invalid → one repair attempt → next provider.
* Log `provider`, `model`, `tokens`, and `latency` for every call.

### 5.3 Router Skeleton (TypeScript)

```ts
// llm/router.ts
type Provider = {
  id: string;
  supportsImages: boolean;
  enabled: boolean;
  call: (req: LlmRequest) => Promise<string>; // returns raw text
};

export async function generate<T>(
  req: LlmRequest,
  schema: z.ZodType<T>,
  providers: Provider[],
): Promise<{ data: T; provider: string } | { fallback: "queued" | "no-ai" }> {
  for (const p of providers) {
    if (!p.enabled) continue;
    if (req.hasImages && !p.supportsImages) continue;
    if (await isOverBudget(p.id) || await inCooldown(p.id)) continue;

    try {
      const raw = await withTimeout(p.call(req), 60_000);
      await recordUsage(p.id, raw);
      const parsed = safeParseJson(raw, schema)
        ?? safeParseJson(await p.call(repairPrompt(raw)), schema);
      if (parsed) return { data: parsed, provider: p.id };
    } catch (err) {
      if (isRateLimit(err) || isServerError(err)) await startCooldown(p.id);
      // any other error: try next provider
    }
  }
  return { fallback: canQueueForTomorrow() ? "queued" : "no-ai" };
}
```

### 5.4 Bring Your Own Free Key (BYOK)
* Settings → **"Use my own free Gemini key"** with a short guide: sign in to Google AI Studio → Get API key → paste.
* The key is stored **only on the phone** (IndexedDB), never sent to Cortexa's server.
* With BYOK on, the phone calls Gemini directly, so it uses the student's own free quota and is unlimited by Cortexa's shared limits.
* Show "Test key" and "Remove key" buttons.
* Warn: "Never share your key. Anyone with it can use your quota."

---

## 6. Token-Saving Pipeline

Free quotas are measured in requests and tokens, so the pipeline uses **2 AI calls per upload** instead of 3–5:

```text
[Phone] Pick file
   │
   ▼
[Phone] Extract text: pdf.js / mammoth / JSZip
        Scanned pages → Gemini vision (or Tesseract.js fallback)
   │
   ▼
[Phone] Clean + chunk by headings; assign chunk IDs; hash file to catch duplicates
   │
   ▼
[Server] Save chunks; check user's daily quota; enqueue job
   │
   ▼
[Server] AI Call 1 → concept map + reviewer (Markdown) + subtopic list
[Server] AI Call 2 → flashcards + questions (JSON), each with chunk_id + short quote
   │
   ▼
[Server] Zod validation + citation check (quote must appear in chunk text)
   │
   ▼
[Server] Save → Realtime update → Web Push "Reviewer Ready"
```

**Other savings**
* Cap input: 50 pages or 15,000 words per source (as in v2). Bigger files are split into multiple lessons.
* Send only **cleaned** text (no repeated headers, footers, page numbers).
* "Explain this wrong answer" uses the stored explanation first; only calls AI if the user taps "Explain more."
* Duplicate file (same hash in the same subject) reuses existing results.
* **Per-user daily limit** on the shared quota (e.g., 3 uploads/day, 10 "explain more" calls/day). BYOK users have no Cortexa-side limit.

**Client-driven fallback:** if server scheduling fails, the phone can run Calls 1 and 2 itself (through the relay or BYOK) while the app is open, showing a "Keep the app open" progress screen.

---

## 7. No-AI Mode (Last Resort)

Works fully offline, on the phone, with no external service:

* **Basic reviewer:** the document's headings become sections; bold/italic terms and the first sentence of each paragraph become key points.
* **Auto cloze flashcards:** find definition sentences with patterns like "X is…", "X refers to…", "X are…", "X — …"; front = "What is X?", back = the sentence.
* **Fill-in-the-blank questions:** blank out the defined term in definition sentences; generate MCQ distractors from other defined terms in the same lesson.
* **Manual editor:** add/edit cards and questions by hand.
* Lessons made this way are labeled **Basic** with an **Upgrade with AI** button that runs the full pipeline later.

---

## 8. Core Features (from v2, adjusted for zero cost)

### A. Organization
* Color-coded subject folders; lessons with multiple sources.
* Supported sources (MVP): PDF, DOCX, PPTX, TXT, images.
* Post-MVP: web articles and YouTube links (free transcript fetching is unreliable; always offer "paste transcript" as fallback).
* Search across subjects, reviewers, cards, and questions (on-device search over IndexedDB, so it's free and works offline).

### B. AI Agent
* As in Section 6, with verified citations on every card and question.
* Generation settings: output language (English / Filipino / match source), difficulty, number of items, question type mix.

### C. Edit, Regenerate & Flag
* Edit any item; regenerate a single item (uses 1 small AI call); flag wrong items (hidden from quizzes until fixed).

### D. Daily Review Queue
* FSRS spaced repetition, computed on the phone.
* "X cards due today" on the home screen; optional daily reminder via web push.

### E. Quiz Engine
* Lesson quizzes, cumulative subject exams, instant and exam modes, timer, post-quiz review with "View in source."

### F. Analytics (computed on device)
* Mastery %, weakness heatmap, "Practice Weak Topics," streaks, score trends (formulas in Section 10).

### G. Account & Data
* Export everything as JSON; import from JSON (also the backup/restore path).
* Export reviewer as Markdown; PDF via the phone's Share → Print → Save as PDF (free, no server).
* Delete account (removes all server data and files).

### H. Onboarding
* iOS install guide with in-app-browser detection ("Open in Safari").
* Preloaded sample subject.
* Push opt-in after first upload.
* Optional BYOK setup step ("Want unlimited generation? Add your own free key").

### I. UX
* Dark mode, accessibility (screen reader labels, dynamic text, color-blind-safe charts), clear error and fallback messages.

### J. Storage-saving default
* **Original files are deleted after text extraction.** Only the extracted text chunks are kept. This keeps storage well under free limits and reduces privacy risk. Users can opt to keep originals (counts toward a small per-user storage cap).

---

## 9. Keeping the Free Backend Alive

* **Supabase auto-pause:** free projects pause after about a week of low activity. Prevent it with a **GitHub Actions scheduled workflow** that makes a small authenticated database request once a day. Regular app use also counts.
* **If it pauses anyway:** the app keeps working from IndexedDB (Section 11); restore the project from the Supabase dashboard; queued changes sync after.
* **Watch the free caps:** database size, storage size, monthly active users, function invocations, and egress. Add an admin page that shows current usage, and an email alert (via GitHub Actions) when any metric passes 80%.
* **Backups:** the free plan has limited backup features. Run a **weekly encrypted `pg_dump`** in GitHub Actions (encryption key stored in GitHub Secrets) and keep the last 4 copies in a private location you control.
* **Relay redundancy:** the AI relay handler is written once and deployed to both Supabase Edge Functions and Cloudflare Workers. The client tries the primary URL, then the backup.

---

## 10. Mastery & Analytics Rules

* **Quiz accuracy per subtopic:** last 20 answers, recent answers weighted more (half-life 14 days).
* **Flashcard retention per lesson:** average FSRS retrievability.
* **Lesson mastery:** `0.6 × quiz_accuracy + 0.4 × flashcard_retention` (use whichever exists if only one does).
* Show **"Not enough data"** until 10 answered questions or 10 reviewed cards.
* **Subject mastery:** lesson mastery averaged, weighted by number of questions.
* **Weak subtopic:** accuracy < 75% with at least 5 answers.
* **Cumulative exam mix:** 50% weak subtopics, 30% unseen, 20% random; never flagged questions.

---

## 11. Offline & Local-First

* **IndexedDB (Dexie) mirrors the user's data:** subjects, lessons, chunks, reviewers, cards, questions, review logs, quiz answers.
* **Works offline / when backend is down:** reading, flashcards, quizzes, analytics, search, no-AI generation, manual editing.
* **Needs connection:** AI generation (unless BYOK + internet only), sync, login.
* **Sync:** changes are stored in a local `outbox` and pushed when the server is reachable. Review logs and quiz answers are append-only, so they merge without conflicts. For edited content, last-write-wins with an `updated_at` timestamp.
* Call `navigator.storage.persist()` to reduce the chance of iOS clearing data; the server copy is the backup.

---

## 12. Database Schema

All tables include `user_id` and use `ON DELETE CASCADE`. RLS on every table.

* **`profiles`**: `id`, `display_name`, `output_language`, `daily_reminder_time`, `timezone`, `created_at`
* **`subjects`**: `id`, `user_id`, `title`, `color_hex`, `icon`, `created_at`, `updated_at`
* **`lessons`**: `id`, `user_id`, `subject_id`, `title`, `status` (`queued`, `processing`, `ready`, `basic`, `failed`), `error_message`, `generation_mode` (`ai`, `byok`, `no_ai`), `created_at`, `updated_at`
* **`sources`**: `id`, `user_id`, `lesson_id`, `source_type`, `file_hash`, `storage_path` (nullable; null when original deleted), `page_count`, `word_count`, `created_at`
* **`source_chunks`**: `id`, `user_id`, `source_id`, `chunk_index`, `heading`, `text`
* **`generation_jobs`**: `id`, `user_id`, `lesson_id`, `step`, `status`, `attempts`, `provider`, `model`, `input_tokens`, `output_tokens`, `error`, `run_after` (for "queued until tomorrow"), `started_at`, `finished_at`
* **`provider_usage`**: `provider`, `usage_date` (UTC), `requests`, `input_tokens`, `output_tokens`, `cooldown_until`
* **`user_daily_usage`**: `user_id`, `usage_date`, `uploads`, `ai_calls`
* **`reviewers`**: `id`, `user_id`, `lesson_id`, `summary_markdown`, `key_terms_json`, `edited`, `updated_at`
* **`flashcards`**: `id`, `user_id`, `lesson_id`, `source_chunk_id`, `front_text`, `back_text`, `fsrs_state`, `stability`, `difficulty`, `due_at`, `reps`, `lapses`, `last_reviewed_at`, `edited`, `flagged`, `updated_at`
* **`flashcard_reviews`**: `id`, `user_id`, `flashcard_id`, `rating`, `reviewed_at`, `elapsed_days`
* **`questions`**: `id`, `user_id`, `lesson_id`, `source_chunk_id`, `subtopic`, `question_type` (`mcq`, `tf`, `identification`), `prompt`, `options_json`, `correct_answer`, `explanation`, `source_quote`, `edited`, `flagged`, `updated_at`
* **`quiz_attempts`**: `id`, `user_id`, `subject_id`, `lesson_id` (nullable), `mode`, `score`, `total_questions`, `started_at`, `completed_at`
* **`quiz_attempt_answers`**: `id`, `user_id`, `attempt_id`, `question_id`, `answer`, `is_correct`, `time_ms`
* **`flags`**: `id`, `user_id`, `item_type`, `item_id`, `reason`, `created_at`
* **`push_subscriptions`**: `id`, `user_id`, `endpoint`, `p256dh`, `auth`, `created_at`
* **`client_errors`** (Sentry fallback): `id`, `user_id`, `message`, `stack`, `app_version`, `created_at`
* **`events`** (PostHog fallback): `id`, `user_id`, `name`, `props_json`, `created_at`

---

## 13. Security & Privacy

### Auth & Access
* **RLS on every table** (`user_id = auth.uid()`); test with two accounts.
* Login: email OTP (primary) → password (fallback) → Google (optional; test in Home Screen mode).
* Only the Supabase **anon key** ships to the browser. All provider API keys live in server environment secrets.
* **BYOK keys stay on the phone** and are never logged or sent to Cortexa's server.

### Files & Content
* Files are parsed **on the phone**, so malicious files can't attack the server.
* Server still validates chunk sizes and counts (never trust the client).
* Originals deleted after extraction by default; if kept: private bucket, `{user_id}/` paths, signed URLs.

### Web Security
* **Sanitize rendered Markdown** (DOMPurify or raw HTML disabled). AI output comes from untrusted files.
* Content Security Policy, HTTPS, HSTS; CORS on relay functions limited to the app's domains (primary + backup).

### Abuse Protection (protects your free quotas)
* Per-user daily limits on shared AI usage (Section 6).
* Rate limit the relay per user and per IP.
* Require login before any AI call.
* Optional: Cloudflare Turnstile (free) on signup to block bots.

### Prompt Injection
* Source text wrapped in delimiters and treated as data; model has no tools; Zod + citation checks before saving.

### Privacy (Philippines)
* **Data Privacy Act (RA 10173):** privacy policy, consent at signup, access/export and deletion rights; check whether NPC registration applies.
* **Minors:** set a minimum age in the terms.
* **Free AI disclosure:** tell users their file text is sent to free third-party AI services that may use it to improve their products; advise against uploading personal or sensitive documents. BYOK users are under their own Google terms.
* **Copyright:** users are responsible for uploads; content is private by default.

---

## 14. Phased Roadmap (12 weeks)

### Phase 1: Free Foundation (Weeks 1–2)
* Create free accounts (no card): GitHub, Cloudflare, Supabase, Gemini AI Studio, Groq, Cerebras, OpenRouter, an SMTP provider.
* Expo web + PWA manifest + service worker; deploy to Cloudflare Pages **and** a backup host.
* Supabase schema, RLS, OTP login with password fallback.
* Subject/lesson CRUD; IndexedDB mirror with outbox sync.
* GitHub Actions: keep-alive ping, weekly backup, deploy.
* Test install and login on a real iPhone.

### Phase 2: On-Device Parsing & AI Router (Weeks 3–5)
* pdf.js, mammoth, JSZip parsing; chunking with IDs; file hashing.
* Provider router with budgets, cooldowns, Zod validation, JSON repair.
* AI relay deployed to Supabase Edge Functions + Cloudflare Workers.
* 2-call generation pipeline with citation checks; "queued until tomorrow" handling.
* Reviewer reader (sanitized), flashcard UI, edit/regenerate/flag.
* Evaluation set of 20–30 real lecture files; compare output across providers.

### Phase 3: Study Engine (Weeks 6–7)
* Quizzes with per-answer logging; FSRS daily queue; on-device analytics.

### Phase 4: Fallbacks & Hardening (Weeks 8–9)
* No-AI mode (cloze cards, heading reviewer, manual editor).
* BYOK mode with phone-side Gemini calls.
* Tesseract.js OCR fallback; image/scanned PDF support.
* Per-user limits, rate limits, Turnstile, CSP/CORS, RLS tests.
* Sentry/PostHog with Supabase-table fallbacks; admin usage page with 80% alerts.

### Phase 5: Push, Polish & Launch (Weeks 10–12)
* Web push with VAPID; daily reminders.
* Onboarding, sample subject, dark mode, accessibility pass.
* Privacy policy with free-AI disclosure, data export/import, account deletion.
* **Fallback drill:** disable each provider/service one at a time and confirm the matrix in Section 4 works.
* Closed beta with classmates; share primary + backup links.

### Post-MVP
* Web/YouTube ingestion with paste-transcript fallback.
* Shared decks between classmates.
* Native iOS via TestFlight only if PWA limits block you (this would cost $99/year, so it's optional).

---

## 15. Capacity Planning

Free tiers limit how many students you can serve on shared quotas. Estimate before launch:

* Measure average tokens per upload from your evaluation set (Call 1 + Call 2).
* **Daily shared capacity ≈ sum over providers of (daily token budget ÷ tokens per upload)**, minus a 20% safety margin.
* If expected uploads exceed capacity, lower the per-user daily limit and promote BYOK.
* Track the "queued until tomorrow" rate. If it's often above 10%, push BYOK harder during onboarding.

---

## 16. Edge Cases & Guardrails

* **Huge files:** cap per source; offer to split into multiple lessons.
* **Scanned PDFs:** Gemini vision → Tesseract.js → ask for clearer photo.
* **Hallucinations:** cited chunk + verified quote on every item; user flags.
* **Provider model removed or renamed:** model IDs in config; router skips failing providers; re-run evaluation set before changing defaults.
* **Free tier removed entirely:** disable it in config; the chain continues.
* **Daily reset timing:** most free quotas reset at UTC midnight (8:00 AM Manila); "queued" jobs run then.
* **Backend paused:** local-first mode, keep-alive ping, restore steps documented.
* **iOS clears storage:** re-sync from server; only unsynced items at risk, so sync often.
* **Duplicate uploads:** hash check reuses results.

---

## 17. Testing & Operations

* **Unit (Vitest):** router fallback order, cooldowns, budgets, JSON repair, citation check, no-AI cloze extraction, FSRS, mastery math.
* **E2E (Playwright, WebKit):** upload → ready; upload with all AI providers mocked as failing → no-AI mode; offline study → sync.
* **Real iPhone checks:** install, OTP login, file picker, camera, push, offline.
* **Fallback drill** every release (Section 14, Phase 5).
* **Admin dashboard:** provider usage today, queued jobs, failure rate, free-tier usage vs caps.