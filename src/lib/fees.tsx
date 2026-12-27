import { useState } from "react";
import { formatKES } from "../domain/finance.js";
import { toneStyle } from "./tones";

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
  feeMinor: string;
  paidMinor: string;
  balanceMinor: string;
  lastPaidOn: string | null;
};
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
};

export const kes = (minor: string | number) => formatKES(Number(minor));
export const feeDay = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
export const feeTone = (r: Pick<FeeRow, "balanceMinor" | "paidMinor">) =>
  BigInt(r.balanceMinor) === 0n ? "green" : BigInt(r.paidMinor) === 0n ? "red" : "orange";
export const feeLabel = (r: Pick<FeeRow, "balanceMinor" | "paidMinor">) =>
  BigInt(r.balanceMinor) === 0n ? "Cleared" : BigInt(r.paidMinor) === 0n ? "Not paid" : "Owing";

// The statement a student or the office sees and prints, with a printable receipt per payment.
// `actions` adds office-only controls (cancel) to each payment row.
export function FeeStatement({ data, actions }: { data: FeeStatementData; actions?: (p: FeePayment) => React.ReactNode }) {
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
          <dd>{kes(s.feeMinor)}</dd>
        </div>
        <div>
          <dt>Paid</dt>
          <dd>{kes(s.paidMinor)}</dd>
        </div>
        <div className={BigInt(s.balanceMinor) > 0n ? "is-owing" : ""}>
          <dt>Balance</dt>
          <dd>{kes(s.balanceMinor)}</dd>
        </div>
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
