import { useFeedback } from "../lib/notifications";
import { useConfirm } from "../components/ConfirmationProvider";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { request, ApiError, errorMessage, courseImageUrl, type Choice } from "../lib/api";
import { photoForUpload } from "../lib/photo";
import { formatKES } from "../domain/finance.js";
import {
  COURSE_COLORS,
  courseCardStyle,
  hundredths,
  kesMinorOrZero,
  percent,
  type Course,
  type CourseColor,
} from "../lib/courses";

type Draft = {
  id: string;
  version: number;
  name: string;
  description: string;
  duration: string;
  fee: string;
  color: CourseColor;
  exams: { id: string; name: string; weight: string }[];
  // The saved cover's version, and a newly chosen photo or "remove" until the course is saved.
  image: number | null;
  cover: { file: File; preview: string } | "remove" | null;
};
type Command = {
  operationId: string;
  action: string;
  subjectId: string;
  version: number;
  input: unknown;
};
const blankExam = () => ({ id: crypto.randomUUID(), name: "", weight: "" });
const feeText = (minor: number) =>
  `${Math.floor(minor / 100)}${minor % 100 ? "." + String(minor % 100).padStart(2, "0") : ""}`;

export function Courses({
  choice,
  csrf,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
}) {
  const confirm = useConfirm();
  const [courses, setCourses] = useState<Course[] | null>(null),
    [canManage, setCanManage] = useState(false),
    [filter, setFilter] = useState<"active" | "archived">("active"),
    [search, setSearch] = useState(""),
    [openId, setOpenId] = useState<string | null>(null),
    [draft, setDraft] = useState<Draft | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useFeedback(error, notice);
  const dialog = useRef<HTMLDialogElement>(null),
    detailDialog = useRef<HTMLDialogElement>(null),
    pending = useRef<Command | null>(null);
  const q = new URLSearchParams({
    schoolId: choice.schoolId,
    workspace: choice.workspace,
    legacy: String(choice.legacy),
  }).toString();
  function failure(e: unknown) {
    setError(errorMessage(e));
    if (e instanceof ApiError && [401, 403, 423].includes(e.status))
      onAccessDenied();
  }
  async function load(signal?: AbortSignal) {
    const r = await request<{ courses: Course[]; canManage: boolean }>(
      "/web/courses?" + q,
      { signal: signal ?? AbortSignal.timeout(15000) },
    );
    setCourses(r.courses);
    setCanManage(r.canManage);
  }
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    void load(AbortSignal.any([c.signal, AbortSignal.timeout(15000)]))
      .catch((e) => {
        if (!c.signal.aborted) failure(e);
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [q]);
  useEffect(() => {
    if (openId && !detailDialog.current?.open)
      detailDialog.current?.showModal();
    if (!openId && detailDialog.current?.open) detailDialog.current.close();
  }, [openId]);
  useEffect(() => {
    if (draft && !dialog.current?.open) dialog.current?.showModal();
    if (!draft && dialog.current?.open) dialog.current.close();
  }, [draft]);
  // Retries reuse the operation ID, so an uncertain save is never applied twice.
  async function send<T>(command: Omit<Command, "operationId">) {
    const same =
      pending.current &&
      JSON.stringify({ ...pending.current, operationId: "" }) ===
        JSON.stringify({ ...command, operationId: "" });
    const body: Command = same
      ? pending.current!
      : { ...command, operationId: crypto.randomUUID() };
    pending.current = body;
    try {
      const result = await request<T>("/web/courses/commands?" + q, {
        method: "POST",
        csrf,
        body,
        signal: AbortSignal.timeout(15000),
      });
      pending.current = null;
      return result;
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) pending.current = null;
      throw e;
    }
  }
  function edit(course?: Course) {
    setError("");
    setNotice("");
    setDraft(
      course
        ? {
            id: course.id,
            version: course.version,
            name: course.name,
            description: course.description,
            duration: course.duration,
            fee: feeText(course.feeMinor),
            color: course.color,
            exams: course.exams.map((e) => ({
              ...e,
              weight: String(e.weight),
            })),
            image: course.image,
            cover: null,
          }
        : {
            id: crypto.randomUUID(),
            version: 0,
            name: "",
            description: "",
            duration: "",
            fee: "",
            color: "blue",
            exams: [blankExam()],
            image: null,
            cover: null,
          },
    );
  }
  // A chosen photo's preview is released when it is replaced or the dialog closes.
  const preview = draft?.cover && draft.cover !== "remove" ? draft.cover.preview : null;
  useEffect(() => (preview ? () => URL.revokeObjectURL(preview) : undefined), [preview]);
  const coverUrl = (courseId: string, version: number | null) =>
    version ? courseImageUrl(choice.schoolId, courseId, version) : null;
  const weights = draft?.exams.map((e) => hundredths(e.weight)) ?? [],
    weightsValid = weights.every((w) => w !== null && w > 0);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft || !weightsValid) return;
    let feeMinor: number;
    try {
      feeMinor = kesMinorOrZero(draft.fee);
    } catch {
      setError("Enter the fee in KSH with at most two decimal places.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await send<{ course: Course }>({
        action: draft.version ? "course.update" : "course.create",
        subjectId: draft.id,
        version: draft.version,
        input: {
          name: draft.name,
          description: draft.description,
          duration: draft.duration,
          feeMinor,
          color: draft.color,
          exams: draft.exams.map((x, i) => ({
            id: x.id,
            name: x.name,
            weight: weights[i]! / 100,
          })),
        },
      });
      // The cover is saved once the course exists; a failed upload leaves the course saved.
      let coverError: unknown = null;
      if (draft.cover) {
        const cover = draft.cover;
        try {
          await request("/web/courses/image?" + q, {
            method: "POST",
            csrf,
            body: {
              operationId: crypto.randomUUID(),
              courseId: draft.id,
              image: cover === "remove" ? null : await photoForUpload(cover.file, 1600, "COURSE_IMAGE_TOO_LARGE"),
            },
            signal: AbortSignal.timeout(60000),
          });
        } catch (e) {
          coverError = e;
        }
      }
      setDraft(null);
      setNotice(
        draft.version
          ? `${r.course.name} was updated. Student grades now use the new exam scheme.`
          : `${r.course.name} was created.`,
      );
      if (coverError) failure(coverError);
      await load();
    } catch (e) {
      failure(e);
    } finally {
      setBusy(false);
    }
  }
  async function lifecycle(course: Course) {
    const archive = course.status === "active";
    if (
      archive &&
      !(await confirm({
        title: "Archive course?",
        message: `Are you sure you want to archive ${course.name}? It stops accepting enrollments and results; existing records are kept.`,
        confirmLabel: "Archive course",
        cancelLabel: "Keep course",
        variant: "danger",
      }))
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await send({
        action: archive ? "course.archive" : "course.restore",
        subjectId: course.id,
        version: course.version,
        input: null,
      });
      setNotice(`${course.name} was ${archive ? "archived" : "restored"}.`);
      await load();
    } catch (e) {
      failure(e);
    } finally {
      setBusy(false);
    }
  }
  const term = search.trim().toLowerCase();
  const inStatus = (courses ?? []).filter((c) => c.status === filter);
  // Filters as the user types, within the selected Active/Archived tab.
  const visible = term
    ? inStatus.filter((c) =>
        [c.name, c.description, c.duration].some((s) =>
          s.toLowerCase().includes(term),
        ),
      )
    : inStatus;
  const openCourse = courses?.find((c) => c.id === openId) ?? null;
  const counts = {
    active: (courses ?? []).filter((c) => c.status === "active").length,
    archived: (courses ?? []).filter((c) => c.status === "archived").length,
  };
  return (
    <section
      className="institution-feature courses-feature"
      aria-label="Courses"
    >
      <div className="courses-toolbar">
        <div className="course-search-group" role="search">
          <input
            type="search"
            className="course-search"
            aria-label="Search courses"
            placeholder="Search courses by name, description or duration"
            maxLength={200}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {/* Results already filter while typing; the button is for layout and familiarity. */}
          <button type="button">Search course</button>
        </div>
        <div>
          <div
            className="course-filter"
            role="group"
            aria-label="Filter courses"
          >
            {(["active", "archived"] as const).map((key) => (
              <button
                key={key}
                type="button"
                className="secondary"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {key === "active" ? "Active" : "Archived"}
                <span className="course-filter-count">{counts[key]}</span>
              </button>
            ))}
          </div>
          {canManage && (
            <button disabled={busy} onClick={() => edit()}>
              + Add course
            </button>
          )}
        </div>
      </div>
      {!courses && (
        <p role="status">
          {busy ? "Loading courses…" : "Courses could not be loaded."}
        </p>
      )}
      {courses && !visible.length && term && inStatus.length > 0 && (
        <div className="panel courses-empty">
          <h2>No matching courses</h2>
          <p className="text-secondary">
            No {filter} course matches “{search.trim()}”.
          </p>
          <button type="button" className="secondary" onClick={() => setSearch("")}>
            Clear search
          </button>
        </div>
      )}
      {courses && !inStatus.length && (
        <div className="panel courses-empty">
          <h2>
            {filter === "active" ? "No active courses" : "No archived courses"}
          </h2>
          <p className="text-secondary">
            {filter === "archived"
              ? "Archived courses appear here. Restore one to take enrollments and results again."
              : canManage
                ? "Add a course, with its fee, duration and exam scheme."
                : "Courses will appear here once an administrator adds them."}
          </p>
        </div>
      )}
      <ul className="course-grid" aria-label="Course list">
        {visible.map((course) => (
          <li key={course.id} className="course-card">
            {course.image && (
              <img
                className="course-cover"
                src={coverUrl(course.id, course.image)!}
                alt=""
                loading="lazy"
              />
            )}
            <div
              className="course-card-banner"
              style={courseCardStyle(course.color)}
            >
              {course.status === "archived" && (
                <span className="course-badge">Archived</span>
              )}
              <h2>{course.name}</h2>
              <p>{course.duration || "Flexible duration"}</p>
            </div>
            <div className="course-card-body">
              {course.description && (
                <p className="course-description">{course.description}</p>
              )}
              <dl className="course-facts">
                <div>
                  <dt>Fee</dt>
                  <dd>{formatKES(course.feeMinor)}</dd>
                </div>
                <div>
                  <dt>Students</dt>
                  <dd>{course.enrolled}</dd>
                </div>
              </dl>
              <ul
                className="course-exams"
                aria-label={course.name + " exam scheme"}
              >
                {course.exams.map((exam) => (
                  <li key={exam.id}>
                    {exam.name} <strong>{percent(exam.weight)}</strong>
                  </li>
                ))}
              </ul>
              <div className="course-actions">
                <button
                  onClick={() => {
                    setError("");
                    setNotice("");
                    setOpenId(course.id);
                  }}
                >
                  Open course
                </button>
                {canManage && course.status === "active" && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => edit(course)}
                  >
                    Edit
                  </button>
                )}
                {canManage && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => void lifecycle(course)}
                  >
                    {course.status === "active" ? "Archive" : "Restore"}
                  </button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
      <dialog
        ref={detailDialog}
        className="web-dialog course-detail-dialog"
        aria-label="Course details"
        onClose={() => setOpenId(null)}
      >
        {openCourse && (
          <CourseDetail
            course={openCourse}
            cover={coverUrl(openCourse.id, openCourse.image)}
            onClose={() => detailDialog.current?.close()}
          />
        )}
      </dialog>
      <dialog
        ref={dialog}
        className="web-dialog course-dialog"
        aria-label={draft?.version ? "Edit course" : "Add new course"}
        onClose={() => setDraft(null)}
      >
        {draft && (
          <form onSubmit={(e) => void save(e)}>
            <header className="course-dialog-header">
              <h2>{draft.version ? "Edit Course" : "Add New Course"}</h2>
              <button
                type="button"
                className="text-button"
                aria-label="Close"
                onClick={() => setDraft(null)}
              >
                ✕
              </button>
            </header>
            <label>
              Course Name
              <input
                value={draft.name}
                maxLength={120}
                required
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              Description
              <textarea
                value={draft.description}
                maxLength={2000}
                rows={4}
                onChange={(e) =>
                  setDraft({ ...draft, description: e.target.value })
                }
              />
            </label>
            <div className="form-grid">
              <label>
                Duration
                <input
                  value={draft.duration}
                  maxLength={60}
                  placeholder="e.g. 5 weeks"
                  onChange={(e) =>
                    setDraft({ ...draft, duration: e.target.value })
                  }
                />
              </label>
              <label>
                Fee (KSH)
                <input
                  value={draft.fee}
                  inputMode="decimal"
                  placeholder="0"
                  pattern="(0|[1-9]\d{0,10})(\.\d{1,2})?"
                  onChange={(e) => setDraft({ ...draft, fee: e.target.value })}
                />
              </label>
            </div>
            <label>
              Card Color
              <select
                value={draft.color}
                onChange={(e) =>
                  setDraft({ ...draft, color: e.target.value as CourseColor })
                }
              >
                {Object.entries(COURSE_COLORS).map(([key, c]) => (
                  <option key={key} value={key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <CoverField
              current={
                draft.cover === "remove"
                  ? null
                  : (draft.cover?.preview ?? coverUrl(draft.id, draft.image))
              }
              onChoose={(file) =>
                setDraft({
                  ...draft,
                  cover: { file, preview: URL.createObjectURL(file) },
                })
              }
              onRemove={() =>
                setDraft({ ...draft, cover: draft.image ? "remove" : null })
              }
            />
            <fieldset className="course-scheme">
              <legend>
                <span>Exam Scheme</span>
                <button
                  type="button"
                  disabled={draft.exams.length >= 20}
                  onClick={() =>
                    setDraft({ ...draft, exams: [...draft.exams, blankExam()] })
                  }
                >
                  + Add Exam
                </button>
              </legend>
              {draft.exams.map((exam, i) => (
                <div className="course-scheme-row" key={exam.id}>
                  <input
                    aria-label={`Exam ${i + 1} name`}
                    placeholder="Exam Name"
                    value={exam.name}
                    maxLength={100}
                    required
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        exams: draft.exams.map((x) =>
                          x.id === exam.id ? { ...x, name: e.target.value } : x,
                        ),
                      })
                    }
                  />
                  <input
                    aria-label={`Exam ${i + 1} weight percent`}
                    placeholder="Weight %"
                    inputMode="decimal"
                    value={exam.weight}
                    required
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        exams: draft.exams.map((x) =>
                          x.id === exam.id
                            ? { ...x, weight: e.target.value }
                            : x,
                        ),
                      })
                    }
                  />
                  <button
                    type="button"
                    className="text-button"
                    aria-label={`Remove exam ${i + 1}`}
                    disabled={draft.exams.length === 1}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        exams: draft.exams.filter((x) => x.id !== exam.id),
                      })
                    }
                  >
                    ✕
                  </button>
                </div>
              ))}
              <p
                className={
                  weightsValid ? "text-secondary" : "course-weight-warning"
                }
                role="status"
              >
                {weightsValid
                  ? "Each exam has its own weight. A student's final grade is the weighted average of their exam scores."
                  : "Give each exam a weight between 0.01% and 100%."}
              </p>
              {draft.version > 0 && (
                <p className="text-secondary">
                  Changing weights recalculates every student's grade. Exams
                  that already have recorded scores cannot be removed.
                </p>
              )}
            </fieldset>
            {/* Toasts render beneath an open modal, so form errors also show here. */}
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            <footer className="course-dialog-footer">
              <button
                type="button"
                className="secondary"
                onClick={() => setDraft(null)}
              >
                Cancel
              </button>
              <button disabled={busy || !weightsValid}>
                {busy
                  ? "Saving…"
                  : draft.version
                    ? "Save Changes"
                    : "Add Course"}
              </button>
            </footer>
          </form>
        )}
      </dialog>
    </section>
  );
}

