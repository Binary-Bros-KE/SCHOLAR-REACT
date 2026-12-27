import type { Choice } from "../../lib/api";
import { StatCard, StatCards } from "../../components/Card";
import { useLoad } from "../../lib/classroom";
import { methodDetails, type PaymentMethod } from "../../lib/payment-methods";
import { FeeStatement, feeDay, kes, type FeeStatementData } from "../../lib/fees";

type MyFees = FeeStatementData & {
  paymentMethods: Pick<PaymentMethod, "id" | "name" | "codeLabel" | "code" | "secondaryLabel" | "secondaryCode">[];
};

// The student's own fees: course fee, what they have paid, the balance, receipts and where to pay.
export function StudentFees({ choice, onAccessDenied }: { choice: Choice; onAccessDenied: () => void }) {
  const { data, error } = useLoad<MyFees>(choice, "/web/my-fees", {}, 0, onAccessDenied);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading your fees…</p>;
  const s = data.student;
  const owing = s ? BigInt(s.balanceMinor) > 0n : false;
  const done = data.payments.filter((p) => p.status === "completed");
  const where = data.paymentMethods.filter((m) => methodDetails(m));
  return (
    <div className="institution-feature classroom fee-page-print">
      {s && (
        <StatCards label="Fee summary">
          <StatCard size="compact" tone="blue" icon="book" label="Course fee" value={kes(s.feeMinor)} note={s.course} />
          <StatCard size="compact" tone="green" icon="check" label="Paid" value={kes(s.paidMinor)} note={`${done.length} payment${done.length === 1 ? "" : "s"}`} />
          <StatCard
            size="compact"
            tone={owing ? "orange" : "teal"}
            icon="refresh"
            label="Balance"
            value={kes(s.balanceMinor)}
            note={owing ? "Still to pay" : "Fully paid"}
          />
          <StatCard size="compact" tone="purple" icon="grid" label="Last payment" value={s.lastPaidOn ? feeDay(s.lastPaidOn) : "—"} note={done[0] ? kes(done[0].amountMinor) : "None yet"} />
        </StatCards>
      )}
      {owing && where.length > 0 && (
        <section className="panel no-print">
          <h3 className="classroom-subheading">How to pay</h3>
          <ul className="fee-courses">
            {where.map((m) => (
              <li key={m.id}>
                <strong>{m.name}</strong>
                <span className="text-secondary">{methodDetails(m)}</span>
              </li>
            ))}
          </ul>
          <p className="text-secondary">Use your admission number {s?.admissionNumber} as the account or reference where asked. Payments show here once the office records them.</p>
        </section>
      )}
      <section className="panel">
        <FeeStatement data={data} />
      </section>
    </div>
  );
}
