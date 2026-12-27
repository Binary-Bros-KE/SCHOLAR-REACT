import { useState } from "react";
import type { Choice } from "../../lib/api";
import { Card, StatCard, StatCards } from "../../components/Card";
import { isTone, toneStyle } from "../../lib/tones";
import { scheduleText } from "../../lib/cohorts";
import { ATTENDANCE_LABELS, ATTENDANCE_TONES, LESSON_TONES, longDay, rate, useLoad, type Learning, type Lesson } from "../../lib/classroom";

// The student's cohort timetable, upcoming classes and their own attendance record.
export function StudentClasses({ choice, onAccessDenied }: { choice: Choice; onAccessDenied: () => void }) {
  const { data, error } = useLoad<Learning>(choice, "/web/learning", {}, 0, onAccessDenied);
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading your classes…</p>;
  const upcoming = data.lessons.filter((l) => l.lessonDate >= data.today),
    past = data.lessons.filter((l) => l.lessonDate < data.today).reverse();
  const shown = tab === "upcoming" ? upcoming : past;
  const a = data.attendance;
  const r = rate(a.attended, a.recorded);
  return (
    <div className="institution-feature classroom">
      <StatCards label="Attendance summary">
        <StatCard size="compact" tone={r === null ? "slate" : r >= 80 ? "green" : r >= 60 ? "yellow" : "red"} icon="check" label="Attendance" value={r === null ? "—" : `${r}%`} note={`${a.recorded} classes recorded`} />
        <StatCard size="compact" tone="green" icon="users" label="Attended" value={a.attended} note="Present or late" />
        <StatCard size="compact" tone={a.absent ? "red" : "teal"} icon="refresh" label="Absent" value={a.absent} note={a.absent ? "Speak to your tutor if this is wrong" : "No absences"} />
      </StatCards>
      {!data.cohorts.length ? (
        <section className="panel application-empty">
          <h3>No cohort yet</h3>
          <p>Your timetable appears once you're placed in a cohort.</p>
        </section>
      ) : (
        <div className="classroom-cards">
          {data.cohorts.map((c) => (
            <Card key={c.id} tone={isTone(c.courseColor) ? c.courseColor : "blue"} className="classroom-cohort">
              <span className="classroom-cohort-course">{c.courseName}</span>
              <h3>{c.name}</h3>
              <p>{scheduleText(c.schedule)}</p>
              <dl>
                <div>
                  <dt>Tutor</dt>
                  <dd>{c.tutorName ?? "To be assigned"}</dd>
                </div>
                <div>
                  <dt>Dates</dt>
                  <dd>
                    {c.startDate ? new Date(c.startDate).toLocaleDateString() : "—"}
                    {c.endDate ? ` – ${new Date(c.endDate).toLocaleDateString()}` : ""}
                  </dd>
                </div>
              </dl>
            </Card>
          ))}
        </div>
      )}
      <section className="panel">
        <div className="application-list-heading">
          <h2>Classes</h2>
          <div className="course-filter" role="group" aria-label="Which classes">
            <button className="secondary" aria-pressed={tab === "upcoming"} onClick={() => setTab("upcoming")}>
              Upcoming <span className="course-filter-count">{upcoming.length}</span>
            </button>
            <button className="secondary" aria-pressed={tab === "past"} onClick={() => setTab("past")}>
              Past <span className="course-filter-count">{past.length}</span>
            </button>
          </div>
        </div>
        {!shown.length ? (
          <p className="classroom-empty-line">{tab === "upcoming" ? "No upcoming classes have been planned yet." : "No past classes in the last two months."}</p>
        ) : (
          <ul className="classroom-register">
            {shown.map((l) => (
              <LessonRow key={l.id} lesson={l} today={data.today} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function LessonRow({ lesson: l, today }: { lesson: Lesson; today: string }) {
  return (
    <li style={toneStyle(isTone(l.courseColor) ? l.courseColor : "blue")}>
      <span className="classroom-register-date">
        <strong>{l.lessonDate === today ? "Today" : longDay(l.lessonDate)}</strong>
        <span>
          {l.startTime}–{l.endTime}
        </span>
      </span>
      <span className="classroom-register-topic">
        <strong>{l.topic || "Class"}</strong>
        <span>{l.cohortName}</span>
      </span>
      {l.status === "cancelled" ? (
        <span className="status-badge" style={toneStyle(LESSON_TONES.cancelled)}>
          Cancelled
        </span>
      ) : l.attendance ? (
        <span className="status-badge" style={toneStyle(ATTENDANCE_TONES[l.attendance])}>
          {ATTENDANCE_LABELS[l.attendance]}
        </span>
      ) : l.lessonDate < today ? (
        <span className="text-secondary">Not recorded</span>
      ) : null}
    </li>
  );
}
