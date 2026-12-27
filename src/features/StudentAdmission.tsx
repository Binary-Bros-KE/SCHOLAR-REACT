import { useEffect, useRef, useState, type FormEvent } from "react";
import { scheduleText, type Schedule } from "../lib/cohorts";
import { useFeedback } from "../lib/notifications";
import { request, ApiError, errorMessage, type Choice } from "../lib/api";
import { formatKES } from "../domain/finance.js";
import { kesMinorOrZero } from "../lib/courses";
import { methodDetails, type PaymentMethod } from "../lib/payment-methods";

type FormData = {
  academicYear: number;
  today: string;
  courses: { id: string; name: string; duration: string; feeMinor: number }[];
  abbreviation: string | null;
  nextNumber: number;
  cohorts: {
    id: string;
    name: string;
    courseId: string;
    schedule: Schedule;
    tutorName: string | null;
    students: number;
    capacity: number | null;
    startDate?: string | null;
  }[];
  // Active methods from System → Payment methods.
  paymentMethods: PaymentMethod[];
};
const blank = (today: string, paymentMethod = "") => ({
  courseId: "",
  cohortId: "",
  admissionDate: today,
  cohortStartDate: "",
  upfrontFee: "0",
  paymentMethod,
  transactionCode: "",
  firstName: "",
  lastName: "",
  gender: "",
  birthDate: "",
  religion: "",
  nationality: "",
  email: "",
  phone: "",
  nationalId: "",
  emergencyFirstName: "",
  emergencyLastName: "",
  emergencyRelation: "",
  emergencyPhone: "",
});
type Draft = ReturnType<typeof blank>;
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
// Mirrors the server's [ABBR]-[MON]-[COUNT] format; the real number is assigned on save.
const admissionNumberPreview = (abbreviation: string, date: string, count: number) =>
  `${abbreviation}-${MONTHS[Number(date.slice(5, 7)) - 1] ?? "MON"}-${String(count).padStart(4, "0")}`;

