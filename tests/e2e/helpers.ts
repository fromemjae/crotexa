import { expect, type Page } from "@playwright/test";

let n = 0;
/** A new account per test; the prefix picks the backend scenario (see backend.ts). */
export const newEmail = (scenario: "ok" | "busy" | "relay") => `${scenario}-${process.pid}-${Date.now()}-${n++}@example.com`;

export async function signIn(page: Page, email: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Use a password instead" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Cards due today")).toBeVisible();
}

export async function useLocally(page: Page) {
  await page.goto("/");
  await page.getByRole("switch", { name: /I agree/ }).click();
  await page.getByRole("button", { name: "Use without an account" }).click();
  await expect(page.getByText("Cards due today")).toBeVisible();
}

export async function openSampleSubject(page: Page) {
  await page.getByRole("link", { name: /Sample: Intro to Biology/ }).first().click();
  await expect(page.getByText("Lessons", { exact: true })).toBeVisible();
}

/** Picks the test PDF from the subject screen and leaves the settings step on screen. */
export async function pickLecture(page: Page) {
  await page.getByRole("button", { name: "Add from file" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("link", { name: /Choose a file/ }).click();
  await (await chooser).setFiles("tests/e2e/fixtures/Respiration Lecture.pdf");
  await expect(page.getByLabel("Lesson title")).toHaveValue("Respiration Lecture", { timeout: 30_000 });
}
