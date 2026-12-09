import { expect, test } from "@playwright/test";

import { rowsOf } from "./backend";
import { newEmail, openSampleSubject, pickLecture, signIn, useLocally } from "./helpers";

/** The three flows of plan §17, plus relay failover. */
test("upload → AI reviewer ready, and the results sync", async ({ page }) => {
  const email = newEmail("ok");
  await signIn(page, email);
  await openSampleSubject(page);
  await pickLecture(page);
  await page.getByRole("button", { name: /^Make reviewer/ }).click();
  await expect(page.getByRole("link", { name: /Flashcards 3 cards/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: /^Reviewer/ }).click();
  await expect(page.getByText("Written by AI.")).toBeVisible();
  await expect.poll(async () => (await rowsOf(email, "lessons")).find((l) => l.title === "Respiration Lecture")).toMatchObject({ status: "ready", generation_mode: "ai" });
  expect(await rowsOf(email, "sources")).toContainEqual(expect.objectContaining({ source_type: "pdf", storage_path: null })); // original not kept
});

test("every AI provider out of quota → a basic lesson to study now, queued for tomorrow", async ({ page }) => {
  await signIn(page, newEmail("busy"));
  await openSampleSubject(page);
  await pickLecture(page);
  await page.getByRole("button", { name: /^Make reviewer/ }).click();
  await expect(page.getByText(/ready tomorrow morning.*a basic version is ready to study/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: /^Reviewer/ }).click();
  await expect(page.getByText("Basic reviewer, made on your phone without AI.")).toBeVisible();
});

test("no account, no AI → basic lesson made on the phone", async ({ page }) => {
  await useLocally(page);
  await openSampleSubject(page);
  await pickLecture(page);
  await page.getByRole("button", { name: /^Make basic lesson/ }).click();
  await expect(page.getByText("Basic mode", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /^Reviewer/ }).click();
  await expect(page.getByText("Basic reviewer, made on your phone without AI.")).toBeVisible();
});

test("primary relay down → the backup relay answers", async ({ page }) => {
  await signIn(page, newEmail("relay"));
  await openSampleSubject(page);
  await pickLecture(page);
  await page.getByRole("button", { name: /^Make reviewer/ }).click();
  await expect(page.getByRole("link", { name: /Flashcards 3 cards/ })).toBeVisible({ timeout: 30_000 });
});

test("study offline → sync when back online", async ({ page, context }) => {
  const email = newEmail("ok");
  await signIn(page, email);
  await expect.poll(async () => (await rowsOf(email, "flashcards")).length).toBe(7); // the sample has uploaded
  await page.getByRole("button", { name: "Start review" }).waitFor();
  await context.setOffline(true);
  await expect(page.getByText("Offline mode")).toBeVisible();
  await page.getByRole("button", { name: "Start review" }).click();
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "Show answer", exact: true }).click();
    await page.getByRole("button", { name: "Next card" }).click();
  }
  expect(await rowsOf(email, "flashcard_reviews")).toHaveLength(0);
  await context.setOffline(false);
  await expect.poll(async () => (await rowsOf(email, "flashcard_reviews")).length, { timeout: 20_000 }).toBe(2);
});

test("review never asks for a self-rating, and works from the keyboard", async ({ page }) => {
  await useLocally(page);
  await page.getByRole("button", { name: "Start review" }).click();
  await expect(page.getByText("7 left")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByText(/brings this one back in \d+ (minute|hour|day)/)).toBeVisible();
  await expect(page.getByText(/How well/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Again|Hard|Good|Easy)/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Study again" }).click();
  // The main button keeps focus as it changes from "Show answer" to "Next card" and back.
  await page.getByRole("button", { name: "Show answer" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Next card" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Show answer" })).toBeFocused();
  // Enter on another control does that control's job, not the card's.
  await page.getByRole("button", { name: "End review" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Cards due today")).toBeVisible();
});
