import { useFeedback } from "../lib/notifications";
import { useEffect, useState } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
type AuditRow = {
  sequence: string;
  event: string;
  actor_id: string | null;
  entity_id: string | null;
  created_at: string;
};
type Audit = { rows: AuditRow[]; through: string; next: string | null };
export function Operations({
  choice,
  onAccessDenied,
}: {
  choice: Choice;
  onAccessDenied: () => void;
}) {
  const [audit, setAudit] = useState<Audit | null>(null),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0),
    [cursor, setCursor] = useState<{ after: string; through: string } | null>(
      null,
    );
  useFeedback(error);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(15000),
    ]);
    setAudit(null);
    setError("");
    const q = new URLSearchParams({
      schoolId: choice.schoolId,
      workspace: choice.workspace,
      legacy: String(choice.legacy),
    });
    const a = new URLSearchParams(q);
    if (cursor) {
      a.set("after", cursor.after);
      a.set("through", cursor.through);
    }
    void request<Audit>("/web/operations/audit?" + a, { signal })
      .then((h) => {
        if (!controller.signal.aborted) setAudit(h);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(errorMessage(e));
          if (e instanceof ApiError && [401, 403].includes(e.status))
            onAccessDenied();
        }
      });
    return () => controller.abort();
  }, [choice, refresh, cursor]);
  function download() {
    if (!audit) return;
    const url = URL.createObjectURL(
      new Blob(
        [JSON.stringify({ schoolId: choice.schoolId, ...audit }, null, 2)],
        { type: "application/json" },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "scholar-audit-page.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="panel institution-feature">
      <h2>Audit trail</h2>
      <button
        className="secondary"
        onClick={() => {
          setCursor(null);
          setRefresh((x) => x + 1);
        }}
      >
        Refresh
      </button>
      {error && <p role="alert">{error}</p>}
      {!error && !audit && <p role="status">Loading audit trail…</p>}
      {audit && (
        <>
          <p>
            Events through sequence {audit.through}. Up to 100 events per page.
            Export includes only this page, with actor and record IDs; private
            event payloads are excluded.
          </p>
          <button className="secondary" onClick={download}>
            Export this audit page (JSON)
          </button>
          {audit.rows.length === 0 && <p>No events in this page.</p>}
          <div
            className="table-scroll audit-scroll"
            role="region"
            aria-label="Scrollable audit events"
            tabIndex={0}
          >
            <table>
              <caption>Institution audit events</caption>
              <thead>
                <tr>
                  <th scope="col">Sequence</th>
                  <th scope="col">Event</th>
                  <th scope="col">Time</th>
                  <th scope="col">Actor</th>
                  <th scope="col">Record</th>
                </tr>
              </thead>
              <tbody>
                {audit.rows.map((r) => (
                  <tr key={r.sequence}>
                    <td>{r.sequence}</td>
                    <td>{r.event}</td>
                    <td>{new Date(r.created_at).toLocaleString()}</td>
                    <td>{r.actor_id ?? "System"}</td>
                    <td>{r.entity_id ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {audit.next && (
            <button
              className="secondary"
              onClick={() =>
                setCursor({ after: audit.next!, through: audit.through })
              }
            >
              Next audit page
            </button>
          )}
        </>
      )}
    </section>
  );
}
