import type { Choice } from "../lib/api";
import { Card, StatCard, StatCards } from "../components/Card";
import { isTone, toneStyle, type Tone } from "../lib/tones";
import { rate, useLoad } from "../lib/classroom";
import { kes } from "../lib/fees";

// The admin dashboard: today's figures across admissions, classes, fees and graduation.
// Fee figures show only to roles that can read Finance.
type Data = {
  today: string;
  counts: {
    students: number;
    admittedThisMonth: number;
    newApplications: number;
    acknowledgedApplications: number;
    courses: number;
    cohorts: number;
    graduatesThisYear: number;
    graduates: number;
  };
  attendance: { recorded: number; attended: number; todayRecorded: number; todayAttended: number };
  classes: { id: string; startTime: string; endTime: string; topic: string; status: string; registered: boolean; cohort: string; course: string; courseColor: string | null; tutor: string | null }[];
  enrolment: { id: string; name: string; color: string | null; students: number; capacity: number | null }[];
  atRisk: { id: string; name: string; admissionNumber: string; cohort: string; recorded: number; attended: number }[];
  activity: { sequence: string; event: string; createdAt: string; actor: string | null; subject: string | null; amountMinor: string | null; number: string | null }[];
  fees: { feeMinor: string; paidMinor: string; balanceMinor: string; owing: number; monthMinor: string; months: { month: string; amountMinor: string; payments: number }[] } | null;
};
const ACTIVITY: Record<string, { title: string; tone: Tone }> = {
  "student.admitted": { title: "Student admitted", tone: "blue" },
  "student.graduated": { title: "Student graduated", tone: "purple" },
  "student.graduation_revoked": { title: "Certificate revoked", tone: "red" },
  "fee.payment_recorded": { title: "Fee payment recorded", tone: "green" },
  "fee.payment_cancelled": { title: "Fee payment cancelled", tone: "red" },
  "application.acknowledged": { title: "Application acknowledged", tone: "yellow" },
  "application.admitted": { title: "Applicant admitted", tone: "blue" },
  "application.rejected": { title: "Application rejected", tone: "red" },
  "course.results-recorded": { title: "Exam results recorded", tone: "teal" },
};
const tone = (c: string | null): Tone => (isTone(c) ? c : "blue");
function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return "Yesterday";
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
const shortKes = (minor: string) => {
  const n = Number(minor) / 100;
  if (n >= 1_000_000) return `KSh ${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 10_000) return `KSh ${Math.round(n / 1000)}K`;
  return `KSh ${n.toLocaleString("en-KE")}`;
};

export function Dashboard({ choice, institution, onNavigate, onAccessDenied }: { choice: Choice; institution: string; onNavigate: (page: string) => void; onAccessDenied: () => void }) {
  const { data, error } = useLoad<Data>(choice, "/web/dashboard", {}, 0, onAccessDenied);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading dashboard…</p>;
  const { counts, fees } = data;
  const monthRate = rate(data.attendance.attended, data.attendance.recorded);
  const todayRate = rate(data.attendance.todayAttended, data.attendance.todayRecorded);
  const collected = fees && BigInt(fees.feeMinor) > 0n ? Number((BigInt(fees.paidMinor) * 100n) / BigInt(fees.feeMinor)) : null;
  const peak = fees ? Math.max(1, ...fees.months.map((m) => Number(m.amountMinor))) : 1;
  const hour = new Date().getHours();
  return (
    <div className="dashboard">
      <div className="dashboard-intro">
        <div>
          <h2>{hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}</h2>
          <p className="text-secondary">
            Here is how {institution} is doing today, {new Date(data.today + "T00:00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}.
          </p>
        </div>
      </div>
      <StatCards label="Institution summary">
        <StatCard tone="blue" icon="users" label="Active students" value={counts.students} note={`+${counts.admittedThisMonth} admitted this month`} />
        {fees && (
          <>
            <StatCard tone="green" icon="check" label="Fees collected" value={shortKes(fees.paidMinor)} note={collected === null ? "No fees billed yet" : `${collected}% of fees billed`} />
            <StatCard tone="orange" icon="refresh" label="Outstanding fees" value={shortKes(fees.balanceMinor)} note={`${fees.owing} students with balances`} />
          </>
        )}
        <StatCard tone="purple" icon="book" label="Active courses" value={counts.courses} note={`${counts.cohorts} active cohort${counts.cohorts === 1 ? "" : "s"}`} />
        <StatCard
          tone="teal"
          icon="grid"
          label="Attendance today"
          value={todayRate === null ? "—" : `${todayRate}%`}
          note={todayRate === null ? (monthRate === null ? "No registers yet" : `${monthRate}% over 30 days`) : `${data.attendance.todayAttended} of ${data.attendance.todayRecorded} present`}
        />
        <StatCard tone="yellow" icon="users" label="New applications" value={counts.newApplications} note={`${counts.acknowledgedApplications} awaiting admission`} />
        <StatCard tone="red" icon="shield" label="At-risk students" value={data.atRisk.length} note="Under 75% attendance, 30 days" />
        <StatCard tone="pink" icon="check" label="Graduates this year" value={counts.graduatesThisYear} note={`${counts.graduates} alumni in total`} />
      </StatCards>
      <div className="dashboard-grid">
        {fees && (
          <Card tone="green" className="dashboard-panel dashboard-wide">
            <header>
              <h3>Fee collection</h3>
              <button className="text-button" onClick={() => onNavigate("Fees")}>
                This month {kes(fees.monthMinor)}
              </button>
            </header>
            <div className="dashboard-bars" role="img" aria-label="Fees received by month, last 6 months">
              {fees.months.map((m) => (
                <div key={m.month} className="dashboard-bar">
                  <span className="dashboard-bar-value">{Number(m.amountMinor) ? shortKes(m.amountMinor) : "—"}</span>
                  <span className="dashboard-bar-fill" style={{ height: `${Math.max(2, (Number(m.amountMinor) / peak) * 100)}%` }} />
                  <span className="dashboard-bar-label">{new Date(m.month + "-01T00:00:00").toLocaleDateString(undefined, { month: "short" })}</span>
                </div>
              ))}
            </div>
          </Card>
        )}
        <Card tone="purple" className="dashboard-panel">
          <header>
            <h3>Today's classes</h3>
            <span className="text-secondary">
              {data.classes.length} session{data.classes.length === 1 ? "" : "s"}
            </span>
          </header>
          {data.classes.length ? (
            <ul className="dashboard-list">
              {data.classes.map((c) => (
                <li key={c.id} style={toneStyle(tone(c.courseColor))}>
                  <span className="dashboard-time">{c.startTime.slice(0, 5)}</span>
                  <div>
                    <strong>{c.topic || c.course}</strong>
                    <span>
                      {c.cohort}
                      {c.tutor ? ` · ${c.tutor}` : ""}
                      {c.registered ? " · register taken" : ""}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="classroom-empty-line">No classes planned for today.</p>
          )}
        </Card>
        <Card tone="blue" className="dashboard-panel">
          <header>
            <h3>Course enrolment</h3>
            <span className="text-secondary">Students / cohort places</span>
          </header>
          {data.enrolment.length ? (
            <ul className="dashboard-progress">
              {data.enrolment.map((c) => (
                <li key={c.id} style={toneStyle(tone(c.color))}>
                  <div>
                    <span>{c.name}</span>
                    <strong>{c.capacity ? `${c.students}/${c.capacity}` : c.students}</strong>
                  </div>
                  <span className="dashboard-track">
                    <span style={{ width: `${c.capacity ? Math.min(100, (c.students / c.capacity) * 100) : c.students ? 100 : 0}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="classroom-empty-line">No active courses yet.</p>
          )}
        </Card>
        {data.atRisk.length > 0 && (
          <Card tone="red" className="dashboard-panel">
            <header>
              <h3>Low attendance</h3>
              <span className="text-secondary">Last 30 days</span>
            </header>
            <ul className="dashboard-activity">
              {data.atRisk.map((s) => (
                <li key={s.id} style={toneStyle("red")}>
                  <span className="dashboard-dot" aria-hidden="true" />
                  <div>
                    <strong>{s.name}</strong>
                    <span>
                      {s.cohort} · {s.attended} of {s.recorded} classes
                    </span>
                  </div>
                  <time>{rate(s.attended, s.recorded)}%</time>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card tone="orange" className={"dashboard-panel" + (data.atRisk.length ? "" : " dashboard-wide")}>
          <header>
            <h3>Recent activity</h3>
            <span className="text-secondary">Across the institution</span>
          </header>
          {data.activity.length ? (
            <ul className="dashboard-activity">
              {data.activity.map((a) => {
                const meta = ACTIVITY[a.event] ?? { title: a.event, tone: "slate" as Tone };
                return (
                  <li key={a.sequence} style={toneStyle(meta.tone)}>
                    <span className="dashboard-dot" aria-hidden="true" />
                    <div>
                      <strong>{meta.title}</strong>
                      <span>
                        {[a.subject, a.amountMinor ? kes(a.amountMinor) : null, a.number, a.actor ? `by ${a.actor}` : null].filter(Boolean).join(" · ")}
                      </span>
                    </div>
                    <time>{ago(a.createdAt)}</time>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="classroom-empty-line">Nothing has happened yet.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
