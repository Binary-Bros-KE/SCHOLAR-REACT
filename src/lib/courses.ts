import { onColor } from "./theme";
import { parseKES } from "../domain/finance.js";
// KSH text to minor units, allowing zero (free courses, no upfront payment); throws if invalid.
export const kesMinorOrZero = (value: string) =>
  /^\s*(0+(\.0{1,2})?)?\s*$/.test(value) ? 0 : Number(parseKES(value));
// Course card colors are per-course data chosen by the institution, like its theme.
export const COURSE_COLORS = {
  blue: { label: "Blue", color: "#1c63b8" },
  purple: { label: "Purple", color: "#6a3d9a" },
  green: { label: "Green", color: "#17794f" },
  teal: { label: "Teal", color: "#0b7a75" },
  orange: { label: "Orange", color: "#b4520a" },
  red: { label: "Red", color: "#b3261e" },
  brown: { label: "Brown", color: "#6f4527" },
  slate: { label: "Slate", color: "#37474f" },
} as const;
export type CourseColor = keyof typeof COURSE_COLORS;
export const courseCardStyle = (color: CourseColor) => {
  const background = (COURSE_COLORS[color] ?? COURSE_COLORS.blue).color;
  return { backgroundColor: background, color: onColor(background) };
};
export type CourseExam = { id: string; name: string; weight: number };
export type Course = {
  id: string;
  version: number;
  status: "active" | "archived";
  // Cover photo version, or null when the course has none.
  image: number | null;
  name: string;
  description: string;
  duration: string;
  feeMinor: number;
  color: CourseColor;
  exams: CourseExam[];
  enrolled: number;
  completed: number;
};
// Percentages in hundredths, matching the server's validation.
export const hundredths = (value: string) => {
  const t = value.trim();
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(t)) return null;
  const h = Math.round(Number(t) * 100);
  return h <= 10000 ? h : null;
};
export const percent = (value: number | null) =>
  value === null ? "—" : `${Number.isInteger(value) ? value : value.toFixed(2)}%`;
