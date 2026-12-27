import { brandImageUrl } from "./api";
import type { RememberedBrand } from "./theme";

// The installed app (home screen, taskbar, app list) carries the school's short name and icon.
// When a school has a favicon or logo (System > Institution), the page swaps in a manifest of
// its own with square icons drawn from that image, so any shape of logo installs cleanly.
// Schools without branding keep public/manifest.webmanifest and School Desk's icons.
const SIZES = [192, 512] as const;
const made = new Map<string, Promise<Record<number, string> | null>>();

function load(src: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    // Read back through a canvas, so the image must come with CORS (the API allows it).
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
// The image centred on white with a margin, so nothing is cut off by round or squircle masks.
function draw(img: HTMLImageElement, size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  const room = size * 0.76,
    scale = Math.min(room / img.naturalWidth, room / img.naturalHeight),
    w = img.naturalWidth * scale,
    h = img.naturalHeight * scale;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
  return canvas.toDataURL("image/png");
}
// A favicon is made to be an icon, so it wins unless it is too small to scale up well.
async function icons(brand: NonNullable<RememberedBrand>) {
  const { school, brand: b } = brand;
  const [favicon, logo] = await Promise.all([
    b.favicon ? load(brandImageUrl(school, "favicon", b.version)) : null,
    b.logo ? load(brandImageUrl(school, "logo", b.version)) : null,
  ]);
  const big = (i: HTMLImageElement | null) => i && Math.min(i.naturalWidth, i.naturalHeight) >= 128;
  const img = big(favicon) ? favicon : (logo ?? favicon);
  if (!img) return null;
  try {
    return Object.fromEntries([...SIZES, 180].map((n) => [n, draw(img, n)]));
  } catch {
    return null;
  }
}

function setLink(rel: string, href: string) {
  const link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!link) return;
  link.dataset.default ??= link.getAttribute("href") ?? "";
  link.href = href || link.dataset.default;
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

export async function applyInstallBrand(brand: RememberedBrand) {
  const b = brand?.brand;
  if (!brand || !b || !(b.shortName || b.logo || b.favicon)) {
    setLink("manifest", "");
    setLink("apple-touch-icon", "");
    setAppTitle("School Desk");
    return;
  }
  const key = `${brand.school}:${b.version}`;
  if (!made.has(key)) made.set(key, icons(brand));
  const drawn = await made.get(key)!;
  const origin = location.origin,
    name = b.name || "School Desk",
    short = (b.shortName || name).slice(0, 30);
  const manifest = {
    id: origin + "/",
    name,
    short_name: short,
    description: `${name}, on School Desk.`,
    start_url: origin + "/",
    scope: origin + "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: drawn
      ? SIZES.map((n) => ({ src: drawn[n], sizes: `${n}x${n}`, type: "image/png", purpose: "any" }))
      : SIZES.map((n) => ({ src: `${origin}/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any" })),
  };
  setLink("manifest", "data:application/manifest+json;charset=utf-8," + encodeURIComponent(JSON.stringify(manifest)));
  setLink("apple-touch-icon", drawn?.[180] ?? "");
  setAppTitle(short);
}
