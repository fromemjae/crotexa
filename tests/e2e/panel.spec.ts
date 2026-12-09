import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { rowsOf } from "./backend";
import { newEmail, signIn, useLocally } from "./helpers";

const desktop = { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 };
const main = (page: Page) => page.getByRole("main").first();
const left = async (page: Page) => Math.round((await main(page).boundingBox())!.x);
/** Records slides as they start, so a slow machine can't miss a 320 ms animation. */
const watchSlides = (page: Page) =>
  page.addInitScript(() => {
    const animate = Element.prototype.animate;
    const w = window as unknown as { slides: string[] };
    w.slides = [];
    Element.prototype.animate = function (frames, options) {
      w.slides.push(JSON.stringify(frames));
      return animate.call(this, frames, options);
    };
  });
const slides = (page: Page) => page.evaluate(() => (window as unknown as { slides: string[] }).slides);
const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 200)}`);

test.describe("docked side panel", () => {
  test.use(desktop);

  test("collapses with a slide, remembers it, and works from the keyboard", async ({ page }) => {
    await watchSlides(page);
    await useLocally(page);
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("tablist")).toBeHidden(); // one navigation at a time
    expect(await left(page)).toBe(256);

    const collapse = page.getByRole("button", { name: "Collapse side panel" });
    await expect(collapse).toHaveAttribute("aria-expanded", "true");
    await collapse.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => left(page)).toBe(72);
    expect(await slides(page)).toEqual([JSON.stringify([{ transform: "translateX(184px)" }, { transform: "translateX(0)" }])]);
    const expand = page.getByRole("button", { name: "Expand side panel" });
    await expect(expand).toBeFocused();
    await expect(nav.getByRole("link", { name: /Sample/ })).toBeHidden(); // and out of the tab order
    await expect(nav.getByRole("link", { name: "Progress" })).toHaveAttribute("title", "Progress");

    await page.reload();
    await expect(expand).toBeVisible();
    expect(await left(page)).toBe(72);

    await nav.getByRole("link", { name: "Progress" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/progress$/);
    await expect(nav.getByRole("link", { name: "Progress" })).toHaveAttribute("aria-current", "page");
  });

  test("stays beside subjects, steps aside for a review, and tabs don't pile up", async ({ page }) => {
    await useLocally(page);
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: /Sample/ }).click();
    await expect(page.getByText("Lessons", { exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: /Sample/ })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Dashboard" }).click();
    await expect(page.getByRole("button", { name: "Start review" })).toHaveCount(1);
    await page.getByRole("button", { name: "Start review" }).click();
    await expect(page.getByRole("button", { name: "Show answer" })).toBeVisible();
    await expect(nav).toBeHidden();
    await page.getByRole("button", { name: "End review" }).click();
    await expect(nav).toBeVisible();
  });

  test("shows who is signed in, and follows a name change", async ({ page }) => {
    const email = newEmail("ok");
    await signIn(page, email);
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByText("Test", { exact: true })).toBeVisible(); // the profile's name
    await nav.getByRole("link", { name: /^Test / }).click();
    await page.getByLabel("Your name").fill("Maya Santos");
    await page.getByRole("button", { name: "Save name" }).click();
    await expect(page.getByText("Name saved.")).toBeVisible();
    await expect(nav.getByText("Maya Santos")).toBeVisible();
    await expect.poll(async () => (await rowsOf(email, "profiles"))[0]?.display_name).toBe("Maya Santos");
    await page.waitForTimeout(500);
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Collapse side panel" }).click();
    await expect(nav.getByRole("link", { name: /^Maya Santos/ })).toBeVisible();
  });

  test("no account, no name; a skip link jumps past the panel", async ({ page }) => {
    await useLocally(page);
    await expect(page.getByRole("navigation", { name: "Main" }).locator('a[href="/settings"]')).toHaveCount(1); // only the Settings link
    const skip = page.getByRole("button", { name: "Skip to main content" });
    await expect(skip).not.toBeInViewport();
    await skip.focus();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(main(page)).toBeFocused();
  });

  test("reduced motion moves the page at once", async ({ page }) => {
    await watchSlides(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await useLocally(page);
    await page.getByRole("button", { name: "Collapse side panel" }).click();
    await expect.poll(() => left(page)).toBe(72);
    expect(await slides(page)).toEqual([]);
  });

  for (const theme of ["light", "dark"] as const) {
    test(`no axe violations, open and collapsed (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("cortexa.theme", t), theme);
      await useLocally(page);
      await page.waitForTimeout(500);
      expect(await axe(page)).toEqual([]);
      await page.getByRole("button", { name: "Collapse side panel" }).click();
      await page.waitForTimeout(500);
      expect(await axe(page)).toEqual([]);
    });
  }
});

test("on a phone the panel is a drawer that returns focus when it closes", async ({ page }) => {
  await useLocally(page);
  await expect(page.getByRole("tablist")).toBeVisible();
  const open = page.getByRole("button", { name: "Open side panel" });
  const drawer = page.getByRole("dialog", { name: "Side panel" });
  await open.focus();
  await page.keyboard.press("Enter");
  await expect(drawer).toBeVisible();
  await page.waitForTimeout(500);
  expect(await axe(page)).toEqual([]);
  await expect(drawer.getByRole("button", { name: "Close side panel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(open).toBeFocused();

  await open.click();
  await drawer.getByRole("link", { name: "Progress" }).click();
  await expect(page).toHaveURL(/\/progress$/);
  await expect(drawer).toBeHidden();
});

test("the dashboard fits every width", async ({ page }) => {
  await useLocally(page);
  for (const width of [320, 375, 768, 1023, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width}px`).toBeLessThanOrEqual(0);
    await expect(page.getByRole("tablist")).toBeVisible({ visible: width < 1024 });
    const cut = await page.getByRole("tablist").getByText("Dashboard").evaluateAll((els) => els.some((el) => el.scrollWidth > el.clientWidth));
    expect(cut, `tab label cut off at ${width}px`).toBe(false);
  }
});
