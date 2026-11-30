import { useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
type Review = {
  period: { id: string; name: string; status: string };
  reviewedPrograms: number;
  openChildren: number;
  blockers: string[];
  ready: boolean;
  fingerprint: string;
};
export function SemesterClose({
  choice,
  periodId,
  csrf,
  onConfirmed,
  onAccessDenied,
}: {
  choice: Choice;
  periodId: string;
  csrf: string;
  onConfirmed: () => void;
  onAccessDenied: () => void;
}) {
  const [review, setReview] = useState<Review | null>(null),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [operationId, setOperationId] = useState<string | null>(null);
  const q = new URLSearchParams({
    schoolId: choice.schoolId,
    workspace: choice.workspace,
    legacy: String(choice.legacy),
    periodId,
  });
  async function load() {
    setBusy(true);
    setError("");
    setReview(null);
    try {
      setReview(
        await request<Review>("/web/progression/closure?" + q, {
          signal: AbortSignal.timeout(15000),
        }),
      );
    } catch (e) {
      setError(errorMessage(e));
      if (e instanceof ApiError && [401, 403, 423].includes(e.status))
        onAccessDenied();
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!review) return;
    const id = operationId ?? crypto.randomUUID();
    setOperationId(id);
    setBusy(true);
    setError("");
    try {
      await request("/web/progression/close?" + q, {
        method: "POST",
        csrf,
        body: {
          operationId: id,
          periodId,
          fingerprint: review.fingerprint,
          reason,
        },
        signal: AbortSignal.timeout(15000),
      });
      setReview(null);
      setOperationId(null);
      setReason("");
      onConfirmed();
    } catch (e) {
      setError(errorMessage(e));
      if (e instanceof ApiError && e.status < 500) {
        setOperationId(null);
        if (e.status === 409) setReview(null);
      }
      if (e instanceof ApiError && [401, 403, 423].includes(e.status))
        onAccessDenied();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel" aria-label="Semester closure">
      <h3>Semester closure</h3>
      <p>
        Super Admin closure requires a current Registrar decision for every
        active student program in this semester. Close its open or planned
        offerings and intakes in Academic configuration first. This preserves
        published results and student program history.
      </p>
      <button
        className="secondary"
        disabled={busy || !!operationId}
        onClick={() => void load()}
      >
        Check semester closure
      </button>
      {error && <p role="alert">{error}</p>}
      {review && (
        <>
          <p>
            {review.period.name} · {review.reviewedPrograms} active programs
            checked · {review.openChildren} open or planned offerings/intakes
          </p>
          {review.blockers.length > 0 && (
            <ul>
              {review.blockers.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          {review.ready && (
            <form onSubmit={submit}>
              <p>
                Confirming will close this semester. It does not graduate
                students or create next-semester enrollments.
              </p>
              <label>
                Closure reason
                <textarea
                  required
                  maxLength={2000}
                  value={reason}
                  disabled={busy || !!operationId}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button disabled={busy}>
                {busy
                  ? "Closing…"
                  : operationId
                    ? "Retry semester closure"
                    : "Confirm semester closure"}
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
