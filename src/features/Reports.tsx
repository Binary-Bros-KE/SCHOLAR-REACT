import { useState } from "react";
import type { Choice } from "../lib/api";
import { StatCard, StatCards } from "../components/Card";
import { rate, useLoad } from "../lib/classroom";
import { kes, type FeeRow } from "../lib/fees";

// Oversight → Reports: fees, attendance, results, admissions and graduates, each table
// downloadable as a CSV file that opens in Excel.
type Data = {
  generatedAt: string;
  today: string;
  fees: {
    byCourse: { course: string; students: number; owing: number; feeMinor: string; paidMinor: string; balanceMinor: string }[];
    months: { month: string; amountMinor: string; payments: number }[];
    methods: { method: string; payments: number; amountMinor: string }[];
    owing: FeeRow[];
  };
  attendance: {
    since: string;
    cohorts: { id: string; name: string; status: string; courseName: string; taught: number; missingRegister: number; recorded: number; attended: number; absent: number }[];
    low: { id: string; name: string; admissionNumber: string; cohort: string; recorded: number; attended: number }[];
  };
  results: {
    id: string;
    name: string;
    status: string;
    courseName: string;
    students: number;
    complete: number;
    average: number | null;
    lowest: number | null;
    highest: number | null;
    below50: number;
    exams: { name: string; weight: number; recorded: number; average: number | null }[];
  }[];
  admissions: { months: { month: string; applications: number; admitted: number; rejected: number }[]; byCourse: { course: string; admitted: number; thisYear: number }[] };
  graduates: { course: string; year: number; graduates: number; average: number | null }[];
};
type Cell = string | number | null;
type Column<T> = { label: string; value: (row: T) => Cell; csv?: (row: T) => Cell; align?: "right" };
const TABS = ["Fees", "Attendance", "Results", "Admissions", "Graduates"] as const;
type Tab = (typeof TABS)[number];
const monthName = (m: string) => new Date(m + "-01T00:00:00").toLocaleDateString(undefined, { month: "short", year: "numeric" });
const minorToShillings = (m: string) => (Number(m) / 100).toFixed(2);

