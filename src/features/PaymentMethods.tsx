import { useEffect, useRef, useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
import { notify } from "../lib/notifications";
import { useConfirm } from "../components/ConfirmationProvider";
import { StatCard, StatCards } from "../components/Card";
import { contextQuery } from "../lib/staff";
import { toneStyle } from "../lib/tones";
import { FINANCE_ACCOUNTS, methodDetails, type PaymentMethod } from "../lib/payment-methods";

// System → Payment methods (Super Admin). Fee collection lists the active methods and asks for a
// payment reference only when the method needs one.
type Draft = Omit<PaymentMethod, "id" | "version" | "sortOrder">;
const blank: Draft = {
  name: "",
  referenceRequired: true,
  codeLabel: "",
  code: "",
  secondaryLabel: "",
  secondaryCode: "",
  financeAccount: "bank",
  active: true,
};
export function PaymentMethods({
  choice,
  csrf,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
}) {
  const [rows, setRows] = useState<PaymentMethod[] | null>(null),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0),
    [search, setSearch] = useState(""),
    [busy, setBusy] = useState(false),
    [editing, setEditing] = useState<{ method?: PaymentMethod; draft: Draft } | null>(null),
    [formError, setFormError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const confirm = useConfirm();
  const q = contextQuery(choice);
  useEffect(() => {
    const c = new AbortController();
    request<{ rows: PaymentMethod[] }>("/web/payment-methods?" + q, { signal: c.signal })
      .then((r) => setRows(r.rows))
      .catch((e) => {
        if (c.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status)) onAccessDenied();
      });
    return () => c.abort();
  }, [q, revision]);
  useEffect(() => {
    if (editing && !dialog.current?.open) dialog.current?.showModal();
    if (!editing && dialog.current?.open) dialog.current.close();
  }, [editing]);
  const send = <T,>(body: Record<string, unknown>) =>
    request<T>("/web/payment-methods/commands?" + q, {
      method: "POST",
      csrf,
      body: { operationId: crypto.randomUUID(), ...body },
    });
  const term = search.trim().toLowerCase();
  const shown = (rows ?? []).filter((m) =>
    [m.name, m.code, m.secondaryCode, m.codeLabel, m.secondaryLabel].some((s) => s.toLowerCase().includes(term)),
  );
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!editing || busy) return;
    const { method, draft } = editing;
    setBusy(true);
    setFormError("");
    try {
      await send(
        method
          ? { action: "update", id: method.id, version: method.version, input: draft }
          : { action: "create", input: draft },
      );
      notify.success(`${draft.name.trim()} ${method ? "saved" : "added"}.`);
      setEditing(null);
      setRevision((n) => n + 1);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function remove(m: PaymentMethod) {
    if (
      !(await confirm({
        title: `Delete ${m.name}?`,
        message:
          "It will no longer be offered when collecting fees. Payments already recorded with it keep its name. To hide it for now instead, edit it and untick Active.",
        confirmLabel: "Delete method",
        variant: "danger",
      }))
    )
      return;
    setBusy(true);
    try {
      await send({ action: "delete", id: m.id, version: m.version });
      notify.success(`${m.name} deleted.`);
      setRevision((n) => n + 1);
    } catch (err) {
      notify.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    editing && setEditing({ ...editing, draft: { ...editing.draft, [key]: value } });
  const all = rows ?? [];
  return (
    <div className="institution-feature applications-feature payment-methods-feature">
      <StatCards label="Payment method statistics">
        <StatCard size="compact" tone="blue" icon="grid" label="Payment methods" value={rows ? all.length : "—"} note="Set up for fee collection" />
        <StatCard size="compact" tone="green" icon="check" label="Active" value={rows ? all.filter((m) => m.active).length : "—"} note="Offered when collecting fees" />
        <StatCard size="compact" tone="purple" icon="shield" label="Need a reference" value={rows ? all.filter((m) => m.referenceRequired).length : "—"} note="Ask for a transaction code" />
        <StatCard size="compact" tone="slate" icon="logout" label="Inactive" value={rows ? all.filter((m) => !m.active).length : "—"} note="Hidden from fee forms" />
      </StatCards>
      <section className="panel">
        <div className="application-toolbar">
          <div className="application-search">
            <input
              type="search"
              aria-label="Search payment methods"
              placeholder="Search name or code"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="people-heading-actions">
            <button
              disabled={busy}
              onClick={() => {
                setFormError("");
                setEditing({ draft: { ...blank } });
              }}
            >
              + Add payment method
            </button>
          </div>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !rows ? (
          <p role="status">Loading payment methods…</p>
        ) : !shown.length ? (
          <div className="application-empty">
            <h3>{term ? "No matching payment methods" : "No payment methods yet"}</h3>
            <p>{term ? "Try another name or code." : "Add how your institution accepts fees, such as M-PESA or a bank paybill."}</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="application-table">
              <thead>
                <tr>
                  <th>Method</th>
                  <th>Reference</th>
                  <th>Code</th>
                  <th>Secondary code</th>
                  <th>Finance account</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <strong>{m.name}</strong>
                    </td>
                    <td>{m.referenceRequired ? "Required" : "Not needed"}</td>
                    <td>{methodDetails({ ...m, secondaryLabel: "", secondaryCode: "" }) || "—"}</td>
                    <td>{methodDetails({ ...m, codeLabel: "", code: "" }) || "—"}</td>
                    <td>{FINANCE_ACCOUNTS[m.financeAccount]}</td>
                    <td>
                      <span className="status-badge" style={toneStyle(m.active ? "green" : "slate")}>
                        {m.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      <span className="roles-row-actions">
                        <button className="text-button is-danger" disabled={busy} onClick={() => void remove(m)}>
                          Delete
                        </button>
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() => {
                            setFormError("");
                            const { id: _id, version: _v, sortOrder: _s, ...draft } = m;
                            setEditing({ method: m, draft });
                          }}
                        >
                          Edit
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <dialog
        ref={dialog}
        className="web-dialog roles-dialog payment-method-dialog"
        aria-label={editing?.method ? "Edit payment method" : "Add payment method"}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <form onSubmit={(e) => void save(e)}>
            <header className="course-dialog-header">
              <div>
                <h2>{editing.method ? `Edit ${editing.method.name}` : "Add payment method"}</h2>
                <p className="text-secondary roles-dialog-sub">
                  Shown in the fee forms as: {editing.draft.name.trim() || "Method name"}
                  {methodDetails(editing.draft) ? ` · ${methodDetails(editing.draft)}` : ""}
                </p>
              </div>
              <button type="button" className="text-button" aria-label="Close" onClick={() => setEditing(null)}>
                ✕
              </button>
            </header>
            <div className="payment-method-grid">
              <label className="payment-method-full">
                <span>
                  Method name<span className="required-mark"> *</span>
                </span>
                <input
                  required
                  maxLength={60}
                  placeholder="e.g. Equity paybill"
                  value={editing.draft.name}
                  onChange={(e) => set("name", e.target.value)}
                />
              </label>
              <label>
                <span>Code label</span>
                <input maxLength={40} placeholder="e.g. Paybill no." value={editing.draft.codeLabel} onChange={(e) => set("codeLabel", e.target.value)} />
              </label>
              <label>
                <span>Code</span>
                <input maxLength={60} placeholder="e.g. 283123098" value={editing.draft.code} onChange={(e) => set("code", e.target.value)} />
              </label>
              <label>
                <span>Secondary code label</span>
                <input
                  maxLength={40}
                  placeholder="e.g. A/C no."
                  value={editing.draft.secondaryLabel}
                  onChange={(e) => set("secondaryLabel", e.target.value)}
                />
              </label>
              <label>
                <span>Secondary code</span>
                <input
                  maxLength={60}
                  placeholder="e.g. 272883109"
                  value={editing.draft.secondaryCode}
                  onChange={(e) => set("secondaryCode", e.target.value)}
                />
              </label>
              <label className="payment-method-full">
                <span>
                  Recorded in Finance as<span className="required-mark"> *</span>
                </span>
                <select
                  required
                  value={editing.draft.financeAccount}
                  onChange={(e) => set("financeAccount", e.target.value as Draft["financeAccount"])}
                >
                  {Object.entries(FINANCE_ACCOUNTS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
                <small className="text-secondary">Where fees paid this way land in the Finance books.</small>
              </label>
              <label className="payment-method-check payment-method-full">
                <input
                  type="checkbox"
                  checked={editing.draft.referenceRequired}
                  onChange={(e) => set("referenceRequired", e.target.checked)}
                />
                <span>
                  <strong>Reference required</strong>
                  <br />
                  Ask for a transaction code (for example the M-PESA code or cheque number) when a fee is paid this way.
                </span>
              </label>
              <label className="payment-method-check payment-method-full">
                <input type="checkbox" checked={editing.draft.active} onChange={(e) => set("active", e.target.checked)} />
                <span>
                  <strong>Active</strong>
                  <br />
                  Offer this method when collecting fees.
                </span>
              </label>
            </div>
            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}
            <div className="application-actions">
              <button type="button" className="secondary" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" disabled={busy}>
                {busy ? "Saving…" : editing.method ? "Save changes" : "Add payment method"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
