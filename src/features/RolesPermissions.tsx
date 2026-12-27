import { useEffect, useRef, useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
import { notify } from "../lib/notifications";
import { useConfirm } from "../components/ConfirmationProvider";
import { StatCard, StatCards } from "../components/Card";
import { contextQuery, staffCommand, type StaffList, type StaffRole } from "../lib/staff";
import { ACCESS_LABELS, TABS, tabsFor, visibleTabs } from "../lib/tabs";

// Roles as a list; each opens a modal to tick the tabs it sees.
// Tabs only hide pages; each role's access level is what the server enforces.
type Editing = { role: StaffRole; name: string; tabs: string[] };
type Creating = { name: string; access: string };
export function RolesPermissions({
  choice,
  csrf,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
}) {
  const [data, setData] = useState<StaffList | null>(null),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0),
    [search, setSearch] = useState(""),
    [busy, setBusy] = useState(false),
    [editing, setEditing] = useState<Editing | null>(null),
    [creating, setCreating] = useState<Creating | null>(null),
    [formError, setFormError] = useState("");
  const editRef = useRef<HTMLDialogElement>(null),
    createRef = useRef<HTMLDialogElement>(null);
  const confirm = useConfirm();
  const q = contextQuery(choice);
  useEffect(() => {
    const c = new AbortController();
    request<StaffList>("/web/staff?" + q + "&status=all", { signal: c.signal })
      .then(setData)
      .catch((e) => {
        if (c.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status)) onAccessDenied();
      });
    return () => c.abort();
  }, [q, revision]);
  useEffect(() => {
    if (editing && !editRef.current?.open) editRef.current?.showModal();
    if (!editing && editRef.current?.open) editRef.current.close();
  }, [editing]);
  useEffect(() => {
    if (creating && !createRef.current?.open) createRef.current?.showModal();
    if (!creating && createRef.current?.open) createRef.current.close();
  }, [creating]);
  const roles = data?.roles ?? [];
  const shown = roles.filter((r) => r.name.toLowerCase().includes(search.trim().toLowerCase()));
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  const open = (role: StaffRole) => {
    setFormError("");
    setEditing({ role, name: role.name, tabs: visibleTabs(role.access, role.tabs) });
  };
  async function saveRole(e: FormEvent) {
    e.preventDefault();
    if (!editing || busy) return;
    const { role, name, tabs } = editing;
    setBusy(true);
    setFormError("");
    try {
      // Storing "everything" as null lets the role pick up tabs added to School Desk later.
      await staffCommand(choice, csrf, {
        action: "role.update",
        id: role.id,
        version: role.version,
        input: {
          name: name.trim(),
          tabs: role.key === "super_admin" || same(tabs, tabsFor(role.access)) ? null : tabs,
        },
      });
      notify.success(`${name.trim()} saved. Staff with this role see the change on their next page load.`);
      setEditing(null);
      setRevision((n) => n + 1);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function createRole(e: FormEvent) {
    e.preventDefault();
    if (!creating || busy) return;
    setBusy(true);
    setFormError("");
    try {
      const role = await staffCommand<StaffRole>(choice, csrf, {
        action: "role.create",
        input: { name: creating.name.trim(), access: creating.access, tabs: null },
      });
      notify.success(`${role.name} created. Choose the tabs it can see.`);
      setCreating(null);
      setRevision((n) => n + 1);
      // Go straight on to choosing its tabs.
      open({ ...role, key: null, staff: 0 });
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function remove(r: StaffRole) {
    if (
      !(await confirm({
        title: `Delete ${r.name}?`,
        message: "The role is removed permanently. Roles that are assigned to employees cannot be deleted.",
        confirmLabel: "Delete role",
        variant: "danger",
      }))
    )
      return;
    setBusy(true);
    try {
      await staffCommand(choice, csrf, { action: "role.delete", id: r.id, input: {} });
      notify.success(`${r.name} deleted.`);
      setRevision((n) => n + 1);
    } catch (err) {
      notify.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const editable = editing ? TABS.filter((t) => !t.always && t.levels.includes(editing.role.access)) : [];
  const groups = [...new Set(editable.map((t) => t.group))];
  const locked = editing?.role.key === "super_admin";
  const setTabs = (tabs: string[]) => editing && setEditing({ ...editing, tabs });
  return (
    <div className="institution-feature applications-feature roles-feature">
      <StatCards label="Role statistics">
        <StatCard size="compact" tone="purple" icon="shield" label="Roles" value={data ? roles.length : "—"} note={data ? `${roles.filter((r) => !r.key).length} custom` : undefined} />
        <StatCard size="compact" tone="teal" icon="users" label="Staff with a role" value={data ? roles.reduce((n, r) => n + r.staff, 0) : "—"} note="Signing in to the system" />
        <StatCard size="compact" tone="slate" icon="grid" label="Unused roles" value={data ? roles.filter((r) => !r.staff).length : "—"} note="No staff assigned yet" />
      </StatCards>
      <section className="panel">
        <div className="application-toolbar">
          <div className="application-search">
            <input
              type="search"
              aria-label="Search roles"
              placeholder="Search roles"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="people-heading-actions">
            <button
              disabled={busy}
              onClick={() => {
                setFormError("");
                setCreating({ name: "", access: "reception" });
              }}
            >
              + New role
            </button>
          </div>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading roles…</p>
        ) : !shown.length ? (
          <div className="application-empty">
            <h3>No matching roles</h3>
            <p>Try another name, or create a new role.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="application-table">
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Access level</th>
                  <th>Tabs</th>
                  <th>Staff</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const total = tabsFor(r.access).length,
                    count = r.key === "super_admin" ? total : visibleTabs(r.access, r.tabs).filter((t) => tabsFor(r.access).includes(t)).length;
                  return (
                    <tr key={r.id}>
                      <td>
                        <span className="roles-name">
                          <strong>{r.name}</strong>
                          <span className={r.key ? "roles-badge" : "roles-badge is-custom"}>{r.key ? "Built-in" : "Custom"}</span>
                        </span>
                      </td>
                      <td>{ACCESS_LABELS[r.access]?.label ?? r.access}</td>
                      <td>
                        <span className="roles-meter" aria-label={`${count} of ${total} tabs`}>
                          <span className="roles-meter-track">
                            <span style={{ width: `${total ? (count / total) * 100 : 0}%` }} />
                          </span>
                          <span>
                            {count} of {total}
                          </span>
                        </span>
                      </td>
                      <td>{r.staff}</td>
                      <td>
                        <span className="roles-row-actions">
                          {!r.key && (
                            <button className="text-button is-danger" disabled={busy} onClick={() => void remove(r)}>
                              Delete
                            </button>
                          )}
                          <button className="secondary" disabled={busy} onClick={() => open(r)}>
                            Permissions
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <dialog ref={editRef} className="web-dialog roles-dialog" aria-label="Role permissions" onClose={() => setEditing(null)}>
        {editing && (
          <form onSubmit={(e) => void saveRole(e)}>
            <header className="course-dialog-header">
              <div>
                <h2>{editing.role.name}</h2>
                <p className="text-secondary roles-dialog-sub">
                  {ACCESS_LABELS[editing.role.access]?.label} access · {ACCESS_LABELS[editing.role.access]?.hint}
                </p>
              </div>
              <button type="button" className="text-button" aria-label="Close" onClick={() => setEditing(null)}>
                ✕
              </button>
            </header>
            <label className="roles-field">
              <span>
                Role name<span className="required-mark"> *</span>
              </span>
              <input required maxLength={60} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </label>
            <div className="roles-tabs-heading">
              <strong>
                Tabs this role sees · {locked ? editable.length : editing.tabs.filter((t) => editable.some((x) => x.name === t)).length} of {editable.length}
              </strong>
              {!locked && (
                <span>
                  <button type="button" className="text-button" onClick={() => setTabs(editable.map((t) => t.name))}>
                    Select all
                  </button>
                  <button type="button" className="text-button" onClick={() => setTabs([])}>
                    Clear
                  </button>
                </span>
              )}
            </div>
            {locked && <p className="application-note">Super admin always sees every tab, so the institution can never be locked out.</p>}
            <div className="roles-groups">
              {groups.map((group) => {
                const items = editable.filter((t) => t.group === group),
                  all = items.every((t) => locked || editing.tabs.includes(t.name));
                return (
                  <fieldset key={group} className="roles-group-box">
                    <legend>
                      <label>
                        <input
                          type="checkbox"
                          checked={all}
                          disabled={locked}
                          onChange={(e) =>
                            setTabs(
                              e.target.checked
                                ? [...new Set([...editing.tabs, ...items.map((t) => t.name)])]
                                : editing.tabs.filter((t) => !items.some((x) => x.name === t)),
                            )
                          }
                        />
                        {group}
                      </label>
                    </legend>
                    {items.map((t) => (
                      <label key={t.name} className="roles-tab">
                        <input
                          type="checkbox"
                          checked={locked || editing.tabs.includes(t.name)}
                          disabled={locked}
                          onChange={(e) =>
                            setTabs(e.target.checked ? [...editing.tabs, t.name] : editing.tabs.filter((x) => x !== t.name))
                          }
                        />
                        {t.name}
                      </label>
                    ))}
                  </fieldset>
                );
              })}
            </div>
            <p className="text-secondary roles-footnote">
              Only tabs that {ACCESS_LABELS[editing.role.access]?.label} access can use are listed. Hiding a tab hides the page, not
              information shown elsewhere.
            </p>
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
                {busy ? "Saving…" : "Save role"}
              </button>
            </div>
          </form>
        )}
      </dialog>

      <dialog ref={createRef} className="web-dialog roles-dialog" aria-label="New role" onClose={() => setCreating(null)}>
        {creating && (
          <form onSubmit={(e) => void createRole(e)}>
            <header className="course-dialog-header">
              <h2>New role</h2>
              <button type="button" className="text-button" aria-label="Close" onClick={() => setCreating(null)}>
                ✕
              </button>
            </header>
            <label className="roles-field">
              <span>
                Role name<span className="required-mark"> *</span>
              </span>
              <input
                required
                maxLength={60}
                autoFocus
                value={creating.name}
                placeholder="e.g. Front office"
                onChange={(e) => setCreating({ ...creating, name: e.target.value })}
              />
            </label>
            <fieldset className="roles-access">
              <legend>Access level</legend>
              <p className="text-secondary">Decides what the role is allowed to do. You choose its tabs next. This cannot be changed later.</p>
              {Object.entries(ACCESS_LABELS)
                .filter(([key]) => key !== "super_admin")
                .map(([key, a]) => (
                  <label key={key} className={creating.access === key ? "is-selected" : ""}>
                    <input type="radio" name="access" checked={creating.access === key} onChange={() => setCreating({ ...creating, access: key })} />
                    <span>
                      <strong>{a.label}</strong>
                      <span className="text-secondary">{a.hint}</span>
                    </span>
                  </label>
                ))}
            </fieldset>
            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}
            <div className="application-actions">
              <button type="button" className="secondary" onClick={() => setCreating(null)}>
                Cancel
              </button>
              <button type="submit" disabled={busy}>
                {busy ? "Creating…" : "Create & choose tabs"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
