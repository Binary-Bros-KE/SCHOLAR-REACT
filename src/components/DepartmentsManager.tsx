import { useState, type FormEvent } from "react";
import { errorMessage, type Choice } from "../lib/api";
import { notify } from "../lib/notifications";
import { staffCommand, type Department } from "../lib/staff";
import { useConfirm } from "./ConfirmationProvider";

// Add, rename, deactivate and delete departments. Used on the Departments tab and in the quick modal.
// Errors show inline as well, because toasts sit beneath an open modal.
export function DepartmentsManager({
  choice,
  csrf,
  departments,
  onChanged,
}: {
  choice: Choice;
  csrf: string;
  departments: Department[];
  onChanged: () => void;
}) {
  const [name, setName] = useState(""),
    [editing, setEditing] = useState<{ id: string; name: string } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const confirm = useConfirm();
  async function run(command: Parameters<typeof staffCommand>[2], success: string) {
    setBusy(true);
    setError("");
    try {
      await staffCommand(choice, csrf, command);
      notify.success(success);
      onChanged();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (await run({ action: "department.create", input: { name: name.trim() } }, "Department added."))
      setName("");
  }
  async function rename(e: FormEvent, d: Department) {
    e.preventDefault();
    if (!editing?.name.trim()) return;
    if (
      await run(
        { action: "department.update", id: d.id, input: { name: editing.name.trim(), active: d.active } },
        "Department renamed.",
      )
    )
      setEditing(null);
  }
  async function remove(d: Department) {
    if (
      !(await confirm({
        title: `Delete ${d.name}?`,
        message: "The department is removed permanently. Departments that still have employees cannot be deleted; deactivate them instead.",
        confirmLabel: "Delete department",
        variant: "danger",
      }))
    )
      return;
    await run({ action: "department.delete", id: d.id, input: {} }, "Department deleted.");
  }
  return (
    <div className="departments-manager">
      <form className="departments-add" onSubmit={(e) => void add(e)}>
        <input
          aria-label="New department name"
          placeholder="New department, e.g. Training"
          maxLength={100}
          value={name}
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" disabled={busy || !name.trim()}>
          + Add
        </button>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {departments.length ? (
        <ul className="departments-list">
          {departments.map((d) => (
            <li key={d.id} className={d.active ? "" : "is-inactive"}>
              {editing?.id === d.id ? (
                <form className="departments-rename" onSubmit={(e) => void rename(e, d)}>
                  <input
                    aria-label={`Rename ${d.name}`}
                    autoFocus
                    maxLength={100}
                    value={editing.name}
                    disabled={busy}
                    onChange={(e) => setEditing({ id: d.id, name: e.target.value })}
                  />
                  <button type="submit" disabled={busy}>
                    Save
                  </button>
                  <button type="button" className="secondary" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <span>
                    <strong>{d.name}</strong>
                    <span className="text-secondary">
                      {d.staff} employee{d.staff === 1 ? "" : "s"}
                      {d.active ? "" : " · inactive"}
                    </span>
                  </span>
                  <span className="departments-actions">
                    <button className="text-button" disabled={busy} onClick={() => setEditing({ id: d.id, name: d.name })}>
                      Rename
                    </button>
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          { action: "department.update", id: d.id, input: { name: d.name, active: !d.active } },
                          d.active ? "Department deactivated." : "Department activated.",
                        )
                      }
                    >
                      {d.active ? "Deactivate" : "Activate"}
                    </button>
                    <button className="text-button is-danger" disabled={busy} onClick={() => void remove(d)}>
                      Delete
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-secondary">No departments yet. Add one above, e.g. Training or Finance.</p>
      )}
    </div>
  );
}
