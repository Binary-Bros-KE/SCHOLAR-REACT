import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { StudentDocuments } from "./StudentDocuments";
import { MessageButton, MessageModal, type MessageTarget } from "./MessageModal";
import { request, errorMessage, ApiError, apiUrl, type Choice } from "../lib/api";
import { StatCard, StatCards } from "../components/Card";
import { Exporter, allPages, type ExportSpec } from "../components/Exporter";
import { toneStyle } from "../lib/tones";
import { formatKES } from "../domain/finance.js";

type StudentPayload = {
  firstName: string;
  lastName: string;
  admissionNumber?: string;
  birthDate?: string;
  active?: boolean;
};
type Admission = {
  admissionDate: string;
  cohortStartDate: string;
  upfrontFeeMinor: number;
  paymentMethod: string;
  transactionCode: string;
  receiptNumber?: string;
  gender: string;
  religion: string;
  nationality: string;
  email: string;
  phone: string;
  nationalId: string;
  emergencyContact: { firstName: string; lastName: string; relation: string; phone: string };
  course: { id: string; name: string; duration: string; feeMinor: number };
};
// photo: whether the student has set a profile photo in their own Settings.
type Row = { id: string; payload: StudentPayload; admission: Admission | null; admitted_at: string | null; photo: boolean };
type Result = {
  rows: Row[];
  hasMore: boolean;
  stats: { active: number; archived: number; month: number; courses: number };
};
type Detail = {
  student: { id: string; payload: StudentPayload };
  admission: { payload: Admission; academic_year: number; created_at: string } | null;
  courses: { id: string; status: string; enrolled_at: string; name: string; duration: string }[];
  application: { id: string; created_at: string } | null;
  // Everything the student has paid, newest first, cancelled ones included.
  payments: {
    id: string;
    number: string;
    amountMinor: string;
    paidOn: string;
    description: string;
    paymentMethod: string;
    reference: string;
    status: "completed" | "cancelled";
    cancelReason: string | null;
    receiptNumber: string | null;
  }[];
  // The student's sign-in; canReset is false when the same login also works as staff.
  login: { email: string; canReset: boolean } | null;
  photo: string | null;
};
const FILTERS = [
  ["all", "All"],
  ["active", "Active"],
  ["archived", "Archived"],
] as const;
type Filter = (typeof FILTERS)[number][0];
const isActive = (p: StudentPayload) => p.active !== false;
const name = (p: StudentPayload) => `${p.firstName} ${p.lastName}`.trim();
const initials = (p: StudentPayload) => (p.firstName[0] ?? "") + (p.lastName[0] ?? "");
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString() : "");
const PAYMENT: Record<string, string> = { mpesa: "M-PESA", cash: "Cash", bank: "Bank" };
const cap = (s?: string) => (s ? s[0].toUpperCase() + s.slice(1) : "");
function StatusBadge({ active }: { active: boolean }) {
  return (
    <span className="status-badge" style={toneStyle(active ? "green" : "slate")}>
      {active ? "Active" : "Archived"}
    </span>
  );
}

