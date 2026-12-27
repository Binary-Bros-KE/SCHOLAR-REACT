import { useEffect, useRef, useState } from "react";
import { errorMessage, type Choice } from "../../lib/api";
import { notify } from "../../lib/notifications";
import { useConfirm } from "../../components/ConfirmationProvider";
import { StatCard, StatCards } from "../../components/Card";
import { isTone, toneStyle } from "../../lib/tones";
import { count } from "../tutor/Quizzes";
import { classroomCommand, useDialog, useLoad, when, type Learning, type Question, type Quiz, type StudentQuiz } from "../../lib/classroom";

type Taking = {
  quiz: Quiz & { questions: Question[] };
  submission: {
    answers: Record<string, number | boolean | string>;
    status: "submitted" | "marked";
    submittedAt: string;
    marks?: Record<string, number>;
    feedback?: string;
    score?: number;
    percent?: number;
  } | null;
  // A timed quiz's clock, once the student has pressed Start.
  attempt: { startedAt: string; endsAt: string } | null;
};
type Answer = number | boolean | string;

// A timed quiz started and left until its time ran out can no longer be answered.
const timeUp = (q: StudentQuiz) => Boolean(q.startedAt && q.timeLimitMinutes && Date.parse(q.startedAt) + (q.timeLimitMinutes + 2) * 60000 < Date.now());
const available = (q: StudentQuiz) => q.isOpen && !timeUp(q);

function state(q: StudentQuiz) {
  if (q.submissionStatus === "marked" && q.score !== null) return { label: `${q.percent}%`, tone: "green" as const };
  if (q.submissionStatus) return { label: q.submissionStatus === "marked" ? "Marked" : "Submitted", tone: "blue" as const };
  if (timeUp(q)) return { label: "Time up", tone: "red" as const };
  if (q.isOpen && q.startedAt) return { label: "In progress", tone: "orange" as const };
  if (q.isOpen) return { label: "To do", tone: "orange" as const };
  if (q.status === "published" && q.opensAt && new Date(q.opensAt) > new Date()) return { label: "Opens soon", tone: "slate" as const };
  return { label: "Missed", tone: "red" as const };
}

export function StudentQuizzes({ choice, csrf, onAccessDenied }: { choice: Choice; csrf: string; onAccessDenied: () => void }) {
  const [revision, setRevision] = useState(0),
    [open, setOpen] = useState<string | null>(null);
  const { data, error } = useLoad<Learning>(choice, "/web/learning", {}, revision, onAccessDenied);
  const ref = useRef<HTMLDialogElement>(null);
  useDialog(ref, Boolean(open));
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading quizzes…</p>;
  const todo = data.quizzes.filter((q) => available(q) && !q.submissionStatus),
    done = data.quizzes.filter((q) => q.submissionStatus),
    other = data.quizzes.filter((q) => !q.submissionStatus && !available(q));
  const marked = done.filter((q) => q.percent !== null);
  const average = marked.length ? Math.round(marked.reduce((n, q) => n + q.percent!, 0) / marked.length) : null;
  const card = (q: StudentQuiz) => {
    const s = state(q);
    return (
      <li key={q.id} className="classroom-quiz-card" style={toneStyle(isTone(q.courseColor) ? q.courseColor : "blue")}>
        <div>
          <strong>{q.title}</strong>
          <span className="text-secondary">
            {q.cohortName} · {count(q.questionCount, "question")} · {count(q.totalPoints, "point")}
            {q.timeLimitMinutes ? ` · ${q.timeLimitMinutes} min` : ""}
          </span>
          <span className="text-secondary">{q.submittedAt ? `Submitted ${when(q.submittedAt)}` : q.dueAt ? `Due ${when(q.dueAt)}` : "No deadline"}</span>
        </div>
        <span className="status-badge" style={toneStyle(s.tone)}>
          {s.label}
        </span>
        <button className={available(q) && !q.submissionStatus ? "" : "secondary"} onClick={() => setOpen(q.id)}>
          {available(q) && !q.submissionStatus ? (q.startedAt ? "Continue" : "Start") : "View"}
        </button>
      </li>
    );
  };
  return (
    <div className="institution-feature classroom">
      <StatCards label="Quiz summary">
        <StatCard size="compact" tone={todo.length ? "orange" : "teal"} icon="book" label="To do" value={todo.length} note={todo.length ? "Open now" : "All done"} />
        <StatCard size="compact" tone="blue" icon="check" label="Submitted" value={done.length} note={`${marked.length} with results`} />
        <StatCard size="compact" tone="purple" icon="shield" label="Average" value={average === null ? "—" : `${average}%`} note="Released results" />
      </StatCards>
      <section className="panel">
        {!data.quizzes.length ? (
          <div className="application-empty">
            <h3>No quizzes yet</h3>
            <p>Quizzes your tutor publishes appear here.</p>
          </div>
        ) : (
          <>
            {todo.length > 0 && (
              <>
                <h3 className="classroom-subheading">To do</h3>
                <ul className="classroom-quiz-list">{todo.map(card)}</ul>
              </>
            )}
            {done.length > 0 && (
              <>
                <h3 className="classroom-subheading">Submitted</h3>
                <ul className="classroom-quiz-list">{done.map(card)}</ul>
              </>
            )}
            {other.length > 0 && (
              <>
                <h3 className="classroom-subheading">Not open</h3>
                <ul className="classroom-quiz-list">{other.map(card)}</ul>
              </>
            )}
          </>
        )}
      </section>
      <dialog ref={ref} className="web-dialog application-dialog classroom-dialog" aria-label="Quiz" onClose={(e) => e.target === e.currentTarget && setOpen(null)}>
        {open && (
          <TakeQuiz
            key={open}
            choice={choice}
            csrf={csrf}
            id={open}
            onClose={() => setOpen(null)}
            onSubmitted={() => setRevision((n) => n + 1)}
          />
        )}
      </dialog>
    </div>
  );
}

