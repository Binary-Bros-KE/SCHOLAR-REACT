import { useFeedback } from "../lib/notifications";
import { useEffect, useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
export type TeachingSelection = {
  day?: string;
  search?: string;
  after?: string;
};
type Offering = {
  id: string;
  section: string;
  unitName: string;
  periodName: string;
  campusName: string;
  tutors: string;
  canMark: boolean;
  attendanceNote: string;
  attendance: {
    eligible: number;
    marked: number;
    unmarked: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
  };
  assessment: {
    planItems: number;
    dueItems: number;
    currentStudents: number;
    missingMarks: number;
    published: boolean;
  };
  sessions: {
    id: string;
    day: string;
    startMinute: number;
    endMinute: number;
    location: string;
  }[];
};
type Data = {
  checkedAt: string;
  schoolDay: string;
  day: string;
  configure: boolean;
  records: Offering[];
  next: string | null;
};
const time = (n: number) =>
  `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
export function TeachingOperations({
  choice,
  initial,
  onSelect,
  onOpen,
  onAccessDenied,
}: {
  choice: Choice;
  initial: TeachingSelection | null;
  onSelect: (s: TeachingSelection) => void;
  onOpen: (id: string, day: string) => void;
  onAccessDenied: () => void;
}) {
  const [selection, setSelection] = useState<TeachingSelection>(initial ?? {}),
    [search, setSearch] = useState(initial?.search ?? ""),
    [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0);
  useFeedback(error);
  function select(s: TeachingSelection) {
    setSelection(s);
    onSelect(s);
  }
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setData(null);
    setError("");
    const offline = () => {
      controller.abort();
      setData(null);
      setError("Connection lost. Reconnect and refresh teaching operations.");
    };
    window.addEventListener("offline", offline);
    const q = new URLSearchParams({
      schoolId: choice.schoolId,
      workspace: choice.workspace,
      legacy: String(choice.legacy),
    });
    for (const [k, v] of Object.entries(selection)) if (v) q.set(k, v);
    void request<Data>("/web/teaching/operations?" + q, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    })
      .then((r) => {
        if (active && !controller.signal.aborted) setData(r);
      })
      .catch((e) => {
        if (!active || controller.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status))
          onAccessDenied();
      });
    return () => {
      active = false;
      controller.abort();
      window.removeEventListener("offline", offline);
    };
  }, [
    choice.schoolId,
    choice.workspace,
    choice.legacy,
    selection.day,
    selection.search,
    selection.after,
    refresh,
  ]);
  return (
    <section
      className="panel institution-feature setup-feature"
      aria-label="Teaching operations"
    >
      <div className="panel-heading">
        <div>
          <span className="eyebrow">TEACHING DAY</span>
          <h2>Teaching operations</h2>
          <p className="muted">
            {choice.workspace === "tutor"
              ? "Your assigned open offerings."
              : "Open offerings across your institution."}{" "}
            Review attendance, scheduled sessions and assessment follow-up.
          </p>
        </div>
        <button className="secondary" onClick={() => setRefresh((x) => x + 1)}>
          Refresh teaching day
        </button>
      </div>
      {error && (
        <>
          <p className="alert" role="alert">
            {error}
          </p>
          <button
            className="secondary"
            onClick={() => {
              setSearch("");
              select({});
              setRefresh((x) => x + 1);
            }}
          >
            Reset filters
          </button>
        </>
      )}
      {!data && !error && <p role="status">Checking teaching operations...</p>}
      {data && (
        <>
          <form
            className="feature-actions"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              select({ ...selection, search, after: undefined });
            }}
          >
            <label>
              Teaching date
              <input
                type="date"
                value={data.day}
                onChange={(e) => {
                  if (e.target.value)
                    select({
                      ...selection,
                      day: e.target.value,
                      after: undefined,
                    });
                }}
              />
            </label>
            <label>
              Search offerings
              <input
                maxLength={200}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Unit, section, campus or period"
              />
            </label>
            <button>Search</button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setSearch("");
                select({});
              }}
            >
              Today
            </button>
          </form>
          <p>
            Selected date: {data.day}. Today: {data.schoolDay} in
            Africa/Nairobi. Showing {data.records.length} offering(s) on this
            page.
          </p>
          <ol className="setup-steps">
            {data.records.map((o) => (
              <li key={o.id}>
                <h3>
                  {o.unitName} <small>({o.section})</small>
                </h3>
                <p>
                  {o.campusName} · {o.periodName}
                </p>
                <p>
                  {o.tutors} active tutor assignment(s).{" "}
                  {BigInt(o.tutors) === 0n
                    ? "An academic administrator needs to assign a teaching team."
                    : ""}
                </p>
                <h4>Daily attendance</h4>
                <p>
                  {o.attendance.eligible} enrolled on this date;{" "}
                  {o.attendance.marked} marked;{" "}
                  <strong>{o.attendance.unmarked} unmarked</strong>.
                </p>
                <p>
                  Present {o.attendance.present} · Absent {o.attendance.absent}{" "}
                  · Late {o.attendance.late} · Excused {o.attendance.excused}
                </p>
                <p className={o.canMark ? "muted" : "notice"}>
                  {o.attendanceNote} Unmarked students are not counted as
                  absent.
                </p>
                <h4>Sessions over the next 7 days</h4>
                <ul>
                  {o.sessions.map((m) => (
                    <li key={m.id + ":" + m.day}>
                      {m.day} · {time(m.startMinute)}–{time(m.endMinute)} ·{" "}
                      {m.location}
                    </li>
                  ))}
                </ul>
                {!o.sessions.length && (
                  <p>
                    No active timetable sessions in this date window. Attendance
                    can still be recorded on a valid teaching date.
                  </p>
                )}
                <h4>Assessment follow-up</h4>
                <p>
                  {o.assessment.planItems} assessment(s) planned;{" "}
                  {o.assessment.dueItems} due by the selected date.{" "}
                  {o.assessment.currentStudents} current student(s);{" "}
                  {o.assessment.missingMarks} missing due mark(s).
                </p>
                <p>
                  {!o.assessment.planItems
                    ? "An assessment plan needs configuration."
                    : o.assessment.published
                      ? "A result publication exists. Review its snapshot before corrections."
                      : "Results have not been published. Complete marking and academic review in Teaching."}
                </p>
                <button onClick={() => onOpen(o.id, data.day)}>
                  {o.canMark
                    ? "Open attendance and teaching"
                    : "Review offering and requirements"}
                </button>
              </li>
            ))}
          </ol>
          {!data.records.length && (
            <p>
              No matching open offerings in your current scope. Review filters
              or ask the academic administrator to check offering status and
              tutor assignment.
            </p>
          )}
          <div className="feature-actions">
            {selection.after && (
              <button
                className="secondary"
                onClick={() => select({ ...selection, after: undefined })}
              >
                First page
              </button>
            )}
            {data.next && (
              <button
                className="secondary"
                onClick={() => select({ ...selection, after: data.next! })}
              >
                Next offerings
              </button>
            )}
          </div>
          <p className="muted">
            Checked {new Date(data.checkedAt).toLocaleString()}. Refresh after
            saving changes. These summaries do not grant permission to mark
            future dates or publish results; each command checks current
            enrollment, assignment and academic rules.
          </p>
        </>
      )}
    </section>
  );
}
