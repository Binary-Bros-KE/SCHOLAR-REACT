import { useFeedback } from "../lib/notifications";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { request, ApiError, errorMessage, signInPhotoUrl, type Choice } from "../lib/api";
import {
  DEFAULT_THEME,
  FONT_OPTIONS,
  validTheme,
  onColor,
  type Theme,
  type AppearanceRecord,
} from "../lib/theme";
const brands = [
  "#003e7c",
  "#1c75d8",
  "#169b62",
  "#6f4527",
  "#514373",
  "#be5809",
  "#25292f",
];
const accents = ["#00a0ac", "#f2c14e", "#ef7d57", "#3a86ff", "#d6336c", "#43a047"];
// Photos are resized in the browser to at most 2400px and sent as JPEG under the server's 2.5 MB limit.
async function photoForUpload(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height)),
    canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.86, 0.78, 0.68, 0.58]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (blob && blob.size <= 2400000) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return { contentType: "image/jpeg", data: btoa(binary) };
    }
  }
  throw new ApiError(413, "SIGN_IN_IMAGE_TOO_LARGE");
}
export function Appearance({
  choice,
  csrf,
  onPreview,
  onSaved,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onPreview: (theme: Theme | null) => void;
  onSaved: (record: AppearanceRecord) => void;
  onAccessDenied: () => void;
}) {
  const [saved, setSaved] = useState<AppearanceRecord | null>(null),
    [draft, setDraft] = useState<Theme>(DEFAULT_THEME),
    [canManage, setCanManage] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [pending, setPending] = useState<{
      operationId: string;
      version: number;
      theme: Theme;
    } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  useFeedback(error, notice);
  const previewRef = useRef(onPreview);
  previewRef.current = onPreview;
  const q = new URLSearchParams({
    schoolId: choice.schoolId,
    workspace: choice.workspace,
    legacy: String(choice.legacy),
  }).toString();
  function failure(e: unknown) {
    setError(errorMessage(e));
    if (e instanceof ApiError && [401, 403, 423].includes(e.status))
      onAccessDenied();
  }
  async function load(signal?: AbortSignal) {
    const r = await request<AppearanceRecord & { canManage: boolean }>(
      "/web/appearance?" + q,
      { signal: signal ?? AbortSignal.timeout(15000) },
    );
    setSaved(r);
    setDraft(r.theme);
    setCanManage(r.canManage);
    onSaved(r);
    return r;
  }
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    void load(AbortSignal.any([c.signal, AbortSignal.timeout(15000)]))
      .catch((e) => {
        if (!c.signal.aborted) failure(e);
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => {
      c.abort();
      previewRef.current(null);
    };
  }, [q]);
  useEffect(() => {
    if (saved && validTheme(draft)) onPreview(draft);
  }, [draft, saved, onPreview]);
  const valid = validTheme(draft),
    dirty =
      saved &&
      Object.keys(DEFAULT_THEME).some(
        (k) => saved.theme[k as keyof Theme] !== draft[k as keyof Theme],
      );
  const disabled = busy || !canManage || !!pending;
  async function save(e?: FormEvent) {
    e?.preventDefault();
    if (!saved || !valid) return;
    const body = pending ?? {
      operationId: crypto.randomUUID(),
      version: saved.version,
      theme: draft,
    };
    setPending(body);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request<AppearanceRecord>(
        "/web/appearance/commands?" + q,
        { method: "POST", csrf, body, signal: AbortSignal.timeout(15000) },
      );
      // The theme command returns only the theme, so keep the photo version.
      const next = { ...saved, ...result };
      setSaved(next);
      setDraft(next.theme);
      onSaved(next);
      setPending(null);
      setNotice(
        "School theme saved. Other users receive it on their next refresh.",
      );
    } catch (e) {
      failure(e);
      if (e instanceof ApiError && e.status < 500) {
        setPending(null);
        if (e.code === "STALE_APPEARANCE")
          setNotice(
            "Your preview has not been saved. Reload the saved theme before making another change.",
          );
      }
    } finally {
      setBusy(false);
    }
  }
  async function savePhoto(file: File | null) {
    if (!saved) return;
    setPhotoBusy(true);
    setError("");
    setNotice("");
    try {
      const image = file ? await photoForUpload(file) : null;
      const result = await request<{ signInImage: number | null }>("/web/appearance/sign-in-image?" + q, {
        method: "POST",
        csrf,
        body: { operationId: crypto.randomUUID(), image },
        signal: AbortSignal.timeout(60000),
      });
      const next = { ...saved, signInImage: result.signInImage };
      setSaved(next);
      onSaved(next);
      setNotice(file ? "Sign-in photo saved. It shows on the sign-in page now." : "The default sign-in photo is back.");
    } catch (e) {
      if (e instanceof ApiError) failure(e);
      else setError("This photo couldn't be read. Choose a JPEG, PNG or WebP photo.");
    } finally {
      setPhotoBusy(false);
    }
  }
  function colorSection(
    key: "primary" | "accent" | "background" | "surface",
    title: string,
    description: string,
    presets: string[],
  ) {
    return (
      <section className="appearance-section">
        <h3>{title}</h3>
        <p className="text-secondary">{description}</p>
        <div className="appearance-colors">
          {presets.map((color) => (
            <button
              key={color}
              type="button"
              className="appearance-swatch"
              aria-label={title + " " + color}
              aria-pressed={draft[key] === color}
              style={{ backgroundColor: color, color: onColor(color) }}
              disabled={disabled}
              onClick={() => {
                setDraft({ ...draft, [key]: color });
                setNotice("");
              }}
            >
              {draft[key] === color ? "✓" : ""}
            </button>
          ))}
          <label className="appearance-picker">
            <span className="sr-only">{title} picker</span>
            <input
              type="color"
              aria-label={title + " picker"}
              value={
                /^#[0-9a-f]{6}$/i.test(draft[key]) ? draft[key] : "#ffffff"
              }
              disabled={disabled}
              onChange={(e) => {
                setDraft({ ...draft, [key]: e.target.value });
                setNotice("");
              }}
            />
          </label>
          <label className="appearance-hex">
            <span className="sr-only">{title} hex value</span>
            <input
              aria-label={title + " hex value"}
              value={draft[key]}
              pattern="#[a-fA-F0-9]{6}"
              maxLength={7}
              required
              disabled={disabled}
              spellCheck={false}
              onChange={(e) => {
                setDraft({ ...draft, [key]: e.target.value.toLowerCase() });
                setNotice("");
              }}
            />
          </label>
        </div>
      </section>
    );
  }
  return (
    <section
      className="institution-feature appearance-feature"
      aria-label="School appearance"
    >
      <div className="panel appearance-panel">
        <header className="appearance-intro">
          <h2>Appearance</h2>
          <p className="text-secondary">
            Make School Desk feel like your school. Preview changes throughout the
            app, then save them for everyone.
          </p>
        </header>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        {!saved && (
          <p role="status">
            {busy
              ? "Loading school theme…"
              : "The school theme could not be loaded."}
          </p>
        )}
        {saved && (
          <form onSubmit={(e) => void save(e)}>
            {colorSection(
              "primary",
              "Brand color",
              "Drives navigation, buttons, links and active states as one consistent color family.",
              brands,
            )}
            {colorSection(
              "accent",
              "Accent color",
              "Highlights on the sign-in page, badges and supporting accents. Choose a color that stands apart from the brand color.",
              accents,
            )}
            <section className="appearance-section">
              <h3>Font</h3>
              <p className="text-secondary">
                Applies to headings, body text, forms and navigation. Fonts are
                included with School Desk.
              </p>
              <div className="appearance-fonts">
                {FONT_OPTIONS.map((font) => (
                  <button
                    type="button"
                    key={font.id}
                    className={
                      "appearance-font" +
                      (draft.font === font.id ? " selected" : "")
                    }
                    style={{ fontFamily: font.family }}
                    aria-pressed={draft.font === font.id}
                    disabled={disabled}
                    onClick={() => {
                      setDraft({ ...draft, font: font.id });
                      setNotice("");
                    }}
                  >
                    {font.name}
                    {font.id === DEFAULT_THEME.font ? " (Default)" : ""}
                    <span aria-hidden="true">
                      {draft.font === font.id ? "✓" : ""}
                    </span>
                  </button>
                ))}
              </div>
            </section>
            {colorSection(
              "background",
              "Page background",
              "The canvas behind pages and panels.",
              ["#f5f8f6", "#f4f5f8", "#faf7f0", "#111827"],
            )}
            {colorSection(
              "surface",
              "Cards & lists",
              "Background for cards, tables, forms and menus. Text contrast is generated automatically.",
              ["#ffffff", "#fcfaf5", "#f0f3f8", "#1f2937"],
            )}
            <section className="appearance-section">
              <h3>Theme preview</h3>
              <div className="appearance-preview bg-background">
                <div className="appearance-preview-heading">
                  <strong className="text-primary">
                    Your school, your style
                  </strong>
                  <span className="appearance-badge bg-accent text-on-accent">
                    Active
                  </span>
                </div>
                <div className="appearance-preview-card bg-surface border-theme">
                  <p>Buttons, panels and text share the same theme.</p>
                  <p className="text-secondary">
                    Secondary text stays readable.
                  </p>
                  <div className="appearance-preview-actions">
                    <button
                      type="button"
                      className="bg-primary text-on-primary"
                    >
                      Primary action
                    </button>
                    <button type="button" className="secondary">
                      Secondary action
                    </button>
                  </div>
                </div>
              </div>
            </section>
            <footer className="appearance-footer">
              <p className="text-secondary">
                {!valid
                  ? "Enter full six-digit hex colors, for example #169b62."
                  : dirty
                    ? "Unsaved preview — leaving this tab restores the saved school theme."
                    : "Your school theme is up to date."}
              </p>
              <div>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy || !!pending}
                  onClick={() => {
                    setBusy(true);
                    setError("");
                    setNotice("");
                    void load()
                      .catch(failure)
                      .finally(() => setBusy(false));
                  }}
                >
                  Reload saved theme
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={disabled}
                  onClick={() => {
                    setDraft({ ...DEFAULT_THEME });
                    setNotice(
                      "Default theme is previewed. Save to apply it to the school.",
                    );
                  }}
                >
                  Reset to default
                </button>
                <button
                  disabled={
                    busy || !canManage || !valid || (!dirty && !pending)
                  }
                >
                  {busy ? "Saving…" : pending ? "Retry save" : "Save theme"}
                </button>
              </div>
            </footer>
          </form>
        )}
        {saved && (
          <section className="appearance-section appearance-photo">
            <h3>Sign-in photo</h3>
            <p className="text-secondary">
              The cover photo on the desktop sign-in page. Use a landscape photo of at least 1600 × 1000 px; phones skip it so
              the form comes first. Changes here save straight away.
            </p>
            <div className="appearance-photo-row">
              <img
                className="appearance-photo-preview"
                src={signInPhotoUrl(saved.signInImage ? { school: choice.schoolId, version: saved.signInImage } : null)}
                alt="Current sign-in photo"
              />
              <div className="appearance-photo-actions">
                <strong>{saved.signInImage ? "Your school's photo" : "School Desk default photo"}</strong>
                <label className={"secondary institution-upload" + (photoBusy || !canManage ? " is-disabled" : "")}>
                  {photoBusy ? "Saving…" : saved.signInImage ? "Replace photo" : "Upload photo"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={photoBusy || !canManage}
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      e.target.value = "";
                      if (file) void savePhoto(file);
                    }}
                  />
                </label>
                {saved.signInImage ? (
                  <button type="button" className="text-button" disabled={photoBusy || !canManage} onClick={() => void savePhoto(null)}>
                    Use the default photo
                  </button>
                ) : null}
              </div>
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
