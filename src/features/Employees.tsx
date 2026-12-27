import { useEffect, useRef, useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
import { notify } from "../lib/notifications";
import { StatCard, StatCards } from "../components/Card";
import { Exporter, allPages, type ExportSpec } from "../components/Exporter";
import { DepartmentsManager } from "../components/DepartmentsManager";
import { useConfirm } from "../components/ConfirmationProvider";
import { toneStyle, type Tone } from "../lib/tones";
import { contextQuery, staffCommand, type Employee, type StaffList } from "../lib/staff";
import { ACCESS_LABELS } from "../lib/tabs";

const STATUS: Record<string, { label: string; tone: Tone }> = {
  active: { label: "Active", tone: "green" },
  draft: { label: "Incomplete", tone: "blue" },
  suspended: { label: "Suspended", tone: "yellow" },
  ended: { label: "Terminated", tone: "red" },
};
const FILTERS = [
  ["all", "All"],
  ["current", "Current"],
  ["ended", "Terminated"],
] as const;
type Filter = (typeof FILTERS)[number][0];
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
const fullName = (e: Pick<Employee, "firstName" | "lastName">) => `${e.firstName} ${e.lastName}`.trim();
// The owner signs in as owner; everyone else by their named role.
const accessName = (e: Employee) => (e.membershipRole === "owner" ? "Owner" : e.roleName || "Staff");
const TYPE_LABELS = { official: "Official", casual: "Casual" } as const;
const TYPE_HINTS = {
  official: "Permanent or contracted staff on the payroll",
  casual: "Engaged as needed, e.g. per day or per event",
} as const;
function EmploymentType({ type }: { type: "official" | "casual" }) {
  return (
    <span className="status-badge" style={toneStyle(type === "official" ? "blue" : "orange")}>
      {TYPE_LABELS[type] ?? type}
    </span>
  );
}
function Status({ status }: { status: string }) {
  return (
    <span className="status-badge" style={toneStyle(STATUS[status]?.tone ?? "slate")}>
      {STATUS[status]?.label ?? status}
    </span>
  );
}
function useModal(ref: React.RefObject<HTMLDialogElement | null>, open: boolean) {
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open && ref.current?.open) ref.current.close();
  }, [ref, open]);
}
type Draft = {
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  departmentId: string;
  position: string;
  startDate: string;
  employmentType: "official" | "casual";
  canAccess: boolean;
  roleId: string;
  password: string;
  confirm: string;
  photo: string;
};
const draftOf = (e?: Employee): Draft => ({
  employeeNumber: e?.employeeNumber ?? "",
  firstName: e?.firstName ?? "",
  lastName: e?.lastName ?? "",
  email: e?.email ?? "",
  phone: e?.phone ?? "",
  departmentId: e?.departmentId ?? "",
  position: e?.position ?? "",
  startDate: e?.startDate ?? today(),
  employmentType: e?.employmentType ?? "official",
  canAccess: e?.canAccess ?? false,
  roleId: e?.roleId ?? "",
  password: "",
  confirm: "",
  photo: "",
});

