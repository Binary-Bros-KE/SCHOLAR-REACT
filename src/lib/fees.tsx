import { useState } from "react";
import { formatKES } from "../domain/finance.js";
import { toneStyle, type Tone } from "./tones";

// Fees: each student's course fee (agreed at admission), what they have paid and the balance.
export type FeeRow = {
  id: string;
  name: string;
  admissionNumber: string;
  course: string;
  cohort: string | null;
  email: string | null;
  phone: string | null;
  active: boolean;
  courseFeeMinor: string;
  discountMinor: string;
  // The fee after discounts.
  feeMinor: string;
  paidMinor: string;
  balanceMinor: string;
  overdueMinor: string;
  hasPlan: boolean;
  nextDueOn: string | null;
  lastPaidOn: string | null;
};
export type FeeDiscount = {
  id: string;
  amountMinor: string;
  reason: string;
  createdAt: string;
  addedBy?: string | null;
  cancelledAt: string | null;
  cancelReason?: string | null;
};
export type FeeInstalment = { dueOn: string; amountMinor: string; paidMinor: string; status: "paid" | "part" | "overdue" | "upcoming" };
export type FeePayment = {
  transactionId?: string;
  paymentId?: string | null;
  number: string;
  amountMinor: string;
  paidOn: string;
  description: string;
  paymentMethod: string;
  reference: string;
  status: "completed" | "cancelled";
  cancelReason?: string | null;
  cancelledAt: string | null;
  recordedBy?: string | null;
};
export type FeeStatementData = {
  institution: string;
  student: FeeRow | null;
  courses: { name: string; duration: string; feeMinor: string; admissionDate: string }[];
  payments: FeePayment[];
  discounts: FeeDiscount[];
  instalments: FeeInstalment[];
};

export const kes = (minor: string | number) => formatKES(Number(minor));
export const feeDay = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
type FeeState = Pick<FeeRow, "balanceMinor" | "paidMinor" | "overdueMinor">;
export const feeTone = (r: FeeState) =>
  BigInt(r.balanceMinor) === 0n ? "green" : BigInt(r.overdueMinor) > 0n || BigInt(r.paidMinor) === 0n ? "red" : "orange";
export const feeLabel = (r: FeeState) =>
  BigInt(r.balanceMinor) === 0n ? "Cleared" : BigInt(r.overdueMinor) > 0n ? "Overdue" : BigInt(r.paidMinor) === 0n ? "Not paid" : "Owing";
const INSTALMENT: Record<FeeInstalment["status"], [string, Tone]> = {
  paid: ["Paid", "green"],
  part: ["Part paid", "orange"],
  overdue: ["Overdue", "red"],
  upcoming: ["Upcoming", "slate"],
};

