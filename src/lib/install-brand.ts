import { apiUrl } from "./api";
import type { RememberedBrand } from "./theme";

// The installed app (home screen, taskbar, app list) carries the school's short name and icon.
// On a school's own address, a school with a favicon or logo (System > Institution) gets its own
// manifest and square icons from the API at plain public URLs, which Android fetches to build a
// real installed app. Elsewhere, and for schools without branding, public/manifest.webmanifest
// and School Desk's icons stay.
function setLink(rel: string, href: string) {
  const link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!link) return;
  link.dataset.default ??= link.getAttribute("href") ?? "";
  const next = href || link.dataset.default;
  if (link.getAttribute("href") !== next) link.href = next;
}
function setAppTitle(title: string) {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "apple-mobile-web-app-title";
    document.head.append(meta);
  }
  meta.content = title;
}

export function applyInstallBrand(brand: RememberedBrand, tenantId: string | null) {
  const b = brand?.brand;
  if (!brand || !b || brand.school !== tenantId || !(b.logo || b.favicon)) {
    setLink("manifest", "");
    setLink("apple-touch-icon", "");
    setAppTitle("School Desk");
    return;
  }
  const q = (extra: Record<string, string>) => new URLSearchParams({ school: brand.school, v: String(b.version), ...extra });
  setLink("manifest", apiUrl("/web/public/manifest?" + q({})));
  setLink("apple-touch-icon", apiUrl("/web/public/app-icon?" + q({ size: "192" })));
  setAppTitle((b.shortName || b.name || "School Desk").slice(0, 30));
}
