import { useEffect, useState } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
import { formatKES } from "../domain/finance.js";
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
  const [report, setReport] = useState<Record<string, string> | null>(null),
    [audit, setAudit] = useState<Audit | null>(null),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0),
    [cursor, setCursor] = useState<{ after: string; through: string } | null>(
      null,
    );
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(15000),
    ]);
    setReport(null);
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
    void Promise.all([
      request<Record<string, string>>("/web/operations/report?" + q, {
        signal,
      }),
      request<Audit>("/web/operations/audit?" + a, {
        signal,
      }),
    ])
      .then(([r, h]) => {
        if (!controller.signal.aborted) {
          setReport(r);
          setAudit(h);
        }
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
      <h2>Reports & audit</h2>
      <p>
        Current institution totals and a bounded audit view. Financial amounts
        are KES.
      </p>
      <button
        className="secondary"
        onClick={() => {
          setCursor(null);
          setRefresh((x) => x + 1);
        }}
      >
        Refresh reports
      </button>
      {error && <p role="alert">{error}</p>}
      {!error && !report && <p role="status">Loading reports…</p>}
      {report && (
        <>
          <p>Generated: {new Date(report.generated_at).toLocaleString()}</p>
          <dl>
            {[
              "students",
              "active_memberships",
              "active_programs",
              "registered_courses",
              "published_offerings",
            ].map((k) => (
              <div key={k}>
                <dt>{k.replaceAll("_", " ")}</dt>
                <dd>{report[k]}</dd>
              </div>
            ))}
            {[
              "invoiced_minor",
              "collected_minor",
              "allocated_minor",
              "outstanding_minor",
              "unallocated_minor",
              "net_minor",
              "ledger_difference_minor",
            ].map((k) => (
              <div key={k}>
                <dt>{k.replace("_minor", "").replaceAll("_", " ")}</dt>
                <dd>{formatKES(report[k])}</dd>
              </div>
            ))}
          </dl>
          <p>
            Outstanding is issued invoices less active allocations. Unallocated
            is posted receipts less active allocations. Ledger difference should
            be zero; these totals do not establish bank reconciliation.
          </p>
        </>
      )}
      {audit && (
        <>
          <h3>Audit trail</h3>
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
