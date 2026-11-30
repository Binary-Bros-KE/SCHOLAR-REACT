import { useEffect, useState, type FormEvent } from "react";
import { request, type Choice } from "../lib/api";
import { useInstitution, type Entity } from "./useInstitution";
import { StudentAccess } from "./StudentAccess";
import type {
  RegistrationHistory as History,
  StudentProgramRegistration as Program,
  CourseRegistration as Course,
  StudentPriorLearning as PriorLearning,
  StudentContact as Contact,
  StudentProfile as Profile,
} from "../contracts/registration";
type Detail = {
  capabilities: { manageAccess: boolean };
  account: { name: string; email: string; active: boolean } | null;
  student: Entity;
  profile: { version: number; payload: Profile };
  registrations: Program[];
  courses: Course[];
  priorLearning: PriorLearning[];
  academics: Entity[];
};
type Editor = {
  action: string;
  subjectId: string;
  version: number;
  programId?: string;
  profile?: Profile;
};
const pretty = (s: string) =>
  s.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
export function Students(props: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
  initialStudentId?: string;
}) {
  const api = useInstitution(
      props.choice,
      props.csrf,
      "students",
      props.onAccessDenied,
    ),
    [selected, setSelected] = useState<string | null>(
      props.initialStudentId ?? null,
    ),
    [detail, setDetail] = useState<Detail | null>(null),
    [loading, setLoading] = useState(false),
    [editor, setEditor] = useState<Editor | null>(null),
    [search, setSearch] = useState(""),
    [contactCount, setContactCount] = useState(0),
    [sponsorCount, setSponsorCount] = useState(0),
    [detailRefresh, setDetailRefresh] = useState(0);
  useEffect(() => {
    setEditor(null);
    setDetailRefresh((x) => x + 1);
  }, [api.confirmed]);
  useEffect(() => {
    const controller = new AbortController();
    setDetail(null);
    if (!selected) return;
    setLoading(true);
    void request<Detail>(api.url("/detail/" + selected), {
      signal: controller.signal,
    })
      .then((r) => {
        if (!controller.signal.aborted) setDetail(r);
      })
      .catch((e) => {
        if (!controller.signal.aborted) api.reportFailure(e);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [selected, detailRefresh, props.choice]);
  const label = (id: string | null) => {
    const r = detail?.academics.find((x) => x.id === id);
    return r
      ? [r.payload.code, r.payload.name ?? r.payload.section]
          .filter(Boolean)
          .join(" - ")
      : "No selection";
  };
  const program = detail?.registrations.find((x) => x.id === editor?.programId);
  function open(
    action: string,
    subjectId: string,
    version: number,
    programId?: string,
  ) {
    setEditor({ action, subjectId, version, programId });
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editor || !detail) return;
    const f = new FormData(e.currentTarget),
      text = (name: string) => String(f.get(name) ?? ""),
      nullable = (name: string) => text(name) || null;
    let input: Record<string, unknown> = {
        version: editor.version,
        reason: text("reason"),
      },
      id = editor.subjectId;
    if (editor.action === "profile.save") {
      const contacts = (count: number, prefix: string, sponsor = false) =>
        Array.from({ length: count }, (_, i) => ({
          name: text(prefix + "name:" + i),
          phone: nullable(prefix + "phone:" + i),
          email: nullable(prefix + "email:" + i),
          ...(sponsor
            ? { reference: nullable(prefix + "reference:" + i) }
            : {
                relationship: nullable(prefix + "relationship:" + i),
                isEmergency: f.has(prefix + "isEmergency:" + i),
              }),
        }));
      input.profile = {
        preferredName: nullable("preferredName"),
        email: nullable("email"),
        phone: nullable("phone"),
        address: nullable("address"),
        contacts: contacts(contactCount, "contact:"),
        sponsors: contacts(sponsorCount, "sponsor:", true),
      };
    } else if (editor.action === "program.transfer")
      input = {
        ...input,
        intakeId: text("intakeId"),
        cohortId: nullable("cohortId"),
        newRegistrationId: crypto.randomUUID(),
      };
    else if (editor.action === "course.enroll") {
      const existing = detail.courses.find(
        (x) =>
          x.registration_id === program?.id &&
          x.offering_id === text("offeringId"),
      );
      id = existing?.id ?? crypto.randomUUID();
      input = {
        registrationId: program!.id,
        offeringId: text("offeringId"),
        version: existing?.version ?? 0,
        reason: text("reason"),
      };
    } else if (editor.action === "credit.record")
      input = {
        registrationId: program!.id,
        unitId: text("unitId"),
        completedOn: text("completedOn"),
        evidence: text("evidence"),
        reason: text("reason"),
      };
    await api.command(editor.action, id, input);
  }
  function history(events: History[]) {
    return (
      <details>
        <summary>Decision history ({events.length})</summary>
        <ol>
          {events.map((h, i) => (
            <li key={i}>
              {new Date(h.at).toLocaleString("en-KE")} / {pretty(h.action)} /{" "}
              {h.reason}
            </li>
          ))}
        </ol>
      </details>
    );
  }
  function contactFields(sponsor = false) {
    const count = sponsor ? sponsorCount : contactCount,
      prefix = sponsor ? "sponsor:" : "contact:",
      rows =
        (sponsor ? editor?.profile?.sponsors : editor?.profile?.contacts) ?? [];
    return (
      <fieldset>
        <legend>
          {sponsor ? "Sponsors" : "Contacts and emergency contacts"}
        </legend>
        {Array.from({ length: count }, (_, i) => (
          <div className="form-grid" key={i}>
            {[
              "name",
              "phone",
              "email",
              sponsor ? "reference" : "relationship",
            ].map((key) => (
              <label key={key}>
                {pretty(key)}
                <input
                  required={key === "name"}
                  type={key === "email" ? "email" : "text"}
                  maxLength={
                    key === "name"
                      ? 120
                      : key === "reference"
                        ? 200
                        : key === "relationship"
                          ? 100
                          : key === "email"
                            ? 254
                            : 50
                  }
                  name={prefix + key + ":" + i}
                  defaultValue={String(rows[i]?.[key as keyof Contact] ?? "")}
                />
              </label>
            ))}
            {!sponsor && (
              <label>
                <input
                  type="checkbox"
                  name={prefix + "isEmergency:" + i}
                  defaultChecked={rows[i]?.isEmergency ?? false}
                />
                Emergency contact
              </label>
            )}
          </div>
        ))}
        <div className="feature-actions">
          <button
            type="button"
            disabled={count >= 10}
            onClick={() =>
              sponsor
                ? setSponsorCount((x) => x + 1)
                : setContactCount((x) => x + 1)
            }
          >
            Add {sponsor ? "sponsor" : "contact"}
          </button>
          <button
            type="button"
            disabled={!count}
            onClick={() =>
              sponsor
                ? setSponsorCount((x) => x - 1)
                : setContactCount((x) => x - 1)
            }
          >
            Remove last {sponsor ? "sponsor" : "contact"}
          </button>
        </div>
      </fieldset>
    );
  }
  return (
    <section className="panel institution-feature">
      <div className="panel-heading">
        <div>
          <h2>Student records and registration</h2>
          <p className="muted">
            Profiles, program history and course enrollment for your
            institution.
          </p>
        </div>
        <button
          className="secondary"
          disabled={api.busy || loading || !!api.pending}
          onClick={() => {
            api.refresh();
            setDetailRefresh((x) => x + 1);
          }}
        >
          Refresh records
        </button>
      </div>
      {api.error && (
        <p className="alert" role="alert">
          {api.error}
        </p>
      )}
      {api.pending && !api.busy && (
        <p className="notice">
          The response was interrupted. Resolve this request before navigating
          away.{" "}
          <button onClick={() => void api.retry()}>Retry last request</button>
        </p>
      )}
      {(api.busy || loading) && (
        <p role="status">Contacting the institution server...</p>
      )}
      {!selected && (
        <>
          <label>
            Find student
            <input
              placeholder="Name or admission number"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Admission number</th>
                  <th>Student</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {api.data?.records
                  .filter((x) =>
                    [
                      x.payload.firstName,
                      x.payload.lastName,
                      x.payload.admissionNumber,
                    ]
                      .join(" ")
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .map((x) => (
                    <tr key={x.id}>
                      <td>{x.payload.admissionNumber}</td>
                      <td>
                        {x.payload.firstName} {x.payload.lastName}
                      </td>
                      <td>
                        <button
                          className="text-button"
                          onClick={() => setSelected(x.id)}
                        >
                          Open student
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {api.data && !api.data.records.length && (
            <p>
              No admitted students yet. Confirm an admission to create a student
              record.
            </p>
          )}
        </>
      )}
      {selected && !detail && !loading && (
        <button
          className="secondary"
          onClick={() => {
            setSelected(null);
            setEditor(null);
          }}
        >
          Back to student records
        </button>
      )}
      {detail && !editor && (
        <>
          <div className="panel-heading">
            <div>
              <h3>
                {detail.student.payload.firstName}{" "}
                {detail.student.payload.lastName}
              </h3>
              <p>
                {detail.student.payload.admissionNumber} /{" "}
                {detail.student.payload.active
                  ? "Active identity"
                  : "Inactive identity"}
              </p>
              <p>
                Birth date: {detail.student.payload.birthDate ?? "Not provided"}
              </p>
            </div>
            <button className="secondary" onClick={() => setSelected(null)}>
              Back to student records
            </button>
          </div>
          {detail.capabilities.manageAccess && (
            <StudentAccess
              key={detail.student.id}
              studentId={detail.student.id}
              account={detail.account}
              choice={props.choice}
              csrf={props.csrf}
              onChanged={() => setDetailRefresh((x) => x + 1)}
              onAccessDenied={props.onAccessDenied}
            />
          )}
          <h3>Contact profile</h3>
          <p>
            {detail.profile.payload.preferredName ?? "No preferred name"} /{" "}
            {detail.profile.payload.email ?? "No email"} /{" "}
            {detail.profile.payload.phone ?? "No phone"}
          </p>
          <p>{detail.profile.payload.address ?? "No address recorded"}</p>
          <button
            disabled={api.busy || !!api.pending}
            onClick={() => {
              setEditor({
                action: "profile.save",
                subjectId: detail.student.id,
                version: detail.profile.version,
                profile: structuredClone(detail.profile.payload),
              });
              setContactCount(detail.profile.payload.contacts.length);
              setSponsorCount(detail.profile.payload.sponsors.length);
            }}
          >
            Edit contact profile
          </button>
          <h3>Contacts</h3>
          <ul>
            {detail.profile.payload.contacts.map((c, i) => (
              <li key={i}>
                {c.name} / {c.relationship} / {c.phone} / {c.email}{" "}
                {c.isEmergency && "/ Emergency contact"}
              </li>
            ))}
          </ul>
          <h3>Sponsors</h3>
          <ul>
            {detail.profile.payload.sponsors.map((c, i) => (
              <li key={i}>
                {c.name} / {c.phone} / {c.email} / {c.reference}
              </li>
            ))}
          </ul>
          <h3>Program history</h3>
          {!detail.registrations.length && (
            <p>
              No admission-linked program history. Legacy class placement is
              preserved; it does not automatically create tertiary
              registrations.
            </p>
          )}
          {detail.registrations.map((r) => (
            <article key={r.id} className="registration-card">
              <h3>{label(r.program_id)}</h3>
              <p>
                {label(r.intake_id)} / {label(r.cohort_id)} / {pretty(r.status)}{" "}
                / revision {r.version}
              </p>
              <p>
                Curriculum: {label(r.curriculum_id)}
                {r.previous_registration_id &&
                  " / transferred from " + r.previous_registration_id}
              </p>
              <div className="feature-actions">
                {r.status === "pending_registration" && (
                  <button
                    disabled={api.busy || !!api.pending}
                    onClick={() =>
                      open("program.activate", r.id, r.version, r.id)
                    }
                  >
                    Activate program
                  </button>
                )}
                {["active", "pending_registration"].includes(r.status) && (
                  <>
                    <button
                      className="secondary"
                      onClick={() =>
                        open("program.withdraw", r.id, r.version, r.id)
                      }
                    >
                      Withdraw program
                    </button>
                    <button
                      className="secondary"
                      onClick={() =>
                        open("program.transfer", r.id, r.version, r.id)
                      }
                    >
                      Transfer program
                    </button>
                    <button
                      className="secondary"
                      onClick={() =>
                        open("credit.record", crypto.randomUUID(), 0, r.id)
                      }
                    >
                      Verify prior learning
                    </button>
                  </>
                )}
                {r.status === "withdrawn" && (
                  <>
                    <button
                      onClick={() =>
                        open("program.readmit", r.id, r.version, r.id)
                      }
                    >
                      Readmit program
                    </button>
                    <button
                      className="secondary"
                      onClick={() =>
                        open("program.transfer", r.id, r.version, r.id)
                      }
                    >
                      Transfer for readmission
                    </button>
                  </>
                )}
                {r.status === "active" && (
                  <button
                    onClick={() =>
                      open("course.enroll", crypto.randomUUID(), 0, r.id)
                    }
                  >
                    Enroll in course
                  </button>
                )}
              </div>
              {history(r.history)}
              <h3>Course registrations</h3>
              {detail.courses
                .filter((c) => c.registration_id === r.id)
                .map((c) => (
                  <div className="registration-card" key={c.id}>
                    <p>
                      {label(c.unit_id)} / {label(c.period_id)} /{" "}
                      {label(c.offering_id)} / {pretty(c.status)}
                    </p>
                    {c.status === "registered" && (
                      <button
                        className="text-button"
                        disabled={api.busy || !!api.pending}
                        onClick={() =>
                          open("course.withdraw", c.id, c.version, r.id)
                        }
                      >
                        Withdraw course
                      </button>
                    )}
                    {history(c.history)}
                  </div>
                ))}
              <h3>Verified prior learning</h3>
              <p className="muted">
                Evidence of prior completion for prerequisite checks; these
                records are not grades or published results.
              </p>
              {detail.priorLearning
                .filter((c) => c.registration_id === r.id)
                .map((c) => (
                  <div className="registration-card" key={c.id}>
                    <p>
                      {label(c.unit_id)} / {c.payload.completedOn} /{" "}
                      {c.valid ? "Verified" : "Voided"}
                    </p>
                    <p>{c.payload.evidence}</p>
                    {c.valid && (
                      <button
                        className="text-button"
                        onClick={() =>
                          open("credit.void", c.id, c.version, r.id)
                        }
                      >
                        Void prior learning
                      </button>
                    )}
                    {history(c.history)}
                  </div>
                ))}
            </article>
          ))}
        </>
      )}
      {detail && editor && (
        <form key={editor.action + editor.subjectId} onSubmit={save}>
          <h3>{pretty(editor.action.replaceAll(".", " "))}</h3>
          <fieldset disabled={api.busy || loading || !!api.pending}>
            {editor.action === "profile.save" && (
              <>
                <div className="form-grid">
                  {["preferredName", "email", "phone", "address"].map((key) => (
                    <label key={key}>
                      {pretty(key.replace(/([A-Z])/g, " $1"))}
                      <input
                        type={key === "email" ? "email" : "text"}
                        name={key}
                        maxLength={
                          key === "address"
                            ? 1000
                            : key === "email"
                              ? 254
                              : key === "phone"
                                ? 50
                                : 100
                        }
                        defaultValue={String(
                          editor.profile?.[key as keyof Profile] ?? "",
                        )}
                      />
                    </label>
                  ))}
                </div>
                {contactFields()}
                {contactFields(true)}
              </>
            )}
            {editor.action === "program.withdraw" && (
              <p>
                Withdrawal cancels current course registrations and releases
                seats. All history is retained.
              </p>
            )}
            {editor.action === "program.readmit" && (
              <p>
                Readmission returns this program to pending activation.
                Withdrawn courses are not automatically restored. Existing
                prior-learning verification is retained unless explicitly
                voided.
              </p>
            )}
            {editor.action === "program.transfer" && (
              <>
                <p>
                  The current program and its courses will close. A linked
                  pending registration will be created; prior learning must be
                  reviewed separately.
                </p>
                <label>
                  Target intake
                  <select required aria-label="Target intake" name="intakeId">
                    <option value="">Choose...</option>
                    {detail.academics
                      .filter(
                        (x) =>
                          x.kind === "intake" &&
                          x.id !== program?.intake_id &&
                          x.payload.status === "open",
                      )
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {label(x.id)}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Target cohort (optional)
                  <select name="cohortId">
                    <option value="">No cohort</option>
                    {detail.academics
                      .filter((x) => x.kind === "cohort")
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {label(x.id)} / {label(x.payload.intakeId)}
                        </option>
                      ))}
                  </select>
                </label>
              </>
            )}
            {editor.action === "course.enroll" && (
              <>
                <p>
                  The server checks the registration window, prerequisite
                  verification and available seats before confirming enrollment.
                </p>
                <label>
                  Course offering
                  <select
                    required
                    aria-label="Course offering"
                    name="offeringId"
                  >
                    <option value="">Choose...</option>
                    {detail.academics
                      .filter(
                        (x) =>
                          x.kind === "offering" &&
                          x.payload.status === "open" &&
                          x.payload.curriculumIds.includes(
                            program?.curriculum_id,
                          ),
                      )
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {label(x.payload.unitId)} /{" "}
                          {label(x.payload.periodId)} / {x.payload.section} /{" "}
                          {x.payload.capacity ?? "No set"} capacity
                        </option>
                      ))}
                  </select>
                </label>
              </>
            )}
            {editor.action === "credit.record" && (
              <>
                <p>
                  Confirm documentary evidence of prior completion. This does
                  not create an assessment result.
                </p>
                <label>
                  Completed unit
                  <select required aria-label="Completed unit" name="unitId">
                    <option value="">Choose...</option>
                    {detail.academics
                      .find((x) => x.id === program?.curriculum_id)
                      ?.payload.units.map((u: { unitId: string }) => (
                        <option key={u.unitId} value={u.unitId}>
                          {label(u.unitId)}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Completion date
                  <input required type="date" name="completedOn" />
                </label>
                <label>
                  Evidence
                  <textarea required name="evidence" maxLength={1000} />
                </label>
              </>
            )}
            <label>
              Reason
              <textarea required name="reason" maxLength={2000} />
            </label>
            <div className="feature-actions">
              <button>Confirm change</button>
              <button
                type="button"
                className="secondary"
                onClick={() => setEditor(null)}
              >
                Cancel
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
