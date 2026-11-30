import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { themeTokens, DEFAULT_THEME, contrast } from "../src/lib/theme.ts";
// Protect readable foregrounds even for custom colors at luminance boundaries.
const colors = [
  "#ffffff",
  "#000000",
  "#777777",
  "#787878",
  "#ffff00",
  "#0000ff",
  "#ff0000",
  "#1f2937",
];
for (const primary of colors)
  for (const surface of colors) {
    const t = themeTokens({
      ...DEFAULT_THEME,
      primary,
      accent: primary,
      surface,
      background: surface,
    });
    for (const [foreground, background] of [
      ["on-primary", "primary"],
      ["on-accent", "accent"],
      ["text", "surface"],
      ["secondary", "surface"],
      ["primary-text", "surface"],
      ["accent-text", "surface"],
      ["sidebar-text", "sidebar"],
      ["sidebar-muted", "sidebar"],
      ["background-text", "background"],
    ])
      assert.ok(
        contrast(t["--color-" + foreground], t["--color-" + background]) >= 4.5,
        `${foreground} on ${background}: ${primary}/${surface}`,
      );
  }
const css = readFileSync("src/styles.css", "utf8");
assert.doesNotMatch(
  css,
  /#[a-f0-9]{3,8}\b|(?:^|\n)\s*(?:color|background(?:-color)?):\s*(?:white|black)\b/i,
  "Components must use semantic theme colors",
);
function check(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = dir + "/" + e.name;
    if (e.isDirectory()) check(p);
    else if (/\.tsx$/.test(p) && !p.endsWith("/Appearance.tsx"))
      assert.doesNotMatch(
        readFileSync(p, "utf8"),
        /#[a-f0-9]{6}\b/i,
        `${p} must use semantic colors`,
      );
  }
}
check("src");
console.log("Theme foreground contrast and semantic color boundaries passed.");
