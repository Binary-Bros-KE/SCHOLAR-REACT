import { useEffect, useRef, useState } from "react";
import { request, errorMessage, type Choice } from "../lib/api";
import { StatCard, StatCards } from "../components/Card";
import { Exporter, allPages, type ExportSpec } from "../components/Exporter";
import { contextQuery } from "../lib/staff";
import { toneStyle } from "../lib/tones";
import { notify } from "../lib/notifications";
import { kesMinorOrZero } from "../lib/courses";
import { useDialog, useLoad } from "../lib/classroom";
import { methodDetails, type PaymentMethod } from "../lib/payment-methods";
import { FeeStatement, feeDay, feeLabel, feeTone, kes, type FeeDiscount, type FeePayment, type FeeRow, type FeeStatementData } from "../lib/fees";

// Finance → Fees: every student's course fee, what they have paid and what is left. Payments
// recorded here get a receipt and appear in Transactions; a super admin can cancel a mistake.
type Result = {
  rows: FeeRow[];
  hasMore: boolean;
  stats: {
    feeMinor: string;
    paidMinor: string;
    balanceMinor: string;
    overdueMinor: string;
    owing: number;
    overdue: number;
    cleared: number;
    students: number;
    monthMinor: string;
  };
  today: string;
  canRecord: boolean;
  canCancel: boolean;
  canDiscount: boolean;
  paymentMethods: PaymentMethod[];
};
const FILTERS = [
  ["all", "All"],
  ["owing", "Owing"],
  ["overdue", "Overdue"],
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
  // Exports every student's balance matching the current filter and search. In Excel, amounts
  // are numbers in shillings so they can be added up.
  const shillings = (minor: string) => Number(minor) / 100;
  const money = (label: string, pick: (r: FeeRow) => string) => ({
    label,
    value: (r: FeeRow) => shillings(pick(r)),
    text: (r: FeeRow) => kes(pick(r)),
    align: "right" as const,
  });
  const exportSpec: ExportSpec<FeeRow> = {
    title: "Fee balances",
    file: "fee-balances",
    subtitle: [`${FILTERS.find(([k]) => k === filter)![1]} students`, query && `Search: "${query}"`, "Amounts in KES"].filter(Boolean).join("  ·  "),
    columns: [
      { label: "Student", value: (r) => r.name },
      { label: "Admission no.", value: (r) => r.admissionNumber },
      { label: "Course", value: (r) => r.course },
      { label: "Phone", value: (r) => r.phone ?? "" },
      money("Fee", (r) => r.feeMinor),
      money("Paid", (r) => r.paidMinor),
      money("Balance", (r) => r.balanceMinor),
      money("Overdue", (r) => r.overdueMinor),
      { label: "Status", value: (r) => feeLabel(r) },
    ],
    load: () =>
      allPages((offset) =>
        request<Result>("/web/fees?" + contextQuery(choice) + "&" + new URLSearchParams({ filter, search: query, offset: String(offset) })),
      ),
  };
  const countOf = (key: Filter) => (!stats ? "…" : key === "all" ? stats.students : stats[key]);
  const collected = stats && BigInt(stats.feeMinor) > 0n ? Number((BigInt(stats.paidMinor) * 100n) / BigInt(stats.feeMinor)) : null;
  return (
    <div className="institution-feature applications-feature transactions-feature classroom fees-feature">
      <StatCards label="Fee totals">
        <StatCard size="compact" tone="blue" icon="book" label="Total fees" value={stats ? kes(stats.feeMinor) : "—"} note={stats && `${stats.students} students`} />
        <StatCard size="compact" tone="green" icon="check" label="Collected" value={stats ? kes(stats.paidMinor) : "—"} note={collected === null ? "Nothing billed yet" : `${collected}% of fees`} />
        <StatCard size="compact" tone="orange" icon="refresh" label="Outstanding" value={stats ? kes(stats.balanceMinor) : "—"} note={stats && (stats.overdue ? `${stats.owing} owing · ${stats.overdue} overdue (${kes(stats.overdueMinor)})` : `${stats.owing} students owing`)} />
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
            <Exporter spec={exportSpec} />
          </div>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading fees…</p>
        ) : !data.rows.length ? (
          <div className="application-empty">
            <h3>
              {query
                ? "No matching students"
                : filter === "owing"
                  ? "Nobody owes fees"
                  : filter === "overdue"
                    ? "Nobody is behind on an instalment"
                    : filter === "cleared"
                      ? "No cleared students yet"
                      : "No students yet"}
            </h3>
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
                      {BigInt(r.overdueMinor) > 0n ? (
                        <span className="fee-overdue-note">{kes(r.overdueMinor)} overdue</span>
                      ) : (
                        r.nextDueOn && <span>Next due {feeDay(r.nextDueOn)}</span>
                      )}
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
            canDiscount={Boolean(data?.canDiscount)}
            canPlan={Boolean(data?.canRecord)}
            today={data?.today ?? ""}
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

type Pending = { kind: "payment"; item: FeePayment } | { kind: "discount"; item: FeeDiscount } | { kind: "add-discount" } | { kind: "plan" };

function Statement({
  choice,
  csrf,
  id,
  canCancel,
  canDiscount,
  canPlan,
  today,
  onClose,
  onChanged,
}: {
  choice: Choice;
  csrf: string;
  id: string;
  canCancel: boolean;
  canDiscount: boolean;
  canPlan: boolean;
  today: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [revision, setRevision] = useState(0),
    [pending, setPending] = useState<Pending | null>(null),
    [reason, setReason] = useState(""),
    [amount, setAmount] = useState(""),
    [busy, setBusy] = useState(false);
  const { data, error } = useLoad<FeeStatementData>(choice, "/web/fees/statement", { id }, revision, () => {});
  const open = (next: Pending | null) => {
    setPending(next);
    setReason("");
    setAmount("");
  };
  async function send(action: string, input: unknown, done: string) {
    setBusy(true);
    try {
      await request("/web/fees/commands?" + contextQuery(choice), { method: "POST", csrf, body: { operationId: crypto.randomUUID(), action, input } });
      notify.success(done);
      open(null);
      setRevision((n) => n + 1);
      onChanged();
    } catch (err) {
      notify.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!pending || busy) return;
    if (pending.kind === "payment") void send("payment.cancel", { paymentId: pending.item.paymentId, reason }, `Receipt ${pending.item.number} cancelled.`);
    else if (pending.kind === "discount") void send("discount.cancel", { discountId: pending.item.id, reason }, "Discount cancelled.");
    else if (pending.kind === "add-discount") {
      let amountMinor: number;
      try {
        amountMinor = kesMinorOrZero(amount);
      } catch {
        notify.error("Enter the amount in shillings, for example 5000.");
        return;
      }
      if (amountMinor <= 0) return void notify.error("Enter an amount greater than zero.");
      void send("discount.add", { studentId: id, amountMinor, reason }, `Discount of ${kes(amountMinor)} added.`);
    }
  }
  const owing = data?.student ? BigInt(data.student.balanceMinor) > 0n : false;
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
      ) : pending?.kind === "plan" && data.student ? (
        <PlanEditor
          data={data}
          today={today}
          busy={busy}
          onCancel={() => open(null)}
          onSave={(instalments) => void send("plan.set", { studentId: id, instalments }, instalments.length ? `Plan of ${instalments.length} instalments saved.` : "Plan removed.")}
        />
      ) : (
        <>
          <FeeStatement
            data={data}
            actions={(p) =>
              canCancel &&
              p.status === "completed" &&
              p.paymentId && (
                <button type="button" className="secondary danger-outline" onClick={() => open({ kind: "payment", item: p })}>
                  Cancel
                </button>
              )
            }
            discountActions={
              canDiscount
                ? (d) => (
                    <button type="button" className="secondary danger-outline" onClick={() => open({ kind: "discount", item: d })}>
                      Cancel
                    </button>
                  )
                : undefined
            }
            planActions={
              canPlan && data.student && (owing || data.instalments.length > 0) ? (
                <button type="button" className="secondary" onClick={() => open({ kind: "plan" })}>
                  {data.instalments.length ? "Change plan" : "Set up a plan"}
                </button>
              ) : undefined
            }
          />
          {canDiscount && owing && !pending && (
            <div className="application-actions no-print">
              <button type="button" className="secondary" onClick={() => open({ kind: "add-discount" })}>
                Add discount
              </button>
            </div>
          )}
          {pending && pending.kind !== "plan" && (
            <form className="fee-cancel no-print" onSubmit={submit}>
              {pending.kind === "add-discount" ? (
                <div className="fee-form">
                  <label>
                    Discount (KSh)
                    <input inputMode="decimal" required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} disabled={busy} />
                    <span className="text-secondary">Up to the balance of {kes(data.student?.balanceMinor ?? "0")}.</span>
                  </label>
                  <label>
                    Reason
                    <input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={200} placeholder="e.g. Sibling discount, scholarship" disabled={busy} />
                  </label>
                </div>
              ) : (
                <label>
                  {pending.kind === "payment"
                    ? `Why is receipt ${pending.item.number} (${kes(pending.item.amountMinor)}) being cancelled?`
                    : `Why is the ${kes(pending.item.amountMinor)} discount (${pending.item.reason}) being cancelled?`}
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    required
                    maxLength={pending.kind === "payment" ? 500 : 200}
                    autoFocus
                    placeholder={pending.kind === "payment" ? "e.g. Recorded for the wrong student" : "e.g. Given by mistake"}
                  />
                </label>
              )}
              <p className="text-secondary">
                {pending.kind === "payment"
                  ? "The payment stays on record as cancelled and the amount is added back to the balance."
                  : pending.kind === "discount"
                    ? "The discount stays on record as cancelled and the amount is added back to the balance."
                    : "The discount lowers what the student owes. It shows on their statement with the reason."}
              </p>
              <div className="application-actions">
                <button type="button" className="secondary" onClick={() => open(null)} disabled={busy}>
                  {pending.kind === "add-discount" ? "Cancel" : "Keep it"}
                </button>
                <button type="submit" className={pending.kind === "add-discount" ? "" : "danger"} disabled={busy || !reason.trim()}>
                  {busy ? "Saving…" : pending.kind === "add-discount" ? "Add discount" : pending.kind === "payment" ? "Cancel payment" : "Cancel discount"}
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}

// Adds months to a civil date, keeping the day where the month allows (31 Jan → 28 Feb).
function addMonths(iso: string, months: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
const shillings = (minor: bigint) => (Number(minor) / 100).toFixed(2).replace(/\.00$/, "");

// The instalments cover the whole fee after discounts, deposit included, so what was already
// paid becomes the first instalment when splitting.
function PlanEditor({
  data,
  today,
  busy,
  onCancel,
  onSave,
}: {
  data: FeeStatementData;
  today: string;
  busy: boolean;
  onCancel: () => void;
  onSave: (instalments: { dueOn: string; amountMinor: number }[]) => void;
}) {
  const s = data.student!;
  const fee = BigInt(s.feeMinor),
    paid = BigInt(s.paidMinor);
  const [rows, setRows] = useState(() => data.instalments.map((x) => ({ dueOn: x.dueOn, amount: shillings(BigInt(x.amountMinor)) })));
  const [count, setCount] = useState(3),
    [start, setStart] = useState(() => addMonths(today, 1));
  function split() {
    const left = fee - paid,
      n = BigInt(count),
      each = (left / n / 100n) * 100n;
    const next = paid > 0n ? [{ dueOn: s.lastPaidOn && s.lastPaidOn < start ? s.lastPaidOn : today, amount: shillings(paid) }] : [];
    for (let i = 0; i < count; i++) next.push({ dueOn: addMonths(start, i), amount: shillings(i === count - 1 ? left - each * (n - 1n) : each) });
    setRows(next);
  }
  let total = 0n,
    invalid = false;
  for (const r of rows)
    try {
      total += BigInt(kesMinorOrZero(r.amount));
    } catch {
      invalid = true;
    }
  const off = invalid || total !== fee;
  const set = (i: number, key: "dueOn" | "amount", value: string) => setRows((all) => all.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  return (
    <form
      className="fee-document"
      onSubmit={(e) => {
        e.preventDefault();
        if (!off) onSave(rows.map((r) => ({ dueOn: r.dueOn, amountMinor: kesMinorOrZero(r.amount) })));
      }}
    >
      <div>
        <h3 className="classroom-subheading">Instalment plan · {s.name}</h3>
        <p className="text-secondary">
          The instalments add up to the fee after discounts, {kes(s.feeMinor)}
          {paid > 0n ? `, including the ${kes(s.paidMinor)} already paid` : ""}. Anything due before today and not yet paid shows as overdue.
        </p>
      </div>
      <div className="fee-plan-split">
        <label>
          Split the balance into
          <select value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={busy}>
            {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
              <option key={n} value={n}>
                {n} monthly {n === 1 ? "payment" : "payments"}
              </option>
            ))}
          </select>
        </label>
        <label>
          First due
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} disabled={busy} />
        </label>
        <button type="button" className="secondary" onClick={split} disabled={busy || !start || fee <= paid}>
          Fill in
        </button>
      </div>
      <div className="fee-plan-rows">
        {rows.map((r, i) => (
          <div className="fee-plan-row" key={i}>
            <span className="text-secondary">{i + 1}.</span>
            <input type="date" aria-label={`Instalment ${i + 1} due date`} value={r.dueOn} onChange={(e) => set(i, "dueOn", e.target.value)} required disabled={busy} />
            <input inputMode="decimal" aria-label={`Instalment ${i + 1} amount (KSh)`} value={r.amount} onChange={(e) => set(i, "amount", e.target.value)} required disabled={busy} />
            <button type="button" className="text-button" aria-label={`Remove instalment ${i + 1}`} onClick={() => setRows((all) => all.filter((_, j) => j !== i))} disabled={busy}>
              ✕
            </button>
          </div>
        ))}
        {rows.length < 24 && (
          <button
            type="button"
            className="secondary"
            onClick={() => setRows((all) => [...all, { dueOn: all.length ? addMonths(all[all.length - 1].dueOn, 1) : start, amount: "" }])}
            disabled={busy}
          >
            Add instalment
          </button>
        )}
      </div>
      <p className={"fee-plan-total" + (off && rows.length ? " is-off" : "")}>
        <span>
          Total <strong>{invalid ? "—" : kes(total.toString())}</strong> of {kes(s.feeMinor)}
        </span>
        {rows.length > 0 && off && !invalid && (
          <span className="text-secondary">{total < fee ? `${kes((fee - total).toString())} still to place` : `${kes((total - fee).toString())} too much`}</span>
        )}
      </p>
      <div className="application-actions">
        {data.instalments.length > 0 && (
          <button type="button" className="secondary danger-outline" onClick={() => onSave([])} disabled={busy}>
            Remove plan
          </button>
        )}
        <button type="button" className="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="submit" disabled={busy || !rows.length || off}>
          {busy ? "Saving…" : "Save plan"}
        </button>
      </div>
    </form>
  );
}

