import { useEffect, useRef, useState } from "react";
import { request, errorMessage, type Choice } from "../lib/api";
import { StatCard, StatCards } from "../components/Card";
import { contextQuery } from "../lib/staff";
import { toneStyle } from "../lib/tones";
import { notify } from "../lib/notifications";
import { kesMinorOrZero } from "../lib/courses";
import { useDialog, useLoad } from "../lib/classroom";
import { methodDetails, type PaymentMethod } from "../lib/payment-methods";
import { FeeStatement, feeDay, feeLabel, feeTone, kes, type FeePayment, type FeeRow, type FeeStatementData } from "../lib/fees";

// Finance → Fees: every student's course fee, what they have paid and what is left. Payments
// recorded here get a receipt and appear in Transactions; a super admin can cancel a mistake.
type Result = {
  rows: FeeRow[];
  hasMore: boolean;
  stats: { feeMinor: string; paidMinor: string; balanceMinor: string; owing: number; cleared: number; students: number; monthMinor: string };
  today: string;
  canRecord: boolean;
  canCancel: boolean;
  paymentMethods: PaymentMethod[];
};
const FILTERS = [
  ["all", "All"],
  ["owing", "Owing"],
  ["cleared", "Cleared"],
] as const;
type Filter = (typeof FILTERS)[number][0];

