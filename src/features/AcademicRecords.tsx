import { useEffect, useState, type FormEvent } from "react";
import { request, ApiError, errorMessage, type Choice } from "../lib/api";
type Course = {
  id: string;
  unit_code: string;
  unit: string;
  program: string;
  program_status: string;
  period: string;
  status: string;
  score: string | null;
};
type Snapshot = {
  school: string;
  student: { id: string; name: string; admissionNumber: string };
  courses: Course[];
};
type Document = {
  id: string;
  number: string;
  issuedAt: string;
  status: string;
  sourceCurrent: boolean;
  canPrint: boolean;
  canRevoke: boolean;
  snapshot: Snapshot | null;
  reason?: string;
  revocationReason?: string;
};
type Data = {
  students: {
    id: string;
    first_name: string;
    last_name: string;
    reference: string;
  }[];
  next: string | null;
  record: null | {
    snapshot: Snapshot;
    fingerprint: string;
    canIssue: boolean;
    unpublished: number;
  };
  transcripts: {
    id: string;
    number: string;
    issuedAt: string;
    status: string;
    sourceCurrent: boolean;
  }[];
  canIssue: boolean;
};
type Command = {
  operationId: string;
  action: string;
  studentId?: string;
  fingerprint?: string;
  transcriptId?: string;
  reason: string;
};
const percent = (value: string | null) =>
  value === null ? "Not published" : `${(Number(value) / 100).toFixed(2)}%`;