// The statement a student or the office sees and prints, with a printable receipt per payment.
// The office adds its controls: `actions` per payment, `discountActions` per discount and
// `planActions` beside the instalment plan.
export function FeeStatement({
  data,
  actions,
  discountActions,
  planActions,
}: {
  data: FeeStatementData;
  actions?: (p: FeePayment) => React.ReactNode;
  discountActions?: (d: FeeDiscount) => React.ReactNode;
  planActions?: React.ReactNode;
}) {
  const [receipt, setReceipt] = useState<FeePayment | null>(null);
  const s = data.student;
  if (!s) return <p className="classroom-notice">No fee records yet.</p>;
  if (receipt)
    return (
      <article className="fee-document">
        <header className="fee-document-head">
          <div>
            <h2>{data.institution}</h2>
            <p>Payment receipt {receipt.number}</p>
          </div>
          {receipt.status === "cancelled" && (
            <span className="status-badge" style={toneStyle("slate")}>
              Cancelled
            </span>
          )}
        </header>
        <dl className="fee-document-facts">
          {(
            [
              ["Received from", `${s.name} · ${s.admissionNumber}`],
              ["Course", s.course],
              ["Amount", kes(receipt.amountMinor)],
              ["Date", feeDay(receipt.paidOn)],
              ["Paid by", receipt.paymentMethod],
              ["Reference", receipt.reference],
              ["For", receipt.description],
            ] as [string, string][]
          ).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v || "—"}</dd>
            </div>
          ))}
        </dl>
        <p className="text-secondary">Recorded by the institution. This receipt is not a payment-provider confirmation.</p>
        <div className="application-actions no-print">
          <button type="button" className="secondary" onClick={() => setReceipt(null)}>
            Back to statement
          </button>
          <button type="button" onClick={() => window.print()}>
            Print receipt
          </button>
        </div>
      </article>
    );
  return (
    <article className="fee-document">
      <header className="fee-document-head">
        <div>
          <h2>{data.institution}</h2>
          <p>
            Fee statement · {s.name} · {s.admissionNumber}
          </p>
        </div>
        <span className="status-badge" style={toneStyle(feeTone(s))}>
          {feeLabel(s)}
        </span>
      </header>
      <dl className="fee-summary">
        <div>
          <dt>Course fee</dt>
          <dd>{kes(s.courseFeeMinor)}</dd>
        </div>
        {BigInt(s.discountMinor) > 0n && (
          <div>
            <dt>Discounts</dt>
            <dd>− {kes(s.discountMinor)}</dd>
          </div>
        )}
        <div>
          <dt>Paid</dt>
          <dd>{kes(s.paidMinor)}</dd>
        </div>
        <div className={BigInt(s.balanceMinor) > 0n ? "is-owing" : ""}>
          <dt>Balance</dt>
          <dd>{kes(s.balanceMinor)}</dd>
        </div>
        {BigInt(s.overdueMinor) > 0n && (
          <div className="is-owing">
            <dt>Overdue</dt>
            <dd>{kes(s.overdueMinor)}</dd>
          </div>
        )}
      </dl>
      <ul className="fee-courses">
        {data.courses.map((c, i) => (
          <li key={i}>
            <strong>{c.name}</strong>
            <span className="text-secondary">
              {c.duration} · admitted {feeDay(c.admissionDate)} · {kes(c.feeMinor)}
            </span>
          </li>
        ))}
        {s.cohort && <li className="text-secondary">Cohort: {s.cohort}</li>}
      </ul>
      {(data.discounts.length > 0 || discountActions) && (
        <>
          <h3 className="classroom-subheading">Discounts</h3>
          {!data.discounts.length ? (
            <p className="classroom-empty-line">No discounts.</p>
          ) : (
            <ul className="fee-lines">
              {data.discounts.map((d) => (
                <li key={d.id} className={d.cancelledAt ? "is-cancelled" : ""}>
                  <span>
                    <strong>{d.reason}</strong>
                    <span className="text-secondary">
                      {d.cancelledAt ? `Cancelled${d.cancelReason ? ` · ${d.cancelReason}` : ""}` : `Given ${feeDay(d.createdAt.slice(0, 10))}${d.addedBy ? ` by ${d.addedBy}` : ""}`}
                    </span>
                  </span>
                  <span className="fee-line-amount">− {kes(d.amountMinor)}</span>
                  {!d.cancelledAt && discountActions && <span className="no-print">{discountActions(d)}</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {(data.instalments.length > 0 || planActions) && (
        <>
          <div className="fee-section-head">
            <h3 className="classroom-subheading">Instalment plan</h3>
            {planActions && <span className="no-print">{planActions}</span>}
          </div>
          {!data.instalments.length ? (
            <p className="classroom-empty-line">No plan. The whole balance is due now.</p>
          ) : (
            <>
              <ul className="fee-lines">
                {data.instalments.map((x, i) => (
                  <li key={i}>
                    <span>
                      <strong>
                        {i + 1}. Due {feeDay(x.dueOn)}
                      </strong>
                      {x.status === "part" || (x.status === "overdue" && BigInt(x.paidMinor) > 0n) ? (
                        <span className="text-secondary">{kes(x.paidMinor)} paid</span>
                      ) : null}
                    </span>
                    <span className="fee-line-amount">{kes(x.amountMinor)}</span>
                    <span className="status-badge" style={toneStyle(INSTALMENT[x.status][1])}>
                      {INSTALMENT[x.status][0]}
                    </span>
                  </li>
                ))}
              </ul>
              {planActions && data.instalments.reduce((n, x) => n + BigInt(x.amountMinor), 0n) !== BigInt(s.feeMinor) && (
                <p className="text-secondary">The plan no longer matches the fee after discounts. Update it so the instalments add up to {kes(s.feeMinor)}.</p>
              )}
            </>
          )}
        </>
      )}
      <h3 className="classroom-subheading">Payments</h3>
      {!data.payments.length ? (
        <p className="classroom-empty-line">No payments yet.</p>
      ) : (
        <div className="table-scroll">
          <table className="application-table transactions-table classroom-table fee-payments">
            <thead>
              <tr>
                <th>Date</th>
                <th>Receipt</th>
                <th>Method</th>
                <th className="transaction-amount-head">Amount</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.payments.map((p) => (
                <tr key={p.number} className={p.status === "cancelled" ? "is-cancelled" : ""}>
                  <td data-label="Date">{feeDay(p.paidOn)}</td>
                  <td data-label="Receipt">
                    <strong>{p.number}</strong>
                    {p.status === "cancelled" && <span>Cancelled{p.cancelReason ? ` · ${p.cancelReason.replace(/^Payment cancelled: /, "")}` : ""}</span>}
                    {p.recordedBy && p.status !== "cancelled" && <span>By {p.recordedBy}</span>}
                  </td>
                  <td data-label="Method">
                    {p.paymentMethod || "—"}
                    {p.reference && <span>{p.reference}</span>}
                  </td>
                  <td data-label="Amount" className="transaction-amount is-in">
                    {kes(p.amountMinor)}
                  </td>
                  <td className="fee-row-actions no-print">
                    <button type="button" className="secondary" onClick={() => setReceipt(p)}>
                      Receipt
                    </button>
                    {actions?.(p)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="application-actions no-print">
        <button type="button" className="secondary" onClick={() => window.print()}>
          Print statement
        </button>
      </div>
    </article>
  );
}
