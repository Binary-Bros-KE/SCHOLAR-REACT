import { useEffect, useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
import { formatKES } from "../domain/finance.js";
type Row = {
  id: string;
  name: string;
  reference: string;
  description: string;
  status: string;
  date: string;
  dueOn: string | null;
  amountMinor: string | null;
  remainingMinor: string | null;
  overdueDays: number | null;
};
type Data = {
  kind: string;
  reports: { id: string; title: string }[];
  statuses: string[];
  generatedAt: string;
  schoolDay: string;
  total: string;
  remainingMinor: string;
  records: Row[];
  next: string | null;
  reconciliation: null | {
    invoiced: string;
    collected: string;
    control: string;
    expectedControl: string;
    controlDifference: string;
    ledger_difference: string;
    unbalanced_journals: string;
    invalid_allocations: string;
  };
};
type Filters = {
  kind?: string;
  search?: string;
  status?: string;
  from?: string;
  to?: string;
  after?: string;
};
// CSV cells are always quoted; neutralize spreadsheet formulas in user-provided labels.
export function reportCell(value: unknown) {
  const s = String(value ?? "");
  return (
    '"' +
    (/^[\s\u0000-\u001f]*[=+@-]/.test(s) ? "'" : "") +
    s.replaceAll('"', '""') +
    '"'
  );
}
export function InstitutionReports({
  choice,
  onAccessDenied,
}: {
  choice: Choice;
  onAccessDenied: () => void;
}) {
  const [filters, setFilters] = useState<Filters>({}),
    [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    let active = true;
    setData(null);
    setError("");
    const offline = () => {
      c.abort();
      setData(null);
      setError("Connection lost. Reconnect and refresh reports.");
    };
    window.addEventListener("offline", offline);
    const q = new URLSearchParams({
      schoolId: choice.schoolId,
      workspace: choice.workspace,
      legacy: String(choice.legacy),
    });
    Object.entries(filters).forEach(([k, v]) => {
      if (v) q.set(k, v);
    });
    void request<Data>("/web/reports?" + q, {
      signal: AbortSignal.any([c.signal, AbortSignal.timeout(15000)]),
    })
      .then((r) => {
        if (active && !c.signal.aborted) setData(r);
      })
      .catch((e) => {
        if (!active || c.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status))
          onAccessDenied();
      });
    return () => {
      active = false;
      c.abort();
      window.removeEventListener("offline", offline);
    };
  }, [choice.schoolId, choice.workspace, choice.legacy, filters, refresh]);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setFilters({
      kind: data?.kind ?? filters.kind,
      search: String(f.get("search") ?? ""),
      status: String(f.get("status") ?? ""),
      from: String(f.get("from") ?? ""),
      to: String(f.get("to") ?? ""),
    });
  }
  function download() {
    if (!data) return;
    const columns: (keyof Row)[] = [
      "id",
      "name",
      "reference",
      "description",
      "status",
      "date",
      "dueOn",
      "amountMinor",
      "remainingMinor",
      "overdueDays",
    ];
    const csv = [
      columns.map(reportCell).join(","),
      ...data.records.map((r) =>
        columns.map((k) => reportCell(r[k])).join(","),
      ),
    ].join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `scholar-${data.kind}-page.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section
      className="panel institution-feature setup-feature"
      aria-label="Institution reports"
    >
      <div className="panel-heading">
        <div>
          <span className="eyebrow">INSTITUTION REPORTING</span>
          <h2>Reports & reconciliation</h2>
          <p className="muted">
            Live records. Date filters select admission, invoice issue or
            payment date; balances reflect current allocations.
          </p>
        </div>
        <button className="secondary" onClick={() => setRefresh((x) => x + 1)}>
          Refresh report
        </button>
      </div>
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      {!data && !error && <p role="status">Loading report…</p>}
      {data && (
        <>
          <label>
            Report
            <select
              aria-label="Report"
              value={data.kind}
              onChange={(e) => setFilters({ kind: e.target.value })}
            >
              {data.reports.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </label>
          <form onSubmit={submit} className="form-grid">
            <label>
              Search records
              <input
                name="search"
                defaultValue={filters.search}
                maxLength={200}
              />
            </label>
            {data.statuses.length > 0 && (
              <label>
                Report status
                <select name="status" defaultValue={filters.status ?? ""}>
                  <option value="">All statuses</option>
                  {data.statuses.map((s) => (
                    <option key={s} value={s}>
                      {s.replaceAll("_", " ")}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              From date
              <input type="date" name="from" defaultValue={filters.from} />
            </label>
            <label>
              To date
              <input type="date" name="to" defaultValue={filters.to} />
            </label>
            <button type="submit" className="primary">
              Apply report filters
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setFilters({ kind: data.kind })}
            >
              Clear report filters
            </button>
          </form>
          <p>
            {data.total} matching records · Checked{" "}
            {new Date(data.generatedAt).toLocaleString("en-KE")} · School date{" "}
            {data.schoolDay}
          </p>
          {data.kind !== "enrollment" && (
            <p>
              Remaining across all matching records:{" "}
              {formatKES(data.remainingMinor)}
            </p>
          )}
          {data.reconciliation && (
            <div className="panel">
              <h3>Finance reconciliation</h3>
              <p className="muted">
                All-time institution checks, independent of the report filters.
                Unallocated receipts are follow-up work, not proof of a ledger
                error.
              </p>
              <ul className="setup-steps">
                <li>
                  <h4>Student control difference</h4>
                  <p>{formatKES(data.reconciliation.controlDifference)}</p>
                </li>
                <li>
                  <h4>Ledger imbalance</h4>
                  <p>{formatKES(data.reconciliation.ledger_difference)}</p>
                </li>
                <li>
                  <h4>Unbalanced journals</h4>
                  <p>{data.reconciliation.unbalanced_journals}</p>
                </li>
                <li>
                  <h4>Invalid active allocations</h4>
                  <p>{data.reconciliation.invalid_allocations}</p>
                </li>
              </ul>
              <p role="status">
                {[
                  data.reconciliation.controlDifference,
                  data.reconciliation.ledger_difference,
                  data.reconciliation.unbalanced_journals,
                  data.reconciliation.invalid_allocations,
                ].every((v) => v === "0")
                  ? "These reconciliation checks agree."
                  : "Reconciliation exceptions require finance review. No automatic corrections have been made."}
              </p>
            </div>
          )}
          <button
            className="secondary"
            onClick={download}
            disabled={!data.records.length}
          >
            Export this report page (CSV)
          </button>
          <p className="muted">
            Export includes only this page (up to 50 records). Amount columns
            contain exact KES minor units. Pages are live and may change between
            requests.
          </p>
          {!data.records.length && <p>No matching records.</p>}
          <ul className="setup-steps" aria-label="Report records">
            {data.records.map((r) => (
              <li key={r.id}>
                <h3>{r.name}</h3>
                <p>
                  {r.reference} · {r.description}
                </p>
                <p>
                  {r.status.replaceAll("_", " ")} · {r.date}
                </p>
                {r.remainingMinor !== null && (
                  <p>
                    Remaining {formatKES(r.remainingMinor)} of{" "}
                    {formatKES(r.amountMinor ?? "0")}
                  </p>
                )}
                {r.dueOn && (
                  <p>
                    Due {r.dueOn} · {r.overdueDays} days overdue
                  </p>
                )}
              </li>
            ))}
          </ul>
          <div className="actions">
            <button
              className="secondary"
              disabled={!filters.after}
              onClick={() => setFilters({ ...filters, after: undefined })}
            >
              First report page
            </button>
            <button
              className="secondary"
              disabled={!data.next}
              onClick={() =>
                setFilters({ ...filters, after: data.next ?? undefined })
              }
            >
              Next report page
            </button>
          </div>
        </>
      )}
    </section>
  );
}
