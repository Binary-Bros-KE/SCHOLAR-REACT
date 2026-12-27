import { useEffect, useState, type RefObject } from "react";
import { request, errorMessage, ApiError, type Choice } from "./api";
import { contextQuery } from "./staff";
import type { Cohort } from "./cohorts";

export type Lesson = {
  id: string;
  cohortId: string;
  cohortName: string;
  courseColor: string | null;
  lessonDate: string;
  startTime: string;
  endTime: string;
  topic: string;
  notes: string;
  status: "planned" | "taught" | "cancelled";
  attendanceTakenAt: string | null;
  version: number;
  attended?: number;
  recorded?: number;
  attendance?: AttendanceStatus | null;
};
export type AttendanceStatus = "present" | "late" | "absent" | "excused";
export type QuestionType = "choice" | "truefalse" | "short";
export type Question = {
  id: string;
  type: QuestionType;
  prompt: string;
  points: number;
  options?: string[];
  answer?: number | boolean | string;
};
export type Quiz = {
  id: string;
  cohortId: string;
  cohortName: string;
  courseColor: string | null;
  title: string;
  instructions: string;
  totalPoints: number;
  questionCount: number;
  opensAt: string | null;
  dueAt: string | null;
  // Minutes a student has from pressing Start; null for no limit.
  timeLimitMinutes: number | null;
  status: "draft" | "published" | "closed";
  resultsReleased: boolean;
  isOpen: boolean;
  version: number;
  createdAt: string;
  questions?: Question[];
  submissions?: number;
  toMark?: number;
  students?: number;
};
export type Exam = { id: string; name: string; weight: number };
export type Grade = { recorded: number; total: number; complete: boolean; finalScore: number | null; provisionalScore: number | null };
export type Overview = {
  tutor: { name: string; linked: boolean };
  today: string;
  cohorts: Cohort[];
  lessons: Lesson[];
  quizzes: Quiz[];
  attendance: { attended: number; recorded: number };
};
// The student's view: their cohorts, lessons with their own attendance, quizzes and results.
export type StudentQuiz = Quiz & {
  submissionStatus: "submitted" | "marked" | null;
  submittedAt: string | null;
  startedAt: string | null;
  score: number | null;
  percent: number | null;
};
export type Learning = {
  student: { name: string; admissionNumber: string };
  today: string;
  cohorts: Cohort[];
  lessons: Lesson[];
  attendance: { attended: number; absent: number; recorded: number };
  quizzes: StudentQuiz[];
  results: { courseId: string; courseName: string; courseColor: string | null; exams: (Exam & { score: number | null })[]; grade: Grade }[];
};

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  excused: "Excused",
};
// Status tones, shared by badges across the classroom pages.
export const ATTENDANCE_TONES = { present: "green", late: "yellow", absent: "red", excused: "slate" } as const;
export const LESSON_TONES = { planned: "blue", taught: "green", cancelled: "slate" } as const;
export const QUIZ_TONES = { draft: "slate", published: "green", closed: "purple" } as const;

export const rate = (attended: number, recorded: number) => (recorded ? Math.round((attended / recorded) * 100) : null);
export const longDay = (iso: string) =>
  new Date(iso + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
export const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// The Monday of the week holding a date.
export const weekStart = (iso: string) => addDays(iso, -((new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7));

// Loads a classroom endpoint and reloads when `revision` or the params change.
export function useLoad<T>(choice: Choice, path: string, params: Record<string, string>, revision: number, onAccessDenied: () => void) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState("");
  const key = new URLSearchParams(params).toString();
  useEffect(() => {
    const c = new AbortController();
    setError("");
    request<T>(`${path}?${contextQuery(choice)}${key ? "&" + key : ""}`, { signal: c.signal })
      .then(setData)
      .catch((e) => {
        if (c.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status)) onAccessDenied();
      });
    return () => c.abort();
  }, [choice.schoolId, choice.workspace, path, key, revision]);
  return { data, error };
}

export type Command = { action: string; id?: string; version?: number; input: Record<string, unknown> };
// Each call is one attempt with its own operation ID.
export const classroomCommand = <T>(choice: Choice, csrf: string, command: Command) =>
  request<T>(`/web/${choice.workspace === "student" ? "learning" : "classroom"}/commands?` + contextQuery(choice), {
    method: "POST",
    csrf,
    body: { operationId: crypto.randomUUID(), ...command },
  });

// Native dialogs opened and closed from React state.
export function useDialog(ref: RefObject<HTMLDialogElement | null>, open: boolean) {
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open && ref.current?.open) ref.current.close();
  }, [ref, open]);
}
