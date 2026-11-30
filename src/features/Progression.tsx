import { SemesterClose } from "./SemesterClose";
import { useEffect, useState, type FormEvent } from "react";
import { request, ApiError, errorMessage, type Choice } from "../lib/api";
type Record = {
  id: string;
  name: string;
  reference: string;
  program: string;
  status: string;
  active: boolean;
  ready: boolean;
  fingerprint: string;
  courses: { id: string; unit: string; status: string; score: string | null }[];
  decision: null | {
    version: number;
    decision: string;
    reason: string;
    current: boolean;
    decidedAt: string;
  };
};
type Data = {
  periods: { id: string; name: string; status: string }[];
  period: null | { id: string; name: string; status: string };
  records: Record[];
  next: string | null;
  canDecide: boolean;
  canClose: boolean;
};
type Command = {
  operationId: string;
  registrationId: string;
  periodId: string;
  version: number;
  fingerprint: string;
  decision: string;
  reason: string;
};
export function Progression({
  choice,
  csrf,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
}) {
  const [periodId, setPeriodId] = useState(""),
    [after, setAfter] = useState(""),
    [search, setSearch] = useState(""),
    [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [refresh, setRefresh] = useState(0),
    [selected, setSelected] = useState<Record | null>(null),
    [decision, setDecision] = useState("hold"),
    [reason, setReason] = useState(""),
    [pending, setPending] = useState<Command | null>(null),
    [busy, setBusy] = useState(false);
  const q = () =>
    new URLSearchParams({
      schoolId: choice.schoolId,
      workspace: choice.workspace,
      legacy: String(choice.legacy),
    });
  useEffect(() => {
    const c = new AbortController();
    let active = true;
    setData(null);
    setError("");
    const offline = () => {
      c.abort();
      setData(null);
      setError("Connection lost. Reconnect and refresh the review.");
    };
    window.addEventListener("offline", offline);
    const params = q();
    if (periodId) params.set("periodId", periodId);
    if (after) params.set("after", after);
    if (search) params.set("search", search);
    void request<Data>("/web/progression?" + params, {
      signal: AbortSignal.any([c.signal, AbortSignal.timeout(15000)]),
    })
      .then((r) => {
        if (active && !c.signal.aborted) setData(r);
      })
      .catch((e) => {
        if (!active || c.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status))
          onAccessDenied();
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
    periodId,
    after,
    search,
    refresh,
  ]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!selected || !data?.period) return;
    const body = pending ?? {
      operationId: crypto.randomUUID(),
      registrationId: selected.id,
      periodId: data.period.id,
      version: selected.decision?.version ?? 0,
      fingerprint: selected.fingerprint,
      decision,
      reason,
    };
    setPending(body);
    setBusy(true);
    setError("");
    try {
      await request("/web/progression/commands?" + q(), {
        method: "POST",
        csrf,
        body,
        signal: AbortSignal.timeout(15000),
      });
      setPending(null);
      setSelected(null);
      setReason("");
      setNotice("Progression decision confirmed by the server.");
      setRefresh((x) => x + 1);
    } catch (e) {
      setError(errorMessage(e));
      if (e instanceof ApiError && e.status < 500) {
        setPending(null);
        if (e.status === 409) {
          setSelected(null);
          setRefresh((x) => x + 1);
        }
        if ([401, 403, 423].includes(e.status)) onAccessDenied();
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="panel institution-feature setup-feature"
      aria-label="Semester progression"
    >
      <div className="panel-heading">
        <div>
          <span className="eyebrow">SEMESTER REVIEW</span>
          <h2>Semester progression</h2>
          <p className="muted">
            Review published results and record a Registrar decision. Decisions
            do not enroll courses, close a semester or award a qualification.
          </p>
        </div>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => {
            if (!pending) setSelected(null);
            setRefresh((x) => x + 1);
          }}
        >
          Refresh progression
        </button>
      </div>
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p role="status">Loading semester review…</p>}
      {data && (
        <>
          <div className="form-grid">
            <label>
              Review semester
              <select
                aria-label="Review semester"
                value={data.period?.id ?? ""}
                disabled={!!pending || busy}
                onChange={(e) => {
                  setPeriodId(e.target.value);
                  setAfter("");
                  setSelected(null);
                  setNotice("");
                }}
              >
                {data.periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.status}
                  </option>
                ))}
              </select>
            </label>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSearch(
                  String(new FormData(e.currentTarget).get("search") ?? ""),
                );
                setAfter("");
                setSelected(null);
              }}
            >
              <label>
                Find student
                <input
                  name="search"
                  maxLength={200}
                  disabled={!!pending || busy}
                  defaultValue={search}
                />
              </label>
              <button className="secondary" disabled={!!pending || busy}>
                Search progression
              </button>
            </form>
          </div>
          {!data.period && (
            <p>Create academic semesters before reviewing progression.</p>
          )}
          {data.period && !data.records.length && (
            <p>No course registrations match this semester and search.</p>
          )}
          {selected && (
            <form
              onSubmit={submit}
              className="panel"
              aria-label="Confirm progression decision"
            >
              <h3>Review {selected.name}</h3>
              <p>
                {selected.reference} · {selected.program}
              </p>
              <p>
                A Progress decision requires an active student, an active
                program and published results for every registered course in
                this semester. The Registrar applies the institution’s academic
                policy; no pass threshold is assumed.
              </p>
              <label>
                Decision
                <select
                  aria-label="Decision"
                  value={decision}
                  disabled={!!pending || busy}
                  onChange={(e) => setDecision(e.target.value)}
                >
                  <option value="hold">Hold</option>
                  <option value="progress" disabled={!selected.ready}>
                    Progress
                  </option>
                </select>
              </label>
              <label>
                Decision reason
                <textarea
                  value={reason}
                  disabled={!!pending || busy}
                  required
                  maxLength={2000}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <div className="actions">
                <button disabled={busy}>
                  {busy
                    ? "Confirming…"
                    : pending
                      ? "Retry same decision"
                      : "Confirm progression decision"}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={!!pending || busy}
                  onClick={() => setSelected(null)}
                >
                  Cancel review
                </button>
              </div>
              {pending && (
                <p role="status">
                  Keep this review open until the server confirms the decision.
                  Retrying uses the same request.
                </p>
              )}
            </form>
          )}
          {data.canClose && data.period && !pending && (
            <SemesterClose
              onAccessDenied={onAccessDenied}
              key={data.period.id}
              choice={choice}
              periodId={data.period.id}
              csrf={csrf}
              onConfirmed={() => {
                setNotice("Semester closure confirmed by the server.");
                setRefresh((x) => x + 1);
              }}
            />
          )}
          <ul className="setup-steps">
            {data.records.map((r) => (
              <li key={r.id}>
                <h3>{r.name}</h3>
                <p>
                  {r.reference} · {r.program} · {r.status.replaceAll("_", " ")}
                  {!r.active ? " · Student inactive" : ""}
                </p>
                <p>
                  {r.ready
                    ? "Published evidence available for Registrar review."
                    : "Progress blocked: check active status and missing published results."}
                </p>
                {r.decision && (
                  <p>
                    <strong>
                      {r.decision.decision === "progress" ? "Progress" : "Hold"}
                    </strong>{" "}
                    ·{" "}
                    {r.decision.current
                      ? "Evidence current"
                      : "Evidence changed — review again"}
                    <br />
                    {r.decision.reason}
                  </p>
                )}
                <ul>
                  {r.courses.map((c) => (
                    <li key={c.id}>
                      {c.unit} · {c.status} ·{" "}
                      {c.score === null
                        ? "No published result"
                        : `${(Number(c.score) / 100).toFixed(2)}%`}
                    </li>
                  ))}
                </ul>
                {data.canDecide && (
                  <button
                    className="secondary"
                    disabled={!!pending || busy}
                    onClick={() => {
                      setSelected(r);
                      setReason("");
                      setDecision("hold");
                      setNotice("");
                    }}
                  >
                    Review {r.reference}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="actions">
            <button
              className="secondary"
              disabled={!after || !!pending || busy}
              onClick={() => {
                setAfter("");
                setSelected(null);
              }}
            >
              First progression page
            </button>
            <button
              className="secondary"
              disabled={!data.next || !!pending || busy}
              onClick={() => {
                setAfter(data.next ?? "");
                setSelected(null);
              }}
            >
              Next progression page
            </button>
          </div>
        </>
      )}
    </section>
  );
}