// The cover photo in the course form: shown wide like on the card, replaced or removed on save.
function CoverField({
  current,
  onChoose,
  onRemove,
}: {
  current: string | null;
  onChoose: (file: File) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="course-cover-field">
      <span className="course-cover-label">Cover Photo</span>
      {current ? (
        <img className="course-cover" src={current} alt="Course cover" />
      ) : (
        <button
          type="button"
          className="course-cover-empty"
          onClick={() => input.current?.click()}
        >
          Add a cover photo
          <span>JPEG, PNG or WebP. Wide photos look best.</span>
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onChoose(file);
        }}
      />
      {current && (
        <div className="course-cover-actions">
          <button
            type="button"
            className="secondary"
            onClick={() => input.current?.click()}
          >
            Change photo
          </button>
          <button type="button" className="secondary" onClick={onRemove}>
            Remove
          </button>
        </div>
      )}
    </div>
  );
}

// Read-only course view.
function CourseDetail({
  course,
  cover,
  onClose,
}: {
  course: Course;
  cover: string | null;
  onClose: () => void;
}) {
  const active = course.status === "active";
  return (
    <div className="course-detail">
      {cover && <img className="course-cover course-detail-cover" src={cover} alt="" />}
      <header
        className="course-detail-banner"
        style={courseCardStyle(course.color)}
      >
        <div>
          {!active && <span className="course-badge">Archived</span>}
          <h2>{course.name}</h2>
          <p>{course.duration || "Flexible duration"}</p>
        </div>
        <button className="secondary" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      {course.description && (
        <p className="course-detail-description">{course.description}</p>
      )}
      <dl className="course-facts course-summary">
        <div>
          <dt>Fee</dt>
          <dd>{formatKES(course.feeMinor)}</dd>
        </div>
        <div>
          <dt>Duration</dt>
          <dd>{course.duration || "Flexible"}</dd>
        </div>
        <div>
          <dt>Students</dt>
          <dd>{course.enrolled}</dd>
        </div>
      </dl>
      <section className="course-scheme-view" aria-label="Exam scheme">
        <h3>Exam scheme</h3>
        <ul>
          {course.exams.map((exam) => (
            <li key={exam.id}>
              <span>{exam.name}</span>
              <strong>{percent(exam.weight)}</strong>
            </li>
          ))}
        </ul>
        <p className="text-secondary">
          A student's final grade is the weighted average of their scores in
          these exams.
        </p>
      </section>
    </div>
  );
}
