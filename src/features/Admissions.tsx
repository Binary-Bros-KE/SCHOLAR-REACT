import { useEffect, useRef, useState, type FormEvent } from "react";
import { request, errorMessage, type Choice } from "../lib/api";
import { useInstitution } from "./useInstitution";
const transitions: Record<string, string[]> = {
  enquiry: ["draft", "withdrawn"],
  draft: ["submitted", "withdrawn"],
  submitted: ["under_review", "withdrawn"],
  under_review: ["awaiting_information", "offered", "rejected", "withdrawn"],
  awaiting_information: ["submitted", "withdrawn"],
  offered: ["accepted", "declined", "expired", "withdrawn"],
  accepted: ["withdrawn"],
  expired: ["under_review"],
};
type Candidate = {
  id: string;
  type: string;
  name: string;
  admissionNumber?: string;
  state?: string;
};
export function Admissions(props: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
  initialPolicyIntake?: string;
  initialApplicationId?: string;
}) {
  const api = useInstitution(
      props.choice,
      props.csrf,
      "admissions",
      props.onAccessDenied,
    ),
    [selected, setSelected] = useState<string | null>(
      props.initialApplicationId ?? null,
    ),
    [mode, setMode] = useState(props.initialPolicyIntake ? "policy" : ""),
    [search, setSearch] = useState(""),
    [candidates, setCandidates] = useState<Candidate[] | null>(null),
    [duplicateError, setDuplicateError] = useState(""),
    [rows, setRows] = useState(1),
    [policyIntake, setPolicyIntake] = useState(props.initialPolicyIntake ?? "");
  const records = api.data?.records ?? [],
    academics = api.data?.academics ?? [],
    r = records.find((x) => x.id === selected),
    p = r?.payload;
  useEffect(() => setMode(""), [api.confirmed]);
  const openedSetup = useRef(false);
  useEffect(() => {
    if (!props.initialPolicyIntake || !api.data || openedSetup.current) return;
    openedSetup.current = true;
    setPolicyIntake(props.initialPolicyIntake);
    setRows(
      api.data.policies?.find((x) => x.intakeId === props.initialPolicyIntake)
        ?.payload.documents.length ?? 1,
    );
    setMode("policy");
  }, [api.data, props.initialPolicyIntake]);
  const superAdmin = ["owner", "super_admin"].includes(props.choice.role),
    policy = api.data?.policies?.find((x) => x.intakeId === policyIntake);
  const label = (id: string) => {
    const x = academics.find((x) => x.id === id);
    return x
      ? [x.payload.code, x.payload.name].filter(Boolean).join(" - ")
      : "Unavailable reference";
  };
  const intakes = academics.filter((x) => x.kind === "intake");
  useEffect(() => {
    setCandidates(null);
    setDuplicateError("");
    if (mode !== "admit" || !r) return;
    const controller = new AbortController();
    void request<{ candidates: Candidate[] }>(api.url("/duplicates/" + r.id), {
      signal: controller.signal,
    })
      .then((x) => {
        if (!controller.signal.aborted) setCandidates(x.candidates);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setDuplicateError(errorMessage(e));
          api.reportFailure(e);
        }
      });
    return () => controller.abort();
  }, [mode, r?.id, r?.version]);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      text = (key: string) => String(f.get(key) ?? ""),
      nullable = (key: string) => text(key) || null;
    let action = mode,
      subject = r?.id ?? crypto.randomUUID(),
      input: Record<string, unknown> = { version: r?.version };
    if (mode === "create" || mode === "edit") {
      const applicant = {
        firstName: text("firstName"),
        lastName: text("lastName"),
        birthDate: nullable("birthDate"),
        email: nullable("email"),
        phone: nullable("phone"),
        intakeId: text("intakeId"),
        cohortId: nullable("cohortId"),
      };
      input =
        mode === "create"
          ? { applicant, initialState: text("initialState") }
          : { version: r!.version, applicant };
    } else if (mode === "policy") {
      subject = policyIntake;
      input = {
        version: policy?.version ?? 0,
        documents: Array.from({ length: rows }, (_, i) => ({
          code: text("code:" + i),
          name: text("name:" + i),
          required: f.has("required:" + i),
        })),
      };
    } else if (mode === "transition")
      input = {
        ...input,
        state: text("state"),
        reason: text("reason"),
        offerExpiresOn: nullable("offerExpiresOn"),
      };
    else if (mode === "document")
      input = {
        ...input,
        code: text("code"),
        verified: text("verified") === "true",
        evidence: nullable("evidence"),
      };
    else if (mode === "conditions")
      input = {
        ...input,
        conditions: Array.from({ length: rows }, (_, i) => ({
          text: text("text:" + i),
          satisfied: f.has("satisfied:" + i),
          evidence: nullable("evidence:" + i),
        })),
      };
    else if (mode === "defer")
      input = {
        ...input,
        intakeId: text("intakeId"),
        cohortId: nullable("cohortId"),
        reason: text("reason"),
        newApplicationId: crypto.randomUUID(),
      };
    else if (mode === "admit")
      input = {
        ...input,
        duplicateIds: candidates!.map((x) => x.id),
        existingStudentId: nullable("existingStudentId"),
        reason: text("reason"),
      };
    if (await api.command(action, subject, input)) {
      setMode("");
      setCandidates(null);
    }
  }
  function intakeFields(edit = false) {
    return (
      <>
        <label>
          Intake
          <select
            aria-label="Intake"
            name="intakeId"
            required
            defaultValue={edit ? p?.intakeId : ""}
            disabled={edit}
          >
            <option value="">Choose intake...</option>
            {intakes.map((x) => (
              <option key={x.id} value={x.id}>
                {label(x.id)} ({x.payload.status})
              </option>
            ))}
          </select>
          {edit && <input type="hidden" name="intakeId" value={p?.intakeId} />}
        </label>
        <label>
          Cohort (optional)
          <select
            aria-label="Cohort (optional)"
            name="cohortId"
            defaultValue={edit ? (p?.cohortId ?? "") : ""}
          >
            <option value="">No cohort</option>
            {academics
              .filter((x) => x.kind === "cohort")
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {label(x.id)} / {label(x.payload.intakeId)}
                </option>
              ))}
          </select>
        </label>
      </>
    );
  }
  return (
    <section className="panel institution-feature">
      <div className="panel-heading">
        <div>
          <h2>Admissions</h2>
          <p className="muted">
            Applications are saved on the server. Final admission requires
            review and an online confirmation.
          </p>
        </div>
        <div className="feature-actions">
          <button
            disabled={!api.data || api.busy || !!api.pending}
            onClick={() => {
              setSelected(null);
              setMode("create");
            }}
          >
            New application
          </button>
          {superAdmin && (
            <button
              className="secondary"
              disabled={!api.data || api.busy || !!api.pending}
              onClick={() => {
                setSelected(null);
                setPolicyIntake("");
                setRows(1);
                setMode("policy");
              }}
            >
              Intake checklist
            </button>
          )}
          <button
            className="secondary"
            disabled={api.busy || !!api.pending}
            onClick={api.refresh}
          >
            Refresh
          </button>
        </div>
      </div>
      {api.error && (
        <p className="alert" role="alert">
          {api.error}. Refresh to review the current server record.
        </p>
      )}
      {api.pending && !api.busy && (
        <p className="notice">
          The response was interrupted. Retry the identical request to establish
          whether it was saved.{" "}
          <button disabled={api.busy} onClick={() => void api.retry()}>
            Retry last request
          </button>
        </p>
      )}
      {api.busy && <p role="status">Contacting the institution server...</p>}
      {!mode && !r && (
        <>
          <label>
            Find application
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name or application reference"
            />
          </label>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>Reference</th>
                  <th>Intake</th>
                  <th>State</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {records
                  .filter((x) =>
                    [
                      x.payload.firstName,
                      x.payload.lastName,
                      x.payload.reference,
                    ]
                      .join(" ")
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .map((x) => (
                    <tr key={x.id}>
                      <td>
                        {x.payload.firstName} {x.payload.lastName}
                      </td>
                      <td>{x.payload.reference}</td>
                      <td>{label(x.payload.intakeId)}</td>
                      <td>{x.payload.state.replaceAll("_", " ")}</td>
                      <td>
                        <button
                          className="text-button"
                          onClick={() => setSelected(x.id)}
                        >
                          Review application
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {api.data && !records.length && (
            <p>
              No applications yet. Configure an intake checklist before creating
              the first application.
            </p>
          )}
        </>
      )}
      {!mode && r && p && (
        <>
          <div className="panel-heading">
            <div>
              <h3>
                {p.firstName} {p.lastName}
              </h3>
              <p>
                {p.reference} / {p.state.replaceAll("_", " ")} / revision{" "}
                {r.version}
              </p>
              <p>
                {label(p.intakeId)} /{" "}
                {p.cohortId ? label(p.cohortId) : "No cohort"}
              </p>
              <p>
                {p.email ?? "No email"} / {p.phone ?? "No phone"} /{" "}
                {p.birthDate ?? "No birth date"}
              </p>
            </div>
            <button className="secondary" onClick={() => setSelected(null)}>
              Back to applications
            </button>
          </div>
          <div className="feature-actions">
            {["enquiry", "draft", "awaiting_information"].includes(p.state) && (
              <button onClick={() => setMode("edit")}>Edit applicant</button>
            )}
            {(transitions[p.state] ?? []).length > 0 && (
              <button onClick={() => setMode("transition")}>
                Change status
              </button>
            )}
            {[
              "draft",
              "submitted",
              "under_review",
              "awaiting_information",
              "offered",
              "accepted",
            ].includes(p.state) && (
              <button onClick={() => setMode("document")}>
                Review document
              </button>
            )}
            {["under_review", "offered", "accepted"].includes(p.state) && (
              <button
                onClick={() => {
                  setRows(p.conditions.length);
                  setMode("conditions");
                }}
              >
                Review conditions
              </button>
            )}
            {[
              "under_review",
              "awaiting_information",
              "offered",
              "accepted",
            ].includes(p.state) && (
              <button onClick={() => setMode("defer")}>
                Defer to another intake
              </button>
            )}
            {p.state === "accepted" && (
              <button onClick={() => setMode("admit")}>
                Confirm admission
              </button>
            )}
          </div>
          <h3>Documents (checklist version {p.policyVersion})</h3>
          <ul>
            {p.documents.map((d: any) => (
              <li key={d.code}>
                {d.name} {d.required ? "(required)" : "(optional)"}:{" "}
                {d.verified ? "Verified" : "Unverified"}{" "}
                {d.evidence && " / " + d.evidence}
              </li>
            ))}
          </ul>
          <h3>Offer conditions</h3>
          <ul>
            {p.conditions.map((c: any, i: number) => (
              <li key={i}>
                {c.text}: {c.satisfied ? "Satisfied" : "Outstanding"}{" "}
                {c.evidence && " / " + c.evidence}
              </li>
            ))}
          </ul>
          {p.offerExpiresOn && <p>Offer expires: {p.offerExpiresOn}</p>}
          {p.conversion && (
            <p className="notice">
              Admitted as {p.conversion.admissionNumber}. Manage the current
              program and course enrollment in Student registration. Student
              access and fees are separate workflows.
            </p>
          )}
          {p.previousApplicationId && (
            <p>Deferred from application {p.previousApplicationId}</p>
          )}
          {p.nextApplicationId && (
            <p>Continued in application {p.nextApplicationId}</p>
          )}
          <h3>Review history</h3>
          <ol>
            {p.history.map((h: any, i: number) => (
              <li key={i}>
                {h.at}: {h.action} {h.state} {h.reason && " / " + h.reason}
              </li>
            ))}
          </ol>
        </>
      )}
      {mode && api.data && (
        <form key={mode + selected} onSubmit={save}>
          <h3>
            {mode === "create"
              ? "New application"
              : mode === "policy"
                ? "Configure intake checklist"
                : mode === "admit"
                  ? "Final admission review"
                  : mode.replaceAll("_", " ")}
          </h3>
          <fieldset disabled={api.busy || !!api.pending}>
            <div className="form-grid">
              {(mode === "create" || mode === "edit") && (
                <>
                  {["firstName", "lastName", "birthDate", "email", "phone"].map(
                    (key) => (
                      <label key={key}>
                        {key
                          .replace(/([A-Z])/g, " $1")
                          .replace(/^./, (c) => c.toUpperCase())}
                        <input
                          name={key}
                          type={
                            key === "birthDate"
                              ? "date"
                              : key === "email"
                                ? "email"
                                : "text"
                          }
                          required={["firstName", "lastName"].includes(key)}
                          defaultValue={mode === "edit" ? (p?.[key] ?? "") : ""}
                        />
                      </label>
                    ),
                  )}
                  {intakeFields(mode === "edit")}
                  {mode === "create" && (
                    <label>
                      Initial status
                      <select name="initialState">
                        <option value="draft">Draft application</option>
                        <option value="enquiry">Enquiry</option>
                      </select>
                    </label>
                  )}
                </>
              )}
              {mode === "policy" && (
                <>
                  <label>
                    Intake
                    <select
                      required
                      value={policyIntake}
                      onChange={(e) => {
                        const policy = api.data?.policies?.find(
                          (x) => x.intakeId === e.target.value,
                        );
                        setPolicyIntake(e.target.value);
                        setRows(policy?.payload.documents.length ?? 1);
                      }}
                    >
                      <option value="">Choose intake...</option>
                      {intakes.map((x) => (
                        <option key={x.id} value={x.id}>
                          {label(x.id)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    Changes apply to new applications. Existing applications
                    retain their original checklist.
                  </p>
                  <div key={policyIntake}>
                    {Array.from({ length: rows }, (_, i) => (
                      <div className="form-grid" key={i}>
                        <label>
                          Document code
                          <input
                            required
                            name={"code:" + i}
                            defaultValue={
                              policy?.payload.documents[i]?.code ?? ""
                            }
                          />
                        </label>
                        <label>
                          Document name
                          <input
                            required
                            name={"name:" + i}
                            defaultValue={
                              policy?.payload.documents[i]?.name ?? ""
                            }
                          />
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            name={"required:" + i}
                            defaultChecked={
                              policy?.payload.documents[i]?.required ?? true
                            }
                          />
                          Required
                        </label>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={rows >= 30}
                    onClick={() => setRows((x) => x + 1)}
                  >
                    Add document
                  </button>
                  <button
                    type="button"
                    disabled={!rows}
                    onClick={() => setRows((x) => x - 1)}
                  >
                    Remove last document
                  </button>
                </>
              )}
              {mode === "transition" && (
                <>
                  <label>
                    Next status
                    <select required name="state">
                      {(transitions[p?.state] ?? []).map((x) => (
                        <option key={x} value={x}>
                          {x.replaceAll("_", " ")}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Offer expiry (required when offering)
                    <input name="offerExpiresOn" type="date" />
                  </label>
                </>
              )}
              {mode === "document" && (
                <>
                  <p>
                    Record inspection of a document. Uploading files is not part
                    of this phase.
                  </p>
                  <label>
                    Document
                    <select required name="code">
                      {p?.documents.map((d: any) => (
                        <option key={d.code} value={d.code}>
                          {d.name} ({d.verified ? "verified" : "unverified"})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Decision
                    <select name="verified">
                      <option value="true">Verified</option>
                      <option value="false">Not verified</option>
                    </select>
                  </label>
                  <label>
                    Evidence / review note
                    <textarea
                      name="evidence"
                      maxLength={500}
                      placeholder="Required when verifying; up to 500 characters"
                    />
                  </label>
                </>
              )}
              {mode === "conditions" && (
                <>
                  <p>
                    Once an offer is issued, condition wording is locked; only
                    verification can change.
                  </p>
                  {Array.from({ length: rows }, (_, i) => (
                    <div className="form-grid" key={i}>
                      <label>
                        Condition
                        <input
                          required
                          name={"text:" + i}
                          defaultValue={p?.conditions[i]?.text ?? ""}
                          readOnly={p?.state !== "under_review"}
                        />
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          name={"satisfied:" + i}
                          defaultChecked={p?.conditions[i]?.satisfied ?? false}
                        />
                        Satisfied
                      </label>
                      <label>
                        Evidence
                        <input
                          name={"evidence:" + i}
                          maxLength={500}
                          defaultValue={p?.conditions[i]?.evidence ?? ""}
                        />
                      </label>
                    </div>
                  ))}
                  {p?.state === "under_review" && (
                    <>
                      <button
                        type="button"
                        disabled={rows >= 20}
                        onClick={() => setRows((x) => x + 1)}
                      >
                        Add condition
                      </button>
                      <button
                        type="button"
                        disabled={!rows}
                        onClick={() => setRows((x) => x - 1)}
                      >
                        Remove last condition
                      </button>
                    </>
                  )}
                </>
              )}
              {mode === "defer" && (
                <>
                  <p>
                    A new server draft will be created in the selected intake;
                    the original application history is retained.
                  </p>
                  {intakeFields()}
                </>
              )}
              {mode === "admit" && (
                <>
                  <p>
                    Confirm the applicant identity and required documents. The
                    server assigns the final admission number atomically.
                  </p>
                  {duplicateError && (
                    <p className="alert" role="alert">
                      {duplicateError}
                    </p>
                  )}
                  {candidates === null ? (
                    <p>Loading potential duplicates...</p>
                  ) : (
                    <>
                      <p>
                        {candidates.length
                          ? "Potential matches require review:"
                          : "No potential duplicates found."}
                      </p>
                      <ul>
                        {candidates.map((c) => (
                          <li key={c.id}>
                            {c.name} / {c.type} / {c.admissionNumber ?? c.state}
                          </li>
                        ))}
                      </ul>
                      <label>
                        Student identity
                        <select name="existingStudentId">
                          <option value="">
                            Create a new student identity
                          </option>
                          {candidates
                            .filter((c) => c.type === "student")
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} / {c.admissionNumber}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        <input required type="checkbox" />I reviewed these
                        matches and confirm the selected identity.
                      </label>
                    </>
                  )}
                </>
              )}
              {["transition", "defer", "admit"].includes(mode) && (
                <label>
                  Reason
                  <textarea required name="reason" maxLength={2000} />
                </label>
              )}
            </div>
            <button
              disabled={
                (mode === "admit" && candidates === null) ||
                (mode === "policy" && !policyIntake)
              }
            >
              Save to server
            </button>
          </fieldset>
          <button
            type="button"
            className="secondary"
            disabled={api.busy || !!api.pending}
            onClick={() => setMode("")}
          >
            Cancel
          </button>
        </form>
      )}
    </section>
  );
}
