import { scheduleText, type Schedule } from "../lib/cohorts";
import {
  APPLICATION_SECTIONS,
  type ApplicationDraft,
} from "../lib/application-fields";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
import { notify } from "../lib/notifications";
import { MessageButton, MessageModal, type MessageTarget } from "./MessageModal";
import { StatCard, StatCards } from "../components/Card";
import { Exporter, allPages, type ExportSpec } from "../components/Exporter";
import { toneStyle, type Tone } from "../lib/tones";
import { kesMinorOrZero } from "../lib/courses";
import { methodDetails, type PaymentMethod } from "../lib/payment-methods";
import { formatKES } from "../domain/finance.js";

type Status = "new" | "acknowledged" | "admitted" | "rejected";
type Decision = {
  acknowledgedAt?: string;
  depositMinor?: number;
  rejectedAt?: string;
  reason?: string;
  admittedAt?: string;
  admissionNumber?: string;
  depositPaidMinor?: number;
};
type Application = {
  id: string;
  version: number;
  course_name: string;
  status: Status;
  decision: Decision;
  created_at: string;
  payload: ApplicationDraft;
};
type Stats = Record<Status, number> & { week: number };
type Result = { rows: Application[]; hasMore: boolean; stats: Stats };
type Email = {
  id: string;
  kind: "acknowledged" | "rejected";
  recipient: string;
  status: "queued" | "sent" | "failed";
  last_error: string | null;
  created_at: string;
  sent_at: string | null;
};
type Detail = {
  application: Application;
  course: { active: boolean; feeMinor: number };
  deposit: { type: "percent" | "fixed"; value: number; requiredMinor: number };
  mailConfigured: boolean;
  today: string;
  emails: Email[];
  cohorts: { id: string; name: string; schedule: Schedule; students: number; capacity: number | null }[];
  paymentMethods: PaymentMethod[];
};
// Applications stay grey; only the status carries colour.
export const STATUS: Record<Status, { label: string; tone: Tone }> = {
  new: { label: "New", tone: "slate" },
  acknowledged: { label: "Acknowledged", tone: "yellow" },
  admitted: { label: "Admitted", tone: "green" },
  rejected: { label: "Rejected", tone: "red" },
};
// An admitted applicant moves to Students, so admitted applications are not listed here.
const FILTERS = [
  ["all", "All"],
  ["open", "Open"],
  ["new", "New"],
  ["acknowledged", "Acknowledged"],
  ["rejected", "Rejected"],
] as const;
type Filter = (typeof FILTERS)[number][0];
const fullName = (a: Application) =>
  `${a.payload.firstName ?? ""} ${a.payload.lastName ?? ""}`.trim() ||
  "Unnamed applicant";
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString() : "");
function StatusBadge({ status }: { status: Status }) {
  return (
    <span className="status-badge" style={toneStyle(STATUS[status].tone)}>
      {STATUS[status].label}
    </span>
  );
}
export function Applications({
  choice,
  csrf,
  onAccessDenied,
  onOpenSettings,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
  onOpenSettings?: () => void;
}) {
  const [data, setData] = useState<Result | null>(null),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState<Filter>("all"),
    [offset, setOffset] = useState(0),
    [revision, setRevision] = useState(0),
    [selected, setSelected] = useState<string | null>(null),
    [messaging, setMessaging] = useState<MessageTarget | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const q = new URLSearchParams({
    schoolId: choice.schoolId,
    workspace: choice.workspace,
    legacy: String(choice.legacy),
  }).toString();
  useEffect(() => {
    const c = new AbortController();
    setError("");
    request<Result>(
      "/web/applications?" +
        q +
        "&" +
        new URLSearchParams({
          search: query,
          status: filter,
          offset: String(offset),
        }),
      { signal: c.signal },
    )
      .then(setData)
      .catch((e) => {
        if (c.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status))
          onAccessDenied();
      });
    return () => c.abort();
  }, [q, query, filter, offset, revision]);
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
    if (selected && !dialog.current?.open) dialog.current?.showModal();
    if (!selected && dialog.current?.open) dialog.current.close();
  }, [selected]);
  const stats = data?.stats;
  // Exports every application matching the current filter and search, not just this page.
  const text = (a: Application, key: string) => String(a.payload[key] ?? "");
  const exportSpec: ExportSpec<Application> = {
    title: "Applications",
    file: "applications",
    subtitle: [`${FILTERS.find(([k]) => k === filter)![1]} applications`, query && `Search: "${query}"`].filter(Boolean).join("  ·  "),
    columns: [
      { label: "Applicant", value: (a) => fullName(a) },
      { label: "Course", value: (a) => a.course_name },
      { label: "Email", value: (a) => text(a, "email") },
      { label: "Phone", value: (a) => text(a, "phone") },
      { label: "Gender", value: (a) => text(a, "gender") },
      { label: "Class time", value: (a) => text(a, "classTime") },
      { label: "Status", value: (a) => STATUS[a.status].label },
      { label: "Received", value: (a) => a.created_at.slice(0, 10) },
    ],
    load: () =>
      allPages((offset) =>
        request<Result>("/web/applications?" + q + "&" + new URLSearchParams({ search: query, status: filter, offset: String(offset) })),
      ),
  };
  const countOf = (key: Filter) =>
    !stats
      ? undefined
      : key === "open"
        ? stats.new + stats.acknowledged
        : key === "all"
          ? stats.new + stats.acknowledged + stats.rejected
          : stats[key];
  return (
    <div className="institution-feature applications-feature">
      <StatCards label="Application statistics">
        <StatCard
          size="compact"
          tone="slate"
          icon="users"
          label="New applications"
          value={stats?.new ?? "—"}
          note={stats && `${stats.week} received in the last 7 days`}
        />
        <StatCard
          size="compact"
          tone="yellow"
          icon="refresh"
          label="Acknowledged"
          value={stats?.acknowledged ?? "—"}
          note="Awaiting deposit"
        />
        <StatCard
          size="compact"
          tone="green"
          icon="check"
          label="Admitted"
          value={stats?.admitted ?? "—"}
          note="Moved to Students"
        />
        <StatCard
          size="compact"
          tone="red"
          icon="logout"
          label="Rejected"
          value={stats?.rejected ?? "—"}
          note="Applicant notified"
        />
      </StatCards>
      <section className="panel">
        <div className="application-toolbar">
          <form
            className="application-search"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              setOffset(0);
              setQuery(search.trim());
            }}
          >
            <input
              type="search"
              aria-label="Search applications"
              placeholder="Search name, email or course"
              maxLength={200}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="submit">Search</button>
          </form>
          <div
            className="course-filter"
            role="group"
            aria-label="Filter applications by status"
          >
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
                <span className="course-filter-count">
                  {countOf(key) ?? "…"}
                </span>
              </button>
            ))}
          </div>
          <Exporter spec={exportSpec} />
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading applications…</p>
        ) : data.rows.length === 0 ? (
          <div className="application-empty">
            <h3>{query ? "No matching applications" : "Nothing here yet"}</h3>
            <p>
              {query
                ? "Try a different name, email or course."
                : filter === "all" || filter === "open"
                  ? "New applications from your public page will appear here."
                  : "No applications have this status."}
            </p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="application-table">
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>Course</th>
                  <th>Phone</th>
                  <th>Received</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <strong>{fullName(a)}</strong>
                      <span>{String(a.payload.email ?? "")}</span>
                    </td>
                    <td>{a.course_name}</td>
                    <td>{String(a.payload.phone ?? "")}</td>
                    <td>{new Date(a.created_at).toLocaleDateString()}</td>
                    <td>
                      <StatusBadge status={a.status} />
                    </td>
                    <td>
                      <button
                        className="secondary"
                        onClick={() => setSelected(a.id)}
                      >
                        Open
                      </button>
                      <MessageButton name={fullName(a)} onClick={() => setMessaging({ type: "application", id: a.id, name: fullName(a) })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="application-list-heading application-pager">
          <button
            className="secondary"
            disabled={offset === 0 || !data}
            onClick={() => setOffset((n) => Math.max(0, n - 50))}
          >
            Previous
          </button>
          <span>Page {offset / 50 + 1}</span>
          <button
            className="secondary"
            disabled={!data?.hasMore}
            onClick={() => setOffset((n) => n + 50)}
          >
            Next
          </button>
        </div>
      </section>
      <dialog
        ref={dialog}
        className="web-dialog application-dialog"
        aria-label="Application details"
        onClose={() => setSelected(null)}
      >
        {selected && (
          <ApplicationDetails
            key={selected}
            id={selected}
            q={q}
            csrf={csrf}
            onClose={() => setSelected(null)}
            onChanged={() => setRevision((n) => n + 1)}
            onOpenSettings={
              onOpenSettings &&
              (() => {
                setSelected(null);
                onOpenSettings();
              })
            }
          />
        )}
      </dialog>
      <MessageModal choice={choice} csrf={csrf} target={messaging} onClose={() => setMessaging(null)} />
    </div>
  );
}
type Mode = "view" | "reject" | "admit";
function ApplicationDetails({
  id,
  q,
  csrf,
  onClose,
  onChanged,
  onOpenSettings,
}: {
  id: string;
  q: string;
  csrf: string;
  onClose: () => void;
  onChanged: () => void;
  onOpenSettings?: () => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [mode, setMode] = useState<Mode>("view"),
    [reason, setReason] = useState(""),
    [admit, setAdmit] = useState<Record<string, string>>({}),
    [revision, setRevision] = useState(0);
  // A retried command reuses its operation ID, so nothing is applied twice.
  const pending = useRef<{ operationId: string; body: string } | null>(null);
  // Admitting opens its own modal stacked on top of the application details.
  const admitDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (mode === "admit" && !admitDialog.current?.open)
      admitDialog.current?.showModal();
    if (mode !== "admit" && admitDialog.current?.open)
      admitDialog.current.close();
  }, [mode]);
  useEffect(() => {
    const c = new AbortController();
    request<Detail>(
      "/web/applications/detail?" + q + "&" + new URLSearchParams({ id }),
      { signal: c.signal },
    )
      .then(setDetail)
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [id, q, revision]);
  if (!detail)
    return (
      <div className="application-detail">
        <p role={error ? "alert" : "status"}>
          {error || "Loading application…"}
        </p>
        <button className="secondary" onClick={onClose}>
          Close
        </button>
      </div>
    );
  const a = detail.application,
    p = a.payload,
    d = a.decision,
    tone = STATUS[a.status].tone;
  const depositText =
    detail.deposit.requiredMinor > 0
      ? formatKES(detail.deposit.requiredMinor) +
        (detail.deposit.type === "percent"
          ? ` (${detail.deposit.value / 100}% of ${formatKES(detail.course.feeMinor)})`
          : "")
      : "No deposit required";
  // The fee's method comes from System → Payment methods; it decides whether a reference is needed.
  const method = detail.paymentMethods.find((m) => m.id === admit.paymentMethod);
  const feeEntered = Number(admit.deposit) > 0;
  function startAdmit() {
    setAdmit({
      admissionDate: detail!.today,
      cohortStartDate: String(p.preferredStartDate ?? ""),
      deposit: String((d.depositMinor ?? detail!.deposit.requiredMinor) / 100),
      paymentMethod: detail!.paymentMethods[0]?.id ?? "",
      transactionCode: "",
      cohortId: "",
    });
    setError("");
    setMode("admit");
  }
  async function run(
    action: "acknowledge" | "reject" | "admit" | "retry-email",
    e?: FormEvent,
  ) {
    e?.preventDefault();
    if (busy) return;
    let extra: Record<string, unknown> = {};
    try {
      if (action === "reject") extra = { reason: reason.trim() };
      if (action === "admit")
        extra = {
          admission: {
            admissionDate: admit.admissionDate,
            cohortStartDate: admit.cohortStartDate,
            upfrontFeeMinor: kesMinorOrZero(admit.deposit),
            paymentMethod: admit.paymentMethod,
            transactionCode: method?.referenceRequired ? admit.transactionCode.trim() : "",
            ...(admit.cohortId ? { cohortId: admit.cohortId } : {}),
          },
        };
    } catch {
      setError("Enter the deposit paid in KSH, for example 15000.");
      return;
    }
    const command = { applicationId: a.id, version: a.version, action, ...extra };
    const body = JSON.stringify(command);
    if (pending.current?.body !== body)
      pending.current = { operationId: crypto.randomUUID(), body };
    setBusy(true);
    setError("");
    try {
      const r = await request<{
        admissionNumber: string | null;
        login?: "created" | "email-in-use" | null;
      }>(
        "/web/applications/commands?" + q,
        {
          method: "POST",
          csrf,
          body: { operationId: pending.current.operationId, ...command },
        },
      );
      pending.current = null;
      onChanged();
      if (action === "admit") {
        notify.success(
          `${fullName(a)} was admitted as ${r.admissionNumber} and is now in Students. ` +
            (r.login === "email-in-use"
              ? "This email already has a School Desk login, so they sign in with their existing password."
              : "They can sign in with their email, using their phone number as the password."),
        );
        onClose();
        return;
      }
      notify.success(
        action === "acknowledge"
          ? "Application acknowledged. The applicant will be emailed."
          : action === "reject"
            ? "Application rejected. The applicant will be emailed."
            : "The email will be sent again.",
      );
      setMode("view");
      setRevision((n) => n + 1);
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) pending.current = null;
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const latest = detail.emails[0];
  const field = (key: string, label: string, props: Record<string, unknown> = {}) => (
    <label key={key}>
      {label}
      <input
        value={admit[key] ?? ""}
        onChange={(e) => setAdmit({ ...admit, [key]: e.target.value })}
        {...props}
      />
    </label>
  );
  return (
    <div className="application-detail">
      <header className="application-detail-banner" style={toneStyle(tone)}>
        <div>
          <span className="application-detail-status">
            {STATUS[a.status].label}
          </span>
          <h2>{fullName(a)}</h2>
          <p>
            {a.course_name} · received {when(a.created_at)}
          </p>
        </div>
        <button
          type="button"
          className="text-button application-detail-close"
          aria-label="Close details"
          onClick={onClose}
        >
          ✕
        </button>
      </header>
      <ol className="application-stages" aria-label="Application progress">
        <li className="is-done">
          <strong>Received</strong>
          <span>{when(a.created_at)}</span>
        </li>
        <li className={d.acknowledgedAt ? "is-done" : ""}>
          <strong>Acknowledged</strong>
          <span>{d.acknowledgedAt ? when(d.acknowledgedAt) : "Not yet"}</span>
        </li>
        {a.status === "rejected" ? (
          <li className="is-rejected">
            <strong>Rejected</strong>
            <span>{when(d.rejectedAt)}</span>
          </li>
        ) : (
          <li className={a.status === "admitted" ? "is-done" : ""}>
            <strong>Admitted</strong>
            <span>
              {a.status === "admitted"
                ? `${d.admissionNumber} · ${when(d.admittedAt)}`
                : "Not yet"}
            </span>
          </li>
        )}
      </ol>
      {a.status === "rejected" && d.reason && (
        <p className="application-note is-rejected">
          <strong>Reason:</strong> {d.reason}
        </p>
      )}
      {a.status === "admitted" && (
        <p className="application-note is-admitted">
          Admitted as <strong>{d.admissionNumber}</strong> with a deposit of{" "}
          {formatKES(d.depositPaidMinor ?? 0)}. The student is now in Students.
        </p>
      )}
      {latest && (
        <p className={`application-email is-${latest.status}`}>
          <strong>
            {latest.kind === "acknowledged" ? "Acknowledgement" : "Rejection"}{" "}
            email to {latest.recipient}:
          </strong>{" "}
          {latest.status === "sent"
            ? `sent ${when(latest.sent_at ?? undefined)}.`
            : latest.status === "failed"
              ? `could not be sent (${latest.last_error}).`
              : latest.last_error === "MAIL_NOT_CONFIGURED"
                ? "waiting until your institution's email is set up."
                : latest.last_error
                  ? `retrying (${latest.last_error}).`
                  : "sending…"}
          {latest.status === "failed" && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() => void run("retry-email")}
            >
              Try again
            </button>
          )}
          {latest.status === "queued" &&
            latest.last_error === "MAIL_NOT_CONFIGURED" &&
            onOpenSettings && (
              <button className="text-button" onClick={onOpenSettings}>
                Set up email
              </button>
            )}
        </p>
      )}
      {mode === "reject" ? (
        <form className="application-action-form" onSubmit={(e) => void run("reject", e)}>
          <h3>Reject this application</h3>
          <label>
            Reason (included in the email to the applicant)
            <textarea
              rows={4}
              required
              minLength={3}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. The course intake is full for the selected start date."
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="application-actions">
            <button type="button" className="secondary" onClick={() => setMode("view")}>
              Cancel
            </button>
            <button type="submit" className="danger" disabled={busy}>
              {busy ? "Rejecting…" : "Reject & email applicant"}
            </button>
          </div>
        </form>
      ) : (
        (a.status === "new" || a.status === "acknowledged") && (
          <div className="application-action-panel">
            {a.status === "new" ? (
              <p>
                Acknowledging emails {String(p.email)} that the application is
                being processed
                {detail.deposit.requiredMinor > 0 ? (
                  <>
                    {" "}
                    and asks for the admission deposit of{" "}
                    <strong>{depositText}</strong>.
                  </>
                ) : (
                  ". No admission deposit is set, so it does not ask for one."
                )}
                {!detail.mailConfigured &&
                  " Your institution's email isn't set up yet, so the email will wait until it is."}
              </p>
            ) : (
              <p>
                {detail.deposit.requiredMinor > 0 ? (
                  <>
                    Admit the applicant once the deposit of{" "}
                    <strong>{depositText}</strong> is paid.
                  </>
                ) : (
                  "No deposit is required, so you can admit the applicant now."
                )}{" "}
                They will move to Students with an admission number.
              </p>
            )}
            {error && mode !== "admit" && (
              <p className="form-error" role="alert">{error}</p>
            )}
            <div className="application-actions">
              <button
                type="button"
                className="secondary danger-outline"
                onClick={() => {
                  setError("");
                  setMode("reject");
                }}
              >
                Reject
              </button>
              {a.status === "new" ? (
                <button disabled={busy} onClick={() => void run("acknowledge")}>
                  {busy ? "Acknowledging…" : "Acknowledge & email"}
                </button>
              ) : (
                <button disabled={busy || !detail.course.active} onClick={startAdmit}>
                  Admit student
                </button>
              )}
            </div>
          </div>
        )
      )}
      <dialog
        ref={admitDialog}
        className="web-dialog application-dialog application-admit-dialog"
        aria-label={"Admit " + fullName(a)}
        onClose={() => {
          if (!busy) setMode("view");
        }}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        {mode === "admit" && (
          <form className="application-detail" onSubmit={(e) => void run("admit", e)}>
            <header className="application-detail-banner" style={toneStyle("green")}>
              <div>
                <span className="application-detail-status">Admission</span>
                <h2>Admit {fullName(a)}</h2>
                <p>{a.course_name}</p>
              </div>
              <button
                type="button"
                className="text-button application-detail-close"
                aria-label="Close admission"
                disabled={busy}
                onClick={() => setMode("view")}
              >
                ✕
              </button>
            </header>
            <p className="text-secondary">
              Required deposit: <strong>{depositText}</strong>. Personal details,
              contacts and the emergency contact come from the application.
            </p>
            <div className="form-grid">
              {field("admissionDate", "Admission date", { type: "date", required: true, max: detail.today })}
              {field("cohortStartDate", "Actual start date", { type: "date" })}
              {field("deposit", "Fee paid now (KSH)", { required: true, inputMode: "decimal" })}
              <label>
                Payment method
                <select
                  required
                  value={admit.paymentMethod}
                  onChange={(e) => setAdmit({ ...admit, paymentMethod: e.target.value })}
                >
                  {!detail.paymentMethods.length && <option value="">No payment methods — add one in Payment methods</option>}
                  {detail.paymentMethods.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                {method && methodDetails(method) && <small className="text-secondary">Pay to {methodDetails(method)}</small>}
              </label>
              {method?.referenceRequired &&
                field("transactionCode", "Payment reference", {
                  maxLength: 40,
                  required: feeEntered,
                  placeholder: "e.g. QJK3XY12AB",
                })}
              <label>
                Cohort (optional)
                <select value={admit.cohortId} onChange={(e) => setAdmit({ ...admit, cohortId: e.target.value })}>
                  <option value="">{detail.cohorts.length ? "Assign later" : "No cohorts for this course yet"}</option>
                  {detail.cohorts.map((c) => {
                    const full = Boolean(c.capacity && c.students >= c.capacity);
                    return (
                      <option key={c.id} value={c.id} disabled={full}>
                        {c.name} · {scheduleText(c.schedule)}
                        {full ? " · full" : ""}
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="application-actions">
              <button type="button" className="secondary" onClick={() => setMode("view")}>
                Cancel
              </button>
              <button type="submit" disabled={busy}>
                {busy ? "Admitting…" : "Admit student"}
              </button>
            </div>
          </form>
        )}
      </dialog>
      <p className="application-detail-reference">
        Reference <code>{a.id}</code>
      </p>
      {APPLICATION_SECTIONS.map((section) => (
        <section className="application-review-section" key={section.title}>
          <h3>{section.title}</h3>
          <dl className="application-review-grid">
            {section.fields
              .filter((f) => f.key !== "courseId")
              .map((f) => (
                <div key={f.key}>
                  <dt>{f.label}</dt>
                  <dd>
                    {Array.isArray(p[f.key])
                      ? (p[f.key] as string[]).join(", ")
                      : String(p[f.key] || "Not provided")}
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
      <section className="application-review-section">
        <h3>Declarations & consent</h3>
        <dl className="application-review-grid">
          {[
            ["rulesAccepted", "Rules & applicant declaration"],
            ["consent", "Application data & contact consent"],
            ["mediaConsent", "Marketing & media consent"],
          ].map(([key, label]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>
                {p[key] === true
                  ? "Accepted"
                  : p[key] === false
                    ? "Not accepted"
                    : "Not collected on this form version"}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
