import { useRef, useState } from "react";
import type { Choice } from "../../lib/api";
import { Card } from "../../components/Card";
import { isTone } from "../../lib/tones";
import { scheduleText, type Cohort } from "../../lib/cohorts";
import { rate, useDialog, useLoad, type Exam, type Grade, type Overview } from "../../lib/classroom";

type Student = {
  id: string;
  name: string;
  admissionNumber: string;
  attendance: { attended: number; recorded: number };
  quizAverage: number | null;
  grade: { results: Record<string, number>; grade: Grade } | null;
};
type Detail = { cohort: Cohort; exams: Exam[]; students: Student[] };

export const gradeText = (g: Grade | undefined | null) =>
  !g || g.provisionalScore === null ? "—" : g.complete ? `${g.finalScore}%` : `${g.provisionalScore}% so far`;

// The cohorts assigned to this tutor, each opening to its students' progress.
export function TutorCohorts({
  choice,
  onNavigate,
  onAccessDenied,
}: {
  choice: Choice;
  onNavigate: (page: string) => void;
  onAccessDenied: () => void;
}) {
  const { data, error } = useLoad<Overview>(choice, "/web/classroom", {}, 0, onAccessDenied);
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useDialog(ref, Boolean(open));
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading your cohorts…</p>;
  return (
    <div className="institution-feature classroom">
      {!data.cohorts.length ? (
        <section className="panel application-empty">
          <h3>No cohorts yet</h3>
          <p>When an administrator assigns you a cohort, it appears here.</p>
        </section>
      ) : (
        <div className="classroom-cards">
          {data.cohorts.map((c) => (
            <Card key={c.id} tone={isTone(c.courseColor) ? c.courseColor : "blue"} className="classroom-cohort">
              <span className="classroom-cohort-course">{c.courseName}</span>
              <h3>
                {c.name}
                {c.status === "archived" && <span className="roles-badge">Archived</span>}
              </h3>
              <p>{scheduleText(c.schedule)}</p>
              <dl>
                <div>
                  <dt>Students</dt>
                  <dd>
                    {c.students}
                    {c.capacity ? ` / ${c.capacity}` : ""}
                  </dd>
                </div>
                <div>
                  <dt>Starts</dt>
                  <dd>{c.startDate ? new Date(c.startDate).toLocaleDateString() : "—"}</dd>
                </div>
              </dl>
              <div className="classroom-card-actions">
                <button onClick={() => setOpen(c.id)}>View students</button>
                <button className="secondary" onClick={() => onNavigate("Class plans")}>
                  Plan classes
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <dialog ref={ref} className="web-dialog application-dialog classroom-dialog" aria-label="Cohort students" onClose={(e) => e.target === e.currentTarget && setOpen(null)}>
        {open && <CohortStudents key={open} choice={choice} id={open} onClose={() => setOpen(null)} onAccessDenied={onAccessDenied} />}
      </dialog>
    </div>
  );
}

function CohortStudents({ choice, id, onClose, onAccessDenied }: { choice: Choice; id: string; onClose: () => void; onAccessDenied: () => void }) {
  const { data, error } = useLoad<Detail>(choice, "/web/classroom/cohort", { id }, 0, onAccessDenied);
  return (
    <div className="classroom-dialog-body">
      <header className="course-dialog-header">
        <div>
          <h2>{data?.cohort.name ?? "Cohort"}</h2>
          {data && (
            <p className="text-secondary">
              {data.cohort.courseName} · {scheduleText(data.cohort.schedule)}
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
        <p role="status">Loading students…</p>
      ) : !data.students.length ? (
        <p className="classroom-empty-line">No students in this cohort yet.</p>
      ) : (
        <div className="table-scroll">
          <table className="application-table classroom-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Attendance</th>
                <th>Quiz average</th>
                <th>Grade</th>
              </tr>
            </thead>
            <tbody>
              {data.students.map((s) => {
                const r = rate(s.attendance.attended, s.attendance.recorded);
                return (
                  <tr key={s.id}>
                    <td data-label="Student">
                      <strong>{s.name}</strong>
                      <span>{s.admissionNumber}</span>
                    </td>
                    <td data-label="Attendance">
                      {r === null ? "—" : `${r}%`}
                      <span className="text-secondary"> · {s.attendance.attended}/{s.attendance.recorded}</span>
                    </td>
                    <td data-label="Quiz average">{s.quizAverage === null ? "—" : `${s.quizAverage}%`}</td>
                    <td data-label="Grade">{gradeText(s.grade?.grade)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
