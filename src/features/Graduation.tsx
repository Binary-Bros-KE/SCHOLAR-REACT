import { useEffect, useState } from "react";
import { request, errorMessage, type Choice } from "../lib/api";
import { notify } from "../lib/notifications";
import { useConfirm } from "../components/ConfirmationProvider";
import { StatCard, StatCards } from "../components/Card";
import { isTone, toneStyle, type Tone } from "../lib/tones";
import { contextQuery } from "../lib/staff";
import { useLoad, type Exam, type Grade } from "../lib/classroom";
import { kes } from "../lib/fees";

// Classes → Graduation: pick a cohort, see who is ready (all exams recorded, fees cleared) and
// graduate one student or the whole cohort. Graduates get a certificate and move to Alumni.
type CohortRow = { id: string; name: string; status: string; courseName: string; courseColor: string | null; endDate: string | null; students: number; graduated: number };
type Candidate = {
  id: string;
  name: string;
  admissionNumber: string;
  results: Record<string, number>;
  grade: Grade;
  balanceMinor: string;
  graduationId: string | null;
  certificateNumber: string | null;
  issues: ("NOT_ENROLLED" | "RESULTS_INCOMPLETE" | "FEES_OUTSTANDING")[];
};
type CohortView = { cohort: { id: string; name: string; courseName: string; exams: Exam[] }; students: Candidate[] };

const ISSUES: Record<Candidate["issues"][number], string> = {
  NOT_ENROLLED: "Not enrolled in the course",
  RESULTS_INCOMPLETE: "Results incomplete",
  FEES_OUTSTANDING: "Fees owing",
};
function standing(c: Candidate): { label: string; tone: Tone } {
  if (c.graduationId) return { label: "Graduated", tone: "purple" };
  if (!c.issues.length) return { label: "Ready", tone: "green" };
  if (c.issues.includes("RESULTS_INCOMPLETE") || c.issues.includes("NOT_ENROLLED")) return { label: "Results incomplete", tone: "slate" };
  return { label: "Fees owing", tone: "orange" };
}

export function Graduation({ choice, csrf, onAccessDenied, onAlumni }: { choice: Choice; csrf: string; onAccessDenied: () => void; onAlumni: () => void }) {
  const [revision, setRevision] = useState(0),
    [cohortId, setCohortId] = useState<string | null>(null);
  const list = useLoad<{ cohorts: CohortRow[]; today: string; canWaiveFees: boolean }>(choice, "/web/graduation", {}, revision, onAccessDenied);
  useEffect(() => {
    if (!cohortId && list.data?.cohorts.length) setCohortId((list.data.cohorts.find((c) => c.status === "active") ?? list.data.cohorts[0]).id);
  }, [list.data, cohortId]);
  if (list.error) return <p role="alert">{list.error}</p>;
  if (!list.data) return <p role="status">Loading cohorts…</p>;
  const all = list.data.cohorts;
  const total = all.reduce((n, c) => n + c.graduated, 0);
  return (
    <div className="institution-feature applications-feature classroom graduation-feature">
      <StatCards label="Graduation summary">
        <StatCard size="compact" tone="blue" icon="grid" label="Cohorts" value={all.filter((c) => c.status === "active").length} note="Active" />
        <StatCard size="compact" tone="teal" icon="users" label="Students" value={all.reduce((n, c) => n + c.students, 0)} note="In cohorts" />
        <StatCard size="compact" tone="purple" icon="check" label="Graduated" value={total} note="Certificates issued" />
      </StatCards>
      {!all.length ? (
        <section className="panel application-empty">
          <h3>No cohorts yet</h3>
          <p>Create a cohort and place students in it. They can graduate once their results are in and fees are cleared.</p>
        </section>
      ) : (
        <div className="graduation-layout">
          <section className="panel graduation-cohorts" aria-label="Cohorts">
            <label className="graduation-cohort-select">
              Cohort
              <select value={cohortId ?? ""} onChange={(e) => setCohortId(e.target.value)}>
                {all.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.courseName}
                  </option>
                ))}
              </select>
            </label>
            <ul>
              {all.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className={"graduation-cohort" + (c.id === cohortId ? " is-active" : "")}
                    style={toneStyle(isTone(c.courseColor) ? c.courseColor : "blue")}
                    aria-pressed={c.id === cohortId}
                    onClick={() => setCohortId(c.id)}
                  >
                    <strong>{c.name}</strong>
                    <span>{c.courseName}</span>
                    <span>
                      {c.graduated} of {c.students} graduated{c.status === "archived" ? " · archived" : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {cohortId && (
            <CohortGraduation
              key={cohortId + ":" + revision}
              choice={choice}
              csrf={csrf}
              id={cohortId}
              today={list.data.today}
              canWaiveFees={list.data.canWaiveFees}
              onGraduated={() => setRevision((n) => n + 1)}
              onAlumni={onAlumni}
            />
          )}
        </div>
      )}
    </div>
  );
}

