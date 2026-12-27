import { useEffect, useRef, useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
import { notify } from "../lib/notifications";
import { useConfirm } from "../components/ConfirmationProvider";
import { StatCard, StatCards } from "../components/Card";
import { isTone, toneStyle } from "../lib/tones";
import { contextQuery } from "../lib/staff";
import { DAYS, SCHEDULE_PRESETS, scheduleText, type Cohort, type Schedule } from "../lib/cohorts";

type Person = { id: string; name: string; admissionNumber?: string };
type ListResult = {
  rows: Cohort[];
  stats: { active: number; archived: number; placed: number; unplaced: number };
  courses: { id: string; name: string; color: string | null }[];
  tutors: { id: string; name: string; position: string | null }[];
};
type Detail = {
  cohort: Cohort;
  members: (Person & { joinedAt: string })[];
  history: (Person & { joinedAt: string; leftAt: string; leftReason: string; transferredTo: string | null })[];
  siblings: Cohort[];
  tutors: ListResult["tutors"];
};
type Draft = {
  id?: string;
  version?: number;
  name: string;
  courseId: string;
  tutorId: string;
  schedule: Schedule;
  startDate: string;
  endDate: string;
  capacity: string;
};
const FILTERS = [
  ["active", "Active"],
  ["archived", "Archived"],
  ["all", "All"],
] as const;
type Filter = (typeof FILTERS)[number][0];
const tone = (color: string | null) => toneStyle(isTone(color) ? color : "blue");
const day = (iso: string) => new Date(iso).toLocaleDateString();
const draftOf = (c?: Cohort): Draft => ({
  id: c?.id,
  version: c?.version,
  name: c?.name ?? "",
  courseId: c?.courseId ?? "",
  tutorId: c?.tutorId ?? "",
  schedule: c?.schedule ?? { ...SCHEDULE_PRESETS[0] },
  startDate: c?.startDate ?? "",
  endDate: c?.endDate ?? "",
  capacity: c?.capacity ? String(c.capacity) : "",
});
// Nested dialogs: each closes on its own events only (see onClose guards below).
function useModal(ref: React.RefObject<HTMLDialogElement | null>, open: boolean) {
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open && ref.current?.open) ref.current.close();
  }, [ref, open]);
}

