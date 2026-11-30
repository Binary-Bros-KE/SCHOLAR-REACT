import { useEffect, useRef, useState } from "react";
import { ApiError, request, errorMessage, type Choice } from "../lib/api";
type Employee = {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  departmentId: string | null;
  position: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  version: number;
  userId: string | null;
};
type Department = { id: string; name: string; active: boolean };
type Assignment = { workspace: string; role: string; scopeIds: string[] };
type Detail = {
  employee: Employee;
  membership: { active: boolean } | null;
  account: { id: string; email: string; name: string } | null;
  assignments: Assignment[];
  devices: {
    id: string;
    name: string;
    workspace: string | null;
    revokedAt: string | null;
  }[];
  sessions: { id: string; expiresAt: string; revokedAt: string | null }[];
  invitations: {
    id: string;
    email: string;
    acceptedAt: string | null;
    revokedAt: string | null;
    expiresAt: string;
  }[];
  history: {
    sequence: string;
    event: string;
    reason: string;
    effectiveOn: string;
  }[];
};
type Command = {
  operationId: string;
  subjectId: string;
  action: string;
  input: Record<string, unknown>;
};
const today = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
const label = (name: string) => name.replaceAll("_", " ");
const roles = [
  "super_admin",
  "registrar",
  "reception",
  "accountant",
  "academic_admin",
  "auditor",
  "tutor",
];
function Field({
  name,
  title,
  value = "",
  type = "text",
  required = true,
}: {
  name: string;
  title: string;
  value?: string | null;
  type?: string;
  required?: boolean;
}) {
  return (
    <label>
      {title}
      <input
        name={name}
        defaultValue={value ?? ""}
        type={type}
        required={required}
      />
    </label>
  );
}
export function People({
  choice,
  csrf,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
}) {
  const [employees, setEmployees] = useState<Employee[]>([]),
    [departments, setDepartments] = useState<Department[]>([]),
    [detail, setDetail] = useState<Detail | null>(null),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [after, setAfter] = useState<string | null>(null),
    [stack, setStack] = useState<(string | null)[]>([]),
    [next, setNext] = useState<string | null>(null),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [form, setForm] = useState<{
      action: string;
      extra?: string;
      subjectId: string;
      operationId: string;
    } | null>(null),
    [handoff, setHandoff] = useState<{ title: string; token: string } | null>(
      null,
    ),
    [notice, setNotice] = useState(""),
    [role, setRole] = useState("reception"),
    [selected, setSelected] = useState<string[]>([]),
    [scopeSearch, setScopeSearch] = useState(""),
    [scopeRows, setScopeRows] = useState<
      {
        id: string;
        firstName?: string;
        lastName?: string;
        name?: string;
        admissionNumber?: string;
      }[]
    >([]),
    [scopeNext, setScopeNext] = useState<string | null>(null),
    [accounts, setAccounts] = useState<
      { id: string; name: string; email: string }[]
    >([]);
  const [accountSearch, setAccountSearch] = useState("");
  const pending = useRef<Command | null>(null),
    mounted = useRef(true),
    dialog = useRef<HTMLDialogElement>(null);
  const context = new URLSearchParams({
    schoolId: choice.schoolId,
    workspace: choice.workspace,
    legacy: String(choice.legacy),
  }).toString();
  const api = async <T,>(
    path: string,
    options: Parameters<typeof request>[1] = {},
  ) => {
    try {
      return await request<T>(
        path + (path.includes("?") ? "&" : "?") + context,
        {
          ...options,
          csrf,
        },
      );
    } catch (error) {
      if (
        mounted.current &&
        error instanceof ApiError &&
        [
          "UNAUTHORIZED",
          "FORBIDDEN",
          "WORKSPACE_FORBIDDEN",
          "ADMIN_CONTEXT_REQUIRED",
          "SCHOOL_SESSION_REVOKED",
        ].includes(error.code)
      ) {
        setDetail(null);
        setEmployees([]);
        setDepartments([]);
        setAccounts([]);
        setScopeRows([]);
        setHandoff(null);
        setForm(null);
        dialog.current?.close();
        onAccessDenied();
      }
      throw error;
    }
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    setError("");
    setEmployees([]);
    void api<{
      employees: Employee[];
      departments: Department[];
      next: string | null;
    }>(
      "/web/people?" +
        new URLSearchParams({ search: query, ...(after ? { after } : {}) }),
      { signal: c.signal },
    )
      .then((r) => {
        setEmployees(r.employees);
        setDepartments(r.departments);
        setNext(r.next);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [query, after, revision]);
  useEffect(() => {
    if (form && !dialog.current?.open) dialog.current?.showModal();
  }, [form]);
  async function openEmployee(id: string, preserveHandoff = false) {
    setBusy(true);
    setError("");
    if (!preserveHandoff) setHandoff(null);
    try {
      const result = await api<Detail>("/web/people/employee/" + id);
      if (mounted.current) setDetail(result);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function scopes(afterId?: string) {
    setBusy(true);
    setError("");
    try {
      const type = role === "registrar" ? "student" : "class",
        r = await api<{ records: typeof scopeRows; next: string | null }>(
          "/web/records?" +
            new URLSearchParams({
              type,
              search: scopeSearch,
              ...(afterId ? { after: afterId } : {}),
            }),
        );
      setScopeRows(afterId ? [...scopeRows, ...r.records] : r.records);
      setScopeNext(r.next);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function open(action: string, extra?: string) {
    if (pending.current) {
      setError("Retry the pending request before starting another change.");
      return;
    }
    setError("");
    setNotice("");
    setHandoff(null);
    setSelected([]);
    setScopeRows([]);
    setScopeNext(null);
    setRole("reception");
    setForm({
      action,
      extra,
      subjectId: action.endsWith(".create")
        ? crypto.randomUUID()
        : detail!.employee.id,
      operationId: crypto.randomUUID(),
    });
  }
  async function execute(command: Command) {
    setBusy(true);
    setError("");
    pending.current = command;
    try {
      const result = await api<Record<string, unknown>>(
        "/web/people/commands",
        { method: "POST", body: command },
      );
      if (!mounted.current) return;
      pending.current = null;
      dialog.current?.close();
      setForm(null);
      setNotice("Change confirmed by the institution server.");
      if (result.invitationToken)
        setHandoff({
          title: "Activation token — share privately with the employee",
          token: result.invitationToken as string,
        });
      else if (command.action === "account.invite")
        setNotice(
          "The invitation was already created. Its token is not retained in receipts. Reissue the invitation if the original response was lost.",
        );
      if (detail) await openEmployee(detail.employee.id, true);
      setRevision((x) => x + 1);
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) pending.current = null;
      if (mounted.current) setError(errorMessage(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    const d = new FormData(e.currentTarget),
      get = (k: string) => String(d.get(k) ?? ""),
      action = form.action;
    let input: Record<string, unknown> = {};
    if (action === "department.create") input = { name: get("name") };
    else if (action === "employee.create" || action === "employee.update") {
      input = Object.fromEntries(
        [
          "employeeNumber",
          "firstName",
          "lastName",
          "email",
          "phone",
          "departmentId",
          "position",
          "startDate",
          "reason",
          "effectiveOn",
        ].map((k) => [k, get(k) || null]),
      );
      if (action === "employee.update")
        input.version = detail!.employee.version;
    } else {
      input = { version: detail!.employee.version, reason: get("reason") };
      if (action === "employee.status")
        Object.assign(input, {
          status: form.extra,
          effectiveOn: get("effectiveOn"),
        });
      if (action === "employee.rehire")
        Object.assign(input, {
          departmentId: get("departmentId"),
          position: get("position"),
          effectiveOn: get("effectiveOn"),
        });
      if (action === "account.status") input.active = form.extra === "true";
      if (action === "account.link") input.userId = get("userId");
      if (action === "assignment.remove") input.workspace = form.extra;
      if (
        ["device.revoke", "session.revoke", "invitation.revoke"].includes(
          action,
        )
      )
        input[
          {
            "device.revoke": "deviceId",
            "session.revoke": "sessionId",
            "invitation.revoke": "invitationId",
          }[action]!
        ] = form.extra;
      if (action === "assignment.set" || action === "account.invite") {
        input.assignment = {
          workspace: role === "tutor" ? "tutor" : "admin",
          role,
          scopeIds: ["tutor", "registrar", "academic_admin"].includes(role)
            ? selected
            : [],
        };
        if (action === "account.invite") input.email = get("email");
      }
    }
    if (action === "recovery") {
      setBusy(true);
      setError("");
      try {
        await api("/web/people/recovery", {
          method: "POST",
          body: { email: detail!.account!.email, reason: get("reason") },
        });
        dialog.current?.close();
        setForm(null);
        setNotice(
          `Password recovery instructions were sent to ${detail!.account!.email}. The link expires in 30 minutes.`,
        );
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    const command = {
      operationId: form.operationId,
      subjectId: form.subjectId,
      action,
      input,
    };
    if (
      pending.current &&
      JSON.stringify(pending.current) !== JSON.stringify(command)
    ) {
      setError(
        "The previous request has an uncertain outcome. Retry that exact request before changing inputs.",
      );
      return;
    }
    await execute(command);
  }
  const e = detail?.employee;
  return (
    <div className="people-feature">
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {pending.current && (
        <div className="notice">
          A request awaits confirmation.{" "}
          <button
            className="secondary"
            disabled={busy}
            onClick={() => void execute(pending.current!)}
          >
            Retry last request
          </button>
        </div>
      )}
      {handoff && (
        <section className="panel handoff">
          <h2>{handoff.title}</h2>
          <p>
            No email has been sent. The recipient can use Activate account or
            Reset password on the sign-in page.
          </p>
          <code>{handoff.token}</code>
          <button className="secondary" onClick={() => setHandoff(null)}>
            Dismiss token
          </button>
        </section>
      )}
      {!e ? (
        <>
          <div className="feature-actions">
            <button
              className="primary"
              disabled={busy}
              onClick={() => open("employee.create")}
            >
              Create employee
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => open("department.create")}
            >
              Add department
            </button>
          </div>
          <section className="panel">
            <form
              className="panel-heading"
              onSubmit={(event) => {
                event.preventDefault();
                setStack([]);
                setAfter(null);
                setQuery(search);
                setRevision((x) => x + 1);
              }}
            >
              <h2>Employee directory</h2>
              <div className="inline-fields">
                <input
                  aria-label="Search employees"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Name or employee number"
                />
                <button className="secondary" disabled={busy}>
                  Search
                </button>
              </div>
            </form>
            {busy ? (
              <p role="status">Loading employees...</p>
            ) : employees.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Number</th>
                      <th>Position</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((r) => (
                      <tr key={r.id}>
                        <td>
                          {r.firstName} {r.lastName}
                        </td>
                        <td>{r.employeeNumber}</td>
                        <td>{r.position ?? "Not set"}</td>
                        <td>{r.status}</td>
                        <td>
                          <button
                            className="text-button"
                            onClick={() => void openEmployee(r.id)}
                          >
                            Open {r.firstName}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>No employees found.</p>
            )}
            <div className="pagination">
              <button
                className="secondary"
                disabled={busy || !stack.length}
                onClick={() => {
                  setAfter(stack.at(-1) ?? null);
                  setStack(stack.slice(0, -1));
                }}
              >
                Previous
              </button>
              <span>Page {stack.length + 1}</span>
              <button
                className="secondary"
                disabled={busy || !next}
                onClick={() => {
                  setStack([...stack, after]);
                  setAfter(next);
                }}
              >
                Next
              </button>
            </div>
          </section>
          <section className="panel">
            <h2>Employee departments</h2>
            {departments.length ? (
              <ul>
                {departments.map((d) => (
                  <li key={d.id}>{d.name}</li>
                ))}
              </ul>
            ) : (
              <p>No departments configured.</p>
            )}
          </section>
        </>
      ) : (
        <>
          <div className="feature-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                setDetail(null);
                setHandoff(null);
                setError("");
              }}
            >
              Back to employees
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => void openEmployee(e.id)}
            >
              Refresh employee
            </button>
          </div>
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>
                  {e.firstName} {e.lastName}
                </h2>
                <p>
                  {e.employeeNumber} · {e.status}
                </p>
              </div>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => open("employee.update")}
              >
                Edit employee
              </button>
            </div>
            <dl>
              <div>
                <dt>Email</dt>
                <dd>{e.email ?? "Not set"}</dd>
              </div>
              <div>
                <dt>Department</dt>
                <dd>
                  {departments.find((d) => d.id === e.departmentId)?.name ??
                    "Not set"}
                </dd>
              </div>
              <div>
                <dt>Position</dt>
                <dd>{e.position ?? "Not set"}</dd>
              </div>
              <div>
                <dt>Employment start</dt>
                <dd>{e.startDate ?? "Not set"}</dd>
              </div>
            </dl>
            <div className="feature-actions">
              {(
                {
                  draft: ["active"],
                  active: ["suspended", "ended"],
                  suspended: ["active", "ended"],
                  ended: [],
                }[e.status] ?? []
              ).map((status) => (
                <button
                  className="secondary"
                  key={status}
                  disabled={busy}
                  onClick={() => open("employee.status", status)}
                >
                  {status === "active"
                    ? "Activate employment"
                    : status === "suspended"
                      ? "Suspend employment"
                      : "End employment"}
                </button>
              ))}
              {e.status === "ended" && (
                <button
                  className="secondary"
                  onClick={() => open("employee.rehire")}
                >
                  Rehire employee
                </button>
              )}
            </div>
          </section>
          <section className="panel">
            <h2>Institution account access</h2>
            {detail!.account ? (
              <>
                <p>
                  {detail!.account.email} —{" "}
                  {detail!.membership?.active
                    ? "Active membership"
                    : "Suspended membership"}
                </p>
                <div className="feature-actions">
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      open(
                        "account.status",
                        String(!detail!.membership?.active),
                      )
                    }
                  >
                    {detail!.membership?.active
                      ? "Suspend institution access"
                      : "Restore institution access"}
                  </button>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => open("assignment.set")}
                  >
                    Assign workspace / role
                  </button>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => open("recovery")}
                  >
                    Issue password recovery
                  </button>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Workspace</th>
                        <th>Role</th>
                        <th>Scope</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {detail!.assignments.map((a) => (
                        <tr key={a.workspace}>
                          <td>{a.workspace}</td>
                          <td>{label(a.role)}</td>
                          <td>{a.scopeIds.length} records</td>
                          <td>
                            {a.workspace !== "student" && (
                              <button
                                className="text-button"
                                disabled={busy}
                                onClick={() =>
                                  open("assignment.remove", a.workspace)
                                }
                              >
                                Remove {a.workspace}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <>
                <p>
                  No account linked. Activate employment before inviting or
                  linking access.
                </p>
                <div className="feature-actions">
                  <button
                    className="secondary"
                    disabled={busy || e.status !== "active"}
                    onClick={() => open("account.invite")}
                  >
                    Invite employee
                  </button>
                  <button
                    className="secondary"
                    disabled={busy || e.status !== "active"}
                    onClick={() => {
                      open("account.link");
                      void api<{ accounts: typeof accounts }>(
                        "/web/people/accounts",
                      )
                        .then((r) => setAccounts(r.accounts))
                        .catch((err) => setError(errorMessage(err)));
                    }}
                  >
                    Link institution member
                  </button>
                </div>
              </>
            )}
          </section>
          <section className="panel">
            <h2>Sessions and legacy devices</h2>
            <p>
              Session revocation applies only to this institution. Revoking a
              legacy desktop device does not sign out a browser session.
            </p>
            {detail!.sessions.map((s) => (
              <div className="session-row" key={s.id}>
                <span>
                  Session expires {new Date(s.expiresAt).toLocaleString()}
                </span>
                <button
                  className="secondary"
                  disabled={busy || !!s.revokedAt}
                  onClick={() => open("session.revoke", s.id)}
                >
                  {s.revokedAt ? "Revoked" : "Revoke session"}
                </button>
              </div>
            ))}
            {detail!.devices.map((d) => (
              <div className="session-row" key={d.id}>
                <span>
                  {d.name} · {d.workspace ?? "legacy device"}
                </span>
                <button
                  className="secondary"
                  disabled={busy || !!d.revokedAt}
                  onClick={() => open("device.revoke", d.id)}
                >
                  Revoke legacy device
                </button>
              </div>
            ))}
          </section>
          <section className="panel">
            <h2>Invitations</h2>
            {detail!.invitations.map((i) => (
              <div className="session-row" key={i.id}>
                <span>
                  {i.email} ·{" "}
                  {i.acceptedAt
                    ? "Accepted"
                    : i.revokedAt
                      ? "Revoked"
                      : "Pending"}{" "}
                  · expires {new Date(i.expiresAt).toLocaleString()}
                </span>
                <button
                  className="secondary"
                  disabled={busy || !!i.acceptedAt || !!i.revokedAt}
                  onClick={() => open("invitation.revoke", i.id)}
                >
                  Revoke invitation
                </button>
              </div>
            ))}
          </section>
          <section className="panel">
            <h2>Employment history</h2>
            {detail!.history.map((h) => (
              <p key={h.sequence}>
                {h.effectiveOn} · {h.event} · {h.reason}
              </p>
            ))}
          </section>
        </>
      )}
      {form && (
        <dialog
          ref={dialog}
          className="web-dialog"
          onCancel={(event) => {
            event.preventDefault();
            if (!busy) {
              dialog.current?.close();
              setForm(null);
            }
          }}
        >
          <div className="panel-heading">
            <h2>{label(form.action.replace(".", " "))}</h2>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => {
                dialog.current?.close();
                setForm(null);
              }}
            >
              Close
            </button>
          </div>
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <form onSubmit={(event) => void submit(event)}>
            <div className="form-grid">
              {form.action === "department.create" && (
                <Field name="name" title="Department name" />
              )}
              {["employee.create", "employee.update"].includes(form.action) && (
                <>
                  <Field
                    name="employeeNumber"
                    title="Employee number"
                    value={
                      form.action === "employee.update" ? e?.employeeNumber : ""
                    }
                  />
                  <Field
                    name="firstName"
                    title="First name"
                    value={
                      form.action === "employee.update" ? e?.firstName : ""
                    }
                  />
                  <Field
                    name="lastName"
                    title="Last name"
                    value={form.action === "employee.update" ? e?.lastName : ""}
                  />
                  <Field
                    name="email"
                    title="Email"
                    value={form.action === "employee.update" ? e?.email : ""}
                    type="email"
                    required={false}
                  />
                  <Field
                    name="phone"
                    title="Phone"
                    value={form.action === "employee.update" ? e?.phone : ""}
                    required={false}
                  />
                </>
              )}
              {[
                "employee.create",
                "employee.update",
                "employee.rehire",
              ].includes(form.action) && (
                <>
                  <label>
                    Department
                    <select
                      name="departmentId"
                      aria-label="Department"
                      defaultValue={
                        form.action === "employee.update"
                          ? (e?.departmentId ?? "")
                          : ""
                      }
                      required={form.action === "employee.rehire"}
                    >
                      <option value="">Not assigned</option>
                      {departments
                        .filter((d) => d.active)
                        .map((d) => (
                          <option value={d.id} key={d.id}>
                            {d.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <Field
                    name="position"
                    title="Job title"
                    value={form.action === "employee.update" ? e?.position : ""}
                    required={form.action === "employee.rehire"}
                  />
                  {form.action !== "employee.rehire" && (
                    <Field
                      name="startDate"
                      title="Employment start date"
                      value={
                        form.action === "employee.update"
                          ? e?.startDate
                          : today()
                      }
                      type="date"
                      required={false}
                    />
                  )}
                </>
              )}
              {[
                "employee.create",
                "employee.update",
                "employee.status",
                "employee.rehire",
              ].includes(form.action) && (
                <Field
                  name="effectiveOn"
                  title="Effective date"
                  value={today()}
                  type="date"
                />
              )}
              {form.action === "account.link" && (
                <div className="scope-picker">
                  <label>
                    Find institution member
                    <input
                      aria-label="Find institution member"
                      value={accountSearch}
                      onChange={(event) => setAccountSearch(event.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      void api<{ accounts: typeof accounts }>(
                        "/web/people/accounts?search=" +
                          encodeURIComponent(accountSearch),
                      )
                        .then((r) => setAccounts(r.accounts))
                        .catch((err) => setError(errorMessage(err)))
                        .finally(() => setBusy(false));
                    }}
                  >
                    Search members
                  </button>
                  <label>
                    Institution member
                    <select
                      name="userId"
                      aria-label="Institution member"
                      required
                    >
                      <option value="">Choose a member</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} · {a.email}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {form.action === "account.invite" && (
                <Field
                  name="email"
                  title="Invitation email"
                  value={e?.email}
                  type="email"
                />
              )}
              {["account.invite", "assignment.set"].includes(form.action) && (
                <>
                  <label>
                    Workspace role
                    <select
                      name="role"
                      aria-label="Workspace role"
                      value={role}
                      onChange={(event) => {
                        setRole(event.target.value);
                        setSelected([]);
                        setScopeRows([]);
                        setScopeNext(null);
                      }}
                    >
                      {roles.map((r) => (
                        <option value={r} key={r}>
                          {label(r)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {["registrar", "tutor", "academic_admin"].includes(role) && (
                    <fieldset className="scope-picker">
                      <legend>
                        {role === "registrar"
                          ? "Permitted students"
                          : "Permitted existing classes"}
                      </legend>
                      <p>
                        No selection grants no scoped records. Only this
                        institution's records can be assigned.
                      </p>
                      <div className="inline-fields">
                        <input
                          aria-label="Search scope records"
                          value={scopeSearch}
                          onChange={(event) =>
                            setScopeSearch(event.target.value)
                          }
                        />
                        <button
                          className="secondary"
                          type="button"
                          disabled={busy}
                          onClick={() => void scopes()}
                        >
                          Find records
                        </button>
                      </div>
                      {scopeRows.map((r) => (
                        <label className="checkbox-row" key={r.id}>
                          <input
                            type="checkbox"
                            checked={selected.includes(r.id)}
                            onChange={(event) =>
                              setSelected(
                                event.target.checked
                                  ? [...selected, r.id]
                                  : selected.filter((x) => x !== r.id),
                              )
                            }
                          />
                          {r.name ??
                            `${r.firstName} ${r.lastName} · ${r.admissionNumber}`}
                        </label>
                      ))}
                      {scopeNext && (
                        <button
                          type="button"
                          className="secondary"
                          disabled={busy}
                          onClick={() => void scopes(scopeNext)}
                        >
                          More records
                        </button>
                      )}
                    </fieldset>
                  )}
                </>
              )}
              {form.action !== "department.create" && (
                <Field name="reason" title="Reason" />
              )}
            </div>
            {form.action === "employee.status" && (
              <p>
                Change employment to {form.extra}. Suspension/end removes
                employee workspaces; reactivation does not automatically restore
                them.
              </p>
            )}
            {form.action === "recovery" && (
              <p>
                Recovery instructions go only to the account's own email
                address; you will not see the recovery token. Completing recovery
                changes the shared account password and revokes its sessions.
                Identities shared with another institution require
                operator-assisted recovery.
              </p>
            )}
            <button className="primary" disabled={busy}>
              {busy ? "Confirming..." : "Confirm change"}
            </button>
          </form>
        </dialog>
      )}
    </div>
  );
}
