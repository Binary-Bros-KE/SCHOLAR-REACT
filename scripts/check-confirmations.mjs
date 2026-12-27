import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
try {
  await page.goto(process.env.SCHOLAR_REVIEW_ORIGIN ?? "http://127.0.0.1:5173");
  await page.getByLabel("Email address").waitFor();
  await page.evaluate(async () => {
    await import("/scripts/confirmation-harness.tsx");
  });
  const ask = async (options) =>
    page.evaluate((o) => window.confirmationReview.ask(o), options);
  const answers = async (expected) =>
    expect
      .poll(() => page.evaluate(() => window.confirmationReview.results))
      .toEqual(expected);
  const options = {
    title: "Archive course?",
    message:
      "Are you sure you want to archive this course? Existing records are kept.",
    confirmLabel: "Archive course",
    cancelLabel: "Keep course",
    variant: "danger",
  };
  await ask(options);
  let modal = page.getByRole("alertdialog", { name: "Archive course?" });
  await expect(modal).toBeVisible();
  await expect(
    modal.getByRole("button", { name: "Keep course" }),
  ).toBeFocused();
  await modal.getByRole("button", { name: "Keep course" }).click();
  await answers([false]);
  await ask(options);
  await page.keyboard.press("Escape");
  await answers([false, false]);
  await ask(options);
  await modal.waitFor();
  await page.mouse.click(4, 4);
  await answers([false, false, false]);
  await ask(options);
  await modal
    .getByRole("button", { name: "Archive course", exact: true })
    .click();
  await answers([false, false, false, true]);
  await page.evaluate(() => {
    window.confirmationReview.ask({
      title: "First queued request",
      message: "First request",
      confirmLabel: "Proceed",
    });
    window.confirmationReview.ask({
      title: "Second queued request",
      message: "Second request",
      cancelLabel: "No thanks",
    });
  });
  await page
    .getByRole("alertdialog", { name: "First queued request" })
    .getByRole("button", { name: "Proceed" })
    .click();
  await page
    .getByRole("alertdialog", { name: "Second queued request" })
    .getByRole("button", { name: "No thanks" })
    .click();
  await answers([false, false, false, true, true, false]);
  await page.evaluate(async () => {
    const { applyTheme, DEFAULT_THEME } = await import("/src/lib/theme.ts");
    applyTheme({
      ...DEFAULT_THEME,
      primary: "#6f4527",
      surface: "#1f2937",
      font: "inter",
    });
  });
  await ask(options);
  await expect(modal).toHaveCSS("background-color", "rgb(31, 41, 55)");
  await expect(modal).toHaveCSS("font-family", /Inter/);
  await page.evaluate(async () => {
    const { notify } = await import("/src/lib/notifications.ts");
    notify.info("Confirmation notification preview");
  });
  await expect(page.locator(".scholar-toast")).toHaveCSS("opacity", "1");
  await page
    .locator(".scholar-toast")
    .getByRole("button", { name: "Dismiss notification" })
    .click();
  await expect(modal).toBeVisible();
  await mkdir("dist/ui-review", { recursive: true });
  await page.screenshot({ path: "dist/ui-review/confirmation-themed.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const box = await modal.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390);
  await page.screenshot({ path: "dist/ui-review/confirmation-mobile.png" });
  await page.evaluate(() => window.confirmationReview.unmount());
  await answers([false, false, false, true, true, false, false]);
  await expect(modal).not.toBeVisible();
  console.log(
    "Confirm/cancel booleans, Escape/backdrop, queue, focus, caller cleanup, theme, mobile and toaster layering passed.",
  );
} finally {
  await browser.close();
}