export function Fees({ choice, csrf, onAccessDenied }: { choice: Choice; csrf: string; onAccessDenied: () => void }) {
  const [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState<Filter>("all"),
    [offset, setOffset] = useState(0),
    [revision, setRevision] = useState(0),
    [paying, setPaying] = useState<FeeRow | null>(null),
    [viewing, setViewing] = useState<string | null>(null);
  const { data, error } = useLoad<Result>(choice, "/web/fees", { filter, search: query, offset: String(offset) }, revision, onAccessDenied);
  const payDialog = useRef<HTMLDialogElement>(null),
    viewDialog = useRef<HTMLDialogElement>(null);
  useDialog(payDialog, Boolean(paying));
  useDialog(viewDialog, Boolean(viewing));
  useEffect(() => {
    const next = search.trim();
    if (next === query) return;
    const timer = setTimeout(() => {
      setOffset(0);
      setQuery(next);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query]);
  const stats = data?.stats;
  const countOf = (key: Filter) => (!stats ? "…" : key === "all" ? stats.students : key === "owing" ? stats.owing : stats.cleared);
  const collected = stats && BigInt(stats.feeMinor) > 0n ? Number((BigInt(stats.paidMinor) * 100n) / BigInt(stats.feeMinor)) : null;
  return (
    <div className="institution-feature applications-feature transactions-feature classroom fees-feature">
      <StatCards label="Fee totals">
        <StatCard size="compact" tone="blue" icon="book" label="Total fees" value={stats ? kes(stats.feeMinor) : "—"} note={stats && `${stats.students} students`} />
        <StatCard size="compact" tone="green" icon="check" label="Collected" value={stats ? kes(stats.paidMinor) : "—"} note={collected === null ? "Nothing billed yet" : `${collected}% of fees`} />
        <StatCard size="compact" tone="orange" icon="refresh" label="Outstanding" value={stats ? kes(stats.balanceMinor) : "—"} note={stats && `${stats.owing} students owing`} />
        <StatCard size="compact" tone="teal" icon="grid" label="This month" value={stats ? kes(stats.monthMinor) : "—"} note="Fees received" />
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
                aria-label="Search students"
                placeholder="Name, admission no., course or phone"
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button type="submit">Search</button>
            </form>
            <div className="course-filter" role="group" aria-label="Filter students">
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
                  <span className="course-filter-count">{countOf(key)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading fees…</p>
        ) : !data.rows.length ? (
          <div className="application-empty">
            <h3>{query ? "No matching students" : filter === "owing" ? "Nobody owes fees" : filter === "cleared" ? "No cleared students yet" : "No students yet"}</h3>
            <p>{query ? "Try a different name, number or course." : "Students appear here once they are admitted to a course."}</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="application-table transactions-table classroom-table fees-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Course</th>
                  <th className="transaction-amount-head">Fee</th>
                  <th className="transaction-amount-head">Paid</th>
                  <th className="transaction-amount-head">Balance</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id}>
                    <td data-label="Student">
                      <strong>{r.name}</strong>
                      <span>{r.admissionNumber}</span>
                    </td>
                    <td data-label="Course">
                      {r.course}
                      {r.cohort && <span>{r.cohort}</span>}
                    </td>
                    <td data-label="Fee" className="transaction-amount">
                      {kes(r.feeMinor)}
                    </td>
                    <td data-label="Paid" className="transaction-amount">
                      {kes(r.paidMinor)}
                      {r.lastPaidOn && <span>Last {feeDay(r.lastPaidOn)}</span>}
                    </td>
                    <td data-label="Balance" className="transaction-amount fee-balance">
                      {kes(r.balanceMinor)}
                    </td>
                    <td data-label="Status">
                      <span className="status-badge" style={toneStyle(feeTone(r))}>
                        {feeLabel(r)}
                      </span>
                    </td>
                    <td className="fee-row-actions">
                      {data.canRecord && BigInt(r.balanceMinor) > 0n && <button onClick={() => setPaying(r)}>Record payment</button>}
                      <button className="secondary" onClick={() => setViewing(r.id)}>
                        Statement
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
          <span>Page {Math.floor(offset / 50) + 1}</span>
          <button className="secondary" disabled={!data?.hasMore} onClick={() => setOffset((n) => n + 50)}>
            Next
          </button>
        </div>
      </section>

      <dialog ref={payDialog} className="web-dialog application-dialog classroom-dialog" aria-label="Record payment" onClose={(e) => e.target === e.currentTarget && setPaying(null)}>
        {paying && data && (
          <RecordPayment
            key={paying.id}
            choice={choice}
            csrf={csrf}
            row={paying}
            today={data.today}
            methods={data.paymentMethods}
            onClose={() => setPaying(null)}
            onRecorded={() => {
              setPaying(null);
              setRevision((n) => n + 1);
              setViewing(paying.id);
            }}
          />
        )}
      </dialog>
      <dialog ref={viewDialog} className="web-dialog application-dialog classroom-dialog fee-print" aria-label="Fee statement" onClose={(e) => e.target === e.currentTarget && setViewing(null)}>
        {viewing && (
          <Statement
            key={`${viewing}-${revision}`}
            choice={choice}
            csrf={csrf}
            id={viewing}
            canCancel={Boolean(data?.canCancel)}
            onClose={() => setViewing(null)}
            onChanged={() => setRevision((n) => n + 1)}
          />
        )}
      </dialog>
    </div>
  );
}

function RecordPayment({
  choice,
  csrf,
  row,
  today,
  methods,
  onClose,
  onRecorded,
}: {
  choice: Choice;
  csrf: string;
  row: FeeRow;
  today: string;
  methods: PaymentMethod[];
  onClose: () => void;
  onRecorded: () => void;
}) {
  const [amount, setAmount] = useState(""),
    [methodId, setMethodId] = useState(methods[0]?.id ?? ""),
    [reference, setReference] = useState(""),
    [paidOn, setPaidOn] = useState(today),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [formError, setFormError] = useState("");
  // One operation ID per payment attempt, so a retried request is not recorded twice.
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const method = methods.find((m) => m.id === methodId);
  const balance = (Number(row.balanceMinor) / 100).toFixed(2).replace(/\.00$/, "");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    let amountMinor: number;
    try {
      amountMinor = kesMinorOrZero(amount);
    } catch {
      setFormError("Enter the amount in shillings, for example 5000 or 5000.50.");
      return;
    }
    if (amountMinor <= 0) {
      setFormError("Enter an amount greater than zero.");
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      const r = await request<{ receiptNumber: string; balanceMinor: string }>("/web/fees/commands?" + contextQuery(choice), {
        method: "POST",
        csrf,
        body: {
          operationId,
          action: "payment.record",
          input: { studentId: row.id, amountMinor, paymentMethodId: methodId, reference: method?.referenceRequired ? reference : reference.trim() ? reference : "", paidOn, note },
        },
      });
      notify.success(`Receipt ${r.receiptNumber} recorded. Balance ${kes(r.balanceMinor)}.`);
      onRecorded();
    } catch (err) {
      setFormError(errorMessage(err));
      setOperationId(crypto.randomUUID());
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="classroom-dialog-body" onSubmit={(e) => void submit(e)}>
      <header className="course-dialog-header">
        <div>
          <h2>Record payment</h2>
          <p className="text-secondary">
            {row.name} · {row.admissionNumber} · balance {kes(row.balanceMinor)}
          </p>
        </div>
        <button type="button" className="text-button" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      <div className="fee-form">
        <label>
          Amount (KSh)
          <span className="fee-amount-row">
            <input inputMode="decimal" required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={balance} disabled={busy} />
            <button type="button" className="secondary" onClick={() => setAmount(balance)} disabled={busy}>
              Full balance
            </button>
          </span>
        </label>
        <label>
          Payment method
          <select value={methodId} onChange={(e) => setMethodId(e.target.value)} required disabled={busy}>
            {!methods.length && <option value="">No payment methods — add one in Payment methods</option>}
            {methods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          {method && methodDetails(method) && <span className="text-secondary">{methodDetails(method)}</span>}
        </label>
        <label>
          {method?.referenceRequired ? "Payment reference" : "Reference (optional)"}
          <input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            required={Boolean(method?.referenceRequired)}
            maxLength={40}
            placeholder={method?.name === "M-PESA" ? "e.g. SGH7K2LQ9P" : ""}
            disabled={busy}
          />
        </label>
        <label>
          Date paid
          <input type="date" value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value)} required disabled={busy} />
        </label>
        <label className="fee-form-wide">
          Note (optional)
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Second instalment" disabled={busy} />
        </label>
      </div>
      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}
      <div className="application-actions">
        <button type="button" className="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="submit" disabled={busy || !methods.length}>
          {busy ? "Recording…" : "Record payment"}
        </button>
      </div>
    </form>
  );
}

function Statement({
  choice,
  csrf,
  id,
  canCancel,
  onClose,
  onChanged,
}: {
  choice: Choice;
  csrf: string;
  id: string;
  canCancel: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [revision, setRevision] = useState(0),
    [cancelling, setCancelling] = useState<FeePayment | null>(null),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false);
  const { data, error } = useLoad<FeeStatementData>(choice, "/web/fees/statement", { id }, revision, () => {});
  async function cancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelling || busy) return;
    setBusy(true);
    try {
      await request("/web/fees/commands?" + contextQuery(choice), {
        method: "POST",
        csrf,
        body: { operationId: crypto.randomUUID(), action: "payment.cancel", input: { paymentId: cancelling.paymentId, reason } },
      });
      notify.success(`Receipt ${cancelling.number} cancelled.`);
      setCancelling(null);
      setReason("");
      setRevision((n) => n + 1);
      onChanged();
    } catch (err) {
      notify.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="classroom-dialog-body">
      <header className="course-dialog-header no-print">
        <div>
          <h2>Fee statement</h2>
        </div>
        <button type="button" className="text-button" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p role="status">Loading statement…</p>
      ) : (
        <>
          <FeeStatement
            data={data}
            actions={(p) =>
              canCancel &&
              p.status === "completed" &&
              p.paymentId && (
                <button type="button" className="secondary danger-outline" onClick={() => setCancelling(p)}>
                  Cancel
                </button>
              )
            }
          />
          {cancelling && (
            <form className="fee-cancel no-print" onSubmit={(e) => void cancel(e)}>
              <label>
                Why is receipt {cancelling.number} ({kes(cancelling.amountMinor)}) being cancelled?
                <input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={500} autoFocus placeholder="e.g. Recorded for the wrong student" />
              </label>
              <p className="text-secondary">The payment stays on record as cancelled and the amount is added back to the balance.</p>
              <div className="application-actions">
                <button type="button" className="secondary" onClick={() => setCancelling(null)} disabled={busy}>
                  Keep payment
                </button>
                <button type="submit" className="danger" disabled={busy || !reason.trim()}>
                  {busy ? "Cancelling…" : "Cancel payment"}
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}
