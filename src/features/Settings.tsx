import { useRef, useState, type FormEvent } from "react";
import { errorMessage, request, type Choice } from "../lib/api";
import { notify } from "../lib/notifications";
import { contextQuery } from "../lib/staff";
import { useLoad } from "../lib/classroom";
import { Icon } from "../components/Icon";
import { squarePhoto } from "../lib/photo";
import { appleNeedsInstall, disablePush, enablePush, usePushState } from "../lib/push";

type Profile = {
  name: string;
  email: string;
  institution: string;
  workspace: string | null;
  role: string | null;
  number: string | null;
  phone: string | null;
  position: string | null;
  photo: string | null;
};
// Tells the sidebar avatar to reload after the photo changes.
export const PROFILE_CHANGED = "scholar:profile-changed";
const pretty = (x: string) => x.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

// Each person's own settings, on every dashboard: photo, name and password.
export function Settings({
  choice,
  csrf,
  onSignOut,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onSignOut: () => void;
  onAccessDenied: () => void;
}) {
  const [revision, setRevision] = useState(0);
  const { data, error } = useLoad<Profile>(choice, "/web/profile", {}, revision, onAccessDenied);
  const [name, setName] = useState<string | null>(null),
    [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" }),
    [busy, setBusy] = useState(""),
    [passwordError, setPasswordError] = useState("");
  const send = (action: string, input: Record<string, unknown>) =>
    request("/web/profile/commands?" + contextQuery(choice), { method: "POST", csrf, body: { action, input } });
  async function saveName(e: FormEvent) {
    e.preventDefault();
    if (name === null || busy) return;
    setBusy("name");
    try {
      await send("profile.update", { name });
      notify.success("Your name is updated. It shows everywhere after you next sign in.");
      setName(null);
      setRevision((n) => n + 1);
    } catch (err) {
      notify.error(errorMessage(err));
    } finally {
      setBusy("");
    }
  }
  const fileInput = useRef<HTMLInputElement>(null);
  async function savePhoto(file: File | null) {
    if (busy) return;
    setBusy("photo");
    try {
      const photo = file ? await squarePhoto(file) : null;
      await send("photo.update", { photo });
      notify.success(photo ? "Your photo is updated." : "Your photo is removed.");
      setRevision((n) => n + 1);
      window.dispatchEvent(new Event(PROFILE_CHANGED));
    } catch (err) {
      notify.error(
        err instanceof Error && err.message === "PHOTO_TYPE"
          ? "Choose a JPEG, PNG or WebP picture."
          : err instanceof Error && err.message === "PHOTO_SIZE"
            ? "Choose a picture under 15 MB."
            : errorMessage(err),
      );
    } finally {
      setBusy("");
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  async function savePassword(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (passwords.next !== passwords.confirm) return setPasswordError("The new passwords don't match.");
    setBusy("password");
    setPasswordError("");
    try {
      await send("password.change", { currentPassword: passwords.current, newPassword: passwords.next });
      notify.success("Password changed. Other devices were signed out.");
      setPasswords({ current: "", next: "", confirm: "" });
    } catch (err) {
      setPasswordError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading your settings…</p>;
  const initials = data.name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <div className="institution-feature settings">
      <section className="panel settings-profile">
        <div className="settings-photo">
          <div className="settings-avatar" aria-hidden="true">
            {data.photo ? <img src={data.photo} alt="" /> : initials}
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            aria-label="Choose a photo"
            onChange={(e) => void savePhoto(e.target.files?.[0] ?? null)}
          />
          <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => fileInput.current?.click()}>
            {busy === "photo" ? "Saving…" : data.photo ? "Change photo" : "Add photo"}
          </button>
          {data.photo && (
            <button type="button" className="text-button" disabled={Boolean(busy)} onClick={() => void savePhoto(null)}>
              Remove photo
            </button>
          )}
        </div>
        <div className="settings-identity">
          <h2>{data.name}</h2>
          <p className="text-secondary">{data.email}</p>
          <dl>
            <div>
              <dt>Institution</dt>
              <dd>{data.institution}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>{data.position ?? (data.role ? pretty(data.role) : "—")}</dd>
            </div>
            {data.number && (
              <div>
                <dt>{data.workspace === "student" ? "Admission number" : "Employee number"}</dt>
                <dd>{data.number}</dd>
              </div>
            )}
            {data.phone && (
              <div>
                <dt>Phone</dt>
                <dd>{data.phone}</dd>
              </div>
            )}
          </dl>
        </div>
      </section>
      <div className="settings-grid">
        <section className="panel">
          <h2>Your name</h2>
          <p className="text-secondary">How your name appears across School Desk.</p>
          <form onSubmit={(e) => void saveName(e)}>
            <label>
              <span>Full name</span>
              <input required maxLength={120} autoComplete="name" value={name ?? data.name} onChange={(e) => setName(e.target.value)} />
            </label>
            <button type="submit" disabled={busy === "name" || name === null || name.trim() === data.name}>
              {busy === "name" ? "Saving…" : "Save name"}
            </button>
          </form>
        </section>
        <section className="panel">
          <h2>Password</h2>
          <p className="text-secondary">At least 5 characters. A PIN works too.</p>
          <form onSubmit={(e) => void savePassword(e)}>
            <label>
              <span>Current password</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={passwords.current}
                onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
              />
            </label>
            <label>
              <span>New password</span>
              <input
                type="password"
                required
                minLength={5}
                autoComplete="new-password"
                value={passwords.next}
                onChange={(e) => setPasswords({ ...passwords, next: e.target.value })}
              />
            </label>
            <label>
              <span>Confirm new password</span>
              <input
                type="password"
                required
                minLength={5}
                autoComplete="new-password"
                value={passwords.confirm}
                onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
              />
            </label>
            {passwordError && (
              <p className="form-error" role="alert">
                {passwordError}
              </p>
            )}
            <button type="submit" disabled={busy === "password"}>
              {busy === "password" ? "Changing…" : "Change password"}
            </button>
          </form>
        </section>
      </div>
      <PushSettings choice={choice} csrf={csrf} />
      <section className="panel settings-signout">
        <div>
          <h2>Sign out</h2>
          <p className="text-secondary">Signs you out on this device.</p>
        </div>
        <button className="secondary" onClick={onSignOut}>
          <Icon name="logout" size={17} /> Sign out
        </button>
      </section>
    </div>
  );
}

// Push notifications for this device: lessons, results, payments, applications and more.
function PushSettings({ choice, csrf }: { choice: Choice; csrf: string }) {
  const push = usePushState(),
    [busy, setBusy] = useState(false);
  if (!push) return null;
  async function toggle() {
    setBusy(true);
    try {
      if (push!.on) {
        await disablePush(choice, csrf);
        notify.info("Notifications are off for this device.");
      } else if (await enablePush(choice, csrf)) notify.success("Notifications are on for this device.");
      else notify.warning("Notifications are blocked. Allow them for this site in your browser settings.");
    } catch {
      notify.error("Notifications couldn't be changed here. Try again later.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel settings-push">
      <div>
        <h2>Notifications on this device</h2>
        <p className="text-secondary">
          {!push.supported
            ? appleNeedsInstall()
              ? "Add School Desk to your Home Screen (Share, then Add to Home Screen), then turn notifications on there."
              : "This browser can't show notifications."
            : push.permission === "denied"
              ? "Notifications are blocked for this site. Allow them in your browser settings, then turn them on here."
              : "New lessons, results, payments and other updates, even when School Desk is closed. Each device is set up separately."}
        </p>
      </div>
      {push.supported && push.permission !== "denied" && (
        <button type="button" className={push.on ? "secondary" : "primary"} disabled={busy} onClick={() => void toggle()}>
          {busy ? "Please wait…" : push.on ? "Turn off" : "Turn on"}
        </button>
      )}
    </section>
  );
}
