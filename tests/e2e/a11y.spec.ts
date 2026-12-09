import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { openSampleSubject, useLocally } from "./helpers";

/** Accessibility pass (plan §8.I): WCAG 2.2 A + AA rules plus AAA contrast (7:1) on every main screen, in both themes. */
async function check(page: Page, screen: string) {
  await page.waitForTimeout(500); // let transitions settle: half-faded text fails contrast
  const { violations } = await new AxeBuilder({ page }).options({ runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"], rules: { "color-contrast-enhanced": { enabled: true } } }).analyze();
  expect.soft(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.html.slice(0, 160)} ${n.any[0]?.message ?? ""}`).join(" | ")}`), screen).toEqual([]);
}

for (const theme of ["light", "dark"] as const) {
  test(`no axe violations (${theme})`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.addInitScript((t) => localStorage.setItem("cortexa.theme", t), theme);
    await page.goto("/");
    await page.getByRole("button", { name: "Email me a code" }).waitFor();
    await check(page, "sign-in");
    await page.goto("/privacy");
    await check(page, "privacy");
    await useLocally(page);
    await check(page, "today");
    await openSampleSubject(page);
    await check(page, "subject");
    await page.getByRole("link", { name: /The cell/ }).click();
    await page.getByRole("button", { name: "Quiz", exact: true }).waitFor();
    const lesson = new URL(page.url()).pathname;
    await check(page, "lesson");
    await page.getByRole("button", { name: "Quiz", exact: true }).click();
    const sheet = page.getByRole("dialog").last(); // React Native Web wraps every sheet in a dialog of its own
    await sheet.waitFor();
    await check(page, "quiz setup sheet");
    await sheet.getByRole("button", { name: "Start" }).click();
    for (let i = 0; i < 3; i++) {
      const typed = page.getByRole("textbox", { name: "Your answer" });
      await typed.or(page.getByRole("radio").first()).waitFor();
      if (await typed.isVisible()) await typed.fill("Cell membrane");
      else await page.getByRole("radio").first().click();
      const submit = page.getByRole("button", { name: "Check answer" });
      if (await submit.isVisible()) await submit.click();
      if (i === 0) await check(page, "quiz");
      await page.getByRole("button", { name: /Next question|See results/ }).click();
    }
    await page.getByLabel(/Score \d+ percent/).waitFor();
    await check(page, "quiz results");
    for (const part of ["reviewer", "cards", "questions", "source"]) {
      await page.goto(`${lesson}/${part}`);
      await page.getByRole("button", { name: /Back/ }).first().waitFor();
      await check(page, part);
    }
    await page.goto("/subjects");
    await openSampleSubject(page); // now with the heatmap and score trend
    await check(page, "subject with results");
    for (const path of ["subjects", "progress", "settings", "search", "review"]) {
      await page.goto(`/${path}`);
      await check(page, path);
    }
    await page.getByRole("button", { name: "Show answer" }).click();
    await check(page, "review, answer shown");
  });
}

test("every screen has its own title and one main heading", async ({ page }) => {
  await useLocally(page);
  for (const [path, title] of [["", "Dashboard"], ["subjects", "Subjects"], ["progress", "Progress"], ["settings", "Settings"], ["privacy", "Privacy Notice"]]) {
    await page.goto(`/${path}`);
    await expect(page).toHaveTitle(`${title} · Cortexa`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title!);
  }
  await page.goto("/");
  await openSampleSubject(page);
  await expect(page).toHaveTitle(/^Sample: Intro to Biology/);
  await page.goBack();
  await expect(page).toHaveTitle("Dashboard · Cortexa");
});

test("link cards open with Enter", async ({ page }) => {
  await useLocally(page);
  await page.goto("/progress");
  await page.getByRole("link", { name: /Sample/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: /The cell/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: /^Flashcards/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveTitle("Flashcards: The cell · Cortexa");
});

test("choices work with the arrow keys", async ({ page }) => {
  await useLocally(page);
  await page.goto("/settings");
  const theme = page.getByRole("radiogroup", { name: "Theme" });
  await theme.getByRole("radio", { name: "System" }).focus();
  await page.keyboard.press("ArrowLeft"); // wraps to the last one
  await expect(theme.getByRole("radio", { name: "Dark" })).toBeFocused();
  await expect(theme.getByRole("radio", { name: "Dark" })).toBeChecked();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(theme.locator('[role="radio"][tabindex="0"]')).toHaveCount(1);
});

test("larger text fits the phone without sideways scrolling", async ({ page }) => {
  await useLocally(page);
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Larger" }).click();
  for (const path of ["", "subjects", "progress", "settings", "review"]) {
    await page.goto(`/${path}`);
    await page.waitForTimeout(400);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(wide, `/${path}`).toBeLessThanOrEqual(0);
    const spilling = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[role="button"], [role="radio"], [role="switch"]')]
        .filter((el) => {
          const card = el.parentElement?.closest(".border")?.getBoundingClientRect();
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.right > window.innerWidth + 1 || (card !== undefined && r.right > card.right + 1));
        })
        .map((el) => el.textContent || el.ariaLabel),
    );
    expect(spilling, `controls outside their card on /${path}`).toEqual([]);
  }
  await expect(page.locator("html")).toHaveAttribute("data-text", "larger");
});
