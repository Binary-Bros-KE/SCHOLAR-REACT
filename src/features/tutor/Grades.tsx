import { useEffect, useState } from "react";
import { errorMessage, type Choice } from "../../lib/api";
import { notify } from "../../lib/notifications";
import { classroomCommand, useLoad, type Exam, type Grade, type Overview } from "../../lib/classroom";
import { scheduleText, type Cohort } from "../../lib/cohorts";

type Detail = {
  cohort: Cohort;
  exams: Exam[];
  students: { id: string; name: string; admissionNumber: string; grade: { results: Record<string, number>; grade: Grade; graduated?: boolean } | null }[];
};
// Same rule as the server: Σ(score × weight) ÷ Σ weight once every exam has a score.
function weighted(exams: Exam[], scores: Record<string, string>) {
  let earned = 0,
    weight = 0,
    recorded = 0;
  for (const e of exams) {
    const v = scores[e.id];
    if (v === undefined || v === "") continue;
    recorded++;
    earned += Number(v) * e.weight;
    weight += e.weight;
  }
  if (!recorded) return "—";
  const score = Math.round((earned / weight) * 100) / 100;
  return recorded === exams.length ? `${score}%` : `${score}% so far`;
}

// Exam results for a cohort, entered against its course's weighted exams.
export function Grades({ choice, csrf, onAccessDenied }: { choice: Choice; csrf: string; onAccessDenied: () => void }) {
  const overview = useLoad<Overview>(choice, "/web/classroom", {}, 0, onAccessDenied);
  const cohorts = (overview.data?.cohorts ?? []).filter((c) => c.status === "active");
  const [cohortId, setCohortId] = useState(""),
    [revision, setRevision] = useState(0),
    [scores, setScores] = useState<Record<string, Record<string, string>>>({}),
    [dirty, setDirty] = useState<Set<string>>(new Set()),
    [busy, setBusy] = useState(false);
  const id = cohortId || cohorts[0]?.id || "";
  const { data, error } = useLoad<Detail>(choice, "/web/classroom/cohort", id ? { id } : { id: "" }, revision, () => {});
  useEffect(() => {
    if (!data) return;
    setScores(Object.fromEntries(data.students.map((s) => [s.id, Object.fromEntries(Object.entries(s.grade?.results ?? {}).map(([k, v]) => [k, String(v)]))])));
    setDirty(new Set());
  }, [data]);
  async function save() {
    if (!data || busy || !dirty.size) return;
    const rows = [...dirty].map((studentId) => ({
      studentId,
      scores: Object.fromEntries(data.exams.map((e) => [e.id, scores[studentId]?.[e.id] ? Number(scores[studentId][e.id]) : null])),
    }));
    setBusy(true);
    try {
      await classroomCommand(choice, csrf, { action: "grades.save", input: { cohortId: id, rows } });
      notify.success(`Results saved for ${rows.length} student${rows.length === 1 ? "" : "s"}.`);
      setRevision((n) => n + 1);
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (overview.error) return <p role="alert">{overview.error}</p>;
  if (!overview.data) return <p role="status">Loading…</p>;
  if (!cohorts.length)
    return (
      <section className="panel application-empty">
        <h3>No cohorts yet</h3>
        <p>Grades are entered for the cohorts assigned to you.</p>
      </section>
    );
  return (
    <div className="institution-feature classroom">
      <section className="panel">
        <div className="classroom-toolbar">
          <label className="classroom-inline-label">
            <span>Cohort</span>
            <select value={id} onChange={(e) => setCohortId(e.target.value)} disabled={busy}>
              {cohorts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="classroom-toolbar-end">
            {dirty.size > 0 && <span className="classroom-count">{dirty.size} unsaved</span>}
            <button disabled={busy || !dirty.size} onClick={() => void save()}>
              {busy ? "Saving…" : "Save results"}
            </button>
          </div>
        </div>
        {data && (
          <p className="text-secondary classroom-scheme">
            {data.cohort.courseName} · {scheduleText(data.cohort.schedule)} · Final grade ={" "}
            {data.exams.map((e) => `${e.name} ${e.weight}%`).join(" + ")}
          </p>
        )}
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading results…</p>
        ) : !data.students.length ? (
          <p className="classroom-empty-line">No students in this cohort yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="application-table classroom-table classroom-grades">
              <thead>
                <tr>
                  <th>Student</th>
                  {data.exams.map((e) => (
                    <th key={e.id}>
                      {e.name} <span className="classroom-weight">{e.weight}%</span>
                    </th>
                  ))}
                  <th>Final</th>
                </tr>
              </thead>
              <tbody>
                {data.students.map((s) => (
                  <tr key={s.id} className={dirty.has(s.id) ? "is-dirty" : ""}>
                    <td data-label="Student">
                      <strong>{s.name}</strong>
                      <span>{s.grade?.graduated ? "Graduated · results locked" : s.admissionNumber}</span>
                    </td>
                    {data.exams.map((e) => (
                      <td key={e.id} data-label={e.name}>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.01}
                          inputMode="decimal"
                          aria-label={`${e.name} score for ${s.name}`}
                          disabled={!s.grade || s.grade.graduated}
                          value={scores[s.id]?.[e.id] ?? ""}
                          onChange={(ev) => {
                            setScores({ ...scores, [s.id]: { ...scores[s.id], [e.id]: ev.target.value } });
                            setDirty(new Set(dirty).add(s.id));
                          }}
                        />
                      </td>
                    ))}
                    <td data-label="Final">
                      <strong>{s.grade ? weighted(data.exams, scores[s.id] ?? {}) : "Not enrolled"}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
