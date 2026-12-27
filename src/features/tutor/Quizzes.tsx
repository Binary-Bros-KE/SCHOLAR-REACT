import { useEffect, useRef, useState, type FormEvent } from "react";
import { errorMessage, type Choice } from "../../lib/api";
import { notify } from "../../lib/notifications";
import { useConfirm } from "../../components/ConfirmationProvider";
import { StatCard, StatCards } from "../../components/Card";
import { toneStyle } from "../../lib/tones";
import {
  QUIZ_TONES,
  classroomCommand,
  useDialog,
  useLoad,
  when,
  type Overview,
  type Question,
  type QuestionType,
  type Quiz,
} from "../../lib/classroom";

type Submission = {
  id: string;
  studentId: string;
  name: string;
  admissionNumber: string;
  status: "submitted" | "marked";
  score: number | null;
  percent: number | null;
  submittedAt: string;
  startedAt: string | null;
  version: number;
};
type QuizView = { quiz: Quiz & { questions: Question[] }; submissions: Submission[]; waiting: { id: string; name: string; admissionNumber: string }[] };
type Draft = {
  id?: string;
  version?: number;
  cohortId: string;
  title: string;
  instructions: string;
  opensAt: string;
  dueAt: string;
  timeLimit: string;
  questions: Question[];
};
// Minutes and seconds between starting and submitting a timed quiz.
const taken = (from: string, to: string) => {
  const seconds = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));
  return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`;
};
export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const STATUS_LABELS = { draft: "Draft", published: "Open", closed: "Closed" };
const TYPE_LABELS: Record<QuestionType, string> = { choice: "Multiple choice", truefalse: "True / false", short: "Written answer" };
// <input type="datetime-local"> works in local time without a zone.
const toLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromLocal = (value: string) => (value ? new Date(value).toISOString() : null);
const blank = (type: QuestionType): Question => ({
  id: crypto.randomUUID(),
  type,
  prompt: "",
  points: type === "short" ? 5 : 1,
  ...(type === "choice" ? { options: ["", ""], answer: 0 } : type === "truefalse" ? { answer: true } : { answer: "" }),
});

export function Quizzes({ choice, csrf, onAccessDenied }: { choice: Choice; csrf: string; onAccessDenied: () => void }) {
  const [revision, setRevision] = useState(0),
    [open, setOpen] = useState<string | null>(null),
    [draft, setDraft] = useState<Draft | null>(null);
  const { data, error } = useLoad<Overview>(choice, "/web/classroom", {}, revision, onAccessDenied);
  const viewRef = useRef<HTMLDialogElement>(null),
    formRef = useRef<HTMLDialogElement>(null);
  useDialog(viewRef, Boolean(open));
  useDialog(formRef, Boolean(draft));
  const reload = () => setRevision((n) => n + 1);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading quizzes…</p>;
  const cohorts = data.cohorts.filter((c) => c.status === "active");
  const quizzes = data.quizzes;
  const toMark = quizzes.reduce((n, q) => n + (q.toMark ?? 0), 0);
  return (
    <div className="institution-feature applications-feature classroom">
      <StatCards label="Quiz summary">
        <StatCard size="compact" tone="green" icon="book" label="Open now" value={quizzes.filter((q) => q.isOpen).length} note="Students can answer" />
        <StatCard size="compact" tone="slate" icon="grid" label="Drafts" value={quizzes.filter((q) => q.status === "draft").length} note="Not visible to students" />
        <StatCard size="compact" tone={toMark ? "orange" : "teal"} icon="shield" label="To mark" value={toMark} note="Written answers" />
        <StatCard size="compact" tone="purple" icon="users" label="Submissions" value={quizzes.reduce((n, q) => n + (q.submissions ?? 0), 0)} note="Across all quizzes" />
      </StatCards>
      <section className="panel">
        <div className="application-list-heading">
          <h2>Quizzes</h2>
          <button
            disabled={!cohorts.length}
            onClick={() => setDraft({ cohortId: cohorts[0]?.id ?? "", title: "", instructions: "", opensAt: "", dueAt: "", timeLimit: "", questions: [blank("choice")] })}
          >
            + New quiz
          </button>
        </div>
        {!quizzes.length ? (
          <div className="application-empty">
            <h3>No quizzes yet</h3>
            <p>{cohorts.length ? "Create a quiz for one of your cohorts. Choice questions mark themselves." : "You need an assigned cohort first."}</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="application-table classroom-table">
              <thead>
                <tr>
                  <th>Quiz</th>
                  <th>Status</th>
                  <th>Due</th>
                  <th>Answered</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {quizzes.map((q) => (
                  <tr key={q.id}>
                    <td data-label="Quiz">
                      <strong>{q.title}</strong>
                      <span>
                        {q.cohortName} · {count(q.questionCount, "question")} · {q.totalPoints} pts
                      </span>
                    </td>
                    <td data-label="Status">
                      <span className="status-badge" style={toneStyle(q.status === "published" && !q.isOpen ? "yellow" : QUIZ_TONES[q.status])}>
                        {q.status === "published" && !q.isOpen ? (q.dueAt && new Date(q.dueAt) < new Date() ? "Past due" : "Scheduled") : STATUS_LABELS[q.status]}
                      </span>
                      {q.resultsReleased && <span className="roles-badge">Results out</span>}
                    </td>
                    <td data-label="Due">{when(q.dueAt)}</td>
                    <td data-label="Answered">
                      {q.submissions}/{q.students}
                      {q.toMark ? <span className="classroom-count"> · {q.toMark} to mark</span> : null}
                    </td>
                    <td>
                      <button className="secondary" onClick={() => setOpen(q.id)}>
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <dialog ref={viewRef} className="web-dialog application-dialog classroom-dialog" aria-label="Quiz" onClose={(e) => e.target === e.currentTarget && setOpen(null)}>
        {open && (
          <QuizDetail
            key={open + revision}
            choice={choice}
            csrf={csrf}
            id={open}
            onClose={() => setOpen(null)}
            onChanged={reload}
            onEdit={(q) => {
              setDraft({
                id: q.id,
                version: q.version,
                cohortId: q.cohortId,
                title: q.title,
                instructions: q.instructions,
                opensAt: toLocal(q.opensAt),
                dueAt: toLocal(q.dueAt),
                timeLimit: q.timeLimitMinutes ? String(q.timeLimitMinutes) : "",
                questions: q.questions,
              });
            }}
          />
        )}
      </dialog>
      <dialog ref={formRef} className="web-dialog application-dialog classroom-dialog" aria-label={draft?.id ? "Edit quiz" : "New quiz"} onClose={(e) => e.target === e.currentTarget && setDraft(null)}>
        {draft && (
          <QuizBuilder
            choice={choice}
            csrf={csrf}
            draft={draft}
            cohorts={cohorts}
            onChange={setDraft}
            onClose={() => setDraft(null)}
            onSaved={(id) => {
              setDraft(null);
              reload();
              setOpen(id);
            }}
          />
        )}
      </dialog>
    </div>
  );
}

function QuizBuilder({
  choice,
  csrf,
  draft,
  cohorts,
  onChange,
  onClose,
  onSaved,
}: {
  choice: Choice;
  csrf: string;
  draft: Draft;
  cohorts: Overview["cohorts"];
  onChange: (d: Draft) => void;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false),
    [formError, setFormError] = useState("");
  const setQuestion = (i: number, q: Question) => onChange({ ...draft, questions: draft.questions.map((x, j) => (j === i ? q : x)) });
  const move = (i: number, by: number) => {
    const qs = [...draft.questions];
    [qs[i], qs[i + by]] = [qs[i + by], qs[i]];
    onChange({ ...draft, questions: qs });
  };
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError("");
    try {
      const input = {
        title: draft.title.trim(),
        instructions: draft.instructions.trim(),
        opensAt: fromLocal(draft.opensAt),
        dueAt: fromLocal(draft.dueAt),
        timeLimitMinutes: draft.timeLimit.trim() ? Number(draft.timeLimit) : null,
        questions: draft.questions.map((q) => ({ ...q, prompt: q.prompt.trim(), ...(q.options ? { options: q.options.map((o) => o.trim()) } : {}) })),
      };
      const r = await classroomCommand<{ id: string }>(
        choice,
        csrf,
        draft.id ? { action: "quiz.update", id: draft.id, version: draft.version, input } : { action: "quiz.create", input: { cohortId: draft.cohortId, ...input } },
      );
      notify.success(draft.id ? "Quiz saved." : "Quiz saved as a draft. Publish it when you're ready.");
      onSaved(r.id);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const total = draft.questions.reduce((n, q) => n + (q.points || 0), 0);
  return (
    <form className="classroom-dialog-body" onSubmit={(e) => void save(e)}>
      <header className="course-dialog-header">
        <h2>{draft.id ? "Edit quiz" : "New quiz"}</h2>
        <button type="button" className="text-button" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      <div className="form-grid">
        <label>
          <span>Title</span>
          <input required maxLength={120} value={draft.title} placeholder="e.g. Espresso basics check" onChange={(e) => onChange({ ...draft, title: e.target.value })} />
        </label>
        <label>
          <span>Cohort</span>
          <select required disabled={Boolean(draft.id)} value={draft.cohortId} onChange={(e) => onChange({ ...draft, cohortId: e.target.value })}>
            {draft.id && !cohorts.some((c) => c.id === draft.cohortId) && <option value={draft.cohortId}>This cohort</option>}
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Opens</span>
          <input type="datetime-local" value={draft.opensAt} onChange={(e) => onChange({ ...draft, opensAt: e.target.value })} />
          <small className="text-secondary">Leave empty to open when published.</small>
        </label>
        <label>
          <span>Due</span>
          <input type="datetime-local" value={draft.dueAt} min={draft.opensAt || undefined} onChange={(e) => onChange({ ...draft, dueAt: e.target.value })} />
          <small className="text-secondary">Leave empty for no deadline.</small>
        </label>
        <label>
          <span>Time limit (minutes)</span>
          <input
            type="number"
            min={1}
            max={600}
            step={1}
            inputMode="numeric"
            value={draft.timeLimit}
            placeholder="No limit"
            onChange={(e) => onChange({ ...draft, timeLimit: e.target.value })}
          />
          <small className="text-secondary">The clock starts when a student presses Start and keeps running if they close the page.</small>
        </label>
        <label className="classroom-wide">
          <span>Instructions</span>
          <textarea rows={2} maxLength={2000} value={draft.instructions} placeholder="Shown to students before they start" onChange={(e) => onChange({ ...draft, instructions: e.target.value })} />
        </label>
      </div>
      <ol className="classroom-questions">
        {draft.questions.map((q, i) => (
          <li key={q.id} className="classroom-question">
            <div className="classroom-question-head">
              <strong>
                {i + 1}. {TYPE_LABELS[q.type]}
              </strong>
              <label className="classroom-points">
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  aria-label={`Points for question ${i + 1}`}
                  value={q.points}
                  onChange={(e) => setQuestion(i, { ...q, points: Number(e.target.value) })}
                />
                pts
              </label>
              <span className="classroom-question-tools">
                <button type="button" className="text-button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button type="button" className="text-button" aria-label="Move down" disabled={i === draft.questions.length - 1} onClick={() => move(i, 1)}>
                  ↓
                </button>
                <button
                  type="button"
                  className="text-button danger-text"
                  aria-label={`Remove question ${i + 1}`}
                  disabled={draft.questions.length === 1}
                  onClick={() => onChange({ ...draft, questions: draft.questions.filter((_, j) => j !== i) })}
                >
                  Remove
                </button>
              </span>
            </div>
            <textarea
              required
              rows={2}
              maxLength={1000}
              aria-label={`Question ${i + 1}`}
              placeholder="Type the question"
              value={q.prompt}
              onChange={(e) => setQuestion(i, { ...q, prompt: e.target.value })}
            />
            {q.type === "choice" && (
              <div className="classroom-options" role="radiogroup" aria-label="Correct answer">
                {q.options!.map((o, k) => (
                  <div key={k} className={q.answer === k ? "classroom-option is-correct" : "classroom-option"}>
                    <input type="radio" name={`answer-${q.id}`} aria-label={`Option ${k + 1} is correct`} checked={q.answer === k} onChange={() => setQuestion(i, { ...q, answer: k })} />
                    <input
                      required
                      maxLength={300}
                      aria-label={`Option ${k + 1}`}
                      placeholder={`Option ${k + 1}`}
                      value={o}
                      onChange={(e) => setQuestion(i, { ...q, options: q.options!.map((x, j) => (j === k ? e.target.value : x)) })}
                    />
                    <button
                      type="button"
                      className="text-button"
                      aria-label={`Remove option ${k + 1}`}
                      disabled={q.options!.length <= 2}
                      onClick={() => {
                        const options = q.options!.filter((_, j) => j !== k);
                        const answer = Number(q.answer);
                        setQuestion(i, { ...q, options, answer: answer === k ? 0 : answer > k ? answer - 1 : answer });
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
                {q.options!.length < 8 && (
                  <button type="button" className="text-button" onClick={() => setQuestion(i, { ...q, options: [...q.options!, ""] })}>
                    + Add option
                  </button>
                )}
                <small className="text-secondary">Select the correct option.</small>
              </div>
            )}
            {q.type === "truefalse" && (
              <div className="classroom-truefalse" role="radiogroup" aria-label="Correct answer">
                {[true, false].map((v) => (
                  <button key={String(v)} type="button" className="secondary" aria-pressed={q.answer === v} onClick={() => setQuestion(i, { ...q, answer: v })}>
                    {v ? "True" : "False"}
                  </button>
                ))}
                <small className="text-secondary">The correct answer.</small>
              </div>
            )}
            {q.type === "short" && (
              <textarea
                rows={2}
                maxLength={1000}
                aria-label={`Model answer for question ${i + 1}`}
                placeholder="Model answer (optional, only you see it while marking)"
                value={String(q.answer ?? "")}
                onChange={(e) => setQuestion(i, { ...q, answer: e.target.value })}
              />
            )}
          </li>
        ))}
      </ol>
      <div className="classroom-add-question">
        <span className="text-secondary">Add a question:</span>
        {(Object.keys(TYPE_LABELS) as QuestionType[]).map((t) => (
          <button key={t} type="button" className="secondary" disabled={draft.questions.length >= 100} onClick={() => onChange({ ...draft, questions: [...draft.questions, blank(t)] })}>
            + {TYPE_LABELS[t]}
          </button>
        ))}
      </div>
      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}
      <div className="application-actions">
        <span className="text-secondary classroom-total">
          {count(draft.questions.length, "question")} · {count(total, "point")}
        </span>
        <button type="button" className="secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save quiz"}
        </button>
      </div>
    </form>
  );
}

function QuizDetail({
  choice,
  csrf,
  id,
  onClose,
  onChanged,
  onEdit,
}: {
  choice: Choice;
  csrf: string;
  id: string;
  onClose: () => void;
  onChanged: () => void;
  onEdit: (q: QuizView["quiz"]) => void;
}) {
  const confirm = useConfirm();
  const [revision, setRevision] = useState(0),
    [marking, setMarking] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const { data, error } = useLoad<QuizView>(choice, "/web/classroom/quiz", { id }, revision, () => {});
  async function act(action: string, input: Record<string, unknown>, done: string) {
    if (!data || busy) return;
    setBusy(true);
    try {
      const r = await classroomCommand<{ deleted?: boolean }>(choice, csrf, { action, id, version: data.quiz.version, input });
      notify.success(done);
      onChanged();
      if (r.deleted) onClose();
      else setRevision((n) => n + 1);
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (marking && data)
    return (
      <Marking
        choice={choice}
        csrf={csrf}
        id={marking}
        onBack={() => setMarking(null)}
        onSaved={() => {
          setMarking(null);
          setRevision((n) => n + 1);
          onChanged();
        }}
      />
    );
  const q = data?.quiz;
  return (
    <div className="classroom-dialog-body">
      <header className="course-dialog-header">
        <div>
          <h2>{q?.title ?? "Quiz"}</h2>
          {q && (
            <p className="text-secondary">
              {q.cohortName} · {count(q.questions.length, "question")} · {count(q.totalPoints, "point")} · {q.dueAt ? `due ${when(q.dueAt)}` : "no deadline"}
              {q.timeLimitMinutes ? ` · ${q.timeLimitMinutes} min limit` : ""}
            </p>
          )}
        </div>
        <button type="button" className="text-button" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data || !q ? (
        <p role="status">Loading quiz…</p>
      ) : (
        <>
          <div className="classroom-quiz-actions">
            <span className="status-badge" style={toneStyle(QUIZ_TONES[q.status])}>
              {STATUS_LABELS[q.status]}
            </span>
            {q.status !== "published" && (
              <button disabled={busy} onClick={() => void act("quiz.publish", {}, q.status === "draft" ? "Quiz published to students." : "Quiz reopened.")}>
                {q.status === "draft" ? "Publish to students" : "Reopen"}
              </button>
            )}
            {q.status === "published" && (
              <button className="secondary" disabled={busy} onClick={() => void act("quiz.close", {}, "Quiz closed. No more answers are accepted.")}>
                Close quiz
              </button>
            )}
            {q.status !== "draft" && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => void act("quiz.release", { released: !q.resultsReleased }, q.resultsReleased ? "Results hidden from students." : "Results released to students.")}
              >
                {q.resultsReleased ? "Hide results" : "Release results"}
              </button>
            )}
            {!data.submissions.length && (
              <>
                <button className="secondary" disabled={busy} onClick={() => onEdit(q)}>
                  Edit
                </button>
                <button
                  className="secondary danger-text"
                  disabled={busy}
                  onClick={async () => {
                    if (await confirm({ title: "Delete this quiz?", message: "Its questions will be removed.", confirmLabel: "Delete quiz", variant: "danger" }))
                      void act("quiz.delete", {}, "Quiz deleted.");
                  }}
                >
                  Delete
                </button>
              </>
            )}
          </div>
          {q.status === "draft" && <p className="classroom-notice">Students can't see this quiz until you publish it.</p>}
          <h3 className="classroom-subheading">Submissions ({data.submissions.length})</h3>
          {data.submissions.length ? (
            <div className="table-scroll">
              <table className="application-table classroom-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Submitted</th>
                    {q.timeLimitMinutes ? <th>Time taken</th> : null}
                    <th>Score</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.submissions.map((s) => (
                    <tr key={s.id}>
                      <td data-label="Student">
                        <strong>{s.name}</strong>
                        <span>{s.admissionNumber}</span>
                      </td>
                      <td data-label="Submitted">{when(s.submittedAt)}</td>
                      {q.timeLimitMinutes ? <td data-label="Time taken">{s.startedAt ? taken(s.startedAt, s.submittedAt) : "—"}</td> : null}
                      <td data-label="Score">
                        {s.status === "marked" ? (
                          `${s.score}/${q.totalPoints} · ${s.percent}%`
                        ) : (
                          <span className="status-badge" style={toneStyle("orange")}>
                            To mark
                          </span>
                        )}
                      </td>
                      <td>
                        <button className={s.status === "marked" ? "secondary" : ""} onClick={() => setMarking(s.id)}>
                          {s.status === "marked" ? "Review" : "Mark"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="classroom-empty-line">No answers yet.</p>
          )}
          {data.waiting.length > 0 && (
            <>
              <h3 className="classroom-subheading">Not answered ({data.waiting.length})</h3>
              <p className="text-secondary">{data.waiting.map((w) => w.name).join(", ")}</p>
            </>
          )}
        </>
      )}
    </div>
  );
}

type SubmissionView = {
  submission: { id: string; name: string; answers: Record<string, unknown>; marks: Record<string, number>; feedback: string; status: string; score: number | null; version: number };
  quiz: Quiz & { questions: Question[] };
};
function Marking({ choice, csrf, id, onBack, onSaved }: { choice: Choice; csrf: string; id: string; onBack: () => void; onSaved: () => void }) {
  const { data, error } = useLoad<SubmissionView>(choice, "/web/classroom/submission", { id }, 0, () => {});
  const [marks, setMarks] = useState<Record<string, number>>({}),
    [feedback, setFeedback] = useState(""),
    [busy, setBusy] = useState(false),
    [formError, setFormError] = useState("");
  useEffect(() => {
    if (!data) return;
    setMarks(data.submission.marks);
    setFeedback(data.submission.feedback);
  }, [data]);
  async function save() {
    if (!data || busy) return;
    setBusy(true);
    setFormError("");
    try {
      const written = Object.fromEntries(
        data.quiz.questions.filter((q) => q.type === "short" && data.submission.answers[q.id] && Number.isInteger(marks[q.id])).map((q) => [q.id, marks[q.id]]),
      );
      const r = await classroomCommand<{ marked: boolean }>(choice, csrf, { action: "submission.mark", id, version: data.submission.version, input: { marks: written, feedback } });
      notify.success(r.marked ? "Marks saved." : "Saved. Some written answers still need marks.");
      onSaved();
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const total = data ? data.quiz.questions.reduce((n, q) => n + (marks[q.id] ?? 0), 0) : 0;
  return (
    <div className="classroom-dialog-body">
      <header className="course-dialog-header">
        <div>
          <button type="button" className="text-button" onClick={onBack}>
            ‹ Back to submissions
          </button>
          <h2>{data?.submission.name ?? "Submission"}</h2>
          {data && (
            <p className="text-secondary">
              {data.quiz.title} · {total}/{data.quiz.totalPoints} points
            </p>
          )}
        </div>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p role="status">Loading answers…</p>
      ) : (
        <>
          <ol className="classroom-questions">
            {data.quiz.questions.map((q, i) => {
              const a = data.submission.answers[q.id];
              const shown =
                a === undefined ? null : q.type === "choice" ? q.options![a as number] : q.type === "truefalse" ? (a ? "True" : "False") : String(a);
              const right = q.type === "choice" ? q.options![q.answer as number] : q.type === "truefalse" ? (q.answer ? "True" : "False") : String(q.answer ?? "");
              const correct = q.type !== "short" && a === q.answer;
              return (
                <li key={q.id} className="classroom-question">
                  <div className="classroom-question-head">
                    <strong>
                      {i + 1}. {q.prompt}
                    </strong>
                    <span className="text-secondary">{q.points} pt{q.points === 1 ? "" : "s"}</span>
                  </div>
                  <p className={`classroom-answer${q.type === "short" ? "" : correct ? " is-right" : " is-wrong"}`}>
                    {shown ?? <em>No answer</em>}
                  </p>
                  {q.type !== "short" ? (
                    <p className="text-secondary">
                      {correct ? `Correct · ${q.points}/${q.points}` : `Correct answer: ${right} · 0/${q.points}`}
                    </p>
                  ) : (
                    <div className="classroom-mark">
                      {right && <p className="text-secondary">Model answer: {right}</p>}
                      {shown ? (
                        <label>
                          <span>Points</span>
                          <input
                            type="number"
                            min={0}
                            max={q.points}
                            step={1}
                            value={marks[q.id] ?? ""}
                            onChange={(e) => setMarks({ ...marks, [q.id]: e.target.value === "" ? NaN : Number(e.target.value) })}
                          />
                          <span className="text-secondary">of {q.points}</span>
                        </label>
                      ) : (
                        <p className="text-secondary">Unanswered · 0/{q.points}</p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <label className="classroom-feedback">
            <span>Feedback for the student</span>
            <textarea rows={3} maxLength={2000} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
          </label>
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <div className="application-actions">
            <button type="button" className="secondary" onClick={onBack}>
              Back
            </button>
            <button type="button" disabled={busy} onClick={() => void save()}>
              {busy ? "Saving…" : "Save marks"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
