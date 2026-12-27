import { useEffect, useState, type FormEvent } from "react";
import { notify } from "../lib/notifications";
import { request, ApiError, errorMessage, type Choice } from "../lib/api";
import { kesMinorOrZero } from "../lib/courses";
import { formatKES } from "../domain/finance.js";

type Settings = {
  deposit: { type: "percent" | "fixed"; value: number };
  paymentInstructions: string;
  mail: {
    host: string;
    port: number;
    security: "tls" | "starttls" | "none";
    username: string;
    fromName: string;
    fromEmail: string;
  };
};
type Saved = { version: number; settings: Settings; passwordSet: boolean };
type Draft = Omit<Settings, "deposit" | "mail"> & {
  depositType: "percent" | "fixed";
  depositValue: string;
  mail: Omit<Settings["mail"], "port"> & { port: string; password: string };
};
const toDraft = ({ settings: s }: Saved): Draft => ({
  depositType: s.deposit.type,
  // Both are stored in hundredths: of a percent, or of a shilling.
  depositValue: String(s.deposit.value / 100),
  paymentInstructions: s.paymentInstructions,
  mail: { ...s.mail, port: String(s.mail.port), password: "" },
});
// Common providers, so most institutions only paste their address and app password.
const PRESETS = {
  gmail: { label: "Gmail / Google Workspace", host: "smtp.gmail.com", port: "465", security: "tls" },
  outlook: { label: "Outlook / Microsoft 365", host: "smtp.office365.com", port: "587", security: "starttls" },
  zoho: { label: "Zoho Mail", host: "smtp.zoho.com", port: "465", security: "tls" },
} as const;

