import { useEffect, useState } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
import { DepartmentsManager } from "../components/DepartmentsManager";
import { StatCard, StatCards } from "../components/Card";
import { contextQuery, type StaffList } from "../lib/staff";

// The Departments tab: the same manager as the quick modal on Employees, on its own page.
export function Departments({
  choice,
  csrf,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
}) {
  const [data, setData] = useState<StaffList | null>(null),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  const q = contextQuery(choice);
  useEffect(() => {
    const c = new AbortController();
    request<StaffList>("/web/staff?" + q + "&status=all", { signal: c.signal })
      .then(setData)
      .catch((e) => {
        if (c.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status)) onAccessDenied();
      });
    return () => c.abort();
  }, [q, revision]);
  const departments = data?.departments ?? [];
  return (
    <div className="institution-feature applications-feature">
      <StatCards label="Department statistics">
        <StatCard size="compact" tone="purple" icon="grid" label="Active departments" value={data ? departments.filter((d) => d.active).length : "—"} note="Available for employees" />
        <StatCard size="compact" tone="teal" icon="users" label="Employees placed" value={data ? departments.reduce((n, d) => n + d.staff, 0) : "—"} note="In a department" />
        <StatCard size="compact" tone="slate" icon="shield" label="Inactive" value={data ? departments.filter((d) => !d.active).length : "—"} note="Hidden from new employees" />
      </StatCards>
      <section className="panel">
        <div className="application-list-heading">
          <h2>Departments</h2>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading departments…</p>
        ) : (
          <DepartmentsManager choice={choice} csrf={csrf} departments={departments} onChanged={() => setRevision((n) => n + 1)} />
        )}
      </section>
    </div>
  );
}
