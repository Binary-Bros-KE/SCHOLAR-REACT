import { useRef, useState, type FormEvent } from "react";
import { errorMessage, type Choice } from "../../lib/api";
import { notify } from "../../lib/notifications";
import { useConfirm } from "../../components/ConfirmationProvider";
import { isTone, toneStyle } from "../../lib/tones";
import {
  LESSON_TONES,
  addDays,
  classroomCommand,
  longDay,
  useDialog,
  useLoad,
  weekStart,
  type Lesson,
  type Overview,
} from "../../lib/classroom";

type Draft = {
  id?: string;
  version?: number;
  cohortId: string;
  lessonDate: string;
  startTime: string;
  endTime: string;
  topic: string;
  notes: string;
  status: Lesson["status"];
};
const STATUS_LABELS = { planned: "Planned", taught: "Taught", cancelled: "Cancelled" };
const range = (from: string) => {
  const to = addDays(from, 6),
    f = new Date(from + "T00:00:00"),
    t = new Date(to + "T00:00:00");
  return `${f.toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${t.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
};

// A week at a time: the tutor's planned lessons, with topics and notes, across their cohorts.
export function ClassPlans({ choice, csrf, onAccessDenied }: { choice: Choice; csrf: string; onAccessDenied: () => void }) {
  const confirm = useConfirm();
  const overview = useLoad<Overview>(choice, "/web/classroom", {}, 0, onAccessDenied);
  const today = overview.data?.today ?? new Date().toISOString().slice(0, 10);
  const [week, setWeek] = useState<string | null>(null),
    [cohortId, setCohortId] = useState(""),
    [revision, setRevision] = useState(0),
    [draft, setDraft] = useState<Draft | null>(null),
    [fill, setFill] = useState<{ cohortId: string; from: string; weeks: number } | null>(null),
    [formError, setFormError] = useState(""),
    [busy, setBusy] = useState(false);
  const from = week ?? weekStart(today);
  const { data, error } = useLoad<{ lessons: Lesson[] }>(
    choice,
    "/web/classroom/lessons",
    { from, to: addDays(from, 6), ...(cohortId ? { cohortId } : {}) },
    revision,
    onAccessDenied,
  );
  const lessonRef = useRef<HTMLDialogElement>(null),
    fillRef = useRef<HTMLDialogElement>(null);
  useDialog(lessonRef, Boolean(draft));
  useDialog(fillRef, Boolean(fill));
  const cohorts = (overview.data?.cohorts ?? []).filter((c) => c.status === "active");
  const cohortOf = (id: string) => cohorts.find((c) => c.id === id);
  const newLesson = (date = today < from || today > addDays(from, 6) ? from : today) => {
    const c = cohortOf(cohortId) ?? cohorts[0];
    setFormError("");
    setDraft({
      cohortId: c?.id ?? "",
      lessonDate: date,
      startTime: c?.schedule.startTime ?? "08:00",
      endTime: c?.schedule.endTime ?? "10:00",
      topic: "",
      notes: "",
      status: "planned",
    });
  };
  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setFormError("");
    try {
      await work();
      notify.success(done);
      setRevision((n) => n + 1);
      return true;
    } catch (e) {
      setFormError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft || busy) return;
    const { id, version, cohortId: cid, ...fields } = draft;
    const input = { ...fields, topic: fields.topic.trim(), notes: fields.notes.trim() };
    if (
      await run(
        () =>
          classroomCommand(choice, csrf, id ? { action: "lesson.update", id, version, input } : { action: "lesson.create", input: { cohortId: cid, ...input } }),
        id ? "Lesson updated." : "Lesson added.",
      )
    )
      setDraft(null);
  }
  async function remove() {
    if (!draft?.id) return;
    if (!(await confirm({ title: "Delete this lesson?", message: "It will be removed from the plan.", confirmLabel: "Delete lesson", variant: "danger" }))) return;
    if (await run(() => classroomCommand(choice, csrf, { action: "lesson.delete", id: draft.id, version: draft.version, input: {} }), "Lesson deleted.")) setDraft(null);
  }
  async function fillWeeks(e: FormEvent) {
    e.preventDefault();
    if (!fill || busy) return;
    setBusy(true);
    setFormError("");
    try {
      const r = await classroomCommand<{ created: number; skipped: number }>(choice, csrf, { action: "lesson.fill", input: fill });
      notify.success(r.created ? `${r.created} lessons added${r.skipped ? `, ${r.skipped} already planned` : ""}.` : "Those days are already planned.");
      setFill(null);
      setWeek(weekStart(fill.from));
      setRevision((n) => n + 1);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const lessons = data?.lessons ?? [];
  return (
    <div className="institution-feature classroom">
      <section className="panel">
        <div className="classroom-toolbar">
          <div className="classroom-week" role="group" aria-label="Week">
            <button className="secondary" aria-label="Previous week" onClick={() => setWeek(addDays(from, -7))}>
              ‹
            </button>
            <button className="secondary" onClick={() => setWeek(null)} disabled={from === weekStart(today)}>
              This week
            </button>
            <button className="secondary" aria-label="Next week" onClick={() => setWeek(addDays(from, 7))}>
              ›
            </button>
            <strong>{range(from)}</strong>
          </div>
          <div className="classroom-toolbar-end">
            <select aria-label="Cohort" value={cohortId} onChange={(e) => setCohortId(e.target.value)}>
              <option value="">All my cohorts</option>
              {cohorts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              className="secondary"
              disabled={!cohorts.length}
              onClick={() => {
                setFormError("");
                setFill({ cohortId: cohortId || cohorts[0]?.id || "", from, weeks: 1 });
              }}
            >
              Fill from timetable
            </button>
            <button disabled={!cohorts.length} onClick={() => newLesson()}>
              + Lesson
            </button>
          </div>
        </div>
        {!cohorts.length && overview.data && <p className="classroom-empty-line">You need an assigned cohort before planning classes.</p>}
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading lessons…</p>
        ) : (
          <div className="classroom-week-grid">
            {days.map((d) => {
              const dayLessons = lessons.filter((l) => l.lessonDate === d);
              return (
                <section key={d} className={d === today ? "classroom-day is-today" : "classroom-day"} aria-label={longDay(d)}>
                  <header>
                    <span>{longDay(d)}</span>
                    {cohorts.length > 0 && (
                      <button className="text-button" aria-label={`Add lesson on ${longDay(d)}`} onClick={() => newLesson(d)}>
                        +
                      </button>
                    )}
                  </header>
                  {dayLessons.map((l) => (
                    <button
                      key={l.id}
                      className={`classroom-lesson is-${l.status}`}
                      style={toneStyle(isTone(l.courseColor) ? l.courseColor : "blue")}
                      onClick={() => {
                        setFormError("");
                        setDraft({ ...l });
                      }}
                    >
                      <span className="classroom-lesson-time">
                        {l.startTime}–{l.endTime}
                      </span>
                      <strong>{l.topic || "Topic not set"}</strong>
                      <span>{l.cohortName}</span>
                      <span className="status-badge" style={toneStyle(LESSON_TONES[l.status])}>
                        {STATUS_LABELS[l.status]}
                        {l.recorded ? ` · ${l.attended}/${l.recorded}` : ""}
                      </span>
                    </button>
                  ))}
                  {!dayLessons.length && <span className="classroom-day-empty">No classes</span>}
                </section>
              );
            })}
          </div>
        )}
      </section>

      <dialog ref={lessonRef} className="web-dialog employee-form-dialog" aria-label={draft?.id ? "Edit lesson" : "New lesson"} onClose={() => setDraft(null)}>
        {draft && (
          <form onSubmit={(e) => void save(e)}>
            <header className="course-dialog-header">
              <h2>{draft.id ? "Edit lesson" : "New lesson"}</h2>
              <button type="button" className="text-button" aria-label="Close" onClick={() => setDraft(null)}>
                ✕
              </button>
            </header>
            <div className="form-grid">
              <label>
                <span>Cohort</span>
                <select
                  required
                  disabled={Boolean(draft.id)}
                  value={draft.cohortId}
                  onChange={(e) => {
                    const c = cohortOf(e.target.value);
                    setDraft({ ...draft, cohortId: e.target.value, ...(c ? { startTime: c.schedule.startTime, endTime: c.schedule.endTime } : {}) });
                  }}
                >
                  {draft.id && !cohortOf(draft.cohortId) && <option value={draft.cohortId}>This cohort</option>}
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Date</span>
                <input type="date" required value={draft.lessonDate} onChange={(e) => setDraft({ ...draft, lessonDate: e.target.value })} />
              </label>
              <label>
                <span>Starts</span>
                <input type="time" required value={draft.startTime} onChange={(e) => setDraft({ ...draft, startTime: e.target.value })} />
              </label>
              <label>
                <span>Ends</span>
                <input type="time" required value={draft.endTime} onChange={(e) => setDraft({ ...draft, endTime: e.target.value })} />
              </label>
              <label className="cohort-wide">
                <span>Topic</span>
                <input maxLength={160} value={draft.topic} placeholder="e.g. Espresso extraction" onChange={(e) => setDraft({ ...draft, topic: e.target.value })} />
              </label>
              <label className="cohort-wide">
                <span>Lesson plan</span>
                <textarea
                  rows={5}
                  maxLength={4000}
                  value={draft.notes}
                  placeholder="Objectives, activities, materials to bring…"
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                />
              </label>
              {draft.id && (
                <label>
                  <span>Status</span>
                  <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as Lesson["status"] })}>
                    {Object.entries(STATUS_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}
            <div className="application-actions">
              {draft.id && (
                <button type="button" className="secondary danger-text" disabled={busy} onClick={() => void remove()}>
                  Delete
                </button>
              )}
              <button type="button" className="secondary" onClick={() => setDraft(null)}>
                Cancel
              </button>
              <button type="submit" disabled={busy}>
                {busy ? "Saving…" : draft.id ? "Save lesson" : "Add lesson"}
              </button>
            </div>
          </form>
        )}
      </dialog>

      <dialog ref={fillRef} className="web-dialog employee-form-dialog" aria-label="Fill from timetable" onClose={() => setFill(null)}>
        {fill && (
          <form onSubmit={(e) => void fillWeeks(e)}>
            <header className="course-dialog-header">
              <h2>Fill from timetable</h2>
              <button type="button" className="text-button" aria-label="Close" onClick={() => setFill(null)}>
                ✕
              </button>
            </header>
            <p className="text-secondary">Adds a lesson on each of the cohort's class days. Days that already have a lesson are left alone; add topics afterwards.</p>
            <div className="form-grid">
              <label className="cohort-wide">
                <span>Cohort</span>
                <select required value={fill.cohortId} onChange={(e) => setFill({ ...fill, cohortId: e.target.value })}>
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.schedule.startTime}–{c.schedule.endTime}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Starting</span>
                <input type="date" required value={fill.from} onChange={(e) => setFill({ ...fill, from: e.target.value })} />
              </label>
              <label>
                <span>Weeks</span>
                <input type="number" required min={1} max={12} value={fill.weeks} onChange={(e) => setFill({ ...fill, weeks: Number(e.target.value) })} />
              </label>
            </div>
            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}
            <div className="application-actions">
              <button type="button" className="secondary" onClick={() => setFill(null)}>
                Cancel
              </button>
              <button type="submit" disabled={busy}>
                {busy ? "Adding…" : "Add lessons"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
