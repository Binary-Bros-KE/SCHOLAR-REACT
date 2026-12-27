import type { Choice } from "../../lib/api";
import { Card, StatCard, StatCards } from "../../components/Card";
import { isTone, toneStyle } from "../../lib/tones";
import { scheduleText } from "../../lib/cohorts";
import { longDay, rate, useLoad, when, type Overview } from "../../lib/classroom";

const tone = (color: string | null) => toneStyle(isTone(color) ? color : "blue");
const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

// The tutor's home: today's classes, attendance still to take, quizzes to mark and their cohorts.
export function TutorDashboard({
  choice,
  onNavigate,
  onAccessDenied,
}: {
  choice: Choice;
  onNavigate: (page: string) => void;
  onAccessDenied: () => void;
}) {
  const { data, error } = useLoad<Overview>(choice, "/web/classroom", {}, 0, onAccessDenied);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading your classroom…</p>;
  const active = data.cohorts.filter((c) => c.status === "active");
  const todays = data.lessons.filter((l) => l.lessonDate === data.today && l.status !== "cancelled");
  const pending = data.lessons.filter((l) => l.lessonDate < data.today && l.status === "planned");
  const upcoming = data.lessons.filter((l) => l.lessonDate > data.today && l.status !== "cancelled").slice(0, 6);
  const toMark = data.quizzes.reduce((n, q) => n + (q.toMark ?? 0), 0);
  const attendance = rate(data.attendance.attended, data.attendance.recorded);
  return (
    <div className="dashboard classroom">
      <div className="dashboard-intro">
        <div>
          <h2>
            {greeting()}, {data.tutor.name.split(" ")[0]}
          </h2>
          <p className="text-secondary">{longDay(data.today)} · here is your teaching day.</p>
        </div>
      </div>
      {!data.tutor.linked && (
        <p className="classroom-notice" role="status">
          Your login isn't linked to an employee record yet, so no cohorts can be assigned to you. Ask your administrator.
        </p>
      )}
      <StatCards label="Teaching summary">
        <StatCard tone="blue" icon="users" label="My cohorts" value={active.length} note={`${active.reduce((n, c) => n + c.students, 0)} students`} />
        <StatCard tone="purple" icon="book" label="Classes today" value={todays.length} note={todays[0] ? `Next at ${todays[0].startTime}` : "No classes today"} />
        <StatCard
          tone={attendance === null ? "slate" : attendance >= 80 ? "green" : attendance >= 60 ? "yellow" : "red"}
          icon="check"
          label="Attendance"
          value={attendance === null ? "—" : `${attendance}%`}
          note="Last 30 days"
        />
        <StatCard tone={toMark ? "orange" : "teal"} icon="shield" label="To mark" value={toMark} note={toMark ? "Quiz answers waiting" : "All caught up"} />
      </StatCards>
      <div className="dashboard-grid">
        <Card tone="purple" className="dashboard-panel">
          <header>
            <h3>Today's classes</h3>
            <button className="text-button" onClick={() => onNavigate("Class plans")}>
              Plan classes
            </button>
          </header>
          {todays.length ? (
            <ul className="dashboard-list">
              {todays.map((l) => (
                <li key={l.id} style={tone(l.courseColor)}>
                  <span className="dashboard-time">{l.startTime}</span>
                  <div>
                    <strong>{l.topic || "Topic not set"}</strong>
                    <span>
                      {l.cohortName} · until {l.endTime}
                    </span>
                  </div>
                  {l.status === "planned" && (
                    <button className="secondary classroom-row-action" onClick={() => onNavigate("Attendance")}>
                      Attendance
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="classroom-empty-line">No classes today.</p>
          )}
        </Card>
        <Card tone={pending.length ? "red" : "green"} className="dashboard-panel">
          <header>
            <h3>Attendance to take</h3>
            <span className="text-secondary">{pending.length ? `${pending.length} past classes` : "Up to date"}</span>
          </header>
          {pending.length ? (
            <ul className="dashboard-list">
              {pending.slice(0, 5).map((l) => (
                <li key={l.id} style={tone(l.courseColor)}>
                  <span className="dashboard-time">{longDay(l.lessonDate)}</span>
                  <div>
                    <strong>{l.cohortName}</strong>
                    <span>{l.topic || "Topic not set"}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="classroom-empty-line">Every past class has its attendance.</p>
          )}
          {pending.length > 0 && (
            <button className="secondary classroom-panel-action" onClick={() => onNavigate("Attendance")}>
              Take attendance
            </button>
          )}
        </Card>
        <Card tone="orange" className="dashboard-panel">
          <header>
            <h3>Quizzes</h3>
            <button className="text-button" onClick={() => onNavigate("Quizzes")}>
              All quizzes
            </button>
          </header>
          {data.quizzes.length ? (
            <ul className="dashboard-progress">
              {data.quizzes.slice(0, 5).map((q) => (
                <li key={q.id} style={tone(q.courseColor)}>
                  <div>
                    <span>
                      {q.title}
                      {q.toMark ? <span className="classroom-count"> {q.toMark} to mark</span> : null}
                    </span>
                    <strong>
                      {q.submissions}/{q.students}
                    </strong>
                  </div>
                  <span className="dashboard-track">
                    <span style={{ width: `${q.students ? ((q.submissions ?? 0) / q.students) * 100 : 0}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="classroom-empty-line">No quizzes yet.</p>
          )}
        </Card>
        <Card tone="blue" className="dashboard-panel dashboard-wide">
          <header>
            <h3>My cohorts</h3>
            <button className="text-button" onClick={() => onNavigate("My cohorts")}>
              View cohorts
            </button>
          </header>
          {active.length ? (
            <ul className="dashboard-progress">
              {active.map((c) => (
                <li key={c.id} style={tone(c.courseColor)}>
                  <div>
                    <span>
                      <strong>{c.name}</strong> · {scheduleText(c.schedule)}
                    </span>
                    <strong>
                      {c.students}
                      {c.capacity ? `/${c.capacity}` : ""} students
                    </strong>
                  </div>
                  <span className="dashboard-track">
                    <span style={{ width: `${c.capacity ? Math.min(100, (c.students / c.capacity) * 100) : 100}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="classroom-empty-line">No cohorts are assigned to you yet.</p>
          )}
        </Card>
        <Card tone="teal" className="dashboard-panel">
          <header>
            <h3>Coming up</h3>
            <span className="text-secondary">Next 7 days</span>
          </header>
          {upcoming.length ? (
            <ul className="dashboard-activity">
              {upcoming.map((l) => (
                <li key={l.id} style={tone(l.courseColor)}>
                  <span className="dashboard-dot" aria-hidden="true" />
                  <div>
                    <strong>{l.topic || "Topic not set"}</strong>
                    <span>{l.cohortName}</span>
                  </div>
                  <time>
                    {longDay(l.lessonDate)} {l.startTime}
                  </time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="classroom-empty-line">Nothing planned. Fill your timetable from Class plans.</p>
          )}
        </Card>
      </div>
      {data.quizzes.some((q) => q.dueAt) && (
        <p className="text-secondary classroom-footnote">
          Next quiz due: {when(data.quizzes.filter((q) => q.dueAt && q.status === "published").map((q) => q.dueAt!).sort()[0] ?? null)}
        </p>
      )}
    </div>
  );
}