function download(name: string, columns: Column<any>[], rows: any[]) {
  const quote = (x: Cell) => {
    const s = x === null || x === undefined ? "" : String(x);
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const csv = [columns.map((c) => quote(c.label)), ...rows.map((r) => columns.map((c) => quote((c.csv ?? c.value)(r))))].map((l) => l.join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Table<T>({ title, note, file, columns, rows, empty }: { title: string; note?: string; file: string; columns: Column<T>[]; rows: T[]; empty: string }) {
  return (
    <section className="panel report-section">
      <header className="report-head">
        <div>
          <h3>{title}</h3>
          {note && <p className="text-secondary">{note}</p>}
        </div>
        <button type="button" className="secondary" disabled={!rows.length} onClick={() => download(file, columns as Column<any>[], rows)}>
          Download CSV
        </button>
      </header>
      {!rows.length ? (
        <p className="classroom-empty-line">{empty}</p>
      ) : (
        <div className="table-scroll">
          <table className="application-table classroom-table report-table">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.label} className={c.align === "right" ? "report-number" : undefined}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {columns.map((c) => (
                    <td key={c.label} data-label={c.label} className={c.align === "right" ? "report-number" : undefined}>
                      {c.value(r) ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function Reports({ choice, onAccessDenied }: { choice: Choice; onAccessDenied: () => void }) {
  const [tab, setTab] = useState<Tab>("Fees"),
    [revision, setRevision] = useState(0);
  const { data, error } = useLoad<Data>(choice, "/web/reports", {}, revision, onAccessDenied);
  return (
    <div className="institution-feature applications-feature classroom reports-feature">
      <div className="report-tabs">
        <div className="course-filter" role="tablist" aria-label="Reports">
          {TABS.map((t) => (
            <button key={t} type="button" role="tab" className="secondary" aria-selected={tab === t} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
        <span className="text-secondary">
          {data ? `Generated ${new Date(data.generatedAt).toLocaleString()}` : ""}{" "}
          <button type="button" className="text-button" onClick={() => setRevision((n) => n + 1)}>
            Refresh
          </button>
        </span>
      </div>
      {error ? <p role="alert">{error}</p> : !data ? <p role="status">Loading reports…</p> : <Body tab={tab} data={data} />}
    </div>
  );
}

function Body({ tab, data }: { tab: Tab; data: Data }) {
  const d = data.today;
  if (tab === "Fees") {
    const f = data.fees;
    const total = (k: "feeMinor" | "paidMinor" | "balanceMinor") => f.byCourse.reduce((n, x) => n + BigInt(x[k]), 0n).toString();
    const year = f.months.reduce((n, m) => n + BigInt(m.amountMinor), 0n).toString();
    return (
      <>
        <StatCards label="Fee totals">
          <StatCard size="compact" tone="blue" icon="book" label="Fees billed" value={kes(total("feeMinor"))} note={`${f.byCourse.reduce((n, x) => n + x.students, 0)} students`} />
          <StatCard size="compact" tone="green" icon="check" label="Collected" value={kes(total("paidMinor"))} note="All time" />
          <StatCard size="compact" tone="orange" icon="refresh" label="Outstanding" value={kes(total("balanceMinor"))} note={`${f.owing.length} students owing`} />
          <StatCard size="compact" tone="teal" icon="grid" label="Last 12 months" value={kes(year)} note="Fees received" />
        </StatCards>
        <Table
          title="Fees by course"
          file={`fees-by-course-${d}`}
          rows={f.byCourse}
          empty="No students admitted yet."
          columns={[
            { label: "Course", value: (r) => r.course },
            { label: "Students", value: (r) => r.students, align: "right" },
            { label: "Owing", value: (r) => r.owing, align: "right" },
            { label: "Fees billed", value: (r) => kes(r.feeMinor), csv: (r) => minorToShillings(r.feeMinor), align: "right" },
            { label: "Collected", value: (r) => kes(r.paidMinor), csv: (r) => minorToShillings(r.paidMinor), align: "right" },
            { label: "Outstanding", value: (r) => kes(r.balanceMinor), csv: (r) => minorToShillings(r.balanceMinor), align: "right" },
          ]}
        />
        <Table
          title="Fees received by month"
          note="Last 12 months"
          file={`fees-by-month-${d}`}
          rows={[...f.months].reverse()}
          empty="No fees received yet."
          columns={[
            { label: "Month", value: (r) => monthName(r.month), csv: (r) => r.month },
            { label: "Payments", value: (r) => r.payments, align: "right" },
            { label: "Amount", value: (r) => kes(r.amountMinor), csv: (r) => minorToShillings(r.amountMinor), align: "right" },
          ]}
        />
        <Table
          title="Fees by payment method"
          note="Last 12 months"
          file={`fees-by-method-${d}`}
          rows={f.methods}
          empty="No fees received in the last 12 months."
          columns={[
            { label: "Method", value: (r) => r.method },
            { label: "Payments", value: (r) => r.payments, align: "right" },
            { label: "Amount", value: (r) => kes(r.amountMinor), csv: (r) => minorToShillings(r.amountMinor), align: "right" },
          ]}
        />
        <Table
          title="Students with fee balances"
          note="Largest balance first"
          file={`fee-balances-${d}`}
          rows={f.owing}
          empty="Nobody owes fees."
          columns={[
            { label: "Student", value: (r) => r.name },
            { label: "Admission no.", value: (r) => r.admissionNumber },
            { label: "Course", value: (r) => r.course },
            { label: "Cohort", value: (r) => r.cohort },
            { label: "Phone", value: (r) => r.phone },
            { label: "Paid", value: (r) => kes(r.paidMinor), csv: (r) => minorToShillings(r.paidMinor), align: "right" },
            { label: "Balance", value: (r) => kes(r.balanceMinor), csv: (r) => minorToShillings(r.balanceMinor), align: "right" },
          ]}
        />
      </>
    );
  }
  if (tab === "Attendance") {
    const a = data.attendance;
    const since = new Date(a.since + "T00:00:00").toLocaleDateString();
    return (
      <>
        <Table
          title="Attendance by cohort"
          note={`Since ${since} (90 days)`}
          file={`attendance-by-cohort-${d}`}
          rows={a.cohorts}
          empty="No cohorts yet."
          columns={[
            { label: "Cohort", value: (r) => r.name },
            { label: "Course", value: (r) => r.courseName },
            { label: "Classes taught", value: (r) => r.taught, align: "right" },
            { label: "Registers missing", value: (r) => r.missingRegister, align: "right" },
            { label: "Absences", value: (r) => r.absent, align: "right" },
            { label: "Attendance", value: (r) => (r.recorded ? `${rate(r.attended, r.recorded)}%` : null), csv: (r) => (r.recorded ? rate(r.attended, r.recorded) : null), align: "right" },
          ]}
        />
        <Table
          title="Students under 75% attendance"
          note={`Since ${since}, at least 3 classes marked`}
          file={`low-attendance-${d}`}
          rows={a.low}
          empty="Every student is at 75% or more."
          columns={[
            { label: "Student", value: (r) => r.name },
            { label: "Admission no.", value: (r) => r.admissionNumber },
            { label: "Cohort", value: (r) => r.cohort },
            { label: "Attended", value: (r) => `${r.attended} of ${r.recorded}`, csv: (r) => r.attended, align: "right" },
            { label: "Attendance", value: (r) => `${rate(r.attended, r.recorded)}%`, csv: (r) => rate(r.attended, r.recorded), align: "right" },
          ]}
        />
      </>
    );
  }
  if (tab === "Results") {
    const exams = data.results.flatMap((z) => z.exams.map((e) => ({ cohort: z.name, ...e })));
    return (
      <>
        <Table
          title="Results by cohort"
          note="Final grades of students with every exam recorded"
          file={`results-by-cohort-${d}`}
          rows={data.results}
          empty="No cohorts yet."
          columns={[
            { label: "Cohort", value: (r) => r.name },
            { label: "Course", value: (r) => r.courseName },
            { label: "Students", value: (r) => r.students, align: "right" },
            { label: "All exams in", value: (r) => r.complete, align: "right" },
            { label: "Average", value: (r) => (r.average === null ? null : `${r.average}%`), csv: (r) => r.average, align: "right" },
            { label: "Lowest", value: (r) => (r.lowest === null ? null : `${r.lowest}%`), csv: (r) => r.lowest, align: "right" },
            { label: "Highest", value: (r) => (r.highest === null ? null : `${r.highest}%`), csv: (r) => r.highest, align: "right" },
            { label: "Under 50%", value: (r) => r.below50, align: "right" },
          ]}
        />
        <Table
          title="Exam averages"
          file={`exam-averages-${d}`}
          rows={exams}
          empty="No exams recorded yet."
          columns={[
            { label: "Cohort", value: (r) => r.cohort },
            { label: "Exam", value: (r) => r.name },
            { label: "Weight", value: (r) => `${r.weight}%`, csv: (r) => r.weight, align: "right" },
            { label: "Recorded", value: (r) => r.recorded, align: "right" },
            { label: "Average", value: (r) => (r.average === null ? null : `${r.average}%`), csv: (r) => r.average, align: "right" },
          ]}
        />
      </>
    );
  }
  if (tab === "Admissions") {
    const m = data.admissions.months;
    return (
      <>
        <StatCards label="Admission totals">
          <StatCard size="compact" tone="yellow" icon="users" label="Applications" value={m.reduce((n, x) => n + x.applications, 0)} note="Last 12 months" />
          <StatCard size="compact" tone="blue" icon="check" label="Admitted" value={m.reduce((n, x) => n + x.admitted, 0)} note="Last 12 months" />
          <StatCard size="compact" tone="red" icon="shield" label="Rejected" value={m.reduce((n, x) => n + x.rejected, 0)} note="Last 12 months" />
        </StatCards>
        <Table
          title="Admissions by month"
          file={`admissions-by-month-${d}`}
          rows={[...m].reverse()}
          empty="No admissions yet."
          columns={[
            { label: "Month", value: (r) => monthName(r.month), csv: (r) => r.month },
            { label: "Applications", value: (r) => r.applications, align: "right" },
            { label: "Admitted", value: (r) => r.admitted, align: "right" },
            { label: "Rejected", value: (r) => r.rejected, align: "right" },
          ]}
        />
        <Table
          title="Admissions by course"
          file={`admissions-by-course-${d}`}
          rows={data.admissions.byCourse}
          empty="No admissions yet."
          columns={[
            { label: "Course", value: (r) => r.course },
            { label: "This year", value: (r) => r.thisYear, align: "right" },
            { label: "All time", value: (r) => r.admitted, align: "right" },
          ]}
        />
      </>
    );
  }
  return (
    <Table
      title="Graduates by course and year"
      file={`graduates-${d}`}
      rows={data.graduates}
      empty="No graduates yet."
      columns={[
        { label: "Year", value: (r) => r.year },
        { label: "Course", value: (r) => r.course },
        { label: "Graduates", value: (r) => r.graduates, align: "right" },
        { label: "Average score", value: (r) => (r.average === null ? null : `${r.average}%`), csv: (r) => r.average, align: "right" },
      ]}
    />
  );
}