export function AcademicRecords({
  choice,
  csrf,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
}) {
  const [studentId, setStudentId] = useState(""),
    [search, setSearch] = useState(""),
    [after, setAfter] = useState(""),
    [data, setData] = useState<Data | null>(null),
    [doc, setDoc] = useState<Document | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [refresh, setRefresh] = useState(0),
    [mode, setMode] = useState<"issue" | "revoke" | null>(null),
    [reason, setReason] = useState(""),
    [pending, setPending] = useState<Command | null>(null),
    [busy, setBusy] = useState(false),
    [printing, setPrinting] = useState(false);
  const q = () =>
    new URLSearchParams({
      schoolId: choice.schoolId,
      workspace: choice.workspace,
      legacy: String(choice.legacy),
    });
  function denied(e: unknown) {
    if (e instanceof ApiError && [401, 403, 423].includes(e.status)) {
      setData(null);
      setDoc(null);
      onAccessDenied();
    }
  }
  useEffect(() => {
    const c = new AbortController();
    let active = true;
    setData(null);
    setDoc(null);
    setError("");
    const offline = () => {
      c.abort();
      setData(null);
      setDoc(null);
      setError("Connection lost. Reconnect and refresh academic records.");
    };
    window.addEventListener("offline", offline);
    const params = q();
    if (studentId) params.set("studentId", studentId);
    if (search) params.set("search", search);
    if (after) params.set("after", after);
    void request<Data>("/web/academic-records?" + params, {
      signal: AbortSignal.any([c.signal, AbortSignal.timeout(15000)]),
    })
      .then((r) => {
        if (active && !c.signal.aborted) setData(r);
      })
      .catch((e) => {
        if (!active || c.signal.aborted) return;
        setError(errorMessage(e));
        denied(e);
      });
    return () => {
      active = false;
      c.abort();
      window.removeEventListener("offline", offline);
    };
  }, [
    choice.schoolId,
    choice.workspace,
    choice.legacy,
    studentId,
    search,
    after,
    refresh,
  ]);
  useEffect(() => {
    if (printing && doc?.canPrint) {
      setPrinting(false);
      window.print();
    }
  }, [printing, doc]);
  async function open(id: string, print = false) {
    setBusy(true);
    setError("");
    setDoc(null);
    try {
      const result = await request<Document>(
        "/web/academic-records/transcript/" + id + "?" + q(),
        { signal: AbortSignal.timeout(15000) },
      );
      setDoc(result);
      if (print && result.canPrint) setPrinting(true);
      else if (print)
        setError(
          "This transcript cannot be printed because it is revoked or its source evidence changed.",
        );
    } catch (e) {
      setError(errorMessage(e));
      denied(e);
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!data?.record || !mode) return;
    const body = pending ?? {
      operationId: crypto.randomUUID(),
      action: mode,
      reason,
      ...(mode === "issue"
        ? {
            studentId: data.record.snapshot.student.id,
            fingerprint: data.record.fingerprint,
          }
        : { transcriptId: doc?.id }),
    };
    setPending(body);
    setBusy(true);
    setError("");
    try {
      await request("/web/academic-records/commands?" + q(), {
        method: "POST",
        csrf,
        body,
        signal: AbortSignal.timeout(15000),
      });
      setPending(null);
      setMode(null);
      setReason("");
      setNotice(
        mode === "issue"
          ? "Transcript issuance confirmed by the server."
          : "Transcript revocation confirmed by the server.",
      );
      setRefresh((x) => x + 1);
    } catch (e) {
      setError(errorMessage(e));
      denied(e);
      if (e instanceof ApiError && e.status < 500) setPending(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="panel institution-feature setup-feature academic-record-feature"
      aria-label="Academic records"
    >
      <div className="panel-heading">
        <div>
          <span className="eyebrow">ACADEMIC RECORDS</span>
          <h2>
            {choice.workspace === "student"
              ? "My academic record"
              : "Academic records & transcripts"}
          </h2>
          <p className="muted">
            Published percentages across semesters. Program status is shown
            separately; grade scales and GPA require an institution grading
            policy.
          </p>
        </div>
        <button
          className="secondary"
          disabled={busy || !!pending}
          onClick={() => {
            setMode(null);
            setRefresh((x) => x + 1);
          }}
        >
          Refresh academic record
        </button>
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p role="status">Loading academic record…</p>}
      {data && !data.record && (
        <>
          <form
            className="inline-fields"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(
                String(new FormData(e.currentTarget).get("search") ?? ""),
              );
              setAfter("");
            }}
          >
            <label>
              Find academic record
              <input name="search" maxLength={200} defaultValue={search} />
            </label>
            <button>Search records</button>
          </form>
          {!data.students.length && <p>No students match your search.</p>}
          <ul className="setup-steps">
            {data.students.map((s) => (
              <li key={s.id}>
                <h3>
                  {s.first_name} {s.last_name}
                </h3>
                <p>{s.reference}</p>
                <button
                  className="secondary"
                  onClick={() => {
                    setStudentId(s.id);
                    setNotice("");
                  }}
                >
                  Open academic record {s.reference}
                </button>
              </li>
            ))}
          </ul>
          <div className="actions">
            <button
              className="secondary"
              disabled={!after}
              onClick={() => setAfter("")}
            >
              First student page
            </button>
            <button
              className="secondary"
              disabled={!data.next}
              onClick={() => setAfter(data.next ?? "")}
            >
              Next student page
            </button>
          </div>
        </>
      )}
      {data?.record && (
        <>
          {choice.workspace !== "student" && (
            <button
              className="secondary"
              disabled={busy || !!pending}
              onClick={() => {
                setStudentId("");
                setMode(null);
                setNotice("");
              }}
            >
              Back to academic directory
            </button>
          )}
          <h3>{data.record.snapshot.student.name}</h3>
          <p>
            {data.record.snapshot.student.admissionNumber} ·{" "}
            {data.record.snapshot.school}
          </p>
          <h3>Live published record</h3>
          {data.record.unpublished > 0 && (
            <p>
              {data.record.unpublished} registered courses await published
              results. Issuance is blocked until all registered courses have a
              published result.
            </p>
          )}
          {!data.record.snapshot.courses.length && (
            <p>No course history yet.</p>
          )}
          <ul className="setup-steps">
            {data.record.snapshot.courses.map((c) => (
              <li key={c.id}>
                <h3>
                  {c.unit_code} · {c.unit}
                </h3>
                <p>
                  {c.period} · {c.program} · Program {c.program_status}
                </p>
                <p>
                  {c.status} · {percent(c.score)}
                </p>
              </li>
            ))}
          </ul>
          {data.canIssue && (
            <button
              disabled={
                busy ||
                !!pending ||
                data.transcripts.some(
                  (t) => t.status === "issued" && t.sourceCurrent,
                )
              }
              onClick={() => {
                setMode("issue");
                setReason("");
                setNotice("");
              }}
            >
              Issue published-results transcript
            </button>
          )}
          <h3>Issued transcripts</h3>
          {!data.transcripts.length && <p>No transcripts issued.</p>}
          <ul className="setup-steps">
            {data.transcripts.map((t) => (
              <li key={t.id}>
                <h3>{t.number}</h3>
                <p>
                  {t.status} ·{" "}
                  {new Date(t.issuedAt).toLocaleDateString("en-KE")}
                </p>
                {!t.sourceCurrent && (
                  <p>Source results changed — Registrar review required.</p>
                )}
                <button
                  className="secondary"
                  disabled={busy || !!pending}
                  onClick={() => {
                    setMode(null);
                    void open(t.id);
                  }}
                >
                  Open transcript {t.number}
                </button>
              </li>
            ))}
          </ul>
          {mode && (
            <form
              className="panel"
              aria-label="Confirm transcript action"
              onSubmit={submit}
            >
              <h3>
                {mode === "issue" ? "Issue transcript" : "Revoke transcript"}
              </h3>
              <p>
                {mode === "issue"
                  ? "This creates a numbered snapshot of the current published results."
                  : "The issued snapshot remains in history and will be marked revoked."}
              </p>
              <label>
                Transcript reason
                <textarea
                  required
                  maxLength={2000}
                  disabled={busy || !!pending}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <div className="actions">
                <button disabled={busy}>
                  {busy
                    ? "Confirming…"
                    : pending
                      ? "Retry transcript action"
                      : "Confirm transcript action"}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy || !!pending}
                  onClick={() => setMode(null)}
                >
                  Cancel transcript action
                </button>
              </div>
            </form>
          )}
        </>
      )}
      {doc && (
        <article
          className="receipt-document academic-transcript"
          aria-label="Issued academic transcript"
        >
          <header>
            <img src="/scholar-icon.png" alt="" width={56} height={56} />
            <h2>{doc.snapshot?.school ?? "Scholar"}</h2>
            <h3>Published-results transcript</h3>
          </header>
          <p>
            <strong>{doc.number}</strong> · {doc.status} · Issued{" "}
            {new Date(doc.issuedAt).toLocaleDateString("en-KE")}
          </p>
          {!doc.sourceCurrent && (
            <p role="status">
              Source evidence changed. Registrar review required.
            </p>
          )}
          {doc.status === "revoked" && (
            <p role="status">This transcript has been revoked.</p>
          )}
          {doc.snapshot && (
            <>
              <h3>{doc.snapshot.student.name}</h3>
              <p>{doc.snapshot.student.admissionNumber}</p>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Semester</th>
                      <th>Program / unit</th>
                      <th>Course status</th>
                      <th>Published result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.snapshot.courses.map((c) => (
                      <tr key={c.id}>
                        <td>{c.period}</td>
                        <td>
                          {c.program}
                          <br />
                          {c.unit_code} · {c.unit}
                          <br />
                          Program {c.program_status}
                        </td>
                        <td>{c.status}</td>
                        <td>{percent(c.score)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                Issued from the institution’s published results. Document status
                and source currency are checked in Scholar before printing.
              </p>
            </>
          )}
          {doc.reason && <p className="no-print">Issue reason: {doc.reason}</p>}
          {doc.revocationReason && (
            <p className="no-print">
              Revocation reason: {doc.revocationReason}
            </p>
          )}
          <div className="actions no-print">
            <button
              disabled={busy || !doc.canPrint || !!pending}
              onClick={() => void open(doc.id, true)}
            >
              Print transcript
            </button>
            {doc.canRevoke && (
              <button
                className="secondary"
                disabled={busy || !!pending}
                onClick={() => {
                  setMode("revoke");
                  setReason("");
                }}
              >
                Revoke transcript
              </button>
            )}
          </div>
        </article>
      )}
    </section>
  );
}
