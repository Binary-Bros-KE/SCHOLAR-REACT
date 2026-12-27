import { useEffect, useLayoutEffect, useState, type FormEvent } from "react";
import { request, errorMessage } from "../lib/api";
import { toneStyle } from "../lib/tones";
import { longDate } from "../lib/certificates";
import { applyTheme, DEFAULT_THEME } from "../lib/theme";

// Public page at /verify/<institution>: anyone (an employer, another college) types a
// certificate number and sees whether the institution issued it.
type Result = {
  institution: string;
  found: boolean;
  certificate: { certificateNumber: string; graduatedOn: string; status: "graduated" | "revoked"; studentName: string; courseName: string; duration: string } | null;
};
export function VerifyCertificate({ slug }: { slug: string }) {
  const [number, setNumber] = useState(() => new URLSearchParams(location.search).get("number") ?? ""),
    [result, setResult] = useState<Result | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useLayoutEffect(() => applyTheme(DEFAULT_THEME), []);
  async function check(value: string) {
    if (!value.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      setResult(await request<Result>("/web/public/certificates?" + new URLSearchParams({ slug, number: value.trim() })));
    } catch (e) {
      setResult(null);
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (number) void check(number);
  }, []);
  const c = result?.certificate;
  return (
    <main className="verify-page">
      <section className="panel verify-panel">
        <h1>Check a certificate</h1>
        <p className="text-secondary">{result?.institution ? `Certificates issued by ${result.institution}.` : "Enter the certificate number printed at the bottom of the certificate."}</p>
        <form
          className="application-search"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void check(number);
          }}
        >
          <input aria-label="Certificate number" placeholder="e.g. ARB-2026-00012" maxLength={40} value={number} onChange={(e) => setNumber(e.target.value)} required />
          <button type="submit" disabled={busy}>
            {busy ? "Checking…" : "Check"}
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
        {result && !c && (
          <div className="verify-result is-missing" role="status">
            <strong>No certificate found</strong>
            <p>{result.institution} has no certificate with this number. Check the number and try again.</p>
          </div>
        )}
        {c && (
          <div className={"verify-result" + (c.status === "revoked" ? " is-missing" : "")} role="status">
            <span className="status-badge" style={toneStyle(c.status === "revoked" ? "red" : "green")}>
              {c.status === "revoked" ? "Revoked" : "Valid certificate"}
            </span>
            <dl className="fee-document-facts">
              <div>
                <dt>Certificate</dt>
                <dd>{c.certificateNumber}</dd>
              </div>
              <div>
                <dt>Awarded to</dt>
                <dd>{c.studentName}</dd>
              </div>
              <div>
                <dt>Course</dt>
                <dd>
                  {c.courseName}
                  {c.duration ? ` · ${c.duration}` : ""}
                </dd>
              </div>
              <div>
                <dt>Awarded on</dt>
                <dd>{longDate(c.graduatedOn)}</dd>
              </div>
            </dl>
            {c.status === "revoked" && <p>{result!.institution} has withdrawn this certificate. It is no longer valid.</p>}
          </div>
        )}
      </section>
    </main>
  );
}