export function StudentAdmission({
  choice,
  csrf,
  onAccessDenied,
  onOpenCourses,
  onOpenInstitution,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
  onOpenCourses?: () => void;
  onOpenInstitution?: () => void;
}) {
  const [data, setData] = useState<FormData | null>(null),
    [draft, setDraft] = useState<Draft | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useFeedback(error, notice);
  // A retried submission reuses its operation ID, so a student is never admitted twice.
  const pending = useRef<{ operationId: string; body: string } | null>(null);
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
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    request<FormData>("/web/student-admissions/form?" + q, {
      signal: AbortSignal.any([c.signal, AbortSignal.timeout(15000)]),
    })
      .then((r) => {
        setData(r);
        setDraft(blank(r.today, r.paymentMethods[0]?.id));
      })
      .catch((e) => {
        if (!c.signal.aborted) failure(e);
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [q]);
  const set = (key: keyof Draft) => (e: { target: { value: string } }) =>
    setDraft((d) => (d ? { ...d, [key]: e.target.value } : d));
  const course = data?.courses.find((c) => c.id === draft?.courseId);
  const courseCohorts = (data?.cohorts ?? []).filter((c) => c.courseId === draft?.courseId);
  const method = data?.paymentMethods.find((m) => m.id === draft?.paymentMethod);
  // A reference is asked for only when the method needs one and a fee is being paid.
  const feeEntered = Boolean(draft && Number(draft.upfrontFee) > 0);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft || !data) return;
    let upfrontFeeMinor: number;
    try {
      upfrontFeeMinor = kesMinorOrZero(draft.upfrontFee);
    } catch {
      setError("Enter the upfront fee in KSH with at most two decimal places.");
      return;
    }
    const admission = {
      courseId: draft.courseId,
      // Optional: leave empty to place the student in a cohort later.
      ...(draft.cohortId ? { cohortId: draft.cohortId } : {}),
      admissionDate: draft.admissionDate,
      cohortStartDate: draft.cohortStartDate,
      upfrontFeeMinor,
      paymentMethod: draft.paymentMethod,
      transactionCode: method?.referenceRequired ? draft.transactionCode : "",
      firstName: draft.firstName,
      lastName: draft.lastName,
      gender: draft.gender,
      birthDate: draft.birthDate,
      religion: draft.religion,
      nationality: draft.nationality,
      email: draft.email,
      phone: draft.phone,
      nationalId: draft.nationalId,
      emergencyContact: {
        firstName: draft.emergencyFirstName,
        lastName: draft.emergencyLastName,
        relation: draft.emergencyRelation,
        phone: draft.emergencyPhone,
      },
    };
    const body = JSON.stringify(admission);
    if (pending.current?.body !== body)
      pending.current = { operationId: crypto.randomUUID(), body };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await request<{
        name: string;
        admissionNumber: string;
        course: string;
        cohort: string | null;
        login?: "created" | "email-in-use";
        receiptNumber?: string | null;
      }>("/web/student-admissions/commands?" + q, {
        method: "POST",
        csrf,
        body: { operationId: pending.current.operationId, admission },
        signal: AbortSignal.timeout(15000),
      });
      pending.current = null;
      setNotice(
        `${r.name} was admitted as ${r.admissionNumber} and enrolled in ${r.course}. ` +
          (r.receiptNumber ? `Fee recorded in Finance as receipt ${r.receiptNumber}. ` : "") +
          (r.cohort ? `Placed in ${r.cohort}. ` : "") +
          (r.login === "email-in-use"
            ? "This email already has a School Desk login, so no new login was created; the student signs in with their existing password."
            : "They can sign in now with their email, using their phone number as the password."),
      );
      setDraft(blank(data.today, data.paymentMethods[0]?.id));
      setData({
        ...data,
        nextNumber: Number(r.admissionNumber.split("-").pop()) + 1,
        // Keep places-left accurate for the next admission.
        cohorts: data.cohorts.map((c) => (c.id === admission.cohortId ? { ...c, students: c.students + 1 } : c)),
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) pending.current = null;
      failure(e);
    } finally {
      setBusy(false);
    }
  }
  if (!data || !draft)
    return (
      <section className="institution-feature">
        <p role="status">
          {busy ? "Loading admission form…" : "The admission form could not be loaded."}
        </p>
      </section>
    );
  if (!data.courses.length)
    return (
      <section className="institution-feature">
        <div className="panel courses-empty">
          <h2>No courses to admit into</h2>
          <p className="text-secondary">
            Students are admitted into a course. Add an active course first.
          </p>
          {onOpenCourses && <button onClick={onOpenCourses}>Go to Courses</button>}
        </div>
      </section>
    );
  const field = (
    label: string,
    key: keyof Draft,
    props: Record<string, unknown> = {},
  ) => (
    <label>
      <span>
        {label}
        {props.required ? <span className="required-mark" aria-hidden="true"> *</span> : null}
      </span>
      <input value={draft[key]} onChange={set(key)} disabled={busy} {...props} />
    </label>
  );
  return (
    <form
      className="institution-feature admission-form"
      aria-label="Student admission"
      onSubmit={(e) => void submit(e)}
    >
      <div className="admission-toolbar">
        <p className="text-secondary">
          Register a student and enroll them in a course in one step.
        </p>
        <button disabled={busy || !data.abbreviation}>
          {busy ? "Registering…" : "Register student"}
        </button>
      </div>
      {!data.abbreviation && (
        <div className="notice admission-setup">
          <span>
            Admission numbers are generated as [ABBR]-[MONTH]-[COUNT], for
            example ARB-JAN-0001. Set your institution&apos;s abbreviation in
            System → Institution first.
          </span>
          {onOpenInstitution && (
            <button type="button" onClick={onOpenInstitution}>
              Set up institution
            </button>
          )}
        </div>
      )}
      <section className="panel admission-section" aria-labelledby="admission-academic">
        <h2 id="admission-academic">Academic Information</h2>
        <div className="admission-grid">
          <label>
            Academic Year
            <input value={`${data.academicYear} [Jan-Dec]`} readOnly />
          </label>
          <label>
            <span>
              Course<span className="required-mark" aria-hidden="true"> *</span>
            </span>
            <select
              value={draft.courseId}
              onChange={(e) => setDraft({ ...draft, courseId: e.target.value, cohortId: "" })}
              required
              disabled={busy}
            >
              <option value="">Select Course</option>
              {data.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Cohort (optional)
            <select
              value={draft.cohortId}
              disabled={busy || !draft.courseId}
              onChange={(e) => setDraft({ ...draft, cohortId: e.target.value })}
            >
              <option value="">
                {!draft.courseId
                  ? "Choose a course first"
                  : courseCohorts.length
                    ? "Assign later"
                    : "No cohorts for this course yet"}
              </option>
              {courseCohorts.map((c) => {
                const full = Boolean(c.capacity && c.students >= c.capacity);
                return (
                  <option key={c.id} value={c.id} disabled={full}>
                    {c.name} · {scheduleText(c.schedule)}
                    {full ? " · full" : c.capacity ? ` · ${c.capacity - c.students} places left` : ""}
                  </option>
                );
              })}
            </select>
          </label>
          <label>
            Duration
            <input value={course?.duration ?? ""} readOnly placeholder="From the course" />
          </label>
          <label>
            Course Fee (KSH)
            <input
              value={course ? formatKES(course.feeMinor) : ""}
              readOnly
              placeholder="From the course"
            />
          </label>
          <label>
            Admission Number
            <input
              value={
                data.abbreviation
                  ? admissionNumberPreview(
                      data.abbreviation,
                      draft.admissionDate,
                      data.nextNumber,
                    )
                  : "Institution abbreviation not set"
              }
              readOnly
              title="Generated when the student is registered"
            />
          </label>
          {field("Admission Date", "admissionDate", {
            type: "date",
            required: true,
            max: data.today,
          })}
          {field("Start Date (Cohort)", "cohortStartDate", { type: "date" })}
          {field("Upfront Fee (KSH)", "upfrontFee", {
            inputMode: "decimal",
            pattern: "(0|[1-9]\\d{0,10})(\\.\\d{1,2})?",
          })}
          <label>
            <span>
              Payment Method<span className="required-mark" aria-hidden="true"> *</span>
            </span>
            <select value={draft.paymentMethod} onChange={set("paymentMethod")} disabled={busy} required>
              {!data.paymentMethods.length && <option value="">No payment methods — add one in Payment methods</option>}
              {data.paymentMethods.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            {method && methodDetails(method) && <small className="text-secondary">Pay to {methodDetails(method)}</small>}
          </label>
          {method?.referenceRequired &&
            field("Payment Reference", "transactionCode", {
              maxLength: 40,
              required: feeEntered,
              placeholder: "e.g. QGH7XXXXXX",
            })}
        </div>
      </section>
      <section className="panel admission-section" aria-labelledby="admission-personal">
        <h2 id="admission-personal">Personal Information</h2>
        <div className="admission-grid">
          {field("First Name", "firstName", { required: true, maxLength: 100 })}
          {field("Last Name", "lastName", { required: true, maxLength: 100 })}
          <label>
            <span>
              Gender<span className="required-mark" aria-hidden="true"> *</span>
            </span>
            <select value={draft.gender} onChange={set("gender")} required disabled={busy}>
              <option value="">Select Gender</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </label>
          {field("Date of Birth", "birthDate", {
            type: "date",
            required: true,
            max: data.today,
          })}
          <label>
            Religion
            <select value={draft.religion} onChange={set("religion")} disabled={busy}>
              <option value="">Select Religion</option>
              <option value="christian">Christian</option>
              <option value="muslim">Muslim</option>
              <option value="hindu">Hindu</option>
              <option value="other">Other</option>
              <option value="undisclosed">Prefer not to say</option>
            </select>
          </label>
          {field("Nationality", "nationality", { maxLength: 60 })}
        </div>
      </section>
      <section className="panel admission-section" aria-labelledby="admission-contact">
        <h2 id="admission-contact">Contact Information</h2>
        <div className="admission-grid admission-grid-2">
          {field("Email Address", "email", { type: "email", required: true })}
          {field("Phone Number", "phone", {
            type: "tel",
            required: true,
            placeholder: "+2547XXXXXXXX",
          })}
          {field("National ID/Passport No", "nationalId", {
            required: true,
            maxLength: 30,
          })}
        </div>
      </section>
      <section className="panel admission-section" aria-labelledby="admission-emergency">
        <h2 id="admission-emergency">Emergency Contact Person</h2>
        <div className="admission-grid admission-grid-2">
          {field("First Name", "emergencyFirstName", { required: true, maxLength: 100 })}
          {field("Last Name", "emergencyLastName", { required: true, maxLength: 100 })}
          {field("Relation", "emergencyRelation", { required: true, maxLength: 60 })}
          {field("Phone Number", "emergencyPhone", { type: "tel", required: true })}
        </div>
      </section>
      <div className="admission-footer">
        <button disabled={busy || !data.abbreviation}>
          {busy ? "Registering…" : "Register student"}
        </button>
      </div>
    </form>
  );
}
