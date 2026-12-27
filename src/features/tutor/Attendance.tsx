import { useEffect, useRef, useState } from "react";
import { errorMessage, type Choice } from "../../lib/api";
import { notify } from "../../lib/notifications";
import { StatCard, StatCards } from "../../components/Card";
import { isTone, toneStyle } from "../../lib/tones";
import {
  ATTENDANCE_LABELS,
  ATTENDANCE_TONES,
  addDays,
  classroomCommand,
  longDay,
  rate,
  useDialog,
  useLoad,
  type AttendanceStatus,
  type Lesson,
  type Overview,
} from "../../lib/classroom";

type Roster = {
  lesson: Lesson & { future: boolean };
  students: { id: string; name: string; admissionNumber: string; status: AttendanceStatus | null; former?: boolean }[];
};
const STATUSES = Object.keys(ATTENDANCE_LABELS) as AttendanceStatus[];

// Lessons from the last two weeks; each opens a register to mark who came.
export function Attendance({ choice, csrf, onAccessDenied }: { choice: Choice; csrf: string; onAccessDenied: () => void }) {
  const overview = useLoad<Overview>(choice, "/web/classroom", {}, 0, onAccessDenied);
  const today = overview.data?.today;
  const [revision, setRevision] = useState(0),
    [open, setOpen] = useState<string | null>(null),
    [cohortId, setCohortId] = useState("");
  const { data, error } = useLoad<{ lessons: Lesson[] }>(
    choice,
    "/web/classroom/lessons",
    today ? { from: addDays(today, -14), to: today, ...(cohortId ? { cohortId } : {}) } : { from: "", to: "" },
    revision,
    () => {},
  );
  const ref = useRef<HTMLDialogElement>(null);
  useDialog(ref, Boolean(open));
  if (overview.error) return <p role="alert">{overview.error}</p>;
  if (!today) return <p role="status">Loading…</p>;
  const lessons = (data?.lessons ?? []).filter((l) => l.status !== "cancelled").reverse();
  const toTake = lessons.filter((l) => l.status === "planned"),
    taken = lessons.filter((l) => l.status === "taught");
  const attended = taken.reduce((n, l) => n + (l.attended ?? 0), 0),
    recorded = taken.reduce((n, l) => n + (l.recorded ?? 0), 0);
  const overall = rate(attended, recorded);
  const row = (l: Lesson) => (
    <li key={l.id} style={toneStyle(isTone(l.courseColor) ? l.courseColor : "blue")}>
      <span className="classroom-register-date">
        <strong>{l.lessonDate === today ? "Today" : longDay(l.lessonDate)}</strong>
        <span>
          {l.startTime}–{l.endTime}
        </span>
      </span>
      <span className="classroom-register-topic">
        <strong>{l.cohortName}</strong>
        <span>{l.topic || "Topic not set"}</span>
      </span>
      {l.status === "taught" ? (
        <span className="status-badge" style={toneStyle(rate(l.attended ?? 0, l.recorded ?? 0)! >= 75 ? "green" : "orange")}>
          {l.attended}/{l.recorded} present
        </span>
      ) : (
        <span className="status-badge" style={toneStyle("red")}>
          Not taken
        </span>
      )}
      <button className={l.status === "taught" ? "secondary" : ""} onClick={() => setOpen(l.id)}>
        {l.status === "taught" ? "Edit" : "Take attendance"}
      </button>
    </li>
  );
  return (
    <div className="institution-feature classroom">
      <StatCards label="Attendance summary">
        <StatCard size="compact" tone={toTake.length ? "red" : "green"} icon="refresh" label="To take" value={toTake.length} note="Past two weeks" />
        <StatCard size="compact" tone="blue" icon="check" label="Lessons taken" value={taken.length} note="Past two weeks" />
        <StatCard size="compact" tone={overall === null ? "slate" : overall >= 80 ? "green" : "yellow"} icon="users" label="Attendance" value={overall === null ? "—" : `${overall}%`} note={`${attended} of ${recorded} marks`} />
      </StatCards>
      <section className="panel">
        <div className="application-list-heading">
          <h2>Registers</h2>
          <select aria-label="Cohort" value={cohortId} onChange={(e) => setCohortId(e.target.value)}>
            <option value="">All my cohorts</option>
            {(overview.data?.cohorts ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading lessons…</p>
        ) : !lessons.length ? (
          <div className="application-empty">
            <h3>No lessons in the past two weeks</h3>
            <p>Plan lessons in Class plans; each one gets a register here on the day.</p>
          </div>
        ) : (
          <>
            {toTake.length > 0 && (
              <>
                <h3 className="classroom-subheading">To take</h3>
                <ul className="classroom-register">{toTake.map(row)}</ul>
              </>
            )}
            {taken.length > 0 && (
              <>
                <h3 className="classroom-subheading">Taken</h3>
                <ul className="classroom-register">{taken.map(row)}</ul>
              </>
            )}
          </>
        )}
      </section>
      <dialog ref={ref} className="web-dialog application-dialog classroom-dialog" aria-label="Register" onClose={(e) => e.target === e.currentTarget && setOpen(null)}>
        {open && (
          <Register
            key={open}
            choice={choice}
            csrf={csrf}
            id={open}
            onClose={() => setOpen(null)}
            onSaved={() => {
              setOpen(null);
              setRevision((n) => n + 1);
            }}
          />
        )}
      </dialog>
    </div>
  );
}

