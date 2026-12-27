import { useFeedback } from "../lib/notifications";
import { useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
type Body = {
  operationId: string;
  studentId: string;
  action: string;
  reason: string;
  email?: string;
};
const DONE: Record<string, string> = {
  link: "Student portal access linked to the existing account.",
  revoke: "Student portal access revoked.",
};
export function StudentAccess({
  studentId,
  account,
  choice,
  csrf,
  onChanged,
  onAccessDenied,
}: {
  studentId: string;
  account: { name: string; email: string; active: boolean } | null;
  choice: Choice;
  csrf: string;
  onChanged: () => void;
  onAccessDenied: () => void;
}) {
  const [action, setAction] = useState("link"),
    [pending, setPending] = useState<Body | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  useFeedback(error, message);
  async function send(body: Body) {
    if (busy) return;
    setBusy(true);
    setPending(body);
    setError("");
    setMessage("");
    try {
      const query = new URLSearchParams({
        schoolId: choice.schoolId,
        workspace: choice.workspace,
        legacy: String(choice.legacy),
      });
      await request("/web/students/access?" + query, {
        method: "POST",
        csrf,
        body,
      });
      setPending(null);
      setMessage(DONE[body.action] ?? "");
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
      if (e instanceof ApiError && e.status < 500) setPending(null);
      if (
        e instanceof ApiError &&
        (e.status === 401 ||
          ["FORBIDDEN", "SCHOOL_SESSION_REVOKED"].includes(e.code))
      ) {
        setPending(null);
        onAccessDenied();
      }
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void send({
      operationId: crypto.randomUUID(),
      studentId,
      action,
      reason: String(f.get("reason") ?? ""),
      ...(action === "revoke" ? {} : { email: String(f.get("email") ?? "") }),
    });
  }
  return (
    <details className="registration-card">
      <summary>Student portal access</summary>
      <p>
        {account
          ? `${account.name} / ${account.email} / ${account.active ? "Institution account active" : "Institution membership inactive"}`
          : "No login yet. Students admitted through the admission form get one automatically: their email, with their phone number as the password."}
      </p>
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      {message && <p className="notice">{message}</p>}
      {pending && !busy && (
        <p className="notice">
          Resolve the interrupted request before changing its details.{" "}
          <button onClick={() => void send(pending)}>
            Retry access request
          </button>
        </p>
      )}
      <form onSubmit={submit}>
        <fieldset disabled={busy || !!pending}>
          <label>
            Access action
            <select
              aria-label="Access action"
              value={action}
              onChange={(e) => setAction(e.target.value)}
            >
              <option value="link">Link an existing institution account</option>
              <option value="revoke">Revoke student portal access</option>
            </select>
          </label>
          {action !== "revoke" && (
            <label>
              Account email
              <input required type="email" name="email" maxLength={254} />
            </label>
          )}
          <label>
            Access reason
            <textarea required name="reason" maxLength={2000} />
          </label>
          <label>
            <input required type="checkbox" />I verified the student identity
            and selected account.
          </label>
          <button>Confirm student access</button>
        </fieldset>
      </form>
    </details>
  );
}
