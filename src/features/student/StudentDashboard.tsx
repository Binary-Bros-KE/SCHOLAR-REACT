import type { Choice } from "../../lib/api";
import { Card, StatCard, StatCards } from "../../components/Card";
import { isTone, toneStyle } from "../../lib/tones";
import { scheduleText } from "../../lib/cohorts";
import { ATTENDANCE_LABELS, ATTENDANCE_TONES, longDay, rate, useLoad, when, type Learning } from "../../lib/classroom";

const tone = (color: string | null) => toneStyle(isTone(color) ? color : "blue");

// The student's home: their cohort, next classes, quizzes to do and how they are doing.
export function StudentDashboard({ choice, onNavigate, onAccessDenied }: { choice: Choice; onNavigate: (page: string) => void; onAccessDenied: () => void }) {
  const { data, error } = useLoad<Learning>(choice, "/web/learning", {}, 0, onAccessDenied);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading your dashboard…</p>;
  const next = data.lessons.filter((l) => l.lessonDate >= data.today && l.status !== "cancelled").slice(0, 5);
  const todo = data.quizzes.filter((q) => q.isOpen && !q.submissionStatus);
  const recent = data.lessons.filter((l) => l.attendance).slice(-5).reverse();
  const attendance = rate(data.attendance.attended, data.attendance.recorded);
  const grade = data.results[0]?.grade;
  return (
    <div className="dashboard classroom">
      <div className="dashboard-intro">
        <div>
          <h2>Hello, {data.student.name.split(" ")[0]}</h2>
          <p className="text-secondary">
            {longDay(data.today)} · {data.student.admissionNumber}
          </p>
        </div>
      </div>
      <StatCards label="My summary">
        <StatCard
          tone={attendance === null ? "slate" : attendance >= 80 ? "green" : attendance >= 60 ? "yellow" : "red"}
          icon="check"
          label="Attendance"
          value={attendance === null ? "—" : `${attendance}%`}
          note={`${data.attendance.attended} of ${data.attendance.recorded} classes`}
        />
        <StatCard tone={todo.length ? "orange" : "teal"} icon="book" label="Quizzes to do" value={todo.length} note={todo[0]?.dueAt ? `Next due ${when(todo[0].dueAt)}` : "Nothing due"} />
        <StatCard tone="purple" icon="grid" label="Next class" value={next[0] ? (next[0].lessonDate === data.today ? `Today ${next[0].startTime}` : longDay(next[0].lessonDate)) : "—"} note={next[0]?.topic || "Not planned yet"} />
        <StatCard
          tone="blue"
          icon="shield"
          label="Current grade"
          value={!grade || grade.provisionalScore === null ? "—" : `${grade.complete ? grade.finalScore : grade.provisionalScore}%`}
          note={grade ? `${grade.recorded} of ${grade.total} exams recorded` : "No results yet"}
        />
      </StatCards>
      {!data.cohorts.length && (
        <p className="classroom-notice" role="status">
          You haven't been placed in a cohort yet. Your classes, quizzes and results appear here once you are.
        </p>
      )}
      <div className="dashboard-grid">
        <Card tone="purple" className="dashboard-panel">
          <header>
            <h3>Upcoming classes</h3>
            <button className="text-button" onClick={() => onNavigate("My classes")}>
              Timetable
            </button>
          </header>
          {next.length ? (
            <ul className="dashboard-list">
              {next.map((l) => (
                <li key={l.id} style={tone(l.courseColor)}>
                  <span className="dashboard-time">{l.lessonDate === data.today ? "Today" : longDay(l.lessonDate)}</span>
                  <div>
                    <strong>{l.topic || "Class"}</strong>
                    <span>
                      {l.startTime}–{l.endTime} · {l.cohortName}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="classroom-empty-line">No upcoming classes planned.</p>
          )}
        </Card>
        <Card tone="orange" className="dashboard-panel">
          <header>
            <h3>Quizzes</h3>
            <button className="text-button" onClick={() => onNavigate("Quizzes")}>
              All quizzes
            </button>
          </header>
          {todo.length ? (
            <ul className="dashboard-list">
              {todo.slice(0, 4).map((q) => (
                <li key={q.id} style={tone(q.courseColor)}>
                  <div>
                    <strong>{q.title}</strong>
                    <span>
                      {q.questionCount} question{q.questionCount === 1 ? "" : "s"} · {q.dueAt ? `due ${when(q.dueAt)}` : "no deadline"}
                    </span>
                  </div>
                  <button className="classroom-row-action" onClick={() => onNavigate("Quizzes")}>
                    Start
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="classroom-empty-line">No quizzes waiting for you.</p>
          )}
        </Card>
        <Card tone="green" className="dashboard-panel">
          <header>
            <h3>Recent attendance</h3>
            <span className="text-secondary">{data.attendance.absent} {data.attendance.absent === 1 ? "absence" : "absences"}</span>
          </header>
          {recent.length ? (
            <ul className="dashboard-activity">
              {recent.map((l) => (
                <li key={l.id} style={toneStyle(ATTENDANCE_TONES[l.attendance!])}>
                  <span className="dashboard-dot" aria-hidden="true" />
                  <div>
                    <strong>{ATTENDANCE_LABELS[l.attendance!]}</strong>
                    <span>{l.topic || l.cohortName}</span>
                  </div>
                  <time>{longDay(l.lessonDate)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="classroom-empty-line">No attendance recorded yet.</p>
          )}
        </Card>
        {data.cohorts.map((c) => (
          <Card key={c.id} tone={isTone(c.courseColor) ? c.courseColor : "blue"} className="dashboard-panel dashboard-wide">
            <header>
              <h3>{c.courseName}</h3>
              <span className="text-secondary">{c.name}</span>
            </header>
            <dl className="classroom-facts">
              <div>
                <dt>Tutor</dt>
                <dd>{c.tutorName ?? "To be assigned"}</dd>
              </div>
              <div>
                <dt>Timetable</dt>
                <dd>{scheduleText(c.schedule)}</dd>
              </div>
              <div>
                <dt>Classmates</dt>
                <dd>{Math.max(0, c.students - 1)}</dd>
              </div>
            </dl>
          </Card>
        ))}
        {data.results.map((r) => (
          <Card key={r.courseId} tone="blue" className="dashboard-panel">
            <header>
              <h3>Results</h3>
              <button className="text-button" onClick={() => onNavigate("Results")}>
                Details
              </button>
            </header>
            <ul className="dashboard-progress">
              {r.exams.map((e) => (
                <li key={e.id} style={tone(r.courseColor)}>
                  <div>
                    <span>
                      {e.name} · {e.weight}%
                    </span>
                    <strong>{e.score === null ? "—" : `${e.score}%`}</strong>
                  </div>
                  <span className="dashboard-track">
                    <span style={{ width: `${e.score ?? 0}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}