export function AdmissionSettings({
  choice,
  csrf,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
}) {
  const [saved, setSaved] = useState<Saved | null>(null),
    [draft, setDraft] = useState<Draft | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [testTo, setTestTo] = useState(""),
    [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const q = new URLSearchParams({
    schoolId: choice.schoolId,
    workspace: choice.workspace,
    legacy: String(choice.legacy),
  }).toString();
  function failure(e: unknown) {
    const message = errorMessage(e);
    setError(message);
    notify.error(message);
    if (e instanceof ApiError && [401, 403, 423].includes(e.status)) onAccessDenied();
  }
  useEffect(() => {
    const c = new AbortController();
    request<Saved>("/web/admission-settings?" + q, { signal: c.signal })
      .then((r) => {
        setSaved(r);
        setDraft(toDraft(r));
      })
      .catch((e) => {
        if (!c.signal.aborted) failure(e);
      });
    return () => c.abort();
  }, [q]);
  if (!saved || !draft)
    return (
      <section className="institution-feature">
        <p role="status">{error || "Loading admission settings…"}</p>
      </section>
    );
  const mail = draft.mail;
  const setMail = (patch: Partial<Draft["mail"]>) =>
    setDraft({ ...draft, mail: { ...mail, ...patch } });
  // The deposit as the server stores it: hundredths of a percent, or KSH minor units.
  function depositValue() {
    if (draft!.depositType === "percent") {
      const n = Number(draft!.depositValue || 0);
      if (!/^\d+(\.\d{1,2})?$/.test(draft!.depositValue || "0") || n > 100)
        throw new Error("Enter a percentage from 0 to 100, with at most two decimal places.");
      return Math.round(n * 100);
    }
    try {
      return kesMinorOrZero(draft!.depositValue);
    } catch {
      throw new Error("Enter the deposit in KSH, for example 15000.");
    }
  }
  let preview = "";
  try {
    const value = depositValue(),
      fee = 50_000_00;
    preview =
      draft.depositType === "percent"
        ? `On a ${formatKES(fee)} course, applicants pay ${formatKES(Math.round((fee * value) / 10000))} to be admitted.`
        : `Applicants pay ${formatKES(value)} to be admitted, or the full fee if the course costs less.`;
  } catch {
    preview = "";
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    let value: number;
    try {
      value = depositValue();
    } catch (err) {
      setError((err as Error).message);
      notify.error((err as Error).message);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await request<Saved>("/web/admission-settings/commands?" + q, {
        method: "POST",
        csrf,
        body: {
          version: saved!.version,
          settings: {
            deposit: { type: draft!.depositType, value },
            paymentInstructions: draft!.paymentInstructions,
            mail: {
              host: mail.host.trim(),
              port: Number(mail.port),
              security: mail.security,
              username: mail.username.trim(),
              fromName: mail.fromName.trim(),
              fromEmail: mail.fromEmail.trim(),
              ...(mail.password ? { password: mail.password } : {}),
            },
          },
        },
      });
      setSaved(r);
      setDraft(toDraft(r));
      notify.success("Admission settings saved.");
    } catch (err) {
      failure(err);
    } finally {
      setBusy(false);
    }
  }
  async function test() {
    if (busy) return;
    setBusy(true);
    setTestResult(null);
    try {
      const r = await request<{ sent: boolean; error?: string }>(
        "/web/admission-settings/test-email?" + q,
        { method: "POST", csrf, body: { to: testTo.trim() }, signal: AbortSignal.timeout(60000) },
      );
      setTestResult(
        r.sent
          ? { ok: true, text: `Test email sent to ${testTo.trim()}. Check the inbox (and spam folder).` }
          : { ok: false, text: `The mail server refused: ${r.error}` },
      );
    } catch (err) {
      setTestResult({ ok: false, text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }
  const input = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    props: Record<string, unknown> = {},
  ) => (
    <label>
      <span>{label}</span>
      <input value={value} disabled={busy} onChange={(e) => onChange(e.target.value)} {...props} />
    </label>
  );
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(saved));
  return (
    <form
      className="institution-feature admission-form"
      aria-label="Admission settings"
      onSubmit={(e) => void save(e)}
    >
      <div className="admission-toolbar">
        <p className="text-secondary">
          The deposit applicants pay to be admitted, and the email account used
          to write to them.
        </p>
        <button disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
      </div>
      <section className="panel admission-section" aria-labelledby="deposit-heading">
        <h2 id="deposit-heading">Admission deposit</h2>
        <div className="course-filter" role="group" aria-label="Deposit type">
          {(
            [
              ["percent", "Percentage of course fee"],
              ["fixed", "Fixed amount"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="secondary"
              aria-pressed={draft.depositType === key}
              onClick={() => setDraft({ ...draft, depositType: key, depositValue: "" })}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="admission-grid">
          {input(
            draft.depositType === "percent" ? "Deposit (% of course fee)" : "Deposit (KSH)",
            draft.depositValue,
            (depositValue) => setDraft({ ...draft, depositValue }),
            {
              inputMode: "decimal",
              placeholder: draft.depositType === "percent" ? "e.g. 50" : "e.g. 15000",
            },
          )}
        </div>
        {preview && <p className="text-secondary institution-hint">{preview} Use 0 for no deposit.</p>}
        <label className="settings-textarea">
          <span>Payment instructions (included in the acknowledgement email)</span>
          <textarea
            rows={3}
            maxLength={1000}
            disabled={busy}
            value={draft.paymentInstructions}
            placeholder="e.g. Pay via M-PESA Paybill 123456, account number: your ID number."
            onChange={(e) => setDraft({ ...draft, paymentInstructions: e.target.value })}
          />
        </label>
      </section>
      <section className="panel admission-section" aria-labelledby="mail-heading">
        <h2 id="mail-heading">Email sending</h2>
        <p className="text-secondary institution-hint">
          Applicants get emails from this account when you acknowledge or reject
          their application. For Gmail, turn on 2-step verification and create an{" "}
          <strong>app password</strong>; your normal password will not work.
        </p>
        <div className="settings-presets">
          <span className="text-secondary">Quick setup:</span>
          {Object.entries(PRESETS).map(([key, p]) => (
            <button
              key={key}
              type="button"
              className="secondary"
              onClick={() => setMail({ host: p.host, port: p.port, security: p.security })}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="admission-grid">
          {input("SMTP server", mail.host, (host) => setMail({ host }), { placeholder: "smtp.gmail.com" })}
          {input("Port", mail.port, (port) => setMail({ port }), { inputMode: "numeric", required: true })}
          <label>
            <span>Security</span>
            <select
              value={mail.security}
              disabled={busy}
              onChange={(e) => setMail({ security: e.target.value as Draft["mail"]["security"] })}
            >
              <option value="tls">SSL/TLS (usually port 465)</option>
              <option value="starttls">STARTTLS (usually port 587)</option>
              <option value="none">None (not recommended)</option>
            </select>
          </label>
          {input("Username", mail.username, (username) => setMail({ username }), {
            placeholder: "admissions@yourschool.ac.ke",
            autoComplete: "off",
          })}
          {input("App password", mail.password, (password) => setMail({ password }), {
            type: "password",
            autoComplete: "new-password",
            placeholder: saved.passwordSet ? "Saved. Leave blank to keep it" : "",
          })}
          {input("Sender name", mail.fromName, (fromName) => setMail({ fromName }), {
            placeholder: "e.g. Arobisca Admissions",
          })}
          {input("Sender email", mail.fromEmail, (fromEmail) => setMail({ fromEmail }), {
            type: "email",
            placeholder: "admissions@yourschool.ac.ke",
          })}
        </div>
        <div className="settings-test">
          {input("Send a test email to", testTo, setTestTo, { type: "email", placeholder: "you@example.com" })}
          <button
            type="button"
            className="secondary"
            disabled={busy || !testTo.trim() || dirty || !saved.settings.mail.host}
            onClick={() => void test()}
          >
            Send test email
          </button>
        </div>
        {dirty && saved.settings.mail.host && (
          <p className="text-secondary institution-hint">Save your changes before sending a test email.</p>
        )}
        {testResult && (
          <p className={testResult.ok ? "settings-result is-ok" : "form-error"} role="status">
            {testResult.text}
          </p>
        )}
      </section>
      <div className="admission-footer">
        <button disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
      </div>
    </form>
  );
}
