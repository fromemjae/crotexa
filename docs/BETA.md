# Closed beta

## Before you invite anyone

- [ ] Migrations run, both relays deployed, `npm run check` and `npm run e2e` pass.
- [ ] `EXPO_PUBLIC_PRIVACY_CONTACT` is set to an address you read.
- [ ] You have read the Privacy Notice and Terms (`src/features/legal/content.ts`) and they are true for
      your deployment. They are a careful draft, not legal advice: check whether National Privacy
      Commission registration applies to you (privacy.gov.ph).
- [ ] The manual part of [FALLBACK_DRILL.md](FALLBACK_DRILL.md) is done.
- [ ] The iPhone checklist below is done on a real phone.
- [ ] Reviewer quality checked on 20 to 30 real lecture files from different courses.

## How many students can the shared AI serve?

1. Make reviewers from those real files, signed in, over one UTC day.
2. Admin page: divide each provider's tokens by the number of reviewers it made.
3. For each provider that writes reviewers, take the smaller of *daily token budget ÷ tokens per
   reviewer* and *daily request budget ÷ 2* (two calls each). Add them up and take off 20%.
4. Compare with *students × uploads a day*. If it's short, lower `userDaily.uploads` in
   `src/config/relay.ts` and ask students to add their own free key.

Budgets are in `src/llm/providers.config.ts`. During the beta, watch the "queued until tomorrow" rate
on the Admin page; above 10% means promote own keys harder (plan §15).

## iPhone checklist

- [ ] Open the link from Messenger: the "Open in Safari" banner shows and Copy link works.
- [ ] Safari → Share → Add to Home Screen; opens full screen with the right icon.
- [ ] Sign in with an email code inside the Home Screen app.
- [ ] Add a PDF from Files, a photo from the camera, and a .pptx.
- [ ] After the first upload, "Turn on reminders" → Allow. Settings shows it on.
- [ ] Set the reminder to the next time offered; the notification arrives within about 5 minutes of it
      and opens the review screen.
- [ ] Add a Wikipedia article by its link, and a YouTube transcript by pasting.
- [ ] Share a lesson to a classmate in Messenger; they open it, sign in and land on the lesson.
- [ ] Airplane Mode: review cards, take a quiz, search. Reconnect: the badge returns to synced.
- [ ] VoiceOver: review three cards and answer one question without looking.
- [ ] Settings → Text size → Larger: Dashboard, a reviewer and a quiz are still comfortable.
- [ ] Reviewer → Export → Print → save as PDF.
- [ ] Export everything → Save to Files; Import it back ("Already up to date").
- [ ] On a throwaway account: Delete my account, then try to sign in to the old library.

## Message to send

> Cortexa turns your lecture files into reviewers, flashcards and quizzes. Free, no ads.
> Open in **Safari**: <primary link>. If that's down: <backup link>.
> Add it to your Home Screen first, then sign in. Don't upload personal documents: the AI is a free
> service that may keep the text. Tell me what breaks or looks wrong.