export function Employees({ choice, csrf, onAccessDenied }: { choice: Choice; csrf: string; onAccessDenied: () => void }) {
  const [data, setData] = useState<StaffList | null>(null),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState<Filter>("all"),
    [type, setType] = useState<"all" | "official" | "casual">("all"),
    [offset, setOffset] = useState(0),
    [revision, setRevision] = useState(0),
    [viewing, setViewing] = useState<string | null>(null),
    [editing, setEditing] = useState<{
      employee?: Employee;
      draft: Draft;
    } | null>(null),
    [departmentsOpen, setDepartmentsOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [formError, setFormError] = useState("");
  const viewDialog = useRef<HTMLDialogElement>(null),
    formDialog = useRef<HTMLDialogElement>(null),
    departmentsDialog = useRef<HTMLDialogElement>(null);
  const confirm = useConfirm();
  const q = contextQuery(choice);
  useEffect(() => {
    const c = new AbortController();
    setError("");
    request<StaffList>(
      "/web/staff?" +
        q +
        "&" +
        new URLSearchParams({
          search: query,
          status: filter,
          type,
          offset: String(offset),
        }),
      { signal: c.signal },
    )
      .then(setData)
      .catch((e) => {
        if (c.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status)) onAccessDenied();
      });
    return () => c.abort();
  }, [q, query, filter, type, offset, revision]);
  // Each modal follows its own piece of state; later ones stack on top of earlier ones.
  useModal(viewDialog, Boolean(viewing));
  useModal(formDialog, Boolean(editing));
  useModal(departmentsDialog, departmentsOpen);
  const departments = data?.departments ?? [];
  const departmentName = (id: string | null) => departments.find((d) => d.id === id)?.name ?? "";
  const viewed = data?.rows.find((r) => r.id === viewing);
  const stats = data?.stats;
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
  const countOf = (key: Filter) =>
    !stats ? undefined : key === "current" ? stats.current : key === "ended" ? stats.ended : stats.current + stats.ended;
  // Exports every employee matching the current filters and search, not just this page.
  const exportSpec: ExportSpec<Employee> = {
    title: "Employees",
    file: "employees",
    subtitle: [
      `${FILTERS.find(([k]) => k === filter)![1]} employees`,
      type !== "all" && (type === "official" ? "Official" : "Casual"),
      query && `Search: "${query}"`,
    ]
      .filter(Boolean)
      .join("  ·  "),
    columns: [
      { label: "Number", value: (e) => e.employeeNumber },
      { label: "Name", value: (e) => fullName(e) },
      { label: "Department", value: (e) => departmentName(e.departmentId) },
      { label: "Job title", value: (e) => e.position ?? "" },
      { label: "Type", value: (e) => (e.employmentType === "official" ? "Official" : "Casual") },
      { label: "Email", value: (e) => e.email ?? "" },
      { label: "Phone", value: (e) => e.phone ?? "" },
      { label: "Role", value: (e) => (e.canAccess ? (e.roleName ?? "") : "No sign-in") },
      { label: "Started", value: (e) => e.startDate ?? "" },
      { label: "Status", value: (e) => (e.endDate ? `Ended ${e.endDate}` : "Current") },
    ],
    load: () =>
      allPages((offset) =>
        request<StaffList>("/web/staff?" + q + "&" + new URLSearchParams({ search: query, status: filter, type, offset: String(offset) })),
      ),
  };
  const reload = () => setRevision((n) => n + 1);
  async function act(e: Employee, action: string, success: string) {
    setBusy(true);
    try {
      await staffCommand(choice, csrf, {
        action,
        id: e.id,
        version: e.version,
        input: {},
      });
      notify.success(success);
      if (action === "employee.delete") setViewing(null);
      reload();
    } catch (err) {
      notify.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function terminate(e: Employee) {
    if (
      !(await confirm({
        title: `Terminate ${fullName(e)}?`,
        message: e.canAccess
          ? "Their employment ends today and they can no longer sign in. You can reinstate them later."
          : "Their employment ends today. You can reinstate them later.",
        confirmLabel: "Terminate",
        variant: "danger",
      }))
    )
      return;
    await act(e, "employee.terminate", `${fullName(e)} was terminated.`);
  }
  async function remove(e: Employee) {
    if (
      !(await confirm({
        title: `Delete ${fullName(e)}?`,
        message:
          "The employee record and its history are removed permanently, and any sign-in access is removed. To keep the record, terminate instead.",
        confirmLabel: "Delete permanently",
        variant: "danger",
      }))
    )
      return;
    await act(e, "employee.delete", `${fullName(e)} was deleted.`);
  }
  async function save(ev: FormEvent) {
    ev.preventDefault();
    if (!editing || busy) return;
    const d = editing.draft,
      existing = editing.employee;
    const needsPassword = d.canAccess && !existing?.userId;
    if (d.canAccess && !d.email.trim()) return setFormError("An email address is needed: it is the employee's sign-in.");
    if ((needsPassword || d.password) && d.password.length < 5)
      return setFormError("The password must be at least 5 characters.");
    if ((needsPassword || d.password) && d.password !== d.confirm) return setFormError("The passwords do not match.");
    setBusy(true);
    setFormError("");
    try {
      await staffCommand(choice, csrf, {
        action: existing ? "employee.update" : "employee.create",
        ...(existing ? { id: existing.id, version: existing.version } : {}),
        input: {
          employeeNumber: d.employeeNumber.trim() || null,
          firstName: d.firstName,
          lastName: d.lastName,
          email: d.email.trim() || null,
          phone: d.phone.trim() || null,
          departmentId: d.departmentId,
          position: d.position,
          employmentType: d.employmentType,
          startDate: d.startDate,
          canAccess: d.canAccess,
          ...(d.canAccess ? { roleId: d.roleId } : {}),
          ...(d.canAccess && d.password ? { password: d.password } : {}),
        },
      });
      notify.success(existing ? "Employee updated." : `${fullName(d)} was added.`);
      setEditing(null);
      reload();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const set = (patch: Partial<Draft>) => editing && setEditing({ ...editing, draft: { ...editing.draft, ...patch } });
  const d = editing?.draft;
  const input = (key: keyof Draft, label: string, props: Record<string, unknown> = {}) => (
    <label>
      <span>
        {label}
        {props.required ? <span className="required-mark"> *</span> : null}
      </span>
      <input value={String(d?.[key] ?? "")} disabled={busy} onChange={(e) => set({ [key]: e.target.value })} {...props} />
    </label>
  );
  return (
    <div className="institution-feature applications-feature employees-feature">
      <StatCards label="Employee statistics">
        <StatCard
          size="compact"
          tone="green"
          icon="users"
          label="Employees"
          value={stats?.current ?? "—"}
          note={stats ? `${stats.official} official · ${stats.casual} casual` : "Currently employed"}
        />
        <StatCard
          size="compact"
          tone="blue"
          icon="shield"
          label="Can access system"
          value={stats?.access ?? "—"}
          note="Sign in with email and password"
        />
        <StatCard
          size="compact"
          tone="purple"
          icon="grid"
          label="Departments"
          value={data ? departments.filter((x) => x.active).length : "—"}
          note="Active departments"
        />
        <StatCard
          size="compact"
          tone="red"
          icon="logout"
          label="Terminated"
          value={stats?.ended ?? "—"}
          note="No longer employed"
        />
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
                aria-label="Search employees"
                placeholder="Name, number, email or job title"
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button type="submit">Search</button>
            </form>
            <div className="course-filter" role="group" aria-label="Filter employees">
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
            <select
              className="employee-type-filter"
              aria-label="Employment type"
              value={type}
              onChange={(e) => {
                setOffset(0);
                setType(e.target.value as typeof type);
              }}
            >
              <option value="all">All types</option>
              <option value="official">Official</option>
              <option value="casual">Casual</option>
            </select>
          </div>
          <div className="people-heading-actions">
            <Exporter spec={exportSpec} />
            <button className="secondary" onClick={() => setDepartmentsOpen(true)}>
              Manage departments
            </button>
            <button
              onClick={() => {
                setFormError("");
                setEditing({ draft: draftOf() });
              }}
            >
              + Add employee
            </button>
          </div>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading employees…</p>
        ) : data.rows.length === 0 ? (
          <div className="application-empty">
            <h3>{query ? "No matching employees" : filter === "ended" ? "No terminated employees" : "No employees yet"}</h3>
            <p>{query ? "Try a different name, number or job title." : "Add your first employee with the button above."}</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="application-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Number</th>
                  <th>Department</th>
                  <th>Job title</th>
                  <th>Type</th>
                  <th>System access</th>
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
                        <span className="small-avatar">
                          {r.firstName[0]}
                          {r.lastName[0]}
                        </span>
                        <span>
                          <strong>{fullName(r)}</strong>
                          <span>{r.email ?? ""}</span>
                        </span>
                      </span>
                    </td>
                    <td className="admission-number">{r.employeeNumber}</td>
                    <td>{departmentName(r.departmentId) || "—"}</td>
                    <td>{r.position ?? "—"}</td>
                    <td>
                      <EmploymentType type={r.employmentType} />
                    </td>
                    <td>{r.canAccess ? accessName(r) : "No"}</td>
                    <td>
                      <Status status={r.status} />
                    </td>
                    <td>
                      <button className="secondary" onClick={() => setViewing(r.id)}>
                        View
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
          <span>Page {offset / 50 + 1}</span>
          <button className="secondary" disabled={!data?.hasMore} onClick={() => setOffset((n) => n + 50)}>
            Next
          </button>
        </div>
      </section>

      <dialog
        ref={viewDialog}
        className="web-dialog application-dialog"
        aria-label="Employee details"
        onClose={() => setViewing(null)}
      >
        {viewed && (
          <div className="application-detail">
            <header className="application-detail-banner" style={toneStyle(STATUS[viewed.status]?.tone ?? "slate")}>
              <div>
                <span className="application-detail-status">{STATUS[viewed.status]?.label ?? viewed.status}</span>
                <h2>{fullName(viewed)}</h2>
                <p>
                  {viewed.employeeNumber}
                  {viewed.position ? ` · ${viewed.position}` : ""}
                  {departmentName(viewed.departmentId) ? ` · ${departmentName(viewed.departmentId)}` : ""}
                </p>
              </div>
              <button
                type="button"
                className="text-button application-detail-close"
                aria-label="Close details"
                onClick={() => setViewing(null)}
              >
                ✕
              </button>
            </header>
            <div className="application-actions people-actions">
              {viewed.status === "ended" ? (
                <button
                  disabled={busy}
                  onClick={() => void act(viewed, "employee.reinstate", `${fullName(viewed)} was reinstated.`)}
                >
                  Reinstate
                </button>
              ) : (
                <>
                  <button
                    disabled={busy}
                    onClick={() => {
                      setFormError("");
                      setEditing({ employee: viewed, draft: draftOf(viewed) });
                    }}
                  >
                    Edit details
                  </button>
                  <button className="secondary danger-outline" disabled={busy} onClick={() => void terminate(viewed)}>
                    Terminate
                  </button>
                </>
              )}
              <button className="text-button is-danger" disabled={busy} onClick={() => void remove(viewed)}>
                Delete
              </button>
            </div>
            <section className="application-review-section">
              <h3>Employment</h3>
              <dl className="application-review-grid">
                {(
                  [
                    ["Employee number", viewed.employeeNumber],
                    ["Department", departmentName(viewed.departmentId)],
                    ["Job title", viewed.position],
                    ["Employment type", TYPE_LABELS[viewed.employmentType]],
                    ["Start date", viewed.startDate],
                    ["Email", viewed.email],
                    ["Phone", viewed.phone],
                    ...(viewed.endDate ? [["Terminated on", viewed.endDate]] : []),
                  ] as [string, string | null][]
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value || "Not set"}</dd>
                  </div>
                ))}
              </dl>
            </section>
            <section className="application-review-section">
              <h3>System access</h3>
              <p className={viewed.canAccess ? "application-note is-admitted" : "application-note"}>
                {viewed.canAccess
                  ? `Signs in with ${viewed.email} as ${accessName(viewed)}.`
                  : viewed.status === "ended"
                    ? "No access: terminated employees cannot sign in."
                    : "No system access. Edit the employee and tick “Can access system” to let them sign in."}
              </p>
            </section>
          </div>
        )}
      </dialog>

      <dialog
        ref={formDialog}
        className="web-dialog employee-form-dialog"
        aria-label={editing?.employee ? "Edit employee" : "Add employee"}
        onClose={() => setEditing(null)}
      >
        {editing && d && (
          <form onSubmit={(e) => void save(e)}>
            <header className="course-dialog-header">
              <h2>{editing.employee ? "Edit employee" : "Add employee"}</h2>
              <button type="button" className="text-button" aria-label="Close" onClick={() => setEditing(null)}>
                ✕
              </button>
            </header>
            {/* Photo storage (Cloudinary) is not connected yet, so the picture is only previewed. */}
            <div className="employee-photo">
              <span className="employee-photo-preview">
                {d.photo ? <img src={d.photo} alt="" /> : (d.firstName[0] ?? "") + (d.lastName[0] ?? "") || "?"}
              </span>
              <div>
                <label className="secondary employee-photo-button">
                  {d.photo ? "Change photo" : "Upload photo"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) set({ photo: URL.createObjectURL(file) });
                    }}
                  />
                </label>
                <small className="text-secondary">Photo storage is coming soon; the picture is not saved yet.</small>
              </div>
            </div>
            <fieldset className="employee-type-choice">
              <legend>
                Employment type<span className="required-mark"> *</span>
              </legend>
              {(["official", "casual"] as const).map((t) => (
                <label key={t} className={d.employmentType === t ? "is-selected" : ""}>
                  <input
                    type="radio"
                    name="employmentType"
                    checked={d.employmentType === t}
                    disabled={busy}
                    onChange={() => set({ employmentType: t })}
                  />
                  <span>
                    <strong>{TYPE_LABELS[t]}</strong>
                    <span className="text-secondary">{TYPE_HINTS[t]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <div className="form-grid">
              {input("firstName", "First name", {
                required: true,
                maxLength: 100,
              })}
              {input("lastName", "Last name", {
                required: true,
                maxLength: 100,
              })}
              {input("email", "Email address", {
                type: "email",
                maxLength: 254,
                required: d.canAccess,
              })}
              {input("phone", "Phone number", { type: "tel", maxLength: 50 })}
              <label>
                <span>
                  Department<span className="required-mark"> *</span>
                </span>
                <span className="employee-department">
                  <select required value={d.departmentId} disabled={busy} onChange={(e) => set({ departmentId: e.target.value })}>
                    <option value="">Select department</option>
                    {departments
                      .filter((x) => x.active || x.id === d.departmentId)
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="secondary employee-department-add"
                    aria-label="Manage departments"
                    title="Manage departments"
                    onClick={() => setDepartmentsOpen(true)}
                  >
                    +
                  </button>
                </span>
              </label>
              {input("position", "Job title", {
                required: true,
                maxLength: 100,
                placeholder: "e.g. Barista trainer",
              })}
              {input("startDate", "Start date", {
                type: "date",
                required: true,
              })}
              {input("employeeNumber", "Employee number", {
                maxLength: 50,
                placeholder: editing.employee ? "" : "Leave blank to generate",
                required: Boolean(editing.employee),
              })}
            </div>
            <label className="employee-access-toggle">
              <input
                type="checkbox"
                checked={d.canAccess}
                disabled={busy}
                onChange={(e) => set({ canAccess: e.target.checked })}
              />
              <span>
                <strong>Can access system</strong>
                <span className="text-secondary">They sign in with their email address and the password you set.</span>
              </span>
            </label>
            {d.canAccess && (
              <div className="form-grid employee-access">
                <label>
                  <span>
                    Role<span className="required-mark"> *</span>
                  </span>
                  <select required value={d.roleId} disabled={busy} onChange={(e) => set({ roleId: e.target.value })}>
                    <option value="">Select role</option>
                    {(data?.roles ?? []).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                        {r.key ? "" : ` (based on ${ACCESS_LABELS[r.access]?.label ?? r.access})`}
                      </option>
                    ))}
                  </select>
                </label>
                <span />
                {input("password", editing.employee?.userId ? "New password" : "Password", {
                  type: "password",
                  autoComplete: "new-password",
                  minLength: 5,
                  required: !editing.employee?.userId,
                  placeholder: editing.employee?.userId
                    ? "Leave blank to keep the current one"
                    : "At least 5 characters (a PIN is fine)",
                })}
                {input("confirm", "Confirm password", {
                  type: "password",
                  autoComplete: "new-password",
                  required: !editing.employee?.userId || Boolean(d.password),
                })}
              </div>
            )}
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
                {busy ? "Saving…" : editing.employee ? "Save changes" : "Add employee"}
              </button>
            </div>
          </form>
        )}
      </dialog>

      <dialog
        ref={departmentsDialog}
        className="web-dialog departments-dialog"
        aria-label="Departments"
        onClose={() => setDepartmentsOpen(false)}
      >
        <header className="course-dialog-header">
          <h2>Departments</h2>
          <button type="button" className="text-button" aria-label="Close" onClick={() => setDepartmentsOpen(false)}>
            ✕
          </button>
        </header>
        {departmentsOpen && <DepartmentsManager choice={choice} csrf={csrf} departments={departments} onChanged={reload} />}
      </dialog>
    </div>
  );
}