// Cohorts group students of one course with a tutor and a timetable.
export function Cohorts({
  choice,
  csrf,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
}) {
  const [data, setData] = useState<ListResult | null>(null),
    [error, setError] = useState(""),
    [filter, setFilter] = useState<Filter>("active"),
    [courseFilter, setCourseFilter] = useState(""),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [revision, setRevision] = useState(0),
    [viewing, setViewing] = useState<string | null>(null),
    [draft, setDraft] = useState<Draft | null>(null),
    [formError, setFormError] = useState(""),
    [busy, setBusy] = useState(false);
  const viewRef = useRef<HTMLDialogElement>(null),
    formRef = useRef<HTMLDialogElement>(null);
  useModal(viewRef, Boolean(viewing));
  useModal(formRef, Boolean(draft));
  const q = contextQuery(choice);
  useEffect(() => {
    const c = new AbortController();
    request<ListResult>(
      "/web/cohorts?" + q + "&" + new URLSearchParams({ status: filter, search: query, ...(courseFilter ? { courseId: courseFilter } : {}) }),
      { signal: c.signal },
    )
      .then(setData)
      .catch((e) => {
        if (c.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status)) onAccessDenied();
      });
    return () => c.abort();
  }, [q, filter, courseFilter, query, revision]);
  const reload = () => setRevision((n) => n + 1);
  const send = <T,>(command: { action: string; id?: string; version?: number; input: Record<string, unknown> }) =>
    request<T>("/web/cohorts/commands?" + q, { method: "POST", csrf, body: { operationId: crypto.randomUUID(), ...command } });
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft || busy) return;
    const d = draft;
    if (d.schedule.endTime <= d.schedule.startTime) return setFormError("The class must end after it starts.");
    if (!d.schedule.days.length) return setFormError("Choose at least one class day.");
    setBusy(true);
    setFormError("");
    try {
      const input = {
        name: d.name.trim(),
        ...(d.id ? {} : { courseId: d.courseId }),
        tutorId: d.tutorId || null,
        schedule: d.schedule,
        startDate: d.startDate || null,
        endDate: d.endDate || null,
        capacity: d.capacity ? Number(d.capacity) : null,
      };
      const r = await send<{ id: string }>(d.id ? { action: "cohort.update", id: d.id, version: d.version, input } : { action: "cohort.create", input });
      notify.success(d.id ? "Cohort updated." : `${input.name} created. Add its students next.`);
      setDraft(null);
      reload();
      if (!d.id) setViewing(r.id);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const stats = data?.stats;
  const tutors = data?.tutors ?? [];
  const courses = data?.courses ?? [];
  return (
    <div className="institution-feature applications-feature cohorts-feature">
      <StatCards label="Cohort statistics">
        <StatCard size="compact" tone="green" icon="grid" label="Active cohorts" value={stats?.active ?? "—"} note={stats ? `${stats.archived} archived` : undefined} />
        <StatCard size="compact" tone="blue" icon="users" label="Students placed" value={stats?.placed ?? "—"} note="In an active cohort" />
        <StatCard size="compact" tone="orange" icon="refresh" label="Awaiting a cohort" value={stats?.unplaced ?? "—"} note="Enrolled, not yet placed" />
        <StatCard size="compact" tone="purple" icon="book" label="Tutors" value={data ? tutors.length : "—"} note="Available to assign" />
      </StatCards>
      <section className="panel">
        <div className="application-list-heading">
          <h2>Cohorts</h2>
          <button
            onClick={() => {
              setFormError("");
              setDraft({ ...draftOf(), courseId: courseFilter });
            }}
          >
            + New cohort
          </button>
        </div>
        <div className="application-toolbar">
          <div className="employee-toolbar-start">
            <div className="course-filter" role="group" aria-label="Filter cohorts">
              {FILTERS.map(([key, label]) => (
                <button key={key} type="button" className="secondary" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                  {label}
                  {key !== "all" && <span className="course-filter-count">{stats?.[key] ?? "…"}</span>}
                </button>
              ))}
            </div>
            <select className="employee-type-filter cohort-course-filter" aria-label="Course" value={courseFilter} onChange={(e) => setCourseFilter(e.target.value)}>
              <option value="">All courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <form
            className="application-search"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(search.trim());
            }}
          >
            <input aria-label="Search cohorts" placeholder="Cohort, course or tutor" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
            <button type="submit">Search</button>
          </form>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading cohorts…</p>
        ) : !data.rows.length ? (
          <div className="application-empty">
            <h3>{query || courseFilter ? "No matching cohorts" : "No cohorts yet"}</h3>
            <p>{query || courseFilter ? "Try another search or course." : "Create a cohort to group students of a course with a tutor and timetable."}</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="application-table">
              <thead>
                <tr>
                  <th>Cohort</th>
                  <th>Course</th>
                  <th>Tutor</th>
                  <th>Students</th>
                  <th>Starts</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className="cohort-cell">
                        <strong>
                          {c.name}
                          {c.status === "archived" && <span className="roles-badge">Archived</span>}
                        </strong>
                        <span>{scheduleText(c.schedule)}</span>
                      </span>
                    </td>
                    <td>
                      <span className="cohort-course" style={tone(c.courseColor)}>
                        {c.courseName}
                      </span>
                    </td>
                    <td>{c.tutorName ?? <span className="text-secondary">Not assigned</span>}</td>
                    <td>
                      <span className="roles-meter">
                        {c.capacity ? (
                          <span className="roles-meter-track">
                            <span style={{ width: `${Math.min(100, (c.students / c.capacity) * 100)}%` }} />
                          </span>
                        ) : null}
                        <span>
                          {c.students}
                          {c.capacity ? ` / ${c.capacity}` : ""}
                        </span>
                      </span>
                    </td>
                    <td>{c.startDate ? day(c.startDate) : "—"}</td>
                    <td>
                      <button className="secondary" onClick={() => setViewing(c.id)}>
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <dialog ref={viewRef} className="web-dialog application-dialog" aria-label="Cohort" onClose={(e) => e.target === e.currentTarget && setViewing(null)}>
        {viewing && (
          <CohortDetail
            key={viewing}
            id={viewing}
            outerRevision={revision}
            q={q}
            send={send}
            onClose={() => setViewing(null)}
            onChanged={reload}
            onEdit={(c) => {
              setFormError("");
              setDraft(draftOf(c));
            }}
          />
        )}
      </dialog>

      <dialog ref={formRef} className="web-dialog employee-form-dialog" aria-label={draft?.id ? "Edit cohort" : "New cohort"} onClose={() => setDraft(null)}>
        {draft && (
          <form onSubmit={(e) => void save(e)}>
            <header className="course-dialog-header">
              <h2>{draft.id ? "Edit cohort" : "New cohort"}</h2>
              <button type="button" className="text-button" aria-label="Close" onClick={() => setDraft(null)}>
                ✕
              </button>
            </header>
            <div className="form-grid">
              <label className="cohort-wide">
                <span>
                  Cohort name<span className="required-mark"> *</span>
                </span>
                <input required maxLength={80} value={draft.name} placeholder="e.g. Morning Barista JAN 2027" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </label>
              <label>
                <span>
                  Course<span className="required-mark"> *</span>
                </span>
                <select required disabled={Boolean(draft.id)} value={draft.courseId} onChange={(e) => setDraft({ ...draft, courseId: e.target.value })}>
                  <option value="">Select course</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {draft.id && <small className="text-secondary">The course can't change once a cohort exists.</small>}
              </label>
              <label>
                <span>Tutor</span>
                <select value={draft.tutorId} onChange={(e) => setDraft({ ...draft, tutorId: e.target.value })}>
                  <option value="">Not assigned yet</option>
                  {tutors.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.position ? ` · ${t.position}` : ""}
                    </option>
                  ))}
                </select>
                {!tutors.length && <small className="text-secondary">Add an employee with the Tutor role to assign one.</small>}
              </label>
            </div>
            <fieldset className="cohort-schedule">
              <legend>Timetable</legend>
              <div className="cohort-presets">
                {SCHEDULE_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="secondary"
                    aria-pressed={draft.schedule.label === p.label}
                    onClick={() => setDraft({ ...draft, schedule: { ...p } })}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="cohort-days" role="group" aria-label="Class days">
                {DAYS.map(([key, label]) => (
                  <label key={key} className={draft.schedule.days.includes(key) ? "is-selected" : ""}>
                    <input
                      type="checkbox"
                      checked={draft.schedule.days.includes(key)}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          schedule: {
                            ...draft.schedule,
                            days: e.target.checked ? [...draft.schedule.days, key] : draft.schedule.days.filter((d) => d !== key),
                          },
                        })
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>
              <div className="form-grid">
                <label>
                  <span>Label</span>
                  <input maxLength={30} value={draft.schedule.label} placeholder="e.g. Morning" onChange={(e) => setDraft({ ...draft, schedule: { ...draft.schedule, label: e.target.value } })} />
                </label>
                <span className="cohort-times">
                  <label>
                    <span>Starts</span>
                    <input type="time" required value={draft.schedule.startTime} onChange={(e) => setDraft({ ...draft, schedule: { ...draft.schedule, startTime: e.target.value } })} />
                  </label>
                  <label>
                    <span>Ends</span>
                    <input type="time" required value={draft.schedule.endTime} onChange={(e) => setDraft({ ...draft, schedule: { ...draft.schedule, endTime: e.target.value } })} />
                  </label>
                </span>
              </div>
              <p className="text-secondary cohort-preview">{scheduleText(draft.schedule)}</p>
            </fieldset>
            <div className="form-grid">
              <label>
                <span>Start date</span>
                <input type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} />
              </label>
              <label>
                <span>End date</span>
                <input type="date" value={draft.endDate} min={draft.startDate || undefined} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} />
              </label>
              <label>
                <span>Capacity</span>
                <input type="number" min={1} max={10000} step={1} value={draft.capacity} placeholder="No limit" onChange={(e) => setDraft({ ...draft, capacity: e.target.value })} />
              </label>
            </div>
            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}
            <div className="application-actions">
              <button type="button" className="secondary" onClick={() => setDraft(null)}>
                Cancel
              </button>
              <button type="submit" disabled={busy}>
                {busy ? "Saving…" : draft.id ? "Save changes" : "Create cohort"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}

