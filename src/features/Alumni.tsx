import { useEffect, useRef, useState } from "react";
import { request, errorMessage, type Choice } from "../lib/api";
import { notify } from "../lib/notifications";
import { MessageButton, MessageModal, type MessageTarget } from "./MessageModal";
import { StatCard, StatCards } from "../components/Card";
import { Exporter, allPages, type ExportSpec } from "../components/Exporter";
import { toneStyle } from "../lib/tones";
import { contextQuery } from "../lib/staff";
import { useDialog, useLoad } from "../lib/classroom";
import { kes } from "../lib/fees";
import { Certificate, longDate, type CertificateInstitution, type Graduation } from "../lib/certificates";

// Students → Alumni: everyone who has graduated, with their certificate. A super admin can
// revoke a certificate issued by mistake; it stays listed as revoked.
type Result = {
  rows: (Graduation & { graduatedBy: string | null })[];
  hasMore: boolean;
  stats: { graduated: number; thisYear: number; courses: number; revoked: number; averageScore: number | null };
  canRevoke: boolean;
};
const FILTERS = [
  ["graduated", "Graduates"],
  ["revoked", "Revoked"],
  ["all", "All"],
] as const;
type Filter = (typeof FILTERS)[number][0];

export function Alumni({ choice, csrf, onAccessDenied }: { choice: Choice; csrf: string; onAccessDenied: () => void }) {
  const [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [status, setStatus] = useState<Filter>("graduated"),
    [offset, setOffset] = useState(0),
    [revision, setRevision] = useState(0),
    [viewing, setViewing] = useState<string | null>(null),
    [messaging, setMessaging] = useState<MessageTarget | null>(null);
  const { data, error } = useLoad<Result>(choice, "/web/alumni", { search: query, status, offset: String(offset) }, revision, onAccessDenied);
  const ref = useRef<HTMLDialogElement>(null);
  useDialog(ref, Boolean(viewing));
  useEffect(() => {
    const next = search.trim();
    if (next === query) return;
    const timer = setTimeout(() => {
      setOffset(0);
      setQuery(next);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query]);
  const stats = data?.stats;
  // Exports every graduate matching the current filter and search, not just this page.
  const exportSpec: ExportSpec<Result["rows"][number]> = {
    title: "Alumni",
    file: "alumni",
    subtitle: [FILTERS.find(([k]) => k === status)![1], query && `Search: "${query}"`].filter(Boolean).join("  ·  "),
    columns: [
      { label: "Name", value: (g) => g.payload.studentName },
      { label: "Admission no.", value: (g) => g.payload.admissionNumber },
      { label: "Course", value: (g) => g.payload.courseName },
      { label: "Cohort", value: (g) => g.payload.cohortName },
      { label: "Certificate", value: (g) => g.certificateNumber },
      { label: "Graduated", value: (g) => g.graduatedOn },
      { label: "Final score", value: (g) => g.finalScore, text: (g) => (g.finalScore === null ? "" : `${g.finalScore}%`), align: "right" },
      { label: "Status", value: (g) => (g.status === "graduated" ? "Graduated" : "Revoked") },
    ],
    load: () =>
      allPages((offset) =>
        request<Result>("/web/alumni?" + contextQuery(choice) + "&" + new URLSearchParams({ search: query, status, offset: String(offset) })),
      ),
  };
  return (
    <div className="institution-feature applications-feature classroom alumni-feature">
      <StatCards label="Alumni summary">
        <StatCard size="compact" tone="purple" icon="users" label="Alumni" value={stats?.graduated ?? "—"} note="All graduates" />
        <StatCard size="compact" tone="green" icon="check" label="This year" value={stats?.thisYear ?? "—"} note="Graduated" />
        <StatCard size="compact" tone="blue" icon="book" label="Courses" value={stats?.courses ?? "—"} note="With graduates" />
        <StatCard size="compact" tone="teal" icon="shield" label="Average score" value={stats?.averageScore == null ? "—" : `${stats.averageScore}%`} note="Final grade" />
      </StatCards>
      <section className="panel">
        <div className="application-toolbar">
          <div className="employee-toolbar-start">
            <form
              className="application-search"
              onSubmit={(e) => {
                e.preventDefault();
                setOffset(0);
                setQuery(search.trim());
              }}
            >
              <input
                type="search"
                aria-label="Search alumni"
                placeholder="Name, certificate no., course or cohort"
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button type="submit">Search</button>
            </form>
            <div className="course-filter" role="group" aria-label="Filter alumni">
              {FILTERS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="secondary"
                  aria-pressed={status === key}
                  onClick={() => {
                    setOffset(0);
                    setStatus(key);
                  }}
                >
                  {label}
                  {key !== "all" && <span className="course-filter-count">{!stats ? "…" : key === "graduated" ? stats.graduated : stats.revoked}</span>}
                </button>
              ))}
            </div>
            <Exporter spec={exportSpec} />
          </div>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading alumni…</p>
        ) : !data.rows.length ? (
          <div className="application-empty">
            <h3>{query ? "No matching graduates" : status === "revoked" ? "No revoked certificates" : "No graduates yet"}</h3>
            <p>{query ? "Try a different name, number or course." : "Students appear here once they graduate from Classes → Graduation."}</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="application-table classroom-table alumni-table">
              <thead>
                <tr>
                  <th>Graduate</th>
                  <th>Course</th>
                  <th>Certificate</th>
                  <th>Graduated</th>
                  <th>Score</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((g) => (
                  <tr key={g.id}>
                    <td data-label="Graduate">
                      <strong>{g.payload.studentName}</strong>
                      <span>{g.payload.admissionNumber}</span>
                    </td>
                    <td data-label="Course">
                      {g.payload.courseName}
                      <span>{g.payload.cohortName}</span>
                    </td>
                    <td data-label="Certificate">
                      {g.certificateNumber}
                      {g.status === "revoked" && (
                        <span>
                          <span className="status-badge" style={toneStyle("red")}>
                            Revoked
                          </span>
                        </span>
                      )}
                    </td>
                    <td data-label="Graduated">{longDate(g.graduatedOn)}</td>
                    <td data-label="Score">{g.finalScore === null ? "—" : `${g.finalScore}%`}</td>
                    <td>
                      <button className="secondary" onClick={() => setViewing(g.id)}>
                        Certificate
                      </button>
                      <MessageButton name={g.payload.studentName} onClick={() => setMessaging({ type: "graduate", id: g.id, name: g.payload.studentName })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="application-list-heading application-pager">
          <button className="secondary" disabled={offset === 0 || !data} onClick={() => setOffset((n) => Math.max(0, n - 50))}>
            Previous
          </button>
          <span>Page {Math.floor(offset / 50) + 1}</span>
          <button className="secondary" disabled={!data?.hasMore} onClick={() => setOffset((n) => n + 50)}>
            Next
          </button>
        </div>
      </section>
      <dialog ref={ref} className="web-dialog application-dialog classroom-dialog fee-print certificate-dialog" aria-label="Certificate" onClose={(e) => e.target === e.currentTarget && setViewing(null)}>
        {viewing && (
          <CertificateView
            key={viewing}
            choice={choice}
            csrf={csrf}
            id={viewing}
            canRevoke={Boolean(data?.canRevoke)}
            onClose={() => setViewing(null)}
            onRevoked={() => setRevision((n) => n + 1)}
          />
        )}
      </dialog>
      <MessageModal choice={choice} csrf={csrf} target={messaging} onClose={() => setMessaging(null)} />
    </div>
  );
}

function CertificateView({
  choice,
  csrf,
  id,
  canRevoke,
  onClose,
  onRevoked,
}: {
  choice: Choice;
  csrf: string;
  id: string;
  canRevoke: boolean;
  onClose: () => void;
  onRevoked: () => void;
}) {
  const [revision, setRevision] = useState(0),
    [revoking, setRevoking] = useState(false),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false);
  const { data, error } = useLoad<{ graduation: Graduation; institution: CertificateInstitution }>(choice, "/web/certificates/detail", { id }, revision, () => {});
  async function revoke(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !data) return;
    setBusy(true);
    try {
      await request("/web/graduation/commands?" + contextQuery(choice), {
        method: "POST",
        csrf,
        body: { operationId: crypto.randomUUID(), action: "graduation.revoke", input: { id, reason } },
      });
      notify.success(`Certificate ${data.graduation.certificateNumber} revoked. Results can be changed again.`);
      setRevoking(false);
      setRevision((n) => n + 1);
      onRevoked();
    } catch (err) {
      notify.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const g = data?.graduation;
  return (
    <div className="classroom-dialog-body">
      <header className="course-dialog-header no-print">
        <div>
          <h2>Certificate</h2>
          {g && (
            <p className="text-secondary">
              {g.payload.studentName} · {g.certificateNumber}
            </p>
          )}
        </div>
        <button type="button" className="text-button" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data || !g ? (
        <p role="status">Loading certificate…</p>
      ) : (
        <>
          <Certificate graduation={g} institution={data.institution} />
          <dl className="classroom-facts certificate-facts no-print">
            <div>
              <dt>Results</dt>
              <dd>{g.payload.exams.map((e) => `${e.name} ${e.score ?? "—"}% (${e.weight}%)`).join(" · ")}</dd>
            </div>
            <div>
              <dt>Graduated by</dt>
              <dd>
                {g.graduatedBy ?? "—"} · {new Date(g.createdAt).toLocaleString()}
              </dd>
            </div>
            {g.payload.feesWaived && (
              <div>
                <dt>Fees owing at graduation</dt>
                <dd>
                  {kes(g.payload.feesWaived.balanceMinor)} · {g.payload.feesWaived.reason}
                </dd>
              </div>
            )}
            {g.status === "revoked" && (
              <div>
                <dt>Revoked</dt>
                <dd>
                  {g.revokedAt ? new Date(g.revokedAt).toLocaleString() : ""}
                  {g.revokedBy ? ` by ${g.revokedBy}` : ""} · {g.revokeReason}
                </dd>
              </div>
            )}
          </dl>
          {revoking && (
            <form className="fee-cancel no-print" onSubmit={(e) => void revoke(e)}>
              <label>
                Why is certificate {g.certificateNumber} being revoked?
                <input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={500} autoFocus placeholder="e.g. Results entered for the wrong student" />
              </label>
              <p className="text-secondary">The certificate stays on record as revoked and shows as revoked to anyone checking it. The student's results can then be changed and they can graduate again.</p>
              <div className="application-actions">
                <button type="button" className="secondary" onClick={() => setRevoking(false)} disabled={busy}>
                  Keep certificate
                </button>
                <button type="submit" className="danger" disabled={busy || !reason.trim()}>
                  {busy ? "Revoking…" : "Revoke certificate"}
                </button>
              </div>
            </form>
          )}
          <div className="application-actions no-print">
            {canRevoke && g.status === "graduated" && !revoking && (
              <button type="button" className="secondary danger-outline" onClick={() => setRevoking(true)}>
                Revoke
              </button>
            )}
            <button type="button" onClick={() => window.print()}>
              Print certificate
            </button>
          </div>
        </>
      )}
    </div>
  );
}
