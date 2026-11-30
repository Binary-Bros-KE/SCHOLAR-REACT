import { useEffect, useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
type Band = {
  label: string;
  minimumHundredths: number;
  pass: boolean;
  pointsHundredths: number | null;
};
type Policy = {
  name: string;
  gpa: boolean;
  bands: Band[];
  completion: {
    minimumCreditsHundredths: number;
    recognizedLearning: string;
    requireAllRequiredUnits: true;
    approval: "registrar";
  };
};
type Row = { id: string; version: number; status: string; payload: Policy };
type Result = { label: string; pass: boolean; pointsHundredths: number | null };
const blank = (): Policy => ({
  name: "",
  gpa: false,
  bands: [
    { label: "", minimumHundredths: 0, pass: false, pointsHundredths: null },
    { label: "", minimumHundredths: 0, pass: true, pointsHundredths: null },
  ],
  completion: {
    minimumCreditsHundredths: 0,
    recognizedLearning: "exclude_credits",
    requireAllRequiredUnits: true,
    approval: "registrar",
  },
});
const decimal = (n: number) => (n / 100).toFixed(2);
function scaled(value: string) {
  return /^\d+(\.\d{1,2})?$/.test(value)
    ? Number(value.split(".")[0]) * 100 +
        Number((value.split(".")[1] ?? "").padEnd(2, "0"))
    : NaN;
}
export function GradingPolicies({
  choice,
  csrf,
  onAccessDenied,
}: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([]),
    [canManage, setCanManage] = useState(false),
    [selected, setSelected] = useState<Row | null>(null),
    [policy, setPolicy] = useState<Policy>(blank),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [score, setScore] = useState(""),
    [result, setResult] = useState<Result | null>(null),
    [pending, setPending] = useState<Record<string, unknown> | null>(null);
  const q = new URLSearchParams({
    schoolId: choice.schoolId,
    workspace: choice.workspace,
    legacy: String(choice.legacy),
  }).toString();
  const denied = (e: unknown) => {
    setError(errorMessage(e));
    if (e instanceof ApiError && [401, 403, 423].includes(e.status))
      onAccessDenied();
  };
  async function load(signal?: AbortSignal) {
    const data = await request<{ policies: Row[]; canManage: boolean }>(
      "/web/grading-policies?" + q,
      { signal: signal ?? AbortSignal.timeout(15000) },
    );
    setRows(data.policies);
    setCanManage(data.canManage);
    return data.policies;
  }
  useEffect(() => {
    const controller = new AbortController();
    void load(
      AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    ).catch((e) => {
      if (!controller.signal.aborted) denied(e);
    });
    return () => controller.abort();
  }, [q]);
  function choose(row: Row | null) {
    setSelected(row);
    setPolicy(row ? structuredClone(row.payload) : blank());
    setReason("");
    setResult(null);
    setError("");
    setNotice("");
  }
  async function command(action: string) {
    const body = pending ?? {
      operationId: crypto.randomUUID(),
      action,
      policyId: selected?.id ?? null,
      version: selected?.version ?? 0,
      policy: action === "save" ? policy : null,
      reason,
    };
    setPending(body);
    setBusy(true);
    setError("");
    setNotice("");
    setResult(null);
    try {
      const receipt = await request<{ id: string }>(
        "/web/grading-policies/commands?" + q,
        { method: "POST", csrf, body, signal: AbortSignal.timeout(15000) },
      );
      setPending(null);
      const updated = await load();
      choose(updated.find((x) => x.id === receipt.id) ?? null);
      setNotice(
        "Policy " +
          (action === "publish"
            ? "published."
            : action === "clone"
              ? "copied to a new draft."
              : "saved."),
      );
    } catch (e) {
      denied(e);
      if (e instanceof ApiError && e.status < 500) setPending(null);
    } finally {
      setBusy(false);
    }
  }
  function band(index: number, patch: Partial<Band>) {
    setPolicy((p) => ({
      ...p,
      bands: p.bands.map((b, i) => (i === index ? { ...b, ...patch } : b)),
    }));
  }
  const editable =
    canManage && selected?.status !== "published" && !pending && !busy;
  const dirty =
    !!selected && JSON.stringify(policy) !== JSON.stringify(selected.payload);
  async function preview(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setResult(null);
    setError("");
    try {
      setResult(
        await request<Result>("/web/grading-policies/preview?" + q, {
          method: "POST",
          csrf,
          body: {
            policyId: selected.id,
            version: selected.version,
            scoreHundredths: scaled(score),
          },
          signal: AbortSignal.timeout(15000),
        }),
      );
    } catch (e) {
      denied(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="institution-feature feature-stack"
      aria-label="Grading policies"
    >
      <div className="panel">
        <h2>Grading & completion policies</h2>
        <p>
          Define your institution’s percentage bands and completion
          requirements. Published policies are permanent: copy one to create a
          revision. These policies do not yet grade student records, calculate
          cumulative GPA or award qualifications.
        </p>
        <button
          className="secondary"
          disabled={busy || !!pending}
          onClick={() => void load().catch(denied)}
        >
          Refresh policies
        </button>
        {canManage && (
          <button disabled={busy || !!pending} onClick={() => choose(null)}>
            New policy
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {pending && !busy && (
          <div role="status">
            <p>
              The command has not been confirmed. Retry the same request before
              making another change.
            </p>
            <button
              disabled={busy}
              onClick={() => void command(String(pending.action))}
            >
              Retry command
            </button>
          </div>
        )}
        <label>
          Policy version
          <select
            value={selected?.id ?? ""}
            disabled={busy || !!pending}
            onChange={(e) =>
              choose(rows.find((r) => r.id === e.target.value) ?? null)
            }
          >
            <option value="">
              {canManage ? "New draft" : "Choose a policy"}
            </option>
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.payload.name} · {r.status} · revision {r.version} ·{" "}
                {r.id.slice(0, 8)}
              </option>
            ))}
          </select>
        </label>
        {!rows.length && (
          <p>
            No institution grading policies have been created. No default pass
            mark is active.
          </p>
        )}
      </div>
      {(canManage || selected) && (
        <div className="panel">
          <h3>
            {selected?.status === "published"
              ? "Published policy"
              : "Policy draft"}
          </h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void command("save");
            }}
          >
            <fieldset disabled={!editable}>
              <label>
                Policy name
                <input
                  required
                  maxLength={120}
                  value={policy.name}
                  onChange={(e) =>
                    setPolicy({ ...policy, name: e.target.value })
                  }
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={policy.gpa}
                  onChange={(e) =>
                    setPolicy({
                      ...policy,
                      gpa: e.target.checked,
                      bands: policy.bands.map((b) => ({
                        ...b,
                        pointsHundredths: e.target.checked ? 0 : null,
                      })),
                    })
                  }
                />{" "}
                Include grade points
              </label>
              <p>
                Enter each band’s inclusive minimum percentage. The lowest must
                be 0.00. Labels and minimums must be unique; higher bands cannot
                change a pass back to a fail.
              </p>
              {policy.bands.map((b, i) => (
                <fieldset key={i}>
                  <legend>Band {i + 1}</legend>
                  <label>
                    Grade label
                    <input
                      required
                      maxLength={30}
                      value={b.label}
                      onChange={(e) => band(i, { label: e.target.value })}
                    />
                  </label>
                  <label>
                    Minimum percentage
                    <input
                      required
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={
                        Number.isFinite(b.minimumHundredths)
                          ? b.minimumHundredths / 100
                          : ""
                      }
                      onChange={(e) =>
                        band(i, { minimumHundredths: scaled(e.target.value) })
                      }
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={b.pass}
                      onChange={(e) => band(i, { pass: e.target.checked })}
                    />{" "}
                    Passing band
                  </label>
                  {policy.gpa && (
                    <label>
                      Grade points
                      <input
                        required
                        type="number"
                        min="0"
                        max="10"
                        step="0.01"
                        value={
                          Number.isFinite(b.pointsHundredths)
                            ? (b.pointsHundredths ?? 0) / 100
                            : ""
                        }
                        onChange={(e) =>
                          band(i, { pointsHundredths: scaled(e.target.value) })
                        }
                      />
                    </label>
                  )}
                  {policy.bands.length > 2 && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        setPolicy({
                          ...policy,
                          bands: policy.bands.filter((_, n) => n !== i),
                        })
                      }
                    >
                      Remove band {i + 1}
                    </button>
                  )}
                </fieldset>
              ))}
              {policy.bands.length < 20 && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    setPolicy({
                      ...policy,
                      bands: [
                        ...policy.bands,
                        {
                          label: "",
                          minimumHundredths: 0,
                          pass: true,
                          pointsHundredths: policy.gpa ? 0 : null,
                        },
                      ],
                    })
                  }
                >
                  Add band
                </button>
              )}
              <h4>Completion requirements</h4>
              <p>
                All required curriculum units must be satisfied. Completion
                requires an explicit Registrar decision.
              </p>
              <label>
                Minimum total credits
                <input
                  type="number"
                  required
                  min="0"
                  max="100000"
                  step="0.01"
                  value={
                    Number.isFinite(policy.completion.minimumCreditsHundredths)
                      ? policy.completion.minimumCreditsHundredths / 100
                      : ""
                  }
                  onChange={(e) =>
                    setPolicy({
                      ...policy,
                      completion: {
                        ...policy.completion,
                        minimumCreditsHundredths: scaled(e.target.value),
                      },
                    })
                  }
                />
              </label>
              <label>
                Recognized prior learning
                <select
                  value={policy.completion.recognizedLearning}
                  onChange={(e) =>
                    setPolicy({
                      ...policy,
                      completion: {
                        ...policy.completion,
                        recognizedLearning: e.target.value,
                      },
                    })
                  }
                >
                  <option value="exclude_credits">
                    Satisfies unit requirements; excludes credit total and GPA
                  </option>
                  <option value="count_credits">
                    Satisfies unit requirements; counts credits, excludes GPA
                  </option>
                </select>
              </label>
            </fieldset>
            {canManage && (
              <>
                <label>
                  Reason for this action
                  <textarea
                    required
                    maxLength={2000}
                    value={reason}
                    disabled={busy || !!pending}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                {selected?.status !== "published" && (
                  <>
                    <button disabled={!editable}>Save draft</button>
                    {selected && (
                      <button
                        type="button"
                        disabled={!editable || !reason.trim() || dirty}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Publish the saved policy permanently? Unsaved edits will not be published.",
                            )
                          )
                            void command("publish");
                        }}
                      >
                        Publish saved draft
                      </button>
                    )}
                    {dirty && <p>Save your draft changes before publishing.</p>}
                  </>
                )}
                {selected && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || !!pending || !reason.trim()}
                    onClick={() => void command("clone")}
                  >
                    Copy saved policy to new draft
                  </button>
                )}
              </>
            )}
          </form>
        </div>
      )}
      {selected && (
        <div className="panel">
          <h3>Check a percentage</h3>
          <p>
            Uses the saved policy. This is a calculator; student results are
            unchanged.
          </p>
          <form onSubmit={preview}>
            <label>
              Percentage
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                required
                value={score}
                onChange={(e) => {
                  setScore(e.target.value);
                  setResult(null);
                }}
              />
            </label>
            <button disabled={busy || !!pending}>Calculate grade</button>
          </form>
          {result && (
            <p role="status">
              {result.label} · {result.pass ? "Pass" : "Fail"}
              {result.pointsHundredths !== null
                ? " · " + decimal(result.pointsHundredths) + " grade points"
                : ""}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