function CohortGraduation({
  choice,
  csrf,
  id,
  today,
  canWaiveFees,
  onGraduated,
  onAlumni,
}: {
  choice: Choice;
  csrf: string;
  id: string;
  today: string;
  canWaiveFees: boolean;
  onGraduated: () => void;
  onAlumni: () => void;
}) {
  const confirm = useConfirm();
  const { data, error } = useLoad<CohortView>(choice, "/web/graduation/cohort", { id }, 0, () => {});
  const [selected, setSelected] = useState<Set<string>>(new Set()),
    [date, setDate] = useState(today),
    [waive, setWaive] = useState(false),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading students…</p>;
  const can = (c: Candidate) => !c.graduationId && (!c.issues.length || (waive && c.issues.length === 1 && c.issues[0] === "FEES_OUTSTANDING"));
  const ready = data.students.filter((c) => !c.graduationId && !c.issues.length);
  const owing = data.students.filter((c) => !c.graduationId && c.issues.length === 1 && c.issues[0] === "FEES_OUTSTANDING");
  const chosen = data.students.filter((c) => selected.has(c.id) && can(c));
  const toggle = (sid: string) => {
    const next = new Set(selected);
    if (next.has(sid)) next.delete(sid);
    else next.add(sid);
    setSelected(next);
  };
  async function graduate() {
    if (!chosen.length || busy) return;
    const waived = chosen.filter((c) => c.issues.includes("FEES_OUTSTANDING"));
    if (waived.length && !reason.trim()) {
      notify.error("Give a reason for graduating students who still owe fees.");
      return;
    }
    if (
      !(await confirm({
        title: `Graduate ${chosen.length === 1 ? chosen[0].name : `${chosen.length} students`}?`,
        message: `Each graduate gets a numbered certificate dated ${new Date(date + "T00:00:00").toLocaleDateString()} and moves to Alumni. Their results are then locked.${
          waived.length ? ` ${waived.length} still owe${waived.length === 1 ? "s" : ""} fees; the balance stays on their fee statement.` : ""
        }`,
        confirmLabel: "Graduate",
      }))
    )
      return;
    setBusy(true);
    try {
      const r = await request<{ graduated: { certificateNumber: string }[] }>("/web/graduation/commands?" + contextQuery(choice), {
        method: "POST",
        csrf,
        body: {
          operationId: crypto.randomUUID(),
          action: "graduate",
          input: { cohortId: id, studentIds: chosen.map((c) => c.id), graduatedOn: date, ...(waived.length ? { waiveFees: true, reason } : {}) },
        },
      });
      notify.success(r.graduated.length === 1 ? `Graduated. Certificate ${r.graduated[0].certificateNumber} issued.` : `${r.graduated.length} students graduated. Certificates issued.`);
      onGraduated();
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel graduation-students">
      <header className="graduation-head">
        <div>
          <h2>{data.cohort.name}</h2>
          <p className="text-secondary">
            {data.cohort.courseName} · {ready.length} ready · {owing.length} owing fees · {data.students.filter((c) => c.graduationId).length} graduated
          </p>
        </div>
        <button type="button" className="secondary" onClick={onAlumni}>
          View alumni
        </button>
      </header>
      {!data.students.length ? (
        <p className="classroom-empty-line">No students in this cohort.</p>
      ) : (
        <>
          <div className="graduation-bar">
            <button type="button" className="secondary" disabled={!ready.length} onClick={() => setSelected(new Set(ready.map((c) => c.id)))}>
              Select all ready ({ready.length})
            </button>
            {selected.size > 0 && (
              <button type="button" className="text-button" onClick={() => setSelected(new Set())}>
                Clear
              </button>
            )}
            <label className="graduation-date">
              Graduation date
              <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>
          {canWaiveFees && owing.length > 0 && (
            <div className="graduation-waive">
              <label className="graduation-check">
                <input type="checkbox" checked={waive} onChange={(e) => setWaive(e.target.checked)} />
                Allow graduating students who still owe fees
              </label>
              {waive && <input aria-label="Reason" placeholder="Reason, e.g. sponsor pays after graduation" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
            </div>
          )}
          <div className="table-scroll">
            <table className="application-table classroom-table graduation-table">
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">Select</span>
                  </th>
                  <th>Student</th>
                  <th>Final score</th>
                  <th>Fee balance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.students.map((c) => {
                  const s = standing(c);
                  return (
                    <tr key={c.id} className={selected.has(c.id) && can(c) ? "is-dirty" : ""}>
                      <td data-label="Select">
                        <input
                          type="checkbox"
                          aria-label={`Graduate ${c.name}`}
                          disabled={!can(c)}
                          checked={selected.has(c.id) && can(c)}
                          onChange={() => toggle(c.id)}
                        />
                      </td>
                      <td data-label="Student">
                        <strong>{c.name}</strong>
                        <span>{c.certificateNumber ?? c.admissionNumber}</span>
                      </td>
                      <td data-label="Final score">
                        {c.grade.complete ? `${c.grade.finalScore}%` : <span className="text-secondary">{c.grade.recorded} of {c.grade.total} exams</span>}
                      </td>
                      <td data-label="Fee balance">{BigInt(c.balanceMinor) > 0n ? kes(c.balanceMinor) : <span className="text-secondary">Cleared</span>}</td>
                      <td data-label="Status">
                        <span className="status-badge" style={toneStyle(s.tone)} title={c.issues.map((x) => ISSUES[x]).join(", ")}>
                          {s.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="application-actions">
            <button type="button" disabled={!chosen.length || busy} onClick={() => void graduate()}>
              {busy ? "Graduating…" : chosen.length ? `Graduate ${chosen.length} student${chosen.length === 1 ? "" : "s"}` : "Select students to graduate"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
