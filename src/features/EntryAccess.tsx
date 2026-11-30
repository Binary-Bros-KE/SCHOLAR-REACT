import { useState } from "react";
import { request, errorMessage } from "../lib/api";
export function EntryAccess() {
  const [mode, setMode] = useState<
      "activate" | "recover" | "owner" | "request" | null
    >(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState("");
  const activation = mode === "activate" || mode === "owner";
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      d = new FormData(form);
    setBusy(true);
    setError("");
    try {
      await request(
        "/web/auth/" +
          (mode === "request"
            ? "request-recovery"
            : mode === "owner"
              ? "activate-owner"
              : mode),
        {
          method: "POST",
          body:
            mode === "request"
              ? { email: d.get("email") }
              : activation
                ? {
                    ...(mode === "owner"
                      ? { activationToken: d.get("token") }
                      : { invitationToken: d.get("token") }),
                    name: d.get("name"),
                    password: d.get("password"),
                  }
                : {
                    recoveryToken: d.get("token"),
                    password: d.get("password"),
                  },
        },
      );
      form.reset();
      setDone(
        mode === "request"
          ? "If this account exists, recovery instructions have been queued for delivery."
          : activation
            ? "Account activated. Sign in above with the invited email and your password."
            : "Password reset. Your previous sessions have ended. Sign in with your new password.",
      );
      setMode(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="entry-access">
      <div className="feature-actions">
        <button
          className="text-button"
          disabled={busy}
          onClick={() => {
            setMode("request");
            setError("");
            setDone("");
          }}
        >
          Request password recovery
        </button>

        <button
          className="text-button"
          disabled={busy}
          onClick={() => {
            setMode(mode === "activate" ? null : "activate");
            setError("");
            setDone("");
          }}
        >
          Activate account
        </button>
        <button
          className="text-button"
          disabled={busy}
          onClick={() => {
            setMode(mode === "recover" ? null : "recover");
            setError("");
            setDone("");
          }}
        >
          Reset password
        </button>
      </div>
      {done && (
        <p className="notice" role="status">
          {done}
        </p>
      )}
      {mode && (
        <form
          onSubmit={(event) => void submit(event)}
          aria-label={
            mode === "owner"
              ? "Activate institution owner"
              : mode === "activate"
                ? "Activate account"
                : mode === "request"
                  ? "Request password recovery"
                  : "Reset password"
          }
        >
          <h3>
            {mode === "owner"
              ? "Activate institution owner"
              : mode === "activate"
                ? "Activate your invitation"
                : mode === "request"
                  ? "Request password recovery"
                  : "Reset your password"}
          </h3>
          <p>
            {mode === "request"
              ? "Recovery instructions are captured in the local server inbox. Contact your administrator to receive the private token. No external email is sent."
              : "Your administrator supplies a private, expiring token. No email is sent automatically."}
          </p>
          {error && (
            <p role="alert" className="alert">
              {error}
            </p>
          )}
          {mode === "request" ? (
            <label>
              Recovery email
              <input name="email" type="email" autoComplete="email" required />
            </label>
          ) : (
            <>
              <label>
                {activation ? "Activation token" : "Recovery token"}
                <input
                  name="token"
                  type="password"
                  required
                  autoComplete="off"
                />
              </label>
            </>
          )}
          {activation && (
            <label>
              Your name
              <input name="name" required autoComplete="name" />
            </label>
          )}
          {mode !== "request" && (
            <label>
              {activation ? "Existing or new password" : "New password"}
              <input
                name="password"
                type="password"
                minLength={12}
                required
                autoComplete={activation ? "current-password" : "new-password"}
              />
            </label>
          )}
          {activation && (
            <p>
              Already use Scholar at another institution? Enter your existing
              account password. This adds membership; it does not replace that
              password.
            </p>
          )}
          <button className="primary" disabled={busy}>
            {busy
              ? "Confirming..."
              : mode === "request"
                ? "Request recovery"
                : activation
                  ? "Activate invitation"
                  : "Confirm password reset"}
          </button>
        </form>
      )}
    </section>
  );
}
