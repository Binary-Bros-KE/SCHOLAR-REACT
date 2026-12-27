import { useEffect, useRef, useState } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
import { StatCard, StatCards } from "../components/Card";
import { contextQuery } from "../lib/staff";
import { toneStyle } from "../lib/tones";
import { formatKES } from "../domain/finance.js";

// Finance → Transactions: every movement of money. Money in is green, money out red;
// cancelled transactions stay listed but never count towards the totals.
// The page opens on this month (list and stat cards); choosing All time, or paging on past the
// end of this month, shows every transaction. It is read-only: transactions come only from the
// actions that move money (admissions, Finance payments), never entered here.
type Direction = "in" | "out";
type Transaction = {
  id: string;
  number: string;
  direction: Direction;
  category: string;
  amountMinor: string;
  occurredOn: string;
  description: string;
  party: string;
  paymentMethod: string;
  reference: string;
  source: string;
  status: "completed" | "cancelled";
  cancelledAt: string | null;
  cancelReason: string | null;
  cancelledBy: string | null;
  createdBy: string | null;
  createdAt: string;
  version: number;
};
type Period = "month" | "all";
type Result = {
  rows: Transaction[];
  hasMore: boolean;
  // Transactions in this view, and (this month only) matching ones before it.
  matching: number;
  older: number;
  period: Period;
  monthStart: string;
  stats: { inMinor: string; outMinor: string; inCount: number; outCount: number; cancelled: number; total: number };
  categories: Record<Direction, Record<string, string>>;
  today: string;
};
const FILTERS = [
  ["all", "All"],
  ["in", "Money in"],
  ["out", "Money out"],
  ["cancelled", "Cancelled"],
] as const;
type Filter = (typeof FILTERS)[number][0];
const SOURCES: Record<string, string> = {
  admission: "Admission",
  "finance-payment": "Finance payment",
};
const kes = (minor: string | number) => formatKES(Number(minor));
const day = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString();
export function Transactions({
  choice,
  csrf,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
}) {
  const [data, setData] = useState<Result | null>(null),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState<Filter>("all"),
    [period, setPeriod] = useState<Period>("month"),
    [offset, setOffset] = useState(0),
    [viewing, setViewing] = useState<Transaction | null>(null);
  const viewDialog = useRef<HTMLDialogElement>(null);
  const q = contextQuery(choice);
  useEffect(() => {
    const c = new AbortController();
    setError("");
    request<Result>(
      "/web/transactions?" + q + "&" + new URLSearchParams({ filter, period, search: query, offset: String(offset) }),
      { signal: c.signal },
    )
      .then(setData)
      .catch((e) => {
        if (c.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status)) onAccessDenied();
      });
    return () => c.abort();
  }, [q, filter, period, query, offset]);
  // Search as the user types; the short pause avoids a request per keystroke.
  useEffect(() => {
    const next = search.trim();
    if (next === query) return;
    const timer = setTimeout(() => {
      setOffset(0);
      setQuery(next);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query]);
  useEffect(() => {
    if (viewing && !viewDialog.current?.open) viewDialog.current?.showModal();
    if (!viewing && viewDialog.current?.open) viewDialog.current.close();
  }, [viewing]);
  const stats = data?.stats;
  const countOf = (key: Filter) =>
    !stats ? undefined : key === "all" ? stats.total : key === "in" ? stats.inCount : key === "out" ? stats.outCount : stats.cancelled;
  const categoryName = (t: Pick<Transaction, "direction" | "category">) => data?.categories[t.direction]?.[t.category] ?? t.category;
  const net = stats ? Number(stats.inMinor) - Number(stats.outMinor) : 0;
  const monthName = data ? new Date(data.monthStart + "T00:00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "";
  const scope = period === "month" ? monthName || "This month" : "All time";
  // Past the last of this month's transactions, Next carries on into every older one.
  const continuesPastMonth = Boolean(data && period === "month" && !data.hasMore && data.older > 0);
  function next() {
    if (!data) return;
    if (data.hasMore) setOffset((n) => n + 50);
    else if (continuesPastMonth) {
      setPeriod("all");
      setOffset(data.matching);
    }
  }
  return (
    <div className="institution-feature applications-feature transactions-feature">
      <StatCards label="Transaction totals">
        <StatCard size="compact" tone="green" icon="check" label="Money in" value={stats ? kes(stats.inMinor) : "—"} note={stats && `${scope} · ${stats.inCount} transactions`} />
        <StatCard size="compact" tone="red" icon="logout" label="Money out" value={stats ? kes(stats.outMinor) : "—"} note={stats && `${scope} · ${stats.outCount} transactions`} />
        <StatCard size="compact" tone="blue" icon="grid" label="Net" value={stats ? (net < 0 ? "−" : "") + kes(Math.abs(net)) : "—"} note={`${scope} · money in minus money out`} />
        <StatCard size="compact" tone="slate" icon="refresh" label="Cancelled" value={stats?.cancelled ?? "—"} note={`${scope} · not counted in totals`} />
      </StatCards>
      <section className="panel">
        <div className="application-toolbar">
          <div className="employee-toolbar-start">
            <form
              className="application-search"
              onSubmit={(e) => {
                e.preventDefault();
                setOffset(0);
                setQuery(search.trim());
              }}
            >
              <input
                type="search"
                aria-label="Search transactions"
                placeholder="Number, description, name or reference"
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button type="submit">Search</button>
            </form>
            <div className="course-filter" role="group" aria-label="Period">
              {(
                [
                  ["month", "This month"],
                  ["all", "All time"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="secondary"
                  aria-pressed={period === key}
                  onClick={() => {
                    setOffset(0);
                    setPeriod(key);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="course-filter" role="group" aria-label="Filter transactions">
              {FILTERS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="secondary"
                  aria-pressed={filter === key}
                  onClick={() => {
                    setOffset(0);
                    setFilter(key);
                  }}
                >
                  {label}
                  <span className="course-filter-count">{countOf(key) ?? "…"}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading transactions…</p>
        ) : !data.rows.length ? (
          <div className="application-empty">
            <h3>{query ? "No matching transactions" : period === "month" ? `No transactions in ${monthName} yet` : "No transactions yet"}</h3>
            <p>
              {query
                ? "Try a different number, name or reference."
                : period === "month" && data.older > 0
                  ? "Earlier transactions are under All time."
                  : "Fees paid at admission and payments recorded in Finance appear here automatically."}
            </p>
            {!query && period === "month" && data.older > 0 && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setOffset(0);
                  setPeriod("all");
                }}
              >
                Show all time
              </button>
            )}
          </div>
        ) : (
          <div className="table-scroll">
            <table className="application-table transactions-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Transaction</th>
                  <th>Category</th>
                  <th>Method</th>
                  <th className="transaction-amount-head">Amount</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((t) => (
                  <tr key={t.id} className={t.status === "cancelled" ? "is-cancelled" : ""}>
                    <td>{day(t.occurredOn)}</td>
                    <td>
                      <strong>{t.description}</strong>
                      <span>
                        {t.number}
                        {t.party ? ` · ${t.party}` : ""}
                      </span>
                    </td>
                    <td>{categoryName(t)}</td>
                    <td>
                      {t.paymentMethod || "—"}
                      {t.reference && <span>{t.reference}</span>}
                    </td>
                    <td className={`transaction-amount is-${t.direction}`}>
                      {t.direction === "in" ? "+" : "−"}
                      {kes(t.amountMinor)}
                    </td>
                    <td>
                      <span
                        className="status-badge"
                        style={toneStyle(t.status === "cancelled" ? "slate" : t.direction === "in" ? "green" : "red")}
                      >
                        {t.status === "cancelled" ? "Cancelled" : t.direction === "in" ? "Money in" : "Money out"}
                      </span>
                    </td>
                    <td>
                      <button
                        className="secondary"
                        onClick={() => setViewing(t)}
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="application-list-heading application-pager">
          <button className="secondary" disabled={offset === 0 || !data} onClick={() => setOffset((n) => Math.max(0, n - 50))}>
            Previous
          </button>
          <span>
            {scope} · page {Math.floor(offset / 50) + 1}
          </span>
          <button
            className="secondary"
            disabled={!data?.hasMore && !continuesPastMonth}
            title={continuesPastMonth ? "Show older transactions too" : undefined}
            onClick={next}
          >
            {continuesPastMonth ? "Older →" : "Next"}
          </button>
        </div>
      </section>

      <dialog ref={viewDialog} className="web-dialog application-dialog" aria-label="Transaction details" onClose={() => setViewing(null)}>
        {viewing && (
          <div className="application-detail">
            <header
              className="application-detail-banner"
              style={toneStyle(viewing.status === "cancelled" ? "slate" : viewing.direction === "in" ? "green" : "red")}
            >
              <div>
                <span className="application-detail-status">
                  {viewing.status === "cancelled" ? "Cancelled" : viewing.direction === "in" ? "Money in" : "Money out"}
                </span>
                <h2>
                  {viewing.direction === "in" ? "+" : "−"}
                  {kes(viewing.amountMinor)}
                </h2>
                <p>
                  {viewing.number} · {viewing.description}
                </p>
              </div>
              <button type="button" className="text-button application-detail-close" aria-label="Close details" onClick={() => setViewing(null)}>
                ✕
              </button>
            </header>
            <section className="application-review-section">
              <dl className="application-review-grid">
                {(
                  [
                    ["Date", day(viewing.occurredOn)],
                    ["Category", categoryName(viewing)],
                    [viewing.direction === "in" ? "Received from" : "Paid to", viewing.party],
                    ["Payment method", viewing.paymentMethod],
                    ["Reference", viewing.reference],
                    ["Recorded from", SOURCES[viewing.source] ?? viewing.source],
                    ["Recorded by", viewing.createdBy],
                    ["Recorded at", new Date(viewing.createdAt).toLocaleString()],
                  ] as [string, string | null][]
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value || "Not recorded"}</dd>
                  </div>
                ))}
              </dl>
            </section>
            {viewing.status === "cancelled" ? (
              <p className="application-note is-rejected">
                <strong>Cancelled</strong>
                {viewing.cancelledAt ? ` ${new Date(viewing.cancelledAt).toLocaleString()}` : ""}
                {viewing.cancelledBy ? ` by ${viewing.cancelledBy}` : ""}. {viewing.cancelReason}
              </p>
            ) : (
              <p className="application-note">
                {viewing.source === "finance-payment"
                  ? "Recorded from a Finance payment. Reversing that payment in Finance cancels this transaction."
                  : viewing.source === "admission"
                    ? "Recorded when the student was admitted and paid their fee."
                    : "Recorded automatically by the action that moved this money."}{" "}
                Transactions can't be entered or changed here.
              </p>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