type Send = <T>(command: { action: string; id?: string; version?: number; input: Record<string, unknown> }) => Promise<T>;
function CohortDetail({
  id,
  outerRevision,
  q,
  send,
  onClose,
  onChanged,
  onEdit,
}: {
  id: string;
  outerRevision: number;
  q: string;
  send: Send;
  onClose: () => void;
  onChanged: () => void;
  onEdit: (c: Cohort) => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [filter, setFilter] = useState(""),
    [adding, setAdding] = useState(false),
    [transferring, setTransferring] = useState<Person | null>(null);
  const addRef = useRef<HTMLDialogElement>(null),
    transferRef = useRef<HTMLDialogElement>(null);
  useModal(addRef, adding);
  useModal(transferRef, Boolean(transferring));
  const confirm = useConfirm();
  useEffect(() => {
    const c = new AbortController();
    request<Detail>("/web/cohorts/detail?" + q + "&" + new URLSearchParams({ id }), { signal: c.signal })
      .then(setDetail)
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [id, q, revision, outerRevision]);
  const refresh = () => {
    setRevision((n) => n + 1);
    onChanged();
  };
  async function act(command: Parameters<Send>[0], success: string, after?: () => void) {
    setBusy(true);
    setError("");
    try {
      await send(command);
      notify.success(success);
      after?.();
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (!detail)
    return (
      <div className="application-detail">
        <p role={error ? "alert" : "status"}>{error || "Loading cohort…"}</p>
        <button className="secondary" onClick={onClose}>
          Close
        </button>
      </div>
    );
  const c = detail.cohort;
  const members = detail.members.filter((m) => `${m.name} ${m.admissionNumber ?? ""}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const full = Boolean(c.capacity && c.students >= c.capacity);
  return (
    <div className="application-detail">
      <header className="application-detail-banner" style={tone(c.courseColor)}>
        <div>
          <span className="application-detail-status">{c.status === "archived" ? "Archived" : c.courseName}</span>
          <h2>{c.name}</h2>
          <p>{scheduleText(c.schedule)}</p>
        </div>
        <button type="button" className="text-button application-detail-close" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="application-actions people-actions">
        <button disabled={busy} onClick={() => onEdit(c)}>
          Edit cohort
        </button>
        <button
          className="secondary"
          disabled={busy}
          onClick={() =>
            void act(
              { action: c.status === "active" ? "cohort.archive" : "cohort.restore", id: c.id, version: c.version, input: {} },
              c.status === "active" ? `${c.name} archived.` : `${c.name} restored.`,
            )
          }
        >
          {c.status === "active" ? "Archive" : "Restore"}
        </button>
        <button
          className="text-button is-danger"
          disabled={busy || c.students > 0}
          title={c.students ? "Remove or transfer its students first" : undefined}
          onClick={async () => {
            if (
              await confirm({
                title: `Delete ${c.name}?`,
                message: "The cohort and its membership history are removed permanently.",
                confirmLabel: "Delete cohort",
                variant: "danger",
              })
            )
              await act({ action: "cohort.delete", id: c.id, version: c.version, input: {} }, `${c.name} deleted.`, onClose);
          }}
        >
          Delete
        </button>
      </div>
      <section className="application-review-section">
        <h3>Details</h3>
        <dl className="application-review-grid">
          {(
            [
              ["Course", c.courseName],
              ["Tutor", c.tutorName ?? "Not assigned"],
              ["Timetable", scheduleText(c.schedule)],
              ["Capacity", c.capacity ? `${c.students} of ${c.capacity} places taken` : `${c.students} students · no limit`],
              ["Start date", c.startDate ? day(c.startDate) : "Not set"],
              ["End date", c.endDate ? day(c.endDate) : "Not set"],
            ] as [string, string][]
          ).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="application-review-section">
        <div className="cohort-members-heading">
          <h3>Students · {c.students}</h3>
          <span>
            <input aria-label="Filter students" placeholder="Filter by name or admission no." value={filter} onChange={(e) => setFilter(e.target.value)} />
            <button disabled={busy || c.status !== "active" || full} title={full ? "The cohort is full" : undefined} onClick={() => setAdding(true)}>
              + Add students
            </button>
          </span>
        </div>
        {!detail.members.length ? (
          <p className="application-note">No students yet. Add students enrolled in {c.courseName}.</p>
        ) : (
          <ul className="student-courses">
            {members.map((m) => (
              <li key={m.id}>
                <span>
                  <strong>{m.name}</strong>
                  <span className="text-secondary">
                    {m.admissionNumber} · joined {day(m.joinedAt)}
                  </span>
                </span>
                <span className="people-row-end">
                  <button className="text-button" disabled={busy || !detail.siblings.length} title={detail.siblings.length ? undefined : `No other active ${c.courseName} cohort`} onClick={() => setTransferring(m)}>
                    Transfer
                  </button>
                  <button
                    className="text-button is-danger"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await confirm({
                          title: `Remove ${m.name}?`,
                          message: `${m.name} leaves ${c.name} and can be placed in another cohort later. They stay enrolled in the course.`,
                          confirmLabel: "Remove from cohort",
                          variant: "danger",
                        })
                      )
                        await act({ action: "member.remove", id: c.id, input: { studentId: m.id } }, `${m.name} removed from ${c.name}.`);
                    }}
                  >
                    Remove
                  </button>
                </span>
              </li>
            ))}
            {!members.length && <li className="text-secondary">No students match “{filter}”.</li>}
          </ul>
        )}
      </section>
      {detail.history.length > 0 && (
        <section className="application-review-section">
          <h3>Former students</h3>
          <ul className="student-courses">
            {detail.history.map((h) => (
              <li key={h.id + h.leftAt}>
                <span>
                  <strong>{h.name}</strong>
                  <span className="text-secondary">
                    {day(h.joinedAt)} – {day(h.leftAt)}
                  </span>
                </span>
                <span className="text-secondary">{h.leftReason === "transferred" ? `Moved to ${h.transferredTo ?? "another cohort"}` : "Removed"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <dialog ref={addRef} className="web-dialog roles-dialog" aria-label="Add students" onClose={(e) => e.target === e.currentTarget && setAdding(false)}>
        {adding && (
          <AddStudents
            cohort={c}
            q={q}
            busy={busy}
            onClose={() => setAdding(false)}
            onAdd={(ids) => act({ action: "member.add", id: c.id, input: { studentIds: ids } }, `${ids.length} student${ids.length === 1 ? "" : "s"} added to ${c.name}.`, () => setAdding(false))}
          />
        )}
      </dialog>
      <dialog ref={transferRef} className="web-dialog roles-dialog" aria-label="Transfer student" onClose={(e) => e.target === e.currentTarget && setTransferring(null)}>
        {transferring && (
          <Transfer
            student={transferring}
            from={c}
            options={detail.siblings}
            busy={busy}
            onClose={() => setTransferring(null)}
            onTransfer={(to) =>
              act({ action: "member.transfer", id: c.id, input: { studentId: transferring.id, toCohortId: to.id } }, `${transferring.name} moved to ${to.name}.`, () => setTransferring(null))
            }
          />
        )}
      </dialog>
    </div>
  );
}

function AddStudents({
  cohort,
  q,
  busy,
  onClose,
  onAdd,
}: {
  cohort: Cohort;
  q: string;
  busy: boolean;
  onClose: () => void;
  onAdd: (ids: string[]) => Promise<void>;
}) {
  const [rows, setRows] = useState<(Person & { enrolledAt: string })[] | null>(null),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [picked, setPicked] = useState<string[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    request<{ rows: (Person & { enrolledAt: string })[] }>("/web/cohorts/candidates?" + q + "&" + new URLSearchParams({ id: cohort.id, search: query }), { signal: c.signal })
      .then((r) => setRows(r.rows))
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [cohort.id, q, query]);
  const room = cohort.capacity ? cohort.capacity - cohort.students : Infinity;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (picked.length) void onAdd(picked);
      }}
    >
      <header className="course-dialog-header">
        <div>
          <h2>Add students</h2>
          <p className="text-secondary roles-dialog-sub">
            Students enrolled in {cohort.courseName} who aren't in a cohort yet.
            {Number.isFinite(room) ? ` ${room} place${room === 1 ? "" : "s"} left.` : ""}
          </p>
        </div>
        <button type="button" className="text-button" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      <div className="departments-add">
        <input
          aria-label="Search students"
          placeholder="Name or admission number"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              setQuery(search.trim());
            }
          }}
        />
        <button type="button" className="secondary" onClick={() => setQuery(search.trim())}>
          Search
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!rows ? (
        <p role="status">Loading students…</p>
      ) : !rows.length ? (
        <p className="application-note">{query ? "No students match." : `Every student enrolled in ${cohort.courseName} already has a cohort.`}</p>
      ) : (
        <ul className="cohort-pick">
          {rows.map((r) => (
            <li key={r.id}>
              <label>
                <input
                  type="checkbox"
                  checked={picked.includes(r.id)}
                  disabled={!picked.includes(r.id) && picked.length >= room}
                  onChange={(e) => setPicked(e.target.checked ? [...picked, r.id] : picked.filter((x) => x !== r.id))}
                />
                <span>
                  <strong>{r.name}</strong>
                  <span className="text-secondary">
                    {r.admissionNumber} · enrolled {new Date(r.enrolledAt).toLocaleDateString()}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="application-actions">
        <button type="button" className="secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" disabled={busy || !picked.length}>
          {busy ? "Adding…" : `Add ${picked.length || ""} student${picked.length === 1 ? "" : "s"}`.replace("  ", " ")}
        </button>
      </div>
    </form>
  );
}

function Transfer({
  student,
  from,
  options,
  busy,
  onClose,
  onTransfer,
}: {
  student: Person;
  from: Cohort;
  options: Cohort[];
  busy: boolean;
  onClose: () => void;
  onTransfer: (to: Cohort) => Promise<void>;
}) {
  const [to, setTo] = useState<string>("");
  const target = options.find((o) => o.id === to);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (target) void onTransfer(target);
      }}
    >
      <header className="course-dialog-header">
        <div>
          <h2>Transfer {student.name}</h2>
          <p className="text-secondary roles-dialog-sub">From {from.name} to another {from.courseName} cohort.</p>
        </div>
        <button type="button" className="text-button" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      <fieldset className="roles-access">
        <legend>Move to</legend>
        {options.map((o) => {
          const full = Boolean(o.capacity && o.students >= o.capacity);
          return (
            <label key={o.id} className={to === o.id ? "is-selected" : ""}>
              <input type="radio" name="target" disabled={full} checked={to === o.id} onChange={() => setTo(o.id)} />
              <span>
                <strong>{o.name}</strong>
                <span className="text-secondary">
                  {scheduleText(o.schedule)} · {o.tutorName ?? "no tutor"} · {o.students}
                  {o.capacity ? ` of ${o.capacity}` : ""} students{full ? " · full" : ""}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <div className="application-actions">
        <button type="button" className="secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" disabled={busy || !target}>
          {busy ? "Moving…" : "Transfer student"}
        </button>
      </div>
    </form>
  );
}
