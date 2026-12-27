import { useEffect, useRef, useState, type FormEvent } from "react";
import { useFeedback } from "../lib/notifications";
import { request, ApiError, errorMessage, type Choice } from "../lib/api";

type Profile = {
  name: string;
  shortName: string;
  abbreviation: string;
  location: { address: string; city: string; country: string };
  owner: { name: string; phone: string; email: string };
  logo: string;
  favicon: string;
};
type InstitutionRecord = { version: number; profile: Profile };
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// Resizes an uploaded image in the browser so it is stored as a small inline image.
function resizeImage(file: File, size: number, type: "image/png" | "image/webp") {
  return new Promise<string>((resolve, reject) => {
    const url = URL.createObjectURL(file),
      img = new Image();
    img.onload = () => {
      const scale = Math.min(1, size / Math.max(img.width, img.height)),
        canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL(type, 0.9));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable"));
    };
    img.src = url;
  });
}

export function Institution({
  choice,
  csrf,
  onAccessDenied,
  onSaved,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
  // Called with the saved profile, so the sidebar and sign-in page pick up a new logo or name.
  onSaved?: (record: InstitutionRecord) => void;
}) {
  const [saved, setSaved] = useState<InstitutionRecord | null>(null),
    [draft, setDraft] = useState<Profile | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useFeedback(error, notice);
  const pending = useRef<{ operationId: string; body: string } | null>(null);
  const q = new URLSearchParams({
    schoolId: choice.schoolId,
    workspace: choice.workspace,
    legacy: String(choice.legacy),
  }).toString();
  function failure(e: unknown) {
    setError(errorMessage(e));
    if (e instanceof ApiError && [401, 403, 423].includes(e.status)) onAccessDenied();
  }
  async function load(signal?: AbortSignal) {
    const r = await request<InstitutionRecord>("/web/institution?" + q, {
      signal: signal ?? AbortSignal.timeout(15000),
    });
    setSaved(r);
    setDraft(r.profile);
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
    return () => c.abort();
  }, [q]);
  if (!saved || !draft)
    return (
      <section className="institution-feature">
        <p role="status">
          {busy ? "Loading institution…" : "The institution profile could not be loaded."}
        </p>
      </section>
    );
  const update = (patch: Partial<Profile>) => {
    setDraft({ ...draft, ...patch });
    setNotice("");
  };
  const text = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    props: { [key: string]: unknown } = {},
  ) => (
    <label>
      <span>
        {label}
        {props.required ? (
          <span className="required-mark" aria-hidden="true">
            {" "}
            *
          </span>
        ) : null}
      </span>
      <input
        value={value}
        disabled={busy}
        onChange={(e) => onChange(e.target.value)}
        {...props}
      />
    </label>
  );
  async function pick(kind: "logo" | "favicon", file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Choose a PNG, JPEG or WebP image.");
      return;
    }
    try {
      const data =
        kind === "logo"
          ? await resizeImage(file, 256, "image/webp")
          : await resizeImage(file, 64, "image/png");
      if (data.length > (kind === "logo" ? 400_000 : 60_000)) {
        setError("This image is too detailed. Choose a simpler or smaller image.");
        return;
      }
      update({ [kind]: data });
    } catch {
      setError("This image could not be read. Choose another file.");
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!saved || !draft) return;
    const body = JSON.stringify({ version: saved.version, profile: draft });
    if (pending.current?.body !== body)
      pending.current = { operationId: crypto.randomUUID(), body };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("/web/institution/commands?" + q, {
        method: "POST",
        csrf,
        body: {
          operationId: pending.current.operationId,
          version: saved.version,
          profile: draft,
        },
        signal: AbortSignal.timeout(20000),
      });
      pending.current = null;
      onSaved?.(await load());
      setNotice("Institution details saved.");
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) pending.current = null;
      failure(e);
    } finally {
      setBusy(false);
    }
  }
  const abbreviation = draft.abbreviation.trim().toUpperCase(),
    example = /^[A-Z][A-Z0-9]{1,5}$/.test(abbreviation)
      ? `${abbreviation}-${MONTHS[new Date().getMonth()]}-0001`
      : null;
  const image = (kind: "logo" | "favicon", label: string, hint: string) => (
    <div className="institution-image">
      <span className="institution-image-label">{label}</span>
      <div className="institution-image-row">
        <div className={"institution-image-preview " + kind}>
          {draft[kind] ? (
            <img src={draft[kind]} alt={label + " preview"} />
          ) : (
            <span className="text-secondary">None</span>
          )}
        </div>
        <div className="institution-image-actions">
          <label className="secondary institution-upload">
            {draft[kind] ? "Replace" : "Upload"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              aria-label={"Upload " + label.toLowerCase()}
              onChange={(e) => {
                void pick(kind, e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {draft[kind] && (
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => update({ [kind]: "" })}
            >
              Remove
            </button>
          )}
          <small className="text-secondary">{hint}</small>
        </div>
      </div>
    </div>
  );
  return (
    <form
      className="institution-feature admission-form"
      aria-label="Institution details"
      onSubmit={(e) => void save(e)}
    >
      <div className="admission-toolbar">
        <p className="text-secondary">
          Your institution&apos;s details, branding and owner contacts.
        </p>
        <button disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
      </div>
      <section className="panel admission-section" aria-labelledby="institution-details">
        <h2 id="institution-details">Institution Details</h2>
        <div className="admission-grid">
          {text("Institution Name", draft.name, (name) => update({ name }), {
            required: true,
            maxLength: 200,
          })}
          {text("Short Name", draft.shortName, (shortName) => update({ shortName }), {
            maxLength: 60,
            placeholder: "e.g. Arobisca",
          })}
          {text(
            "Abbreviation",
            draft.abbreviation,
            (value) => update({ abbreviation: value.toUpperCase() }),
            {
              required: true,
              maxLength: 6,
              pattern: "[A-Za-z][A-Za-z0-9]{1,5}",
              title: "2–6 letters or numbers, starting with a letter",
              placeholder: "e.g. ARB",
            },
          )}
        </div>
        <p className="text-secondary institution-hint">
          {example
            ? `Admission numbers will look like ${example}: abbreviation, admission month and a running count.`
            : "The abbreviation (2–6 letters or numbers) starts every admission number, for example ARB-JAN-0001."}
        </p>
      </section>
      <section className="panel admission-section" aria-labelledby="institution-location">
        <h2 id="institution-location">Location</h2>
        <div className="admission-grid">
          {text("Address", draft.location.address, (address) =>
            update({ location: { ...draft.location, address } }), { maxLength: 200 })}
          {text("City / Town", draft.location.city, (city) =>
            update({ location: { ...draft.location, city } }), { maxLength: 80 })}
          {text("Country", draft.location.country, (country) =>
            update({ location: { ...draft.location, country } }), { maxLength: 80 })}
        </div>
      </section>
      <section className="panel admission-section" aria-labelledby="institution-branding">
        <h2 id="institution-branding">Branding</h2>
        <div className="admission-grid admission-grid-2">
          {image("logo", "Logo", "PNG, JPEG or WebP. Resized to 256 px.")}
          {image("favicon", "Favicon", "Square image works best. Resized to 64 px.")}
        </div>
      </section>
      <section className="panel admission-section" aria-labelledby="institution-owner">
        <h2 id="institution-owner">Owner Details</h2>
        <div className="admission-grid">
          {text("Owner Name", draft.owner.name, (name) =>
            update({ owner: { ...draft.owner, name } }), { maxLength: 100 })}
          {text("Phone Number", draft.owner.phone, (phone) =>
            update({ owner: { ...draft.owner, phone } }), {
            type: "tel",
            placeholder: "+2547XXXXXXXX",
          })}
          {text("Email Address", draft.owner.email, (email) =>
            update({ owner: { ...draft.owner, email } }), { type: "email" })}
        </div>
      </section>
      <div className="admission-footer">
        <button disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
      </div>
    </form>
  );
}
