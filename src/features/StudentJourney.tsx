import { useEffect, useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
import type { SetupDestination } from "./InstitutionSetup";
import { formatKES } from "../domain/finance.js";
type Capabilities = {
  admissions: boolean;
  registration: boolean;
  finance: boolean;
  configure: boolean;
};
export type JourneySelection = {
  kind: "application" | "student";
  id?: string;
  registrationId?: string;
};
type Registration = {
  id: string;
  status: string;
  program_name: string;
  courses: string;
};
type Journey = {
  capabilities: Capabilities;
  records?: {
    id: string;
    name: string;
    status: string;
    admission_number?: string;
    reference?: string;
  }[];
  next?: string | null;
  checkedAt?: string;
  schoolDay?: string;
  application?: {
    id: string;
    name: string;
    state: string;
    missingDocuments: number;
    unmetConditions: number;
    offerExpired: boolean;
  } | null;
  student?: {
    id: string;
    name: string;
    admissionNumber: string;
    active: boolean;
  } | null;
  registrations?: Registration[];
  selectedRegistration?: Registration | null;
  billing?: {
    matchingFees: string;
    issuedInvoices: string;
    invoicedMinor: string;
    allocatedMinor: string;
    outstandingMinor: string;
    currency: string;
  } | null;
};
const pretty = (s: string) => s.replaceAll("_", " ");
export function StudentJourney({
  choice,
  initial,
  onSelect,
  onOpen,
  onAccessDenied,
}: {
  choice: Choice;
  initial: JourneySelection | null;
  onSelect: (s: JourneySelection) => void;
  onOpen: (d: SetupDestination) => void;
  onAccessDenied: () => void;
}) {
  const [selection, setSelection] = useState<JourneySelection>(
      (choice.role === "accountant" && initial?.kind === "application"
        ? null
        : initial) ?? {
        kind: choice.role === "accountant" ? "student" : "application",
      },
    ),
    [after, setAfter] = useState<string | null>(null),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [data, setData] = useState<Journey | null>(null),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0);
  function select(s: JourneySelection) {
    setSelection(s);
    onSelect(s);
    setAfter(null);
  }
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setData(null);
    setError("");
    const offline = () => {
      controller.abort();
      setData(null);
      setError("Connection lost. Reconnect and refresh the student journey.");
    };
    window.addEventListener("offline", offline);
    const q = new URLSearchParams({
      schoolId: choice.schoolId,
      workspace: choice.workspace,
      legacy: String(choice.legacy),
      kind: selection.kind,
      search: query,
    });
    if (selection.id) q.set("id", selection.id);
    if (selection.registrationId)
      q.set("registrationId", selection.registrationId);
    if (after) q.set("after", after);
    void request<Journey>("/web/journey?" + q, {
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
    selection.kind,
    selection.id,
    selection.registrationId,
    after,
    query,
    refresh,
  ]);
  const a = data?.application,
    s = data?.student,
    r = data?.selectedRegistration,
    b = data?.billing;
  const open = (page: string) =>
    onOpen({
      page,
      applicationId: a?.id,
      studentId: s?.id,
      registrationId: r?.id,
    });
  return (
    <section
      className="panel institution-feature setup-feature"
      aria-label="Student journey"
    >
      <div className="panel-heading">
        <div>
          <span className="eyebrow">FROM APPLICATION TO FIRST BILL</span>
          <h2>Student journey</h2>
          <p className="muted">
            Follow one applicant or student through the saved records. Each team
            keeps its own permissions.
          </p>
        </div>
        <button className="secondary" onClick={() => setRefresh((x) => x + 1)}>
          Refresh journey
        </button>
      </div>
      {error && (
        <>
          <p className="alert" role="alert">
            {error}
          </p>
          <button
            className="secondary"
            onClick={() => select({ kind: "student" })}
          >
            Browse students
          </button>
        </>
      )}
      {!data && !error && <p role="status">Loading student journey...</p>}
      {data && (
        <>
          <div className="feature-actions">
            {data.capabilities.admissions && (
              <button
                className="secondary"
                onClick={() => select({ kind: "application" })}
              >
                Applications
              </button>
            )}
            <button
              className="secondary"
              onClick={() => select({ kind: "student" })}
            >
              Admitted students
            </button>
            {data.capabilities.admissions && (
              <button
                className="secondary"
                onClick={() => onOpen({ page: "Admissions" })}
              >
                Open admissions
              </button>
            )}
          </div>
          {!selection.id && (
            <>
              <form
                className="feature-actions"
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  setQuery(search);
                  setAfter(null);
                }}
              >
                <label>
                  Search{" "}
                  {selection.kind === "application" ? "applicants" : "students"}
                  <input
                    maxLength={200}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <button>Search</button>
              </form>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Reference</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.records?.map((x) => (
                      <tr key={x.id}>
                        <td>{x.name}</td>
                        <td>
                          {x.admission_number ?? x.reference ?? "Unavailable"}
                        </td>
                        <td>{pretty(x.status)}</td>
                        <td>
                          <button
                            className="secondary"
                            onClick={() =>
                              select({ kind: selection.kind, id: x.id })
                            }
                          >
                            Follow journey
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!data.records?.length && (
                <p>
                  No matching{" "}
                  {selection.kind === "application"
                    ? "applications"
                    : "students"}
                  .{" "}
                  {data.capabilities.admissions
                    ? "Start an application in Admissions, or adjust your search."
                    : "Adjust your search or ask the Registrar to confirm admission."}
                </p>
              )}
              <div className="feature-actions">
                {after && (
                  <button className="secondary" onClick={() => setAfter(null)}>
                    First page
                  </button>
                )}
                {data.next && (
                  <button
                    className="secondary"
                    onClick={() => setAfter(data.next!)}
                  >
                    Next page
                  </button>
                )}
              </div>
            </>
          )}
          {selection.id && (
            <>
              <h3>{a?.name ?? s?.name}</h3>
              {s && (
                <p>
                  Admission number: <strong>{s.admissionNumber}</strong>
                </p>
              )}
              {a && (
                <ol className="setup-steps">
                  <li>
                    <h4>1. Review and confirm admission</h4>
                    <p>Application: {pretty(a.state)}.</p>
                    <p>
                      {a.missingDocuments} required document(s) unverified;{" "}
                      {a.unmetConditions} unmet condition(s).{" "}
                      {a.offerExpired
                        ? "The offer has expired; review it in Admissions."
                        : ""}
                    </p>
                    <p>
                      {a.state === "admitted"
                        ? "Admission is recorded. Continue with the linked student and program below."
                        : "Review documents, conditions and the current application decision in Admissions. Final confirmation also rechecks the intake, dates and duplicate candidates."}
                    </p>
                    <button onClick={() => open("Admissions")}>
                      Review application
                    </button>
                  </li>
                </ol>
              )}
              {!s && (
                <p className="notice">
                  A confirmed admission creates or links the student record and
                  program registration. Registration and billing follow that
                  confirmation.
                </p>
              )}
              {s && (
                <>
                  <label>
                    Program journey
                    <select
                      value={r?.id ?? ""}
                      onChange={(e) =>
                        select({ ...selection, registrationId: e.target.value })
                      }
                    >
                      {!data.registrations?.length && (
                        <option value="">No program registration</option>
                      )}
                      {data.registrations?.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.program_name ?? "Unavailable program"} —{" "}
                          {pretty(x.status)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <ol className="setup-steps">
                    <li>
                      <h4>2. Student and program registration</h4>
                      <p>
                        Student record: {s.active ? "active" : "inactive"}.
                        Program: {r ? pretty(r.status) : "not recorded"}.
                      </p>
                      <p>
                        {r?.status === "active"
                          ? "The program registration is active. Review course enrollment next."
                          : r?.status === "pending_registration"
                            ? "The Registrar must review and explicitly activate the program registration."
                            : "Ask the Registrar to review program history and the appropriate lifecycle decision."}
                      </p>
                      {r && (
                        <p>
                          {r.courses} current course registration(s). Course
                          enrollment is a separate follow-up and is not a
                          prerequisite for issuing a bill.
                        </p>
                      )}
                      {data.capabilities.registration ? (
                        <button onClick={() => open("Student registration")}>
                          Review student registration
                        </button>
                      ) : (
                        <p className="muted">
                          Registrar handoff: program changes require
                          registration permissions.
                        </p>
                      )}
                    </li>
                    <li>
                      <h4>3. Initial billing</h4>
                      {b ? (
                        <>
                          <p>
                            {b.issuedInvoices} current invoice(s) for this
                            registration's entry period.
                          </p>
                          <p>
                            Invoiced: {formatKES(b.invoicedMinor)} · Allocated:{" "}
                            {formatKES(b.allocatedMinor)} · Outstanding:{" "}
                            {formatKES(b.outstandingMinor)}
                          </p>
                          <p>
                            {BigInt(b.issuedInvoices) > 0n
                              ? "Initial billing is recorded. Review the account to record receipts and allocate payments."
                              : !s.active ||
                                  !r ||
                                  !["pending_registration", "active"].includes(
                                    r.status,
                                  )
                                ? "This student or program is inactive. Resolve the registration lifecycle before issuing a bill."
                                : BigInt(b.matchingFees) > 0n
                                  ? "A matching active fee structure is available. Review the account and explicitly issue the initial invoice."
                                  : "No usable active fee structure matches this program and entry period. A Super Admin must review fee structures and the academic calendar."}
                          </p>
                        </>
                      ) : (
                        <p>
                          {data.capabilities.finance
                            ? "No program registration is available for initial billing. Ask the Registrar to review this student."
                            : "Finance handoff: billing and balances are available only to authorized finance staff."}
                        </p>
                      )}
                      {data.capabilities.finance && (
                        <button onClick={() => open("Finance")}>
                          Review student account
                        </button>
                      )}
                    </li>
                  </ol>
                </>
              )}
              <p className="muted">
                Checked{" "}
                {data.checkedAt
                  ? new Date(data.checkedAt).toLocaleString()
                  : ""}
                . This is a progress snapshot. Commands recheck current
                requirements; no admission, program activation or invoice is
                automatic. Refresh after saving changes.
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
