import { useEffect, useState, type FormEvent } from "react";
import { request, type Choice } from "../lib/api";
import { useInstitution, type Catalog } from "./useInstitution";
import { parseKES, formatKES } from "../domain/finance.js";
import type {
  FinanceAccount,
  FinanceStudent,
  FinanceSummary,
  FinanceCapabilities,
  FeeRecord,
  FinancePayment,
} from "../contracts/finance";
type FinanceCatalog = Catalog & {
  summary: FinanceSummary;
  capabilities: FinanceCapabilities;
};
type Editor = { action: string; id: string; version?: number; fee?: FeeRecord };
const day = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const pretty = (s: string) =>
  s
    .replaceAll("_", " ")
    .replaceAll(".", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
export function Finance(props: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
  initialStudentId?: string;
  initialRegistrationId?: string;
  initialInvoiceId?: string;
}) {
  const api = useInstitution(
      props.choice,
      props.csrf,
      "finance",
      props.onAccessDenied,
    ),
    data = api.data as FinanceCatalog | null;
  const [tab, setTab] = useState("accounts"),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [after, setAfter] = useState<string | null>(null),
    [stack, setStack] = useState<(string | null)[]>([]),
    [next, setNext] = useState<string | null>(null),
    [students, setStudents] = useState<FinanceStudent[]>([]),
    [selected, setSelected] = useState<string | null>(
      props.initialStudentId ?? null,
    ),
    [account, setAccount] = useState<FinanceAccount | null>(null),
    [editor, setEditor] = useState<Editor | null>(null),
    [refresh, setRefresh] = useState(0),
    [loading, setLoading] = useState(false),
    [items, setItems] = useState(1),
    [formError, setFormError] = useState(""),
    [receipt, setReceipt] = useState<FinancePayment | null>(null);
  const fees = (data?.records ?? []) as FeeRecord[];
  const label = (id: string) => {
    const r = data?.academics?.find((x) => x.id === id);
    return r
      ? [r.payload.code, r.payload.name].filter(Boolean).join(" - ")
      : "Unavailable reference";
  };
  useEffect(() => {
    setEditor(null);
    setReceipt(null);
    setFormError("");
    setRefresh((x) => x + 1);
  }, [api.confirmed]);
  useEffect(() => {
    const controller = new AbortController();
    setStudents([]);
    setAccount(null);
    setLoading(true);
    const path = selected
      ? api.url("/student/" + selected)
      : api.url("/students") +
        "&search=" +
        encodeURIComponent(query) +
        (after ? "&after=" + encodeURIComponent(after) : "");
    void request<
      FinanceAccount | { records: FinanceStudent[]; next: string | null }
    >(path, { signal: controller.signal })
      .then((r) => {
        if (controller.signal.aborted) return;
        if ("student" in r) setAccount(r);
        else {
          setStudents(r.records);
          setNext(r.next);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setStudents([]);
          setAccount(null);
          api.reportFailure(e);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [selected, query, after, refresh, props.choice]);
  function open(
    action: string,
    id: string = crypto.randomUUID(),
    version?: number,
    fee?: FeeRecord,
  ) {
    setFormError("");
    setEditor({ action, id, version, fee });
    if (fee) setItems(fee.payload.items.length);
    else if (action === "fee.save") setItems(1);
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editor) return;
    const f = new FormData(e.currentTarget),
      text = (key: string) => String(f.get(key) ?? ""),
      reason = text("reason");
    let input: Record<string, unknown> = { version: editor.version, reason };
    try {
      if (editor.action === "fee.save")
        input = {
          version: editor.version ?? 0,
          reason,
          payload: {
            name: text("name"),
            programId: text("programId"),
            periodId: text("periodId"),
            status: text("status"),
            items: Array.from({ length: items }, (_, i) => ({
              code: text("code:" + i),
              description: text("description:" + i),
              amountMinor: parseKES(text("amount:" + i)),
            })),
          },
        };
      if (editor.action === "invoice.issue") {
        const fee = fees.find((x) => x.id === text("feeId"))!;
        input = {
          registrationId: text("registrationId"),
          feeId: fee.id,
          feeVersion: fee.version,
          dueOn: text("dueOn"),
          reason,
        };
      }
      if (editor.action === "payment.record")
        input = {
          studentId: account!.student.id,
          amountMinor: parseKES(text("amount")),
          method: text("method"),
          reference: text("reference"),
          paidOn: text("paidOn"),
          reason,
        };
      if (editor.action === "allocation.create") {
        const payment = account!.payments.find(
            (x) => x.id === text("paymentId"),
          )!,
          invoice = account!.invoices.find((x) => x.id === text("invoiceId"))!;
        input = {
          paymentId: payment.id,
          invoiceId: invoice.id,
          paymentVersion: payment.version,
          invoiceVersion: invoice.version,
          amountMinor: parseKES(text("amount")),
          reason,
        };
      }
      setFormError("");
      await api.command(editor.action, editor.id, input);
    } catch {
      setFormError(
        "Enter a positive KES amount with at most two decimal places. Check all selected records.",
      );
    }
  }
  function summary(value: FinanceSummary) {
    return (
      <div className="finance-totals">
        {[
          ["Outstanding invoices", value.outstanding],
          ["Unallocated receipts", value.unallocated],
          ["Net student balance", value.balance],
          ["Net payments recorded", value.collected],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{formatKES(value)}</strong>
          </div>
        ))}
      </div>
    );
  }
  return (
    <section className="panel institution-feature">
      <div className="panel-heading">
        <div>
          <h2>Finance</h2>
          <p className="muted">
            KES billing, manually recorded payments and student statements.
          </p>
        </div>
        <button
          className="secondary"
          disabled={api.busy || loading || !!api.pending}
          onClick={() => {
            api.refresh();
            setRefresh((x) => x + 1);
          }}
        >
          Refresh finance
        </button>
      </div>
      {api.error && (
        <p className="alert" role="alert">
          {api.error}
        </p>
      )}
      {formError && (
        <p className="alert" role="alert">
          {formError}
        </p>
      )}
      {api.pending && !api.busy && (
        <p className="notice">
          The response was interrupted. Retry this exact request before leaving
          the page.{" "}
          <button onClick={() => void api.retry()}>Retry last request</button>
        </p>
      )}
      {(api.busy || loading) && (
        <p role="status">Contacting the finance server...</p>
      )}
      {!receipt && (
        <>
          <div className="feature-actions">
            <button
              className={tab === "accounts" ? "" : "secondary"}
              disabled={!!api.pending || api.busy}
              onClick={() => {
                setTab("accounts");
                setEditor(null);
              }}
            >
              Student accounts
            </button>
            <button
              className={tab === "fees" ? "" : "secondary"}
              disabled={!!api.pending || api.busy}
              onClick={() => {
                setTab("fees");
                setEditor(null);
              }}
            >
              Fee structures
            </button>
            <button
              className={tab === "totals" ? "" : "secondary"}
              disabled={!!api.pending || api.busy}
              onClick={() => {
                setTab("totals");
                setEditor(null);
              }}
            >
              Institution totals
            </button>
          </div>
          {data && tab === "totals" && (
            <>
              <h3>Institution totals</h3>
              {summary(data.summary)}
              <p>
                Positive student balances are owed to the institution; negative
                balances are student credit. Allocations settle invoices without
                changing the control balance. Reversed documents are excluded
                from current billing and receipt totals.
              </p>
            </>
          )}
          {data && tab === "fees" && !editor && (
            <>
              <div className="panel-heading">
                <h3>Fee structures</h3>
                {data.capabilities.manageFees && (
                  <button
                    disabled={api.busy || !!api.pending}
                    onClick={() => open("fee.save")}
                  >
                    Create fee structure
                  </button>
                )}
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Structure</th>
                      <th>Program / period</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fees.map((fee) => (
                      <tr key={fee.id}>
                        <td>{fee.payload.name}</td>
                        <td>
                          {label(fee.payload.programId)} /{" "}
                          {label(fee.payload.periodId)}
                        </td>
                        <td>
                          {formatKES(
                            fee.payload.items.reduce(
                              (sum, i) => sum + i.amountMinor,
                              0,
                            ),
                          )}
                        </td>
                        <td>
                          {pretty(fee.payload.status)} / v{fee.version}
                        </td>
                        <td>
                          {data.capabilities.manageFees && (
                            <button
                              className="text-button"
                              onClick={() =>
                                open("fee.save", fee.id, fee.version, fee)
                              }
                            >
                              View / edit fee
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!fees.length && (
                <p>
                  No fee structures yet. A Super Admin can create and activate
                  one for a program and period.
                </p>
              )}
            </>
          )}
          {data && tab === "accounts" && !selected && (
            <>
              <form
                className="inline-fields"
                onSubmit={(e) => {
                  e.preventDefault();
                  setAfter(null);
                  setStack([]);
                  setQuery(search);
                }}
              >
                <label>
                  Find student
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Name or admission number"
                    maxLength={100}
                  />
                </label>
                <button className="secondary">Search accounts</button>
              </form>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Admission number</th>
                      <th>Student</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((person) => (
                      <tr key={person.id}>
                        <td>{person.admissionNumber}</td>
                        <td>
                          {person.firstName} {person.lastName}
                        </td>
                        <td>
                          <button
                            className="text-button"
                            onClick={() => setSelected(person.id)}
                          >
                            Open account
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!loading && !students.length && (
                <p>No matching student accounts.</p>
              )}
              <div className="feature-actions">
                <button
                  className="secondary"
                  disabled={loading || !stack.length}
                  onClick={() => {
                    setAfter(stack.at(-1)!);
                    setStack((x) => x.slice(0, -1));
                  }}
                >
                  Previous
                </button>
                <button
                  className="secondary"
                  disabled={loading || !next}
                  onClick={() => {
                    setStack((x) => [...x, after]);
                    setAfter(next);
                  }}
                >
                  Next
                </button>
              </div>
            </>
          )}
          {data && tab === "accounts" && selected && !editor && account && (
            <>
              <div className="panel-heading">
                <div>
                  <h3>
                    {account.student.firstName} {account.student.lastName}
                  </h3>
                  <p>{account.student.admissionNumber}</p>
                </div>
                <button
                  className="secondary"
                  onClick={() => {
                    setSelected(null);
                    setReceipt(null);
                  }}
                >
                  Back to accounts
                </button>
              </div>
              {summary(account.summary)}
              <div className="feature-actions">
                {data.capabilities.post && (
                  <>
                    <button
                      disabled={api.busy || !!api.pending}
                      onClick={() => open("invoice.issue")}
                    >
                      Issue invoice
                    </button>
                    <button
                      disabled={api.busy || !!api.pending}
                      onClick={() => open("payment.record")}
                    >
                      Record payment
                    </button>
                    <button
                      className="secondary"
                      disabled={api.busy || !!api.pending}
                      onClick={() => open("allocation.create")}
                    >
                      Allocate payment
                    </button>
                  </>
                )}
              </div>
              <h3>Invoices</h3>
              {props.initialInvoiceId && (
                <p className="notice">
                  {account.invoices.some((i) => i.id === props.initialInvoiceId)
                    ? "The invoice selected from Work queues is marked below. Review its current balance before acting."
                    : "The selected invoice is unavailable in this account. Refresh and review the current records."}
                </p>
              )}
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Amount</th>
                      <th>Outstanding</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {account.invoices.map((invoice) => (
                      <tr key={invoice.id}>
                        <td>
                          <strong>{invoice.number}</strong>
                          {invoice.id === props.initialInvoiceId && (
                            <p className="notice">Selected from Work queues</p>
                          )}
                          <br />
                          {invoice.payload.name}
                          <br />
                          Due {invoice.payload.dueOn}
                          <details>
                            <summary>Fee items</summary>
                            <ul>
                              {invoice.payload.items.map((i) => (
                                <li key={i.code}>
                                  {i.description}: {formatKES(i.amountMinor)}
                                </li>
                              ))}
                            </ul>
                          </details>
                        </td>
                        <td>{formatKES(invoice.amount_minor)}</td>
                        <td>{formatKES(invoice.outstanding_minor)}</td>
                        <td>{pretty(invoice.status)}</td>
                        <td>
                          {data.capabilities.reverse &&
                            invoice.status === "issued" && (
                              <button
                                className="text-button"
                                disabled={api.busy || !!api.pending}
                                onClick={() =>
                                  open(
                                    "invoice.reverse",
                                    invoice.id,
                                    invoice.version,
                                  )
                                }
                              >
                                Reverse invoice
                              </button>
                            )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h3>Payments and receipts</h3>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Receipt / reference</th>
                      <th>Amount</th>
                      <th>Unallocated</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {account.payments.map((payment) => (
                      <tr key={payment.id}>
                        <td>
                          {payment.number}
                          <br />
                          {pretty(payment.method)} / {payment.reference}
                        </td>
                        <td>{formatKES(payment.amount_minor)}</td>
                        <td>{formatKES(payment.unallocated_minor)}</td>
                        <td>{pretty(payment.status)}</td>
                        <td>
                          <button
                            className="text-button"
                            onClick={() => setReceipt(payment)}
                          >
                            View receipt
                          </button>
                          {data.capabilities.reverse &&
                            payment.status === "posted" && (
                              <button
                                className="text-button"
                                disabled={api.busy || !!api.pending}
                                onClick={() =>
                                  open(
                                    "payment.reverse",
                                    payment.id,
                                    payment.version,
                                  )
                                }
                              >
                                Reverse payment
                              </button>
                            )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h3>Allocations</h3>
              <ul>
                {account.allocations.map((a) => (
                  <li key={a.id}>
                    {
                      account.payments.find((p) => p.id === a.payment_id)
                        ?.number
                    }{" "}
                    to{" "}
                    {
                      account.invoices.find((i) => i.id === a.invoice_id)
                        ?.number
                    }
                    : {formatKES(a.amount_minor)} / {pretty(a.status)} /{" "}
                    {a.void_reason ?? a.reason}{" "}
                    {data.capabilities.reverse && a.status === "active" && (
                      <button
                        className="text-button"
                        disabled={api.busy || !!api.pending}
                        onClick={() => open("allocation.void", a.id, a.version)}
                      >
                        Void allocation
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <h3>Student statement</h3>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Document</th>
                      <th>Debit / credit</th>
                      <th>Running balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {account.statement.map((row) => (
                      <tr key={row.id}>
                        <td>{row.entry_date}</td>
                        <td>
                          {pretty(row.kind)}
                          <br />
                          {row.description}
                        </td>
                        <td>{formatKES(row.movement_minor)}</td>
                        <td>{formatKES(row.balance_minor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {selected && !account && !loading && tab === "accounts" && (
            <button className="secondary" onClick={() => setSelected(null)}>
              Back to accounts
            </button>
          )}
          {data && editor && (
            <form key={editor.action + editor.id} onSubmit={save}>
              <h3>{pretty(editor.action)}</h3>
              <fieldset disabled={api.busy || loading || !!api.pending}>
                <div className="form-grid">
                  {editor.action === "fee.save" && (
                    <>
                      <label>
                        Fee structure name
                        <input
                          name="name"
                          required
                          maxLength={150}
                          defaultValue={editor.fee?.payload.name ?? ""}
                        />
                      </label>
                      <label>
                        Program
                        <select
                          required
                          aria-label="Program"
                          name="programId"
                          defaultValue={editor.fee?.payload.programId ?? ""}
                        >
                          <option value="">Choose...</option>
                          {data.academics
                            ?.filter((x) => x.kind === "program")
                            .map((x) => (
                              <option key={x.id} value={x.id}>
                                {label(x.id)}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        Academic period
                        <select
                          required
                          aria-label="Academic period"
                          name="periodId"
                          defaultValue={editor.fee?.payload.periodId ?? ""}
                        >
                          <option value="">Choose...</option>
                          {data.academics
                            ?.filter((x) => x.kind === "period")
                            .map((x) => (
                              <option key={x.id} value={x.id}>
                                {label(x.id)}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        Status
                        <select
                          name="status"
                          defaultValue={editor.fee?.payload.status ?? "draft"}
                        >
                          <option value="draft">Draft</option>
                          <option value="active">Active</option>
                          <option value="archived">Archived</option>
                        </select>
                      </label>
                      <p>
                        Activated structures are locked; archive them and create
                        a new structure for changed charges. Billing is an
                        explicit action.
                      </p>
                      {Array.from({ length: items }, (_, i) => (
                        <fieldset key={i}>
                          <legend>Charge {i + 1}</legend>
                          <label>
                            Charge code
                            <input
                              required
                              name={"code:" + i}
                              defaultValue={
                                editor.fee?.payload.items[i]?.code ?? ""
                              }
                              maxLength={40}
                            />
                          </label>
                          <label>
                            Description
                            <input
                              required
                              name={"description:" + i}
                              defaultValue={
                                editor.fee?.payload.items[i]?.description ?? ""
                              }
                              maxLength={200}
                            />
                          </label>
                          <label>
                            Amount (KES)
                            <input
                              required
                              inputMode="decimal"
                              name={"amount:" + i}
                              placeholder="0.00"
                              defaultValue={
                                editor.fee?.payload.items[i]
                                  ? `${Math.floor(editor.fee.payload.items[i].amountMinor / 100)}.${String(editor.fee.payload.items[i].amountMinor % 100).padStart(2, "0")}`
                                  : ""
                              }
                            />
                          </label>
                        </fieldset>
                      ))}
                      <div className="feature-actions">
                        <button
                          type="button"
                          disabled={items >= 30}
                          onClick={() => setItems((x) => x + 1)}
                        >
                          Add charge
                        </button>
                        <button
                          type="button"
                          disabled={items <= 1}
                          onClick={() => setItems((x) => x - 1)}
                        >
                          Remove last charge
                        </button>
                      </div>
                    </>
                  )}
                  {editor.action === "invoice.issue" && account && (
                    <>
                      <label>
                        Program registration
                        <select
                          required
                          aria-label="Program registration"
                          name="registrationId"
                          defaultValue={props.initialRegistrationId ?? ""}
                        >
                          <option value="">Choose...</option>
                          {account.registrations
                            .filter((x) =>
                              ["pending_registration", "active"].includes(
                                x.status,
                              ),
                            )
                            .map((x) => (
                              <option key={x.id} value={x.id}>
                                {label(x.program_id)} / {pretty(x.status)}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        Fee structure
                        <select
                          required
                          aria-label="Fee structure"
                          name="feeId"
                        >
                          <option value="">Choose...</option>
                          {fees
                            .filter((x) => x.payload.status === "active")
                            .map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.payload.name} / {label(x.payload.periodId)}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        Due date
                        <input
                          required
                          type="date"
                          name="dueOn"
                          defaultValue={day()}
                        />
                      </label>
                      <p>
                        The invoice snapshots the activated charges. The server
                        rejects an existing current bill for the same structure,
                        registration and period.
                      </p>
                    </>
                  )}
                  {editor.action === "payment.record" && (
                    <>
                      <p>
                        Record a payment already received. School Desk does not
                        transfer money or verify a provider transaction in this
                        phase.
                      </p>
                      <label>
                        Amount (KES)
                        <input
                          required
                          inputMode="decimal"
                          name="amount"
                          placeholder="0.00"
                        />
                      </label>
                      <label>
                        Method
                        <select name="method">
                          <option value="cash">Cash</option>
                          <option value="bank">Bank</option>
                          <option value="mobile_money">Mobile money</option>
                        </select>
                      </label>
                      <label>
                        Transaction / cash voucher reference
                        <input required name="reference" maxLength={100} />
                      </label>
                      <label>
                        Payment date
                        <input
                          required
                          type="date"
                          name="paidOn"
                          defaultValue={day()}
                        />
                      </label>
                    </>
                  )}
                  {editor.action === "allocation.create" && account && (
                    <>
                      <label>
                        Receipt
                        <select required aria-label="Receipt" name="paymentId">
                          <option value="">Choose...</option>
                          {account.payments
                            .filter(
                              (p) =>
                                p.status === "posted" &&
                                BigInt(p.unallocated_minor) > 0n,
                            )
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.number} / {formatKES(p.unallocated_minor)}{" "}
                                available
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        Invoice
                        <select required aria-label="Invoice" name="invoiceId">
                          <option value="">Choose...</option>
                          {account.invoices
                            .filter(
                              (i) =>
                                i.status === "issued" &&
                                BigInt(i.outstanding_minor) > 0n,
                            )
                            .map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.number} / {formatKES(i.outstanding_minor)}{" "}
                                outstanding
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        Amount (KES)
                        <input
                          required
                          inputMode="decimal"
                          name="amount"
                          placeholder="0.00"
                        />
                      </label>
                    </>
                  )}
                  {["invoice.reverse", "payment.reverse"].includes(
                    editor.action,
                  ) && (
                    <p>
                      This posts a linked reversal and retains the original
                      document. Void its active allocations first. A payment
                      reversal corrects the record; it does not send a refund.
                    </p>
                  )}
                  {editor.action === "allocation.void" && (
                    <p>
                      This restores the receipt's unallocated balance and the
                      invoice's outstanding amount. The original allocation
                      remains in history.
                    </p>
                  )}
                  <label>
                    Reason
                    <textarea required name="reason" maxLength={2000} />
                  </label>
                </div>
                <div className="feature-actions">
                  <button>Confirm finance change</button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setEditor(null);
                      setFormError("");
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </fieldset>
            </form>
          )}
        </>
      )}
      {receipt && account && (
        <article className="receipt-document">
          <h2>{props.choice.institution}</h2>
          <h3>Payment receipt {receipt.number}</h3>
          <p>
            <strong>Status: {pretty(receipt.status)}</strong>
          </p>
          <p>
            {account.student.firstName} {account.student.lastName} /{" "}
            {account.student.admissionNumber}
          </p>
          <p>
            Amount: <strong>{formatKES(receipt.amount_minor)}</strong>
          </p>
          <p>Date received: {receipt.paid_on.slice(0, 10)}</p>
          <p>
            Method: {pretty(receipt.method)} / Reference: {receipt.reference}
          </p>
          <p>{receipt.reason}</p>
          <p>
            Manually recorded by the institution. This receipt is not a
            payment-provider confirmation.
          </p>
          <div className="feature-actions no-print">
            <button onClick={() => window.print()}>Print receipt</button>
            <button className="secondary" onClick={() => setReceipt(null)}>
              Back to account
            </button>
          </div>
        </article>
      )}
    </section>
  );
}
