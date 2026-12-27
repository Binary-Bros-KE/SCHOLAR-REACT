import { mkdir } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
try {
  await page.goto(process.env.SCHOLAR_REVIEW_ORIGIN ?? "http://127.0.0.1:5173");
  await page.getByLabel("Email address").waitFor();
  const show = async (message) =>
    page.evaluate(async (text) => {
      const { notify } = await import("/src/lib/notifications.ts");
      notify.info(text);
    }, message);
  const visible = async (message) => {
    const bar = page.locator(".scholar-toast").filter({ hasText: message });
    await expect(bar).toBeVisible();
    await expect(bar).toHaveCSS("opacity", "1");
    await page.waitForFunction((text) => {
      const e = [...document.querySelectorAll(".scholar-toast")].find((x) =>
        x.textContent.includes(text),
      );
      const r = e?.getBoundingClientRect();
      return (
        r &&
        Math.abs(r.top - 12) < 1 &&
        r.height > 20 &&
        Math.abs(r.right - innerWidth + 12) < 1
      );
    }, message);
    return bar;
  };
  await show("First visible notification");
  let bar = await visible("First visible notification");
  await bar.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(bar).toHaveCount(0);
  await show("Second visible notification");
  bar = await visible("Second visible notification");
  await bar.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(bar).toHaveCount(0);
  await page.evaluate(() => {
    const d = document.createElement("dialog");
    d.id = "toast-layer-test";
    d.innerHTML = "<button>Modal button</button>";
    Object.assign(d.style, {
      inset: "0",
      margin: "0",
      width: "100vw",
      height: "100vh",
      maxWidth: "none",
      maxHeight: "none",
      zIndex: "2147483647",
    });
    document.body.append(d);
    d.showModal();
  });
  await show("Visible above the modal");
  bar = await visible("Visible above the modal");
  assert.ok(
    await bar.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return e.contains(
        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
      );
    }),
  );
  await mkdir("dist/ui-review", { recursive: true });
  await page.screenshot({ path: "dist/ui-review/toast-opacity-fixed.png" });
  await bar.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(bar).toHaveCount(0);
  await page.evaluate(() =>
    document.getElementById("toast-layer-test").remove(),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await show("Visible on mobile");
  await visible("Visible on mobile");
  console.log(
    "Visible opacity, nonzero height, repeated notifications, top-right placement, modal stacking and mobile passed.",
  );
} finally {
  await browser.close();
}
