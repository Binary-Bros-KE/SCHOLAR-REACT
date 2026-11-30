import { useEffect, useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
type Catalog = {
  curricula: {
    id: string;
    name: string;
    status: string;
    curriculum_version: string;
    policy_id: string | null;
    assignment_version: number | null;
  }[];
  policies: { id: string; name: string; version: number }[];
  canAssign: boolean;
  canDecide: boolean;
};
type Entry = {
  id: string;
  first_name: string;
  last_name: string;
  reference: string;
  program: string;
  status: string;
};
type Review = {
  history: {
    version: number;
    decision: string;
    reason: string;
    decided_at: string;
  }[];
  id: string;
  name: string;
  reference: string;
  program: string;
  status: string;
  curriculum: { id: string; name: string };
  policy: { id: string; name: string; version: number } | null;
  units: {
    unitId: string;
    name?: string;
    requirement: string;
    creditHundredths: number | null;
    recognized: boolean;
    repeated: boolean;
    grade: { label: string; scoreHundredths: number; pass: boolean } | null;
    satisfied: boolean;
    attempts: unknown[];
  }[];
  earnedCreditsHundredths: string;
  gpaHundredths: number | null;
  blockers: string[];
  flags: string[];
  ready: boolean;
  fingerprint: string;
  canDecide: boolean;
  decision: {
    version: number;
    decision: string;
    reason: string;
    decidedAt: string;
    sourceCurrent: boolean;
  } | null;
};
const amount = (x: number | string) => (Number(x) / 100).toFixed(2);
export function CompletionReview({
  choice,
  csrf,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null),
    [entries, setEntries] = useState<Entry[]>([]),
    [next, setNext] = useState<string | null>(null),
    [search, setSearch] = useState(""),
    [review, setReview] = useState<Review | null>(null),
    [curriculumId, setCurriculumId] = useState(""),
    [policyId, setPolicyId] = useState(""),
    [assignmentReason, setAssignmentReason] = useState(""),
    [reason, setReason] = useState(""),
    [decision, setDecision] = useState("hold"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState<Record<string, unknown> | null>(null);
  const q = new URLSearchParams({
    schoolId: choice.schoolId,
    workspace: choice.workspace,
    legacy: String(choice.legacy),
  }).toString();
  const fail = (e: unknown) => {
    setError(errorMessage(e));
    if (e instanceof ApiError && [401, 403, 423].includes(e.status))
      onAccessDenied();
  };
  async function load(after?: string, signal?: AbortSignal) {
    const timeout = signal ?? AbortSignal.timeout(15000);
    const [c, d] = await Promise.all([
      request<Catalog>("/web/completion/catalog?" + q, { signal: timeout }),
      request<{ records: Entry[]; next: string | null }>(
        "/web/completion?" +
          q +
          "&" +
          new URLSearchParams({ search, ...(after ? { after } : {}) }),
        { signal: timeout },
      ),
    ]);
    setCatalog(c);
    setEntries(d.records);
    setNext(d.next);
  }
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    void load(
      undefined,
      AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    )
      .catch((e) => {
        if (!controller.signal.aborted) fail(e);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [q]);
  async function open(id: string) {
    setBusy(true);
    setError("");
    setNotice("");
    setReview(null);
    setReason("");
    setDecision("hold");
    try {
      setReview(
        await request<Review>(
          "/web/completion?" + q + "&registrationId=" + id,
          { signal: AbortSignal.timeout(15000) },
        ),
      );
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function refresh(e?: FormEvent, after?: string) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    setReview(null);
    try {
      await load(after);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function send(body: Record<string, unknown>) {
    setPending(body);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("/web/completion/commands?" + q, {
        method: "POST",
        csrf,
        body,
        signal: AbortSignal.timeout(15000),
      });
      setPending(null);
      setReason("");
      setAssignmentReason("");
      await load();
      if (review)
        setReview(
          await request<Review>(
            "/web/completion?" + q + "&registrationId=" + review.id,
          ),
        );
      setNotice(
        body.action === "assign"
          ? "Curriculum policy assigned. Existing completion decisions require current evidence."
          : "Registrar decision recorded.",
      );
    } catch (e) {
      fail(e);
      if (e instanceof ApiError && e.status < 500) {
        setPending(null);
        if (e.status === 409) setReview(null);
      }
    } finally {
      setBusy(false);
    }
  }
  const selected = catalog?.curricula.find((c) => c.id === curriculumId);
  function assign(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    if (
      !window.confirm(
        "Apply this policy to all completion reviews for this curriculum, including existing registrations? Existing approval evidence may become stale. Results and transcripts will not be changed.",
      )
    )
      return;
    void send({
      operationId: crypto.randomUUID(),
      action: "assign",
      curriculumId,
      policyId,
      version: selected.assignment_version ?? 0,
      reason: assignmentReason,
    });
  }
  function decide(e: FormEvent) {
    e.preventDefault();
    if (!review) return;
    if (
      !window.confirm(
        "Record this Registrar completion " +
          decision +
          " decision? This records an academic review; it does not issue an award or change program status.",
      )
    )
      return;
    void send({
      operationId: crypto.randomUUID(),
      action: "decide",
      registrationId: review.id,
      version: review.decision?.version ?? 0,
      fingerprint: review.fingerprint,
      decision,
      reason,
    });
  }
  return (
    <section className="institution-feature" aria-label="Completion review">
      <div className="panel">
        <h2>Curriculum policies & completion review</h2>
        <p>
          Reviews use the assigned published policy, published course results
          and verified recognized learning. Approval records an academic
          decision; awards, final certificates and program status changes remain
          separate.
        </p>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {pending && !busy && (
          <div role="status">
            <p>
              This request has not been confirmed. Retry the same command before
              making another change.
            </p>
            <button onClick={() => void send(pending)}>Retry command</button>
          </div>
        )}
        {catalog && (
          <>
            <h3>Curriculum policy assignments</h3>
            <ul>
              {catalog.curricula.map((c) => (
                <li key={c.id}>
                  {c.name} · curriculum {c.curriculum_version} · {c.status} ·{" "}
                  {catalog.policies.find((p) => p.id === c.policy_id)?.name ??
                    "No policy assigned"}
                </li>
              ))}
            </ul>
            {catalog.canAssign && (
              <form onSubmit={assign}>
                <fieldset disabled={busy || !!pending}>
                  <label>
                    Published curriculum
                    <select
                      required
                      value={curriculumId}
                      onChange={(e) => {
                        setCurriculumId(e.target.value);
                        setPolicyId("");
                      }}
                    >
                      <option value="">Choose curriculum</option>
                      {catalog.curricula
                        .filter((c) => c.status === "published")
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} · curriculum {c.curriculum_version}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Published grading policy
                    <select
                      required
                      value={policyId}
                      onChange={(e) => setPolicyId(e.target.value)}
                    >
                      <option value="">Choose policy</option>
                      {catalog.policies.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} · revision {p.version} · {p.id.slice(0, 8)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Assignment reason
                    <textarea
                      required
                      maxLength={2000}
                      value={assignmentReason}
                      onChange={(e) => setAssignmentReason(e.target.value)}
                    />
                  </label>
                  <button
                    disabled={
                      !selected || !policyId || selected.policy_id === policyId
                    }
                  >
                    Assign curriculum policy
                  </button>
                </fieldset>
              </form>
            )}
          </>
        )}
      </div>
      <div className="panel">
        <h3>Student program registrations</h3>
        <form onSubmit={(e) => void refresh(e)}>
          <label>
            Search student
            <input
              maxLength={200}
              value={search}
              disabled={busy || !!pending}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <button disabled={busy || !!pending}>Search registrations</button>
        </form>
        <ul>
          {entries.map((e) => (
            <li key={e.id}>
              <p>
                {e.first_name} {e.last_name} · {e.reference} · {e.program} ·{" "}
                {e.status}
              </p>
              <button
                className="secondary"
                disabled={busy || !!pending}
                onClick={() => void open(e.id)}
              >
                Review {e.first_name} {e.last_name}
              </button>
            </li>
          ))}
        </ul>
        {!entries.length && <p>No matching registrations.</p>}
        {next && (
          <button
            disabled={busy || !!pending}
            onClick={() => void refresh(undefined, next)}
          >
            Next registrations
          </button>
        )}
      </div>
      {review && (
        <div className="panel">
          <h3>{review.name} — completion evidence</h3>
          <p>
            {review.reference} · {review.program} · {review.status}
          </p>
          <p>
            Curriculum: {review.curriculum.name}. Policy:{" "}
            {review.policy?.name ?? "Not assigned"}.
          </p>
          <p>
            Earned credits: {amount(review.earnedCreditsHundredths)}.
            Credit-weighted GPA:{" "}
            {review.gpaHundredths === null
              ? "Unavailable"
              : amount(review.gpaHundredths)}
            .
          </p>
          <p>
            {review.ready
              ? "Evidence meets the configured requirements."
              : "Evidence requires attention before approval."}
          </p>
          {review.blockers.length > 0 && (
            <>
              <h4>Requirements outstanding</h4>
              <ul>
                {review.blockers.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </>
          )}
          {review.flags.length > 0 && (
            <>
              <h4>Registrar review required</h4>
              <p>
                These cases cannot be approved by this workflow until attempt or
                elective rules are defined. Record a Hold and review the
                curriculum and evidence.
              </p>
              <ul>
                {review.flags.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </>
          )}
          <ul>
            {review.units.map((u) => (
              <li key={u.unitId}>
                <strong>{u.name ?? u.unitId}</strong>
                <p>
                  {u.requirement} · credits{" "}
                  {u.creditHundredths === null
                    ? "Missing"
                    : amount(u.creditHundredths)}{" "}
                  ·{" "}
                  {u.repeated
                    ? "Repeated/overlapping evidence"
                    : u.recognized
                      ? "Recognized prior learning"
                      : u.grade
                        ? u.grade.label +
                          " (" +
                          amount(u.grade.scoreHundredths) +
                          "%)"
                        : "No published result"}{" "}
                  · {u.satisfied ? "Satisfied" : "Not satisfied"}
                </p>
              </li>
            ))}
          </ul>
          {review.decision && (
            <div>
              <h4>Latest Registrar decision</h4>
              <p>
                {review.decision.decision === "approve" ? "Approved" : "Hold"} ·
                revision {review.decision.version} ·{" "}
                {new Date(review.decision.decidedAt).toLocaleString()}
              </p>
              <p>{review.decision.reason}</p>
              <p role="status">
                {review.decision.sourceCurrent
                  ? "Decision matches current evidence."
                  : "Evidence changed. This decision requires a fresh review."}
              </p>
            </div>
          )}
          {review.history.length > 0 && (
            <details>
              <summary>
                Registrar decision history ({review.history.length})
              </summary>
              <ol>
                {review.history.map((h) => (
                  <li key={h.version}>
                    <strong>
                      {h.decision === "approve" ? "Approved" : "Hold"} ·
                      revision {h.version}
                    </strong>
                    <p>
                      {new Date(h.decided_at).toLocaleString()} · {h.reason}
                    </p>
                  </li>
                ))}
              </ol>
            </details>
          )}
          {review.canDecide && (
            <form onSubmit={decide}>
              <fieldset disabled={busy || !!pending}>
                <label>
                  Completion decision
                  <select
                    value={decision}
                    onChange={(e) => setDecision(e.target.value)}
                  >
                    <option value="hold">Hold</option>
                    <option value="approve" disabled={!review.ready}>
                      Approve completion evidence
                    </option>
                  </select>
                </label>
                <label>
                  Decision reason
                  <textarea
                    required
                    maxLength={2000}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <button>Record completion decision</button>
              </fieldset>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
