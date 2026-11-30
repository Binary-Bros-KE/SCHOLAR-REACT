import { useEffect, useState, type FormEvent } from "react";
import { request, type Choice } from "../lib/api";
import { useInstitution, type Catalog } from "./useInstitution";
import { weightedResult } from "../domain/teaching.js";
import type { TeachingDetail, TeachingMeeting } from "../contracts/teaching";
type TeachingCatalog = Catalog & {
  capabilities: {
    configure: boolean;
    mark: boolean;
    publish: boolean;
    student: boolean;
  };
  tutors: { id: string; name: string }[];
  timetable: (TeachingMeeting & {
    unit_name: string;
    period_name: string;
    start_date: string;
    end_date: string;
  })[];
};
type Editor = {
  action: string;
  id: string;
  version: number;
  courseId?: string;
  assessmentId?: string;
  score?: number | null;
  state?: string;
  day?: string;
  status?: string;
  meeting?: TeachingMeeting;
  revision?: string;
};
const day = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const decimal = (n: number) => (n / 100).toFixed(2),
  time = (n: number) =>
    String(Math.floor(n / 60)).padStart(2, "0") +
    ":" +
    String(n % 60).padStart(2, "0");
const points = (s: string) => {
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) throw Error("invalid");
  const [whole, fraction = ""] = s.split(".");
  return Number(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0")));
};
const weekdays = [
  "",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export function Teaching(props: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
  initialOfferingId?: string;
  initialDay?: string;
}) {
  const api = useInstitution(
      props.choice,
      props.csrf,
      "teaching",
      props.onAccessDenied,
    ),
    data = api.data as TeachingCatalog | null;
  const [selected, setSelected] = useState<string | null>(
      props.initialOfferingId ?? null,
    ),
    [detail, setDetail] = useState<TeachingDetail | null>(null),
    [editor, setEditor] = useState<Editor | null>(null),
    [refresh, setRefresh] = useState(0),
    [loading, setLoading] = useState(false),
    [date, setDate] = useState(() => props.initialDay ?? day()),
    [assessment, setAssessment] = useState(""),
    [count, setCount] = useState(1),
    [markState, setMarkState] = useState("scored"),
    [formError, setFormError] = useState("");
  useEffect(() => {
    setEditor(null);
    setFormError("");
    setRefresh((x) => x + 1);
  }, [api.confirmed]);
  useEffect(() => {
    const c = new AbortController();
    setDetail(null);
    if (!selected) return;
    setLoading(true);
    void request<TeachingDetail>(
      api.url("/offering/" + selected) + "&day=" + encodeURIComponent(date),
      {
        signal: c.signal,
      },
    )
      .then((r) => {
        if (!c.signal.aborted) setDetail(r);
      })
      .catch((e) => {
        if (!c.signal.aborted) api.reportFailure(e);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [selected, date, refresh, props.choice]);
  const live = detail?.publications.find((p) => p.status === "published"),
    chosen = assessment || detail?.plan.payload[0]?.id || "";
  function open(e: Editor) {
    setFormError("");
    setEditor(e);
    setMarkState(e.state ?? "scored");
    if (e.action === "plan.save") setCount(detail?.plan.payload.length || 1);
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detail || !editor) return;
    const f = new FormData(e.currentTarget),
      text = (k: string) => String(f.get(k) ?? ""),
      reason = text("reason"),
      offeringId = detail.offering.id;
    try {
      let input: Record<string, unknown> = {
        offeringId,
        version: editor.version,
        reason,
      };
      if (editor.action === "assignment.save") {
        const userId = text("userId");
        input = {
          ...input,
          userId,
          active: text("active") === "true",
          version:
            detail.assignments.find((a) => a.user_id === userId)?.version ?? 0,
        };
      }
      if (editor.action === "meeting.save") {
        const minutes = (s: string) =>
          Number(s.split(":")[0]) * 60 + Number(s.split(":")[1]);
        input = {
          ...input,
          weekday: Number(text("weekday")),
          startMinute: minutes(text("start")),
          endMinute: minutes(text("end")),
          location: text("location"),
          active: text("active") === "true",
        };
      }
      if (editor.action === "plan.save")
        input = {
          version: editor.version,
          reason,
          assessments: Array.from({ length: count }, (_, i) => ({
            id: text("id:" + i),
            name: text("name:" + i),
            date: text("date:" + i),
            maxScoreMinor: points(text("max:" + i)),
            weightBasisPoints: points(text("weight:" + i)),
          })),
        };
      if (editor.action === "attendance.save")
        input = {
          ...input,
          courseId: editor.courseId,
          day: editor.day,
          status: text("status"),
        };
      if (editor.action === "mark.save")
        input = {
          ...input,
          courseId: editor.courseId,
          assessmentId: editor.assessmentId,
          state: markState,
          scoreMinor: markState === "absent" ? null : points(text("score")),
        };
      if (editor.action === "results.publish")
        input = { offeringId, revision: editor.revision, reason };
      setFormError("");
      await api.command(editor.action, editor.id, input);
    } catch {
      setFormError(
        "Enter valid scores and weights with at most two decimal places. Check all required fields.",
      );
    }
  }
  function preview(courseId: string) {
    try {
      return (
        decimal(
          weightedResult(
            detail!.plan.payload,
            detail!.marks.filter((m) => m.course_id === courseId),
          ),
        ) + "%"
      );
    } catch {
      return "Incomplete";
    }
  }
  return (
    <section className="panel institution-feature">
      <div className="panel-heading">
        <div>
          <h2>
            {props.choice.workspace === "student"
              ? "My learning"
              : "Teaching and learning"}
          </h2>
          <p className="muted">
            Course timetables, attendance and reviewed results.
          </p>
        </div>
        <button
          className="secondary"
          disabled={api.busy || loading || !!api.pending}
          onClick={() => {
            api.refresh();
            setRefresh((x) => x + 1);
          }}
        >
          Refresh learning
        </button>
      </div>
      {api.error && (
        <p role="alert" className="alert">
          {api.error}
        </p>
      )}
      {formError && (
        <p role="alert" className="alert">
          {formError}
        </p>
      )}
      {api.pending && !api.busy && (
        <p className="notice">
          The response was interrupted. Resolve the same request before leaving.{" "}
          <button onClick={() => void api.retry()}>Retry last request</button>
        </p>
      )}
      {(api.busy || loading) && (
        <p role="status">Contacting the teaching server...</p>
      )}
      {data && !selected && (
        <>
          <h3>Course offerings</h3>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Unit</th>
                  <th>Period / section</th>
                  <th>Campus</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.records.map((r) => (
                  <tr key={r.id}>
                    <td>{r.payload.unitName}</td>
                    <td>
                      {r.payload.periodName} / {r.payload.section} /{" "}
                      {r.payload.status}
                    </td>
                    <td>{r.payload.campusName}</td>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => {
                          setSelected(r.id);
                          setAssessment("");
                        }}
                      >
                        Open offering
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.records.length && (
            <p>
              No authorized offerings yet. Tutors need an explicit offering
              assignment; students need a course registration and linked
              account.
            </p>
          )}
          <h3>Weekly timetable</h3>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Day / time</th>
                  <th>Unit</th>
                  <th>Location</th>
                  <th>Period dates</th>
                </tr>
              </thead>
              <tbody>
                {data.timetable.map((m) => (
                  <tr key={m.id}>
                    <td>
                      {weekdays[m.weekday]} {time(m.start_minute)}–
                      {time(m.end_minute)}
                    </td>
                    <td>
                      {m.unit_name} / {m.period_name}
                    </td>
                    <td>{m.location}</td>
                    <td>
                      {m.start_date}–{m.end_date}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.timetable.length && <p>No active timetable meetings.</p>}
        </>
      )}
      {selected && !detail && !loading && (
        <button className="secondary" onClick={() => setSelected(null)}>
          Back to offerings
        </button>
      )}
      {data && detail && !editor && (
        <>
          <div className="panel-heading">
            <div>
              <h3>{detail.offering.unit_name}</h3>
              <p>
                {detail.offering.period.name} /{" "}
                {detail.offering.payload.section} /{" "}
                {detail.offering.campus_name}
              </p>
            </div>
            <button className="secondary" onClick={() => setSelected(null)}>
              Back to offerings
            </button>
          </div>
          <h3>Teaching team</h3>
          <ul>
            {detail.assignments.map((a, i) => (
              <li key={a.user_id ?? i}>
                {a.name}
                {a.active === false ? " / Assignment removed" : ""}
              </li>
            ))}
          </ul>
          {data.capabilities.configure && (
            <button
              onClick={() =>
                open({ action: "assignment.save", id: selected!, version: 0 })
              }
            >
              Manage tutor assignment
            </button>
          )}
          <h3>Timetable</h3>
          <ul>
            {detail.meetings.map((m) => (
              <li key={m.id}>
                {weekdays[m.weekday]} {time(m.start_minute)}–
                {time(m.end_minute)} / {m.location} /{" "}
                {m.active ? "Active" : "Cancelled"}{" "}
                {data.capabilities.configure && (
                  <button
                    className="text-button"
                    onClick={() =>
                      open({
                        action: "meeting.save",
                        id: m.id,
                        version: m.version,
                        meeting: m,
                      })
                    }
                  >
                    Edit meeting
                  </button>
                )}
              </li>
            ))}
          </ul>
          {data.capabilities.configure && (
            <button
              onClick={() =>
                open({
                  action: "meeting.save",
                  id: crypto.randomUUID(),
                  version: 0,
                })
              }
            >
              Add timetable meeting
            </button>
          )}
          {!data.capabilities.student && (
            <>
              <h3>Attendance and draft marking</h3>
              <div className="inline-fields">
                <label>
                  Attendance date
                  <input
                    type="date"
                    value={date}
                    max={day()}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
                <label>
                  Assessment
                  <select
                    aria-label="Assessment"
                    value={chosen}
                    onChange={(e) => setAssessment(e.target.value)}
                  >
                    <option value="">No assessment</option>
                    {detail.plan.payload.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} / {decimal(a.maxScoreMinor)} points
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Registration</th>
                      <th>Attendance</th>
                      <th>Draft score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.roster.map((r) => {
                      const a = detail.attendance.find(
                          (a) => a.course_id === r.id && a.day === date,
                        ),
                        m = detail.marks.find(
                          (m) =>
                            m.course_id === r.id && m.assessment_id === chosen,
                        );
                      return (
                        <tr key={r.id}>
                          <td>
                            {r.name}
                            <br />
                            {r.admissionNumber}
                          </td>
                          <td>{r.status}</td>
                          <td>
                            {a?.status ??
                              (r.attendanceEligible
                                ? "Unmarked"
                                : "Not enrolled on this date")}{" "}
                            {data.capabilities.mark &&
                              detail.attendanceOpen &&
                              r.attendanceEligible && (
                                <button
                                  className="text-button"
                                  onClick={() =>
                                    open({
                                      action: "attendance.save",
                                      id: a?.id ?? crypto.randomUUID(),
                                      version: a?.version ?? 0,
                                      courseId: r.id,
                                      day: date,
                                      status: a?.status,
                                    })
                                  }
                                >
                                  Mark attendance
                                </button>
                              )}
                          </td>
                          <td>
                            {m
                              ? m.state === "absent"
                                ? "Absent"
                                : decimal(m.score_minor!)
                              : "Unmarked"}{" "}
                            {chosen &&
                              !live &&
                              r.status === "registered" &&
                              data.capabilities.mark && (
                                <button
                                  className="text-button"
                                  onClick={() =>
                                    open({
                                      action: "mark.save",
                                      id: m?.id ?? crypto.randomUUID(),
                                      version: m?.version ?? 0,
                                      courseId: r.id,
                                      assessmentId: chosen,
                                      score: m?.score_minor,
                                      state: m?.state,
                                    })
                                  }
                                >
                                  Record draft score
                                </button>
                              )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <h3>Assessment plan</h3>
              <ul>
                {detail.plan.payload.map((a) => (
                  <li key={a.id}>
                    {a.name} / {a.date} / maximum {decimal(a.maxScoreMinor)} /
                    weight {decimal(a.weightBasisPoints)}%
                  </li>
                ))}
              </ul>
              {data.capabilities.configure && (
                <button
                  className="secondary"
                  disabled={!!live || !!detail.marks.length}
                  onClick={() =>
                    open({
                      action: "plan.save",
                      id: detail.offering.id,
                      version: detail.plan.version,
                    })
                  }
                >
                  Configure assessments
                </button>
              )}
              {data.capabilities.publish && !live && (
                <button
                  disabled={api.busy || !!api.pending}
                  onClick={() =>
                    open({
                      action: "results.publish",
                      id: crypto.randomUUID(),
                      version: 0,
                      revision: detail.revision,
                    })
                  }
                >
                  Review and publish results
                </button>
              )}
            </>
          )}
          {data.capabilities.student && (
            <>
              <h3>My attendance</h3>
              <ul>
                {detail.attendance.map((a) => (
                  <li key={a.id}>
                    {a.day} / {a.status}
                  </li>
                ))}
              </ul>
              {!detail.attendance.length && (
                <p>No attendance marks recorded.</p>
              )}
            </>
          )}
          <h3>
            {data.capabilities.student
              ? "My published results"
              : "Publication history"}
          </h3>
          {!detail.publications.length && (
            <p>Results have not been published.</p>
          )}
          {detail.publications.map((p) => (
            <article key={p.id} className="registration-card">
              <h3>
                {p.status === "published"
                  ? "Published results"
                  : "Withdrawn publication"}
              </h3>
              <p>
                {new Date(p.created_at).toLocaleString("en-KE")}
                {p.withdraw_reason && " / " + p.withdraw_reason}
              </p>
              {data.capabilities.student ? (
                p.payload.results.map((r) => (
                  <div key={r.courseId}>
                    <p>Weighted total</p>
                    <strong className="published-score">
                      {decimal(r.totalHundredths)}%
                    </strong>
                    <ul>
                      {p.payload.assessments.map((a) => {
                        const m = r.marks.find((m) => m.assessment_id === a.id);
                        return (
                          <li key={a.id}>
                            {a.name}:{" "}
                            {m?.state === "absent"
                              ? "Absent"
                              : decimal(m?.score_minor ?? 0)}{" "}
                            / {decimal(a.maxScoreMinor)} points /{" "}
                            {decimal(a.weightBasisPoints)}% weight
                          </li>
                        );
                      })}
                    </ul>
                    <p>{r.admissionNumber}</p>
                  </div>
                ))
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Assessment scores</th>
                        <th>Weighted total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.payload.results.map((r) => (
                        <tr key={r.courseId}>
                          <td>
                            {r.name} / {r.admissionNumber}
                          </td>
                          <td>
                            {p.payload.assessments.map((a) => {
                              const m = r.marks.find(
                                (m) => m.assessment_id === a.id,
                              );
                              return (
                                <p key={a.id}>
                                  {a.name}:{" "}
                                  {m?.state === "absent"
                                    ? "Absent"
                                    : decimal(m?.score_minor ?? 0)}{" "}
                                  / {decimal(a.maxScoreMinor)}
                                </p>
                              );
                            })}
                          </td>
                          <td>{decimal(r.totalHundredths)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {data.capabilities.publish && p.status === "published" && (
                <button
                  className="secondary"
                  onClick={() =>
                    open({
                      action: "results.withdraw",
                      id: p.id,
                      version: p.version,
                    })
                  }
                >
                  Withdraw publication
                </button>
              )}
            </article>
          ))}
        </>
      )}
      {data && detail && editor && (
        <form key={editor.action + editor.id} onSubmit={save}>
          <h3>{editor.action.replaceAll(".", " ")}</h3>
          <fieldset disabled={api.busy || loading || !!api.pending}>
            <div className="form-grid">
              {editor.action === "assignment.save" && (
                <>
                  <label>
                    Tutor
                    <select required aria-label="Tutor" name="userId">
                      <option value="">Choose...</option>
                      {data.tutors.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Assignment state
                    <select name="active">
                      <option value="true">Assigned</option>
                      <option value="false">Removed</option>
                    </select>
                  </label>
                  <p>
                    Removing an assignment removes tutor access on their next
                    request. New assignments are checked against the timetable.
                  </p>
                </>
              )}
              {editor.action === "meeting.save" && (
                <>
                  <label>
                    Weekday
                    <select
                      name="weekday"
                      defaultValue={editor.meeting?.weekday ?? 1}
                    >
                      {weekdays.slice(1).map((name, i) => (
                        <option key={name} value={i + 1}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Starts
                    <input
                      required
                      type="time"
                      name="start"
                      defaultValue={time(editor.meeting?.start_minute ?? 540)}
                    />
                  </label>
                  <label>
                    Ends
                    <input
                      required
                      type="time"
                      name="end"
                      defaultValue={time(editor.meeting?.end_minute ?? 600)}
                    />
                  </label>
                  <label>
                    Room or meeting location
                    <input
                      required
                      maxLength={150}
                      name="location"
                      defaultValue={editor.meeting?.location ?? ""}
                    />
                  </label>
                  <label>
                    Meeting state
                    <select
                      name="active"
                      defaultValue={String(editor.meeting?.active ?? true)}
                    >
                      <option value="true">Active</option>
                      <option value="false">Cancelled</option>
                    </select>
                  </label>
                </>
              )}
              {editor.action === "plan.save" && (
                <>
                  <p>
                    Weights must total 100% to publish. Once marking starts,
                    plan contents are protected. No pass threshold, letter grade
                    or progression rule is inferred.
                  </p>
                  {Array.from({ length: count }, (_, i) => {
                    const a = detail.plan.payload[i];
                    return (
                      <fieldset key={i}>
                        <legend>Assessment {i + 1}</legend>
                        <input
                          type="hidden"
                          name={"id:" + i}
                          defaultValue={a?.id ?? crypto.randomUUID()}
                        />
                        <label>
                          Name
                          <input
                            required
                            maxLength={100}
                            name={"name:" + i}
                            defaultValue={a?.name ?? ""}
                          />
                        </label>
                        <label>
                          Assessment date
                          <input
                            required
                            type="date"
                            name={"date:" + i}
                            defaultValue={a?.date ?? day()}
                          />
                        </label>
                        <label>
                          Maximum points
                          <input
                            required
                            inputMode="decimal"
                            name={"max:" + i}
                            defaultValue={decimal(a?.maxScoreMinor ?? 10000)}
                          />
                        </label>
                        <label>
                          Weight (%)
                          <input
                            required
                            inputMode="decimal"
                            name={"weight:" + i}
                            defaultValue={decimal(
                              a?.weightBasisPoints ?? 10000,
                            )}
                          />
                        </label>
                      </fieldset>
                    );
                  })}
                  <button
                    type="button"
                    disabled={count >= 30}
                    onClick={() => setCount((x) => x + 1)}
                  >
                    Add assessment
                  </button>
                  <button
                    type="button"
                    disabled={!count}
                    onClick={() => setCount((x) => x - 1)}
                  >
                    Remove last assessment
                  </button>
                </>
              )}
              {editor.action === "attendance.save" && (
                <>
                  <p>
                    Attendance for {editor.day}. Unmarked students are not
                    assumed present.
                  </p>
                  <label>
                    Status
                    <select
                      required
                      name="status"
                      aria-label="Attendance status"
                      defaultValue={editor.status ?? ""}
                    >
                      <option value="">Choose...</option>
                      {["present", "absent", "late", "excused"].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {editor.action === "mark.save" && (
                <>
                  <label>
                    Score state
                    <select
                      value={markState}
                      onChange={(e) => setMarkState(e.target.value)}
                    >
                      <option value="scored">Scored</option>
                      <option value="absent">Absent (zero contribution)</option>
                    </select>
                  </label>
                  {markState === "scored" && (
                    <label>
                      Score
                      <input
                        required
                        inputMode="decimal"
                        name="score"
                        defaultValue={
                          editor.score == null ? "" : decimal(editor.score)
                        }
                      />
                    </label>
                  )}
                  <p>
                    Draft scores are hidden from students until an administrator
                    publishes the reviewed results.
                  </p>
                </>
              )}
              {editor.action === "results.publish" && (
                <>
                  <p>
                    Review all current registrations and assessment weights
                    before publishing. Every assessment needs a score or an
                    explicit absence. Totals are percentages, without an
                    inferred pass/fail decision.
                  </p>
                  <ul>
                    {detail.plan.payload.map((a) => (
                      <li key={a.id}>
                        {a.name}: {decimal(a.weightBasisPoints)}%
                      </li>
                    ))}
                  </ul>
                  <ul>
                    {detail.roster
                      .filter(
                        (r) =>
                          r.status === "registered" &&
                          r.programStatus === "active" &&
                          r.active,
                      )
                      .map((r) => (
                        <li key={r.id}>
                          {r.name}: {preview(r.id)}
                        </li>
                      ))}
                  </ul>
                  <label>
                    <input required type="checkbox" />I reviewed the roster,
                    weights and draft marks.
                  </label>
                </>
              )}
              {editor.action === "results.withdraw" && (
                <p>
                  This removes this publication from student views and permits
                  corrected marks. The original snapshot remains in
                  administrative history. Publish a new reviewed snapshot after
                  correction.
                </p>
              )}
              <label>
                Reason
                <textarea required maxLength={2000} name="reason" />
              </label>
            </div>
            <div className="feature-actions">
              <button>Confirm teaching change</button>
              <button
                type="button"
                className="secondary"
                onClick={() => setEditor(null)}
              >
                Cancel
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