function Register({ choice, csrf, id, onClose, onSaved }: { choice: Choice; csrf: string; id: string; onClose: () => void; onSaved: () => void }) {
  const { data, error } = useLoad<Roster>(choice, "/web/classroom/lesson", { id }, 0, () => {});
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({}),
    [busy, setBusy] = useState(false),
    [formError, setFormError] = useState("");
  useEffect(() => {
    if (data) setMarks(Object.fromEntries(data.students.filter((s) => s.status).map((s) => [s.id, s.status!])));
  }, [data]);
  async function save() {
    if (!data || busy) return;
    setBusy(true);
    setFormError("");
    try {
      await classroomCommand(choice, csrf, { action: "attendance.save", id, version: data.lesson.version, input: { marks } });
      notify.success("Attendance saved.");
      onSaved();
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const counts = STATUSES.map((s) => [s, Object.values(marks).filter((m) => m === s).length] as const);
  const missing = data ? data.students.filter((s) => !marks[s.id]).length : 0;
  return (
    <div className="classroom-dialog-body">
      <header className="course-dialog-header">
        <div>
          <h2>{data ? data.lesson.cohortName : "Register"}</h2>
          {data && (
            <p className="text-secondary">
              {longDay(data.lesson.lessonDate)} · {data.lesson.startTime}–{data.lesson.endTime} · {data.lesson.topic || "Topic not set"}
            </p>
          )}
        </div>
        <button type="button" className="text-button" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p role="status">Loading register…</p>
      ) : data.lesson.future ? (
        <p className="classroom-empty-line">This lesson hasn't happened yet. Take attendance on the day.</p>
      ) : !data.students.length ? (
        <p className="classroom-empty-line">No students in this cohort.</p>
      ) : (
        <>
          <div className="classroom-register-bar">
            <button className="secondary" onClick={() => setMarks(Object.fromEntries(data.students.map((s) => [s.id, marks[s.id] ?? "present"])))}>
              Mark the rest present
            </button>
            <span className="text-secondary">
              {counts.map(([s, n]) => `${n} ${ATTENDANCE_LABELS[s].toLowerCase()}`).join(" · ")}
              {missing ? ` · ${missing} unmarked` : ""}
            </span>
          </div>
          <ul className="classroom-roll">
            {data.students.map((s) => (
              <li key={s.id}>
                <span>
                  <strong>{s.name}</strong>
                  <span className="text-secondary">
                    {s.admissionNumber}
                    {s.former ? " · left the cohort" : ""}
                  </span>
                </span>
                <span className="classroom-roll-choices" role="radiogroup" aria-label={`Attendance for ${s.name}`}>
                  {STATUSES.map((status) => (
                    <button
                      key={status}
                      type="button"
                      role="radio"
                      aria-checked={marks[s.id] === status}
                      className="secondary"
                      style={toneStyle(ATTENDANCE_TONES[status])}
                      onClick={() => setMarks({ ...marks, [s.id]: status })}
                    >
                      {ATTENDANCE_LABELS[status]}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <div className="application-actions">
            <button type="button" className="secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="button" disabled={busy || !Object.keys(marks).length} onClick={() => void save()}>
              {busy ? "Saving…" : "Save attendance"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
