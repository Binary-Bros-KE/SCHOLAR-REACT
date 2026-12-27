import { useFeedback } from "../lib/notifications";
import { useEffect, useState } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
type Money = {
  id: string;
  number: string;
  status: string;
  amount_minor: string;
};
type Data = {
  student: { firstName: string; lastName: string; admissionNumber: string };
  summary: {
    invoiced: string;
    collected: string;
    outstanding: string;
    unallocated: string;
    balance: string;
  };
  invoices: (Money & {
    issued_on: string;
    dueOn: string;
    name: string;
    outstanding_minor: string;
  })[];
  receipts: (Money & {
    paid_on: string;
    method: string;
    unallocated_minor: string;
  })[];
  statement: {
    id: string;
    entry_date: string;
    kind: string;
    movement_minor: string;
    balance_minor: string;
  }[];
};
const money = (value: string) => {
  const n = BigInt(value),
    a = n < 0n ? -n : n;
  return `${n < 0n ? "−" : ""}KES ${(a / 100n).toLocaleString("en-KE")}.${String(a % 100n).padStart(2, "0")}`;
};
export function StudentPortal({
  choice,
  onLearning,
  onAccessDenied,
}: {
  choice: Choice;
  onLearning: () => void;
  onAccessDenied: () => void;
}) {
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0);
  useFeedback(error);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setData(null);
    setError("");
    const offline = () => {
      controller.abort();
      setData(null);
      setError("Connection lost. Reconnect and refresh your portal.");
    };
    window.addEventListener("offline", offline);
    const q = new URLSearchParams({
      schoolId: choice.schoolId,
      workspace: choice.workspace,
      legacy: String(choice.legacy),
    });
    void request<Data>("/web/student-portal?" + q, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    })
      .then((r) => {
        if (active && !controller.signal.aborted) setData(r);
      })
      .catch((e) => {
        if (!active || controller.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status))
          onAccessDenied();
      });
    return () => {
      active = false;
      controller.abort();
      window.removeEventListener("offline", offline);
    };
  }, [choice.schoolId, choice.workspace, choice.legacy, refresh]);
  return (
    <section
      className="panel institution-feature setup-feature"
      aria-label="Student portal"
    >
      <div className="panel-heading">
        <div>
          <span className="eyebrow">YOUR STUDENT PORTAL</span>
          <h2>My studies & fees</h2>
          <p className="muted">
            Your learning, invoices, receipts and account statement.
          </p>
        </div>
        <button className="secondary" onClick={() => setRefresh((x) => x + 1)}>
          Refresh portal
        </button>
      </div>
      <button className="primary" onClick={onLearning}>
        View my learning & published results
      </button>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <p role="status">Loading your account…</p>}
      {data && (
        <>
          <h3>
            {data.student.firstName} {data.student.lastName}
          </h3>
          <p>{data.student.admissionNumber}</p>
          <ul className="setup-steps">
            {[
              ["Invoiced", data.summary.invoiced],
              ["Payments received", data.summary.collected],
              ["Invoice amount outstanding", data.summary.outstanding],
              ["Unallocated credit", data.summary.unallocated],
              ["Account balance", data.summary.balance],
            ].map(([label, value]) => (
              <li key={label}>
                <h3>{label}</h3>
                <p>{money(value)}</p>
              </li>
            ))}
          </ul>
          <p className="muted">
            Unallocated payments have not yet been applied to an invoice. A
            negative account balance is credit. Contact your institution about
            corrections or payment allocation.
          </p>
          <h3>Invoices</h3>
          {!data.invoices.length && <p>No invoices yet.</p>}
          <ul className="setup-steps">
            {data.invoices.map((x) => (
              <li key={x.id}>
                <h3>
                  {x.number} · {x.name}
                </h3>
                <p>
                  {x.status} · Issued {x.issued_on} · Due {x.dueOn}
                </p>
                <p>
                  {money(x.amount_minor)} · Outstanding{" "}
                  {money(x.outstanding_minor)}
                </p>
              </li>
            ))}
          </ul>
          <h3>Receipts</h3>
          {!data.receipts.length && <p>No receipts yet.</p>}
          <ul className="setup-steps">
            {data.receipts.map((x) => (
              <li key={x.id}>
                <h3>{x.number}</h3>
                <p>
                  {x.paid_on} · {x.method.replaceAll("_", " ")} · {x.status}
                </p>
                <p>
                  {money(x.amount_minor)} · Unallocated{" "}
                  {money(x.unallocated_minor)}
                </p>
              </li>
            ))}
          </ul>
          <h3>Account statement</h3>
          {!data.statement.length && <p>No posted transactions yet.</p>}
          <ol className="setup-steps">
            {data.statement.map((x) => (
              <li key={x.id}>
                <h3>
                  {x.entry_date} · {x.kind.replaceAll("_", " ")}
                </h3>
                <p>
                  Movement {money(x.movement_minor)} · Balance{" "}
                  {money(x.balance_minor)}
                </p>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