function TakeQuiz({ choice, csrf, id, onClose, onSubmitted }: { choice: Choice; csrf: string; id: string; onClose: () => void; onSubmitted: () => void }) {
  const confirm = useConfirm();
  const [revision, setRevision] = useState(0);
  const { data, error } = useLoad<Taking>(choice, "/web/learning/quiz", { id }, revision, () => {});
  const [answers, setAnswers] = useState<Record<string, Answer>>({}),
    [busy, setBusy] = useState(false),
    [formError, setFormError] = useState("");
  const left = useTimeLeft(data?.submission ? null : (data?.attempt?.endsAt ?? null));
  async function start() {
    if (busy) return;
    setBusy(true);
    try {
      await classroomCommand(choice, csrf, { action: "quiz.start", input: { quizId: id } });
      setRevision((n) => n + 1);
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  // When time runs out the answers so far are sent without asking.
  async function submit(timeUp = false) {
    if (!data || busy) return;
    const missing = data.quiz.questions.filter((q) => answers[q.id] === undefined || answers[q.id] === "").length;
    if (
      !timeUp &&
      !(await confirm({
        title: "Submit your answers?",
        message: missing ? `${missing} question${missing === 1 ? " is" : "s are"} unanswered. You can't change answers after submitting.` : "You can't change answers after submitting.",
        confirmLabel: "Submit",
      }))
    )
      return;
    setBusy(true);
    setFormError("");
    try {
      const r = await classroomCommand<{ status: string }>(choice, csrf, { action: "quiz.submit", input: { quizId: id, answers } });
      notify.success(
        (timeUp ? "Time's up. Your answers were submitted. " : "Submitted. ") +
          (r.status === "marked" ? "Your result shows once your tutor releases it." : "Your tutor will mark the written answers."),
      );
      onSubmitted();
      setRevision((n) => n + 1);
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    if (left === 0) void submitRef.current(true);
  }, [left]);
  const quiz = data?.quiz,
    sub = data?.submission;
  const timed = Boolean(quiz?.timeLimitMinutes);
  const waiting = Boolean(quiz?.isOpen && !sub && timed && !data?.attempt);
  const taking = Boolean(quiz?.isOpen && !sub && (!timed || data?.attempt) && left !== 0);
  return (
    <div className="classroom-dialog-body">
      <header className="course-dialog-header">
        <div>
          <h2>{quiz?.title ?? "Quiz"}</h2>
          {quiz && (
            <p className="text-secondary">
              {count(quiz.questionCount, "question")} · {count(quiz.totalPoints, "point")}
              {quiz.timeLimitMinutes ? ` · ${quiz.timeLimitMinutes} min limit` : ""}
              {quiz.dueAt ? ` · due ${when(quiz.dueAt)}` : ""}
            </p>
          )}
        </div>
        {taking && left !== null && (
          <span className={"classroom-timer" + (left <= 60 ? " is-ending" : "")} role="timer" aria-label="Time left">
            {clock(left)}
          </span>
        )}
        <button type="button" className="text-button" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !quiz ? (
        <p role="status">Loading quiz…</p>
      ) : (
        <>
          {quiz.instructions && <p className="classroom-instructions">{quiz.instructions}</p>}
          {sub && (
            <div className={sub.score !== undefined ? "classroom-result" : "classroom-notice"}>
              {sub.score !== undefined ? (
                <>
                  <strong>
                    {sub.score}/{quiz.totalPoints} · {sub.percent}%
                  </strong>
                  {sub.feedback && <p>Feedback: {sub.feedback}</p>}
                </>
              ) : (
                <span>
                  Submitted {when(sub.submittedAt)}. {sub.status === "marked" ? "Your result shows once your tutor releases it." : "Your tutor is marking it."}
                </span>
              )}
            </div>
          )}
          {waiting && (
            <div className="classroom-notice classroom-start">
              <p>
                You have <strong>{quiz.timeLimitMinutes} minutes</strong> from when you press Start. The clock keeps running if you close this window, and your answers are
                sent automatically when time runs out.
              </p>
              <button type="button" disabled={busy} onClick={() => void start()}>
                {busy ? "Starting…" : "Start quiz"}
              </button>
            </div>
          )}
          {!sub && !quiz.isOpen && <p className="classroom-notice">{quiz.status === "closed" || (quiz.dueAt && new Date(quiz.dueAt) < new Date()) ? "This quiz is closed." : "This quiz isn't open yet."}</p>}
          <ol className="classroom-questions">
            {quiz.questions.map((q, i) => {
              const value = sub ? sub.answers[q.id] : answers[q.id];
              const set = (v: Answer) => setAnswers({ ...answers, [q.id]: v });
              const mark = sub?.marks?.[q.id];
              return (
                <li key={q.id} className="classroom-question">
                  <div className="classroom-question-head">
                    <strong>
                      {i + 1}. {q.prompt}
                    </strong>
                    <span className="text-secondary">{mark !== undefined ? `${mark}/${q.points}` : `${q.points} pt${q.points === 1 ? "" : "s"}`}</span>
                  </div>
                  {q.type === "choice" && (
                    <div className="classroom-choices" role="radiogroup" aria-label={`Question ${i + 1}`}>
                      {q.options!.map((o, k) => (
                        <label
                          key={k}
                          className={[
                            "classroom-choice",
                            value === k ? "is-selected" : "",
                            q.answer !== undefined && q.answer === k ? "is-right" : "",
                            q.answer !== undefined && value === k && q.answer !== k ? "is-wrong" : "",
                          ].join(" ")}
                        >
                          <input type="radio" name={q.id} disabled={!taking} checked={value === k} onChange={() => set(k)} />
                          {o}
                        </label>
                      ))}
                    </div>
                  )}
                  {q.type === "truefalse" && (
                    <div className="classroom-choices classroom-choices-row" role="radiogroup" aria-label={`Question ${i + 1}`}>
                      {[true, false].map((v) => (
                        <label
                          key={String(v)}
                          className={[
                            "classroom-choice",
                            value === v ? "is-selected" : "",
                            q.answer !== undefined && q.answer === v ? "is-right" : "",
                            q.answer !== undefined && value === v && q.answer !== v ? "is-wrong" : "",
                          ].join(" ")}
                        >
                          <input type="radio" name={q.id} disabled={!taking} checked={value === v} onChange={() => set(v)} />
                          {v ? "True" : "False"}
                        </label>
                      ))}
                    </div>
                  )}
                  {q.type === "short" &&
                    (taking ? (
                      <textarea rows={4} maxLength={4000} aria-label={`Answer to question ${i + 1}`} value={String(value ?? "")} onChange={(e) => set(e.target.value)} />
                    ) : (
                      <p className="classroom-answer">{value ? String(value) : <em>No answer</em>}</p>
                    ))}
                </li>
              );
            })}
          </ol>
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <div className="application-actions">
            <button type="button" className="secondary" onClick={onClose}>
              {taking ? "Cancel" : "Close"}
            </button>
            {taking && (
              <button type="button" disabled={busy} onClick={() => void submit()}>
                {busy ? "Submitting…" : "Submit answers"}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// Seconds until `endsAt`, ticking every second; null when there is no clock.
function useTimeLeft(endsAt: string | null) {
  const seconds = () => (endsAt ? Math.max(0, Math.ceil((Date.parse(endsAt) - Date.now()) / 1000)) : null);
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    setLeft(seconds());
    if (!endsAt) return;
    const timer = setInterval(() => setLeft(seconds()), 1000);
    return () => clearInterval(timer);
  }, [endsAt]);
  return left;
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
