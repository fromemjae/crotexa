import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { rowsOf } from "./backend";
import { newEmail, signIn, useLocally } from "./helpers";

test("consent comes first, and the legal pages open signed out", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use without an account" }).click();
  await expect(page.getByRole("alert")).toContainText("I agree");
  await page.getByRole("link", { name: "Privacy Notice" }).click();
  await expect(page.getByRole("heading", { name: "Free AI services" })).toBeVisible();
  await expect(page.getByText("privacy@example.com")).toBeVisible();
  await page.goto("/terms");
  await expect(page.getByRole("heading", { name: "AI can be wrong" })).toBeVisible();
});

test("export on one device, import into another account", async ({ page, browser }) => {
  // Playwright's WebKit has no share sheet, so the export arrives as a download.
  await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
  await useLocally(page);
  await page.goto("/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export everything" }).click();
  const file = await (await download).path();
  expect(JSON.parse(await readFile(file, "utf8")).tables.flashcards).toHaveLength(7);

  const email = newEmail("ok");
  const other = await (await browser.newContext({ baseURL: "http://localhost:4173" })).newPage();
  await signIn(other, email);
  await other.goto("/settings");
  const chooser = other.waitForEvent("filechooser");
  await other.getByRole("button", { name: "Import backup" }).click();
  await (await chooser).setFiles({ name: "backup.json", mimeType: "application/json", buffer: await readFile(file) });
  await expect(other.getByText("Backup imported")).toBeVisible();
  await expect.poll(async () => (await rowsOf(email, "flashcards")).length).toBe(14); // both samples, no id clashes
});

test("delete my account needs the typed word, then removes everything", async ({ page }) => {
  const email = newEmail("ok");
  await signIn(page, email);
  await expect.poll(async () => (await rowsOf(email, "flashcards")).length).toBe(7);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete my account" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Delete my account" })).toBeDisabled();
  await dialog.getByLabel("Type DELETE to confirm").fill("delete");
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("button", { name: "Email me a code" })).toBeVisible();
  expect(await rowsOf(email, "flashcards")).toHaveLength(0);
  const left = await page.evaluate(
    () => new Promise<number>((ok) => {
      const open = indexedDB.open("cortexa");
      open.onsuccess = () => {
        const count = open.result.transaction("flashcards").objectStore("flashcards").count();
        count.onsuccess = () => ok(count.result);
      };
    }),
  );
  expect(left).toBe(0);
});

test("getting started, install guide and search", async ({ page }) => {
  await useLocally(page);
  await expect(page.getByText("Getting started")).toBeVisible();
  await page.getByRole("button", { name: "Add Cortexa to your Home Screen" }).click();
  await expect(page.getByRole("dialog").getByText(/Add to Home Screen”/)).toBeVisible();
  await page.getByRole("button", { name: "Got it" }).click();
  await page.getByRole("button", { name: "Hide getting started" }).click();
  await expect(page.getByText("Getting started")).toBeHidden();
  await page.goto("/subjects");
  await page.getByRole("button", { name: "Search your library" }).click();
  await page.getByRole("searchbox", { name: "Search your library" }).fill("calvin stroma");
  await page.getByRole("link", { name: /Where does the Calvin cycle occur/ }).click();
  await expect(page.getByText("Card 1 of 3")).toBeVisible();
});

test.describe("inside Messenger's browser", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22F76 [FBAN/MessengerForiOS;FBAV/500.0]" });
  test("says to open Safari before anything is saved", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Open in Safari")).toBeVisible();
  });
});