// Institution-wide student list for administrators: summary, filters, and a details modal.
export function StudentsDirectory({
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
    [offset, setOffset] = useState(0),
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
      "/web/student-directory?" +
        q +
        "&" +
        new URLSearchParams({ search: query, status: filter, offset: String(offset) }),
      { signal: c.signal },
    )
      .then(setData)
      .catch((e) => {
        if (c.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status)) onAccessDenied();
      });
    return () => c.abort();
  }, [q, query, filter, offset]);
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
  const countOf = (key: Filter) =>
    !stats ? undefined : key === "all" ? stats.active + stats.archived : stats[key];
  // Exports every student matching the current filter and search, not just this page.
  const exportSpec: ExportSpec<Row> = {
    title: "Students",
    file: "students",
    subtitle: [`${FILTERS.find(([k]) => k === filter)![1]} students`, query && `Search: "${query}"`].filter(Boolean).join("  ·  "),
    columns: [
      { label: "Name", value: (r) => name(r.payload) },
      { label: "Admission no.", value: (r) => r.payload.admissionNumber ?? "" },
      { label: "Course", value: (r) => r.admission?.course.name ?? "" },
      { label: "Email", value: (r) => r.admission?.email ?? "" },
      { label: "Phone", value: (r) => r.admission?.phone ?? "" },
      { label: "Gender", value: (r) => cap(r.admission?.gender) },
      { label: "Admitted", value: (r) => r.admission?.admissionDate ?? r.admitted_at?.slice(0, 10) ?? "" },
      { label: "Status", value: (r) => (isActive(r.payload) ? "Active" : "Archived") },
    ],
    load: () =>
      allPages((offset) =>
        request<Result>("/web/student-directory?" + q + "&" + new URLSearchParams({ search: query, status: filter, offset: String(offset) })),
      ),
  };
  return (
    <div className="institution-feature applications-feature">
      <StatCards label="Student statistics">
        <StatCard size="compact" tone="green" icon="users" label="Active students" value={stats?.active ?? "—"} note="Currently studying" />
        <StatCard size="compact" tone="blue" icon="check" label="Admitted this month" value={stats?.month ?? "—"} note="New admissions" />
        <StatCard size="compact" tone="purple" icon="book" label="Courses running" value={stats?.courses ?? "—"} note="With enrolled students" />
        <StatCard size="compact" tone="slate" icon="grid" label="Archived" value={stats?.archived ?? "—"} note="Left before graduating" />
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
              aria-label="Search students"
              placeholder="Name, admission no., phone or course"
              maxLength={200}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="submit">Search</button>
          </form>
          <div className="course-filter" role="group" aria-label="Filter students by status">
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
          <Exporter spec={exportSpec} />
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading students…</p>
        ) : data.rows.length === 0 ? (
          <div className="application-empty">
            <h3>{query ? "No matching students" : "No students here yet"}</h3>
            <p>
              {query
                ? "Try a different name, admission number, phone or course."
                : "Students you admit, or admit from Applications, will appear here."}
            </p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="application-table classroom-table students-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Admission no.</th>
                  <th>Course</th>
                  <th>Phone</th>
                  <th>Admitted</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <span className="student-cell">
                        {r.photo ? (
                          <img className="small-avatar" src={apiUrl("/web/student-directory/photo?" + q + "&" + new URLSearchParams({ id: r.id }))} alt="" loading="lazy" />
                        ) : (
                          <span className="small-avatar">{initials(r.payload)}</span>
                        )}
                        <span>
                          <strong>{name(r.payload)}</strong>
                          <span>{r.admission?.email ?? ""}</span>
                        </span>
                      </span>
                    </td>
                    <td className="admission-number" data-label="Admission no.">{r.payload.admissionNumber ?? "—"}</td>
                    <td data-label="Course">{r.admission?.course.name ?? "—"}</td>
                    <td data-label="Phone">{r.admission?.phone ?? "—"}</td>
                    <td data-label="Admitted">{day(r.admission?.admissionDate ?? r.admitted_at) || "—"}</td>
                    <td data-label="Status">
                      <StatusBadge active={isActive(r.payload)} />
                    </td>
                    <td>
                      <button className="secondary" onClick={() => setSelected(r.id)}>
                        View
                      </button>
                      <MessageButton name={name(r.payload)} onClick={() => setMessaging({ type: "student", id: r.id, name: name(r.payload) })} />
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
          <button className="secondary" disabled={!data?.hasMore} onClick={() => setOffset((n) => n + 50)}>
            Next
          </button>
        </div>
      </section>
      <dialog
        ref={dialog}
        className="web-dialog application-dialog"
        aria-label="Student details"
        onClose={() => setSelected(null)}
      >
        {selected && <StudentDetails key={selected} id={selected} q={q} csrf={csrf} onClose={() => setSelected(null)} />}
      </dialog>
      <MessageModal choice={choice} csrf={csrf} target={messaging} onClose={() => setMessaging(null)} />
    </div>
  );
}

