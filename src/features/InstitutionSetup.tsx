import { useEffect, useState } from "react";
import { request, ApiError, errorMessage, type Choice } from "../lib/api";
export type SetupDestination = {
  page: string;
  applicationId?: string;
  studentId?: string;
  registrationId?: string;
  invoiceId?: string;
  kind?: string;
  intakeId?: string;
  policy?: boolean;
};
type Step = {
  id: string;
  title: string;
  complete: boolean;
  destination: string;
  kind: string | null;
  description: string;
};
type Readiness = {
  asOf: string;
  schoolDay: string;
  institution: { id: string; name: string };
  foundation: Step[];
  staffSteps: Step[];
  staff: {
    departments: string;
    activeEmployees: string;
    enabledEmployees: string;
    reviewers: string;
  };
  intakes: { id: string; name: string; code: string; status: string }[];
  next: string | null;
  intake: {
    id: string;
    name: string;
    code: string;
    status: string;
    admissionsOpen: string | null;
    admissionsClose: string | null;
    documentCount: number | null;
    checks: Step[];
    ready: boolean;
    followUp: Step[];
  } | null;
};
export function InstitutionSetup({
  choice,
  onOpen,
  onAccessDenied,
}: {
  choice: Choice;
  onOpen: (destination: SetupDestination) => void;
  onAccessDenied: () => void;
}) {
  const [data, setData] = useState<Readiness | null>(null),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0),
    [intakeId, setIntakeId] = useState(""),
    [after, setAfter] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setData(null);
    setError("");
    const offline = () => {
      controller.abort();
      setData(null);
      setError("Connection lost. Reconnect and check readiness again.");
    };
    window.addEventListener("offline", offline);
    const q = new URLSearchParams({
      schoolId: choice.schoolId,
      workspace: choice.workspace,
      legacy: String(choice.legacy),
    });
    if (intakeId) q.set("intakeId", intakeId);
    if (after) q.set("after", after);
    void request<Readiness>("/web/setup/readiness?" + q, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    })
      .then((r) => {
        if (active && !controller.signal.aborted) setData(r);
      })
      .catch((e) => {
        if (!active || controller.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status))
          onAccessDenied();
      });
    return () => {
      active = false;
      controller.abort();
      window.removeEventListener("offline", offline);
    };
  }, [
    choice.schoolId,
    choice.workspace,
    choice.legacy,
    intakeId,
    after,
    refresh,
  ]);
  const steps = (items: Step[]) => (
    <ol className="setup-steps">
      {items.map((s) => (
        <li key={s.id}>
          <div>
            <strong>{s.title}</strong>
            <span
              className={s.complete ? "setup-status complete" : "setup-status"}
            >
              {s.complete ? "Complete" : "Needs attention"}
            </span>
          </div>
          <p>{s.description}</p>
          <button
            className="secondary"
            onClick={() =>
              onOpen({
                page: s.destination,
                kind: s.kind ?? undefined,
                intakeId: data?.intake?.id,
                policy: s.id === "policy",
              })
            }
          >
            {s.complete ? "Review" : "Configure"}{" "}
            {s.kind ??
              (s.destination === "Admissions"
                ? "document policy"
                : s.destination.toLowerCase())}
          </button>
        </li>
      ))}
    </ol>
  );
  return (
    <section
      className="panel institution-feature setup-feature"
      aria-label="Institution setup"
    >
      <div className="panel-heading">
        <div>
          <span className="eyebrow">GET YOUR INSTITUTION READY</span>
          <h2>Institution setup</h2>
          <p className="muted">
            A guided path through the real academic, employee and admissions
            workflows. Progress comes from current saved records.
          </p>
        </div>
        <button className="secondary" onClick={() => setRefresh((x) => x + 1)}>
          Check readiness
        </button>
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {!data && !error && (
        <p role="status">Checking institution readiness...</p>
      )}
      {data && (
        <>
          <h3>{data.institution.name}</h3>
          <p>
            {data.foundation.filter((s) => s.complete).length} of{" "}
            {data.foundation.length} foundation steps complete.
          </p>
          <progress
            max={data.foundation.length}
            value={data.foundation.filter((s) => s.complete).length}
            aria-label="Foundation progress"
          />
          <h3>1. Academic foundations</h3>
          {steps(data.foundation)}
          <h3>2. Initial staff and access</h3>
          <p>
            {data.staff.activeEmployees} active employee(s);{" "}
            {data.staff.enabledEmployees} with enabled Admin/Tutor access. The
            owner can start admissions without inviting another person.
          </p>
          {steps(data.staffSteps)}
          <h3>3. Intake readiness</h3>
          {!data.intakes.length ? (
            <p>
              No intakes in this page. Create an intake through Academic
              configuration, or return to the first intake page.
            </p>
          ) : (
            <label>
              Intake to check
              <select
                value={data.intake?.id ?? ""}
                onChange={(e) => setIntakeId(e.target.value)}
              >
                {data.intakes.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.code} — {i.name} ({i.status})
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="feature-actions">
            {after && (
              <button
                className="secondary"
                onClick={() => {
                  setAfter(null);
                  setIntakeId("");
                }}
              >
                First intake page
              </button>
            )}
            {data.next && (
              <button
                className="secondary"
                onClick={() => {
                  setAfter(data.next);
                  setIntakeId("");
                }}
              >
                Next intakes page
              </button>
            )}
          </div>
          {data.intake && (
            <>
              <h4>{data.intake.name}</h4>
              <p
                className={data.intake.ready ? "notice" : "alert"}
                role="status"
              >
                {data.intake.ready
                  ? "Admission setup checks passed for today."
                  : "This intake has setup items to resolve."}
              </p>
              <p>
                Checked for {data.schoolDay} in Africa/Nairobi. Window:{" "}
                {data.intake.admissionsOpen ?? "No opening-date restriction"} to{" "}
                {data.intake.admissionsClose ?? "No closing-date restriction"}.{" "}
                {data.intake.documentCount === null
                  ? "No document policy saved."
                  : `${data.intake.documentCount} document(s) in the saved policy.`}
              </p>
              {steps(data.intake.checks)}
              <h4>Before registration and billing</h4>
              <p>
                These are follow-up tasks, separate from admission setup
                readiness.
              </p>
              {steps(data.intake.followUp)}
              <button
                onClick={() =>
                  onOpen({ page: "Admissions", intakeId: data.intake!.id })
                }
              >
                Open admissions
              </button>
            </>
          )}
          <p className="muted">
            Checked {new Date(data.asOf).toLocaleString()}. Readiness does not
            admit students, publish curricula or approve access. Each action is
            checked again by its API. Return here after saving changes to
            recompute progress.
          </p>
        </>
      )}
    </section>
  );
}
