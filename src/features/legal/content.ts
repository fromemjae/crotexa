import { LEGAL } from "@/config/app";
import { env } from "@/config/env";
import { RELAY } from "@/config/relay";
import { SHARING } from "@/config/sharing";

/**
 * Terms and Privacy Notice (plan §13: RA 10173, free-AI disclosure, minimum age). Written to
 * match what the code does: when data handling changes, change this text and LEGAL.version.
 */
const contact = env.privacyContact ? `**${env.privacyContact}**` : "the person who gave you the link to this app";

const monitoring = [env.sentryDsn ? "Sentry (crash reports)" : null, env.posthogKey ? "PostHog (usage counts)" : null].filter(Boolean).join(" and ");

export const PRIVACY = `
Effective ${LEGAL.effective}. This notice follows the Philippine Data Privacy Act of 2012 (RA 10173).

## The short version

- Your files are opened and read on your phone. The original is not uploaded unless you choose to keep it.
- If you use AI, the **text** of your file goes to free AI services run by other companies. They may use it to improve their products.
- **Don't upload personal or sensitive documents**: IDs, medical or school records, or anything about other people.
- No ads, and nothing is sold. You can export or delete everything at any time.

## What is stored, and where

**On your phone:** subjects, lesson text, reviewers, cards, questions, answers and review history. If you add your own Gemini key, it stays only on this phone.

**In your account (only if you sign in):** the same study data, your email address, the name you choose, reminder time and time zone, so it can follow you to another device. It is kept in a database hosted by Supabase, and only you can read it through the app. Weekly encrypted backups are kept for up to four weeks.

**Original files:** stored in your account only when you turn on "Keep the original file".

**To prevent abuse:** daily counts of your AI use, and a scrambled (hashed) form of your network address, for a short time.

**Shared lessons:** only when you create a link. A copy of that lesson's title, reviewer, cards and questions is stored so that people with the link can add it to their own library. Your name, file, full source text and scores are not in it. Links expire after ${SHARING.expiresAfterDays} days. When you stop sharing or delete your account the link stops working, but copies that others already added stay with them.

**Web links:** when you add an article by its link, Cortexa's server opens the page for you and passes it to your phone. The page's owner sees a visit from that server, not from you. The server keeps no copy; the lesson's text and link are saved with your study data.

## Free AI services

When you make a reviewer with AI, the text of your lesson is sent through Cortexa's server to one of these: Google Gemini, Groq, OpenRouter or Cloudflare Workers AI. Photos and scanned pages go to Google Gemini if "Read photos and scans with AI" is on. Your name and email are not sent. Because these are free services, they may keep the text and use it to train or improve their products, under their own terms.

With your own Gemini key, text goes straight from your phone to Google under your agreement with Google.

You can avoid all of this: turn off "Make it with AI" and Cortexa makes a basic reviewer on your phone.

## Notifications

If you turn on notifications, your browser's push service (Apple, Google, Mozilla or Microsoft) delivers them. The text is encrypted so that only your device can read it.

## Crash reports and usage counts

Cortexa records error messages and simple counts, such as "quiz finished", to find bugs. They never include your files, notes, answers or email.${monitoring ? ` They are processed by ${monitoring}.` : " They are kept in Cortexa's own database."} You can turn this off in Settings.

## Your rights

Under RA 10173 you may be informed, object, and access, correct, take away or erase your data, and complain to the [National Privacy Commission](https://privacy.gov.ph).

- **See, correct or take your data:** Settings, then "Export everything".
- **Erase it:** Settings, then "Delete my account". Server data is removed at once; encrypted backups expire within four weeks. Text already sent to an AI service is covered by that service's terms.

Questions or requests: ${contact}.
`.trim();

export const TERMS = `
Effective ${LEGAL.effective}.

## Using Cortexa

- Cortexa is free, with no ads and no subscriptions.
- You must be at least **${LEGAL.minAge}** years old. If you are under 18, ask a parent or guardian to read these terms with you.
- Keep your sign-in codes and password to yourself.

## Your files

- Upload only material you are allowed to use. You are responsible for what you upload, including copyright. Your library is private to you unless you share a lesson.
- Share only what you have the right to share. Don't share personal information, exam leaks or anything meant to hurt someone. Reported lessons can be hidden or removed.
- Don't upload personal or sensitive documents. Text used for AI goes to free third-party services; see the Privacy Notice.

## AI can be wrong

Reviewers, cards and questions are made by AI or by simple rules on your phone. Each one is checked against a quote from your file, but mistakes still happen. Check anything important against your lecture or textbook, and flag items that look wrong. Follow your school's rules about using AI.

## Fair use

Free AI is shared by everyone. Each student gets up to ${RELAY.userDaily.uploads} AI uploads a day. Don't try to get around the limits, overload the service or reach other people's data. Accounts that do may be removed.

## No guarantees

Cortexa runs on free services that can be slow, change or stop. It is provided as it is, without a promise that it will always work or that nothing will ever be lost. Export a backup of anything you can't afford to lose.

## Changes

If these terms change, the date above changes too. You can stop at any time and delete your account in Settings.

Questions: ${contact}.
`.trim();
