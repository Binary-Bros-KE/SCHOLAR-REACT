export type Theme = {
  primary: string;
  accent: string;
  background: string;
  surface: string;
  font: string;
};
// signInImage: version of the school's own sign-in photo; null means the default photo.
// brand: the school's name, short name and whether it uploaded a logo/favicon (System > Institution).
export type SchoolBrand = { version: number; name: string; shortName: string; logo: boolean; favicon: boolean };
export type AppearanceRecord = { version: number; theme: Theme; signInImage?: number | null; brand?: SchoolBrand | null };
export const DEFAULT_THEME: Theme = {
  primary: "#003e7c",
  accent: "#00a0ac",
  background: "#f5f8f6",
  surface: "#ffffff",
  font: "poppins",
};
export const FONT_OPTIONS = [
  { id: "jost", name: "Jost", family: '"Jost", "Segoe UI", sans-serif' },
  { id: "inter", name: "Inter", family: '"Inter", "Segoe UI", sans-serif' },
  {
    id: "poppins",
    name: "Poppins",
    family: '"Poppins", "Segoe UI", sans-serif',
  },
  {
    id: "manrope",
    name: "Manrope",
    family: '"Manrope", "Segoe UI", sans-serif',
  },
  {
    id: "dm-sans",
    name: "DM Sans",
    family: '"DM Sans", "Segoe UI", sans-serif',
  },
  {
    id: "space-grotesk",
    name: "Space Grotesk",
    family: '"Space Grotesk", "Segoe UI", sans-serif',
  },
  {
    id: "playfair-display",
    name: "Playfair Display",
    family: '"Playfair Display", Georgia, serif',
  },
  {
    id: "space-mono",
    name: "Space Mono",
    family: '"Space Mono", Consolas, monospace',
  },
];
export function validTheme(t: Theme) {
  return (
    t &&
    ["primary", "accent", "background", "surface"].every((k) =>
      /^#[a-f0-9]{6}$/i.test(t[k as keyof Theme]),
    ) &&
    FONT_OPTIONS.some((f) => f.id === t.font)
  );
}
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export function mix(a: string, b: string, amount: number) {
  const x = rgb(a),
    y = rgb(b);
  return (
    "#" +
    x
      .map((v, i) =>
        Math.round(v + (y[i] - v) * amount)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
const luminance = (color: string) =>
  rgb(color)
    .map((c) => {
      const n = c / 255;
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
    })
    .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
export function contrast(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export const onColor = (color: string) => {
  const candidate =
    contrast(color, "#ffffff") >= contrast(color, "#111827")
      ? "#ffffff"
      : "#111827";
  return contrast(color, candidate) >= 4.5 ? candidate : "#000000";
};
function readable(color: string, surface: string) {
  const target = onColor(surface);
  for (let n = 0; n <= 20; n++) {
    const c = mix(color, target, n / 20);
    if (contrast(c, surface) >= 4.5) return c;
  }
  return target;
}
export function themeTokens(input: Theme) {
  const t = validTheme(input) ? input : DEFAULT_THEME;
  const text = onColor(t.surface),
    backgroundText = onColor(t.background),
    sidebar = mix(t.primary, "#000000", 0.68),
    sidebarText = onColor(sidebar),
    // The sign-in form is a sheet of paper: warm cream on light themes, a lifted sheet on dark ones.
    paper = luminance(t.surface) < 0.2 ? mix(t.surface, "#ffffff", 0.07) : mix(t.surface, "#f5ead2", 0.75),
    paperText = onColor(paper);
  return {
    "--color-primary": t.primary,
    "--color-on-primary": onColor(t.primary),
    "--color-primary-hover": mix(
      t.primary,
      onColor(t.primary) === "#ffffff" ? "#000000" : "#ffffff",
      0.14,
    ),
    "--color-primary-text": readable(t.primary, t.surface),
    "--color-primary-soft": mix(t.surface, t.primary, 0.1),
    "--color-accent": t.accent,
    "--color-on-accent": onColor(t.accent),
    "--color-accent-text": readable(t.accent, t.surface),
    "--color-accent-soft": mix(t.surface, t.accent, 0.12),
    "--color-background": t.background,
    "--color-background-text": backgroundText,
    "--color-surface": t.surface,
    "--color-surface-alt": mix(t.surface, t.primary, 0.04),
    "--color-text": text,
    "--color-secondary": readable(mix(t.surface, text, 0.62), t.surface),
    "--color-border": mix(t.surface, text, 0.18),
    "--color-focus": readable(t.primary, t.surface),
    "--color-sidebar": sidebar,
    "--color-sidebar-text": sidebarText,
    "--color-sidebar-muted": readable(mix(sidebar, sidebarText, 0.72), sidebar),
    "--color-sidebar-line": mix(sidebar, sidebarText, 0.27),
    "--color-sidebar-hover": mix(sidebar, sidebarText, 0.08),
    "--color-sidebar-active": t.primary,
    "--color-sidebar-active-text": onColor(t.primary),
    "--color-danger": "#b42318",
    "--color-on-danger": onColor("#b42318"),
    "--color-danger-text": readable("#b42318", t.surface),
    "--color-danger-soft": mix(t.surface, "#b42318", 0.08),
    "--color-warning": "#b77908",
    "--color-warning-text": readable("#b77908", t.surface),
    "--color-warning-soft": mix(t.surface, "#b77908", 0.1),
    "--color-success": "#067647",
    "--color-success-text": readable("#067647", t.surface),
    "--color-success-soft": mix(t.surface, "#067647", 0.08),
    "--color-info": "#175cd3",
    "--color-info-text": readable("#175cd3", t.surface),
    "--color-info-soft": mix(t.surface, "#175cd3", 0.08),
    // The School Desk icon has fixed navy and teal colours, so its tile stays white in every theme.
    "--color-logo-tile": "#ffffff",
    "--color-paper": paper,
    "--color-paper-text": paperText,
    "--color-paper-muted": readable(mix(paper, paperText, 0.62), paper),
    "--color-paper-line": mix(paper, t.primary, 0.13),
    "--color-paper-rule": mix(paper, paperText, 0.34),
    "--color-shadow": mix(t.primary, "#000000", 0.8) + "22",
    "--color-overlay": mix(t.primary, "#000000", 0.8) + "66",
    "--font-body": FONT_OPTIONS.find((f) => f.id === t.font)!.family,
  };
}
// Colors only (no school data), so the sign-in screen can match the last school used here.
const LAST_THEME_KEY = "scholar:last-theme";
export function rememberTheme(theme: Theme) {
  try {
    localStorage.setItem(LAST_THEME_KEY, JSON.stringify(theme));
  } catch {}
}
export function rememberedTheme(): Theme {
  try {
    const t = JSON.parse(localStorage.getItem(LAST_THEME_KEY) ?? "null");
    if (validTheme(t)) return t;
  } catch {}
  return DEFAULT_THEME;
}
// The sign-in page can also show the last school's own photo (just its id and version).
export type SignInPhoto = { school: string; version: number } | null;
const LAST_PHOTO_KEY = "scholar:last-sign-in-photo";
export function rememberSignInPhoto(photo: SignInPhoto) {
  try {
    if (photo) localStorage.setItem(LAST_PHOTO_KEY, JSON.stringify(photo));
    else localStorage.removeItem(LAST_PHOTO_KEY);
  } catch {}
}
export function rememberedSignInPhoto(): SignInPhoto {
  try {
    const p = JSON.parse(localStorage.getItem(LAST_PHOTO_KEY) ?? "null");
    if (p && /^[0-9a-f-]{36}$/i.test(p.school) && Number.isSafeInteger(p.version)) return p;
  } catch {}
  return null;
}
// And the last school's brand (name, logo), so its sign-in page looks like the school.
const LAST_BRAND_KEY = "scholar:last-brand";
export type RememberedBrand = { school: string; brand: SchoolBrand } | null;
export function rememberBrand(value: RememberedBrand) {
  try {
    if (value) localStorage.setItem(LAST_BRAND_KEY, JSON.stringify(value));
    else localStorage.removeItem(LAST_BRAND_KEY);
  } catch {}
}
export function rememberedBrand(): RememberedBrand {
  try {
    const r = JSON.parse(localStorage.getItem(LAST_BRAND_KEY) ?? "null");
    if (r && /^[0-9a-f-]{36}$/i.test(r.school) && r.brand && Number.isSafeInteger(r.brand.version) && typeof r.brand.name === "string")
      return r;
  } catch {}
  return null;
}
export function applyTheme(theme: Theme) {
  theme = validTheme(theme) ? theme : DEFAULT_THEME;
  for (const [key, value] of Object.entries(themeTokens(theme)))
    document.documentElement.style.setProperty(key, value);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", themeTokens(theme)["--color-sidebar"]);
  document.documentElement.style.colorScheme =
    luminance(theme.surface) < 0.2 ? "dark" : "light";
}
