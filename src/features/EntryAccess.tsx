import { useFeedback } from "../lib/notifications";
import { useState } from "react";
import { request, errorMessage } from "../lib/api";
// One "Forgot password?" flow: ask for a recovery code, then use it to set a new password.
export function EntryAccess() {
  const [step, setStep] = useState<"request" | "reset" | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState("");
  useFeedback(error, done);
  function go(next: typeof step) {
    setStep(next);
    setError("");
    setDone("");
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      d = new FormData(form);
    setBusy(true);
    setError("");
    try {
      await request(
        "/web/auth/" + (step === "request" ? "request-recovery" : "recover"),
        {
          method: "POST",
          body:
            step === "request"
              ? { email: d.get("email") }
              : { recoveryToken: d.get("token"), password: d.get("password") },
        },
      );
      form.reset();
      if (step === "request") {
        setStep("reset");
        setDone(
          "If this account exists, a recovery code is on its way to its email. Paste it below with your new password. If no email arrives, ask your administrator.",
        );
      } else {
        setStep(null);
        setDone(
          "Password reset. Your previous sessions have ended. Sign in with your new password.",
        );
      }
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
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => go(step ? null : "request")}
        >
          Forgot password?
        </button>
      </div>
      {done && (
        <p className="notice" role="status">
          {done}
        </p>
      )}
      {step && (
        <form
          onSubmit={(event) => void submit(event)}
          aria-label="Reset your password"
        >
          <h3>Reset your password</h3>
          {error && (
            <p role="alert" className="alert">
              {error}
            </p>
          )}
          {step === "request" ? (
            <>
              <p>
                Enter your account email. We'll email you a recovery code.
              </p>
              <label>
                Email address
                <input name="email" type="email" autoComplete="email" required />
              </label>
            </>
          ) : (
            <>
              <label>
                Recovery code
                <input name="token" type="password" required autoComplete="off" />
              </label>
              <label>
                New password
                <input
                  name="password"
                  type="password"
                  minLength={5}
                  required
                  autoComplete="new-password"
                />
              </label>
            </>
          )}
          <button className="primary" disabled={busy}>
            {busy
              ? "Please wait…"
              : step === "request"
                ? "Get recovery code"
                : "Set new password"}
          </button>
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => go(step === "request" ? "reset" : "request")}
          >
            {step === "request"
              ? "Already have a recovery code?"
              : "Need a new recovery code?"}
          </button>
        </form>
      )}
    </section>
  );
}