function StudentDetails({ id, q, csrf, onClose }: { id: string; q: string; csrf: string; onClose: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    request<Detail>("/web/student-directory/detail?" + q + "&" + new URLSearchParams({ id }), {
      signal: c.signal,
    })
      .then(setDetail)
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [id, q]);
  if (!detail)
    return (
      <div className="application-detail">
        <p role={error ? "alert" : "status"}>{error || "Loading student…"}</p>
        <button className="secondary" onClick={onClose}>
          Close
        </button>
      </div>
    );
  const p = detail.student.payload,
    a = detail.admission?.payload,
    active = isActive(p);
  const section = (title: string, items: [string, ReactNode][]) => (
    <section className="application-review-section">
      <h3>{title}</h3>
      <dl className="application-review-grid">
        {items.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || "Not recorded"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
  return (
    <div className="application-detail">
      <header className="application-detail-banner" style={toneStyle(active ? "green" : "slate")}>
        {detail.photo && <img className="student-detail-photo" src={detail.photo} alt={name(p)} />}
        <div>
          <span className="application-detail-status">{active ? "Active" : "Archived"}</span>
          <h2>{name(p)}</h2>
          <p>
            {p.admissionNumber ?? "No admission number"}
            {a ? ` · ${a.course.name}` : ""}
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
      {!a && (
        <p className="application-note">
          This student was added before one-form admissions, so there is no
          admission record with contact and payment details.
        </p>
      )}
      {section("Personal details", [
        ["Admission number", p.admissionNumber],
        ["Date of birth", p.birthDate],
        ["Gender", cap(a?.gender)],
        ["Religion", cap(a?.religion)],
        ["Nationality", a?.nationality],
        ["National ID / passport", a?.nationalId],
      ])}
      {section("Contact", [
        ["Email address", a?.email],
        ["Phone number", a?.phone],
      ])}
      {a &&
        section("Admission", [
          ["Course", a.course.name + (a.course.duration ? ` · ${a.course.duration}` : "")],
          ["Course fee", formatKES(a.course.feeMinor ?? 0)],
          ["Admission date", a.admissionDate],
          ["Cohort start date", a.cohortStartDate],
          ["Deposit paid", formatKES(a.upfrontFeeMinor)],
          ["Payment", `${PAYMENT[a.paymentMethod] ?? a.paymentMethod}${a.transactionCode ? " · " + a.transactionCode : ""}`],
          ["Receipt", a.receiptNumber ?? (a.upfrontFeeMinor ? "Recorded before receipts were issued at admission" : "No fee paid at admission")],
          ["Academic year", String(detail.admission!.academic_year)],
          ["Applied online", detail.application ? `Yes · ${day(detail.application.created_at)}` : "No"],
        ])}
      {a &&
        section("Emergency contact", [
          ["Name", `${a.emergencyContact.firstName} ${a.emergencyContact.lastName}`],
          ["Relation", a.emergencyContact.relation],
          ["Phone", a.emergencyContact.phone],
        ])}
      <section className="application-review-section">
        <h3>
          Payments
          {detail.payments.length > 0 && (
            <span className="student-payments-total">
              {formatKES(
                detail.payments.filter((p) => p.status === "completed").reduce((n, p) => n + Number(p.amountMinor), 0),
              )}{" "}
              paid
            </span>
          )}
        </h3>
        {detail.payments.length ? (
          <ul className="student-courses student-payments">
            {detail.payments.map((p) => (
              <li key={p.id} className={p.status === "cancelled" ? "is-cancelled" : ""}>
                <span>
                  <strong>{p.description}</strong>
                  <span className="text-secondary">
                    {day(p.paidOn)} · {p.receiptNumber ?? p.number}
                    {p.paymentMethod ? ` · ${p.paymentMethod}` : ""}
                    {p.reference ? ` · ${p.reference}` : ""}
                    {p.status === "cancelled" && p.cancelReason ? ` · ${p.cancelReason}` : ""}
                  </span>
                </span>
                <span className="student-payment-amount">
                  <strong>{formatKES(Number(p.amountMinor))}</strong>
                  <span className="status-badge" style={toneStyle(p.status === "cancelled" ? "slate" : "green")}>
                    {p.status === "cancelled" ? "Cancelled" : "Paid"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-secondary">No payments recorded for this student yet.</p>
        )}
      </section>
      <section className="application-review-section">
        <h3>Courses</h3>
        {detail.courses.length ? (
          <ul className="student-courses">
            {detail.courses.map((c) => (
              <li key={c.id}>
                <span>
                  <strong>{c.name}</strong>
                  <span className="text-secondary">
                    {c.duration ? c.duration + " · " : ""}enrolled {day(c.enrolled_at)}
                  </span>
                </span>
                <span
                  className="status-badge"
                  style={toneStyle(c.status === "active" ? "green" : "slate")}
                >
                  {c.status === "active" ? "Enrolled" : "Withdrawn"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-secondary">Not enrolled in any course.</p>
        )}
      </section>
      <StudentDocuments studentId={id} q={q} csrf={csrf} />
      <StudentPassword studentId={id} q={q} csrf={csrf} login={detail.login} />
    </div>
  );
}

// For a student who can't use the emailed reset code (no inbox access, a quiz waiting): the
// administrator sets a new password and tells the student. Their other devices are signed out.
function StudentPassword({ studentId, q, csrf, login }: { studentId: string; q: string; csrf: string; login: Detail["login"] }) {
  const [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  async function reset(e: FormEvent) {
    e.preventDefault();
    if (password.length < 5) return setMessage({ ok: false, text: "The password must be at least 5 characters." });
    if (password !== confirm) return setMessage({ ok: false, text: "The passwords do not match." });
    setBusy(true);
    setMessage(null);
    try {
      await request("/web/student-directory/password?" + q, { method: "POST", csrf, body: { studentId, password } });
      setPassword("");
      setConfirm("");
      setMessage({ ok: true, text: `Password reset. ${login?.email} now signs in with the new password; other devices were signed out.` });
    } catch (error) {
      setMessage({ ok: false, text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="application-review-section student-password">
      <h3>Reset password</h3>
      {!login ? (
        <p className="text-secondary">This student has no sign-in yet.</p>
      ) : !login.canReset ? (
        <p className="text-secondary">
          {login.email} also signs in as staff. Change this password from Employees.
        </p>
      ) : (
        <form onSubmit={(e) => void reset(e)}>
          <p className="text-secondary">
            Signs in as <strong>{login.email}</strong>. Set a new password if they can't reset it by email.
          </p>
          <div className="form-grid">
            <label>
              New password
              <input type="password" autoComplete="new-password" minLength={5} maxLength={200} required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <label>
              Confirm password
              <input type="password" autoComplete="new-password" minLength={5} maxLength={200} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </label>
          </div>
          {message && (
            <p className={message.ok ? "application-note is-admitted" : "alert"} role={message.ok ? "status" : "alert"}>
              {message.text}
            </p>
          )}
          <button disabled={busy}>{busy ? "Resetting…" : "Reset password"}</button>
        </form>
      )}
    </section>
  );
}
