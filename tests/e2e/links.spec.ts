import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { rowsOf } from "./backend";
import { newEmail, openSampleSubject, signIn, useLocally } from "./helpers";

const axe = async (page: Page, screen: string) => {
  await page.waitForTimeout(500);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect.soft(violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 200)}`), screen).toEqual([]);
};

async function addFrom(page: Page, from: "Link" | "Text") {
  await openSampleSubject(page);
  await page.getByRole("button", { name: "Add lesson" }).click();
  await page.getByRole("radio", { name: from }).click();
}

test("a web article becomes a lesson that links back to the page", async ({ page }) => {
  const email = newEmail("ok");
  await signIn(page, email);
  await addFrom(page, "Link");
  await axe(page, "add from link");
  await page.getByLabel("Link to an article or YouTube video").fill("biology.example.com/article");
  await page.getByRole("button", { name: "Get article" }).click();
  await expect(page.getByLabel("Lesson title")).toHaveValue("Osmosis");
  await page.getByRole("button", { name: /^Make reviewer/ }).click();
  await expect(page.getByRole("link", { name: /Flashcards 3 cards/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/web article/i)).toBeVisible();
  await expect.poll(async () => (await rowsOf(email, "sources")).find((s) => s.source_type === "web")).toMatchObject({ source_url: "https://biology.example.com/article" });
  expect(JSON.stringify(await rowsOf(email, "source_chunks"))).not.toContain("Site menu");
});

test("a page that blocks readers → paste its text instead", async ({ page }) => {
  await signIn(page, newEmail("ok"));
  await addFrom(page, "Link");
  await page.getByLabel("Link to an article or YouTube video").fill("https://paywall.example.com/story");
  await page.getByRole("button", { name: "Get article" }).click();
  await expect(page.getByText("We couldn't read this page")).toBeVisible();
  await page.getByRole("button", { name: "Paste the text" }).click();
  await expect(page.getByRole("textbox", { name: "Text" })).toBeVisible();
});

test("a YouTube transcript works without an account, with its times removed", async ({ page }) => {
  await useLocally(page);
  await addFrom(page, "Link");
  await page.getByLabel("Link to an article or YouTube video").fill("https://youtu.be/dQw4w9WgXcQ");
  await page.getByRole("textbox", { name: "Transcript" }).fill("0:00\nDiffusion is the movement of particles from high to low concentration.\n0:08\nOsmosis is the diffusion of water across a membrane in living cells.");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Lesson title").fill("Diffusion video");
  await page.getByRole("button", { name: /^Make basic lesson/ }).click();
  await page.getByRole("link", { name: /^Reviewer/ }).click();
  await expect(page.getByText(/movement of particles/).first()).toBeVisible();
  await expect(page.getByText("0:08")).toHaveCount(0);
});

test("share a lesson; a classmate opens it signed out, signs in, adds a copy; then sharing stops", async ({ page, browser }) => {
  await signIn(page, newEmail("ok"));
  await openSampleSubject(page);
  await page.getByRole("link", { name: /The cell/ }).click();
  await page.getByRole("button", { name: "Share lesson" }).click();
  await page.getByRole("button", { name: "Create link" }).click();
  const url = await page.getByText(/\/shared\/[0-9a-f-]{36}$/).innerText();
  await axe(page, "share sheet");

  const email = newEmail("ok");
  const mate = await (await browser.newContext({ baseURL: "http://localhost:4173" })).newPage();
  await mate.goto(url);
  await mate.getByRole("button", { name: "Sign in to open it" }).click();
  await mate.getByRole("button", { name: "Use a password instead" }).click();
  await mate.getByLabel("Email").fill(email);
  await mate.getByLabel("Password").fill("password123");
  await mate.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(mate.getByRole("button", { name: "Add to my library" })).toBeVisible(); // back on the shared lesson
  await axe(mate, "shared lesson");
  await mate.getByRole("button", { name: "Add to my library" }).click();
  await expect(mate.getByRole("link", { name: /Flashcards 4 cards/ })).toBeVisible();
  await expect.poll(async () => (await rowsOf(email, "subjects")).map((s) => s.title)).toContain("Shared with me");
  await mate.goto(url);
  await expect(mate.getByRole("button", { name: "Open my copy" })).toBeVisible();

  await page.getByRole("button", { name: "Stop sharing" }).click();
  await expect(page.getByText("The link no longer works.", { exact: false })).toBeVisible();
  await mate.goto(url);
  await expect(mate.getByText("This link doesn't work any more")).toBeVisible();
});
