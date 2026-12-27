export type Schedule = { label: string; days: string[]; startTime: string; endTime: string };
export type Cohort = {
  id: string;
  name: string;
  courseId: string;
  courseName: string;
  courseColor: string | null;
  tutorId: string | null;
  tutorName: string | null;
  schedule: Schedule;
  startDate: string | null;
  endDate: string | null;
  capacity: number | null;
  status: "active" | "archived";
  version: number;
  students: number;
};
export const DAYS = [
  ["mon", "Mon"],
  ["tue", "Tue"],
  ["wed", "Wed"],
  ["thu", "Thu"],
  ["fri", "Fri"],
  ["sat", "Sat"],
  ["sun", "Sun"],
] as const;
// Common timetables, so most cohorts are a click away.
export const SCHEDULE_PRESETS: Schedule[] = [
  { label: "Morning", days: ["mon", "tue", "wed", "thu", "fri"], startTime: "08:00", endTime: "12:00" },
  { label: "Afternoon", days: ["mon", "tue", "wed", "thu", "fri"], startTime: "13:00", endTime: "17:00" },
  { label: "Evening", days: ["mon", "tue", "wed", "thu", "fri"], startTime: "17:30", endTime: "20:30" },
  { label: "Weekend", days: ["sat", "sun"], startTime: "09:00", endTime: "15:00" },
];
// "Mon–Fri" for a run of three or more days, otherwise "Mon, Wed, Sat".
export function daysText(days: string[]) {
  const order = DAYS.map(([d]) => d),
    idx = days.map((d) => order.indexOf(d as (typeof order)[number])).sort((a, b) => a - b);
  const name = (i: number) => DAYS[i][1];
  if (idx.length >= 3 && idx.every((v, i) => i === 0 || v === idx[i - 1] + 1))
    return `${name(idx[0])}–${name(idx[idx.length - 1])}`;
  return idx.map(name).join(", ");
}
const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
};
export const timeText = (s: Schedule) => `${clock(s.startTime)}–${clock(s.endTime)}`;
export const scheduleText = (s: Schedule) => `${s.label ? s.label + " · " : ""}${daysText(s.days)} · ${timeText(s)}`;
