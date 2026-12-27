import { useEffect, useMemo, useRef, useState } from "react";
import { errorMessage, request, type Choice } from "../lib/api";
import { contextQuery } from "../lib/staff";
import { useLoad } from "../lib/classroom";
import { notify } from "../lib/notifications";
import { useConfirm } from "../components/ConfirmationProvider";
import { StatCard, StatCards } from "../components/Card";
import { Icon } from "../components/Icon";
import { kes } from "../lib/fees";

// Communications: one message to many students at once, by email (queued and sent through the
// school's mail server) and to their app (the bell and a push notification, kept on their
// Messages page). Each copy is personalised with the placeholders below. WhatsApp cannot send
// in bulk, so it stays on the message button beside each person.
type Student = {
  id: string;
  name: string;
  admissionNumber: string | null;
  course: string | null;
  cohort: string | null;
  active: boolean;
  balanceMinor: string;
  hasEmail: boolean;
  hasApp: boolean;
};
type Audience = { institution: string; students: Student[]; mailReady: boolean };
type Batch = {
  id: string;
  title: string;
  email: boolean;
  app: boolean;
  audience: string | null;
  total: number;
  createdAt: string;
  sentBy: string | null;
  emailSent: number;
  emailQueued: number;
  emailFailed: number;
  appSent: number;
  skipped: number;
  lastError: string | null;
};
type Group = "all" | "balance" | "cohort" | "course" | "pick";
const GROUPS: [Group, string][] = [
  ["all", "All active students"],
  ["balance", "Students with a fee balance"],
  ["cohort", "A cohort"],
  ["course", "A course"],
  ["pick", "Choose students"],
];
const PLACEHOLDERS = [
  ["{firstName}", "First name"],
  ["{name}", "Full name"],
  ["{admissionNumber}", "Admission no."],
  ["{course}", "Course"],
  ["{balance}", "Fee balance"],
  ["{school}", "School name"],
] as const;
const personalise = (text: string, s: Student, school: string) =>
  text.replace(/\{(firstName|name|admissionNumber|course|balance|school)\}/g, (_, k: string) =>
    k === "firstName"
      ? s.name.split(" ")[0]
      : k === "balance"
        ? kes(s.balanceMinor)
        : k === "school"
          ? school
          : String(s[k as "name" | "admissionNumber" | "course"] ?? ""),
  );
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Communications({ choice, csrf, onAccessDenied }: { choice: Choice; csrf: string; onAccessDenied: () => void }) {
  const confirm = useConfirm();
  const [revision, setRevision] = useState(0);
  const { data, error } = useLoad<Audience>(choice, "/web/messages/audience", {}, revision, onAccessDenied);
  const [batchRevision, setBatchRevision] = useState(0);
  const { data: batches } = useLoad<{ rows: Batch[] }>(choice, "/web/messages/batches", {}, batchRevision, () => {});
  const [group, setGroup] = useState<Group>("all"),
    [cohort, setCohort] = useState(""),
    [course, setCourse] = useState(""),
    [picked, setPicked] = useState<Set<string>>(new Set()),
    [search, setSearch] = useState(""),
    [email, setEmail] = useState(true),
    [app, setApp] = useState(true),
    [title, setTitle] = useState(""),
    [body, setBody] = useState("Dear {firstName},\n\n\n\nKind regards,\n{school}"),
    [busy, setBusy] = useState(false),
    [tracking, setTracking] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const students = data?.students ?? [];
  const active = students.filter((s) => s.active);
  const cohorts = [...new Set(active.map((s) => s.cohort).filter(Boolean) as string[])].sort();
  const courses = [...new Set(active.map((s) => s.course).filter(Boolean) as string[])].sort();
  const chosen = useMemo(
    () =>
      group === "all"
        ? active
        : group === "balance"
          ? active.filter((s) => BigInt(s.balanceMinor) > 0n)
          : group === "cohort"
            ? active.filter((s) => s.cohort === cohort)
            : group === "course"
              ? active.filter((s) => s.course === course)
              : students.filter((s) => picked.has(s.id)),
    [group, cohort, course, picked, students, active],
  );
  const withEmail = chosen.filter((s) => s.hasEmail).length,
    withApp = chosen.filter((s) => s.hasApp).length,
    reachable = chosen.filter((s) => (email && s.hasEmail) || (app && s.hasApp)).length;
  const label =
    group === "cohort" ? `Cohort ${cohort}` : group === "course" ? `Course ${course}` : group === "pick" ? `${chosen.length} chosen students` : GROUPS.find(([g]) => g === group)![1];
  const tracked = batches?.rows.find((b) => b.id === tracking);
  // While a bulk email is going out, its progress is checked every two seconds.
  useEffect(() => {
    if (!tracked || tracked.emailQueued === 0) return;
    const timer = setTimeout(() => setBatchRevision((n) => n + 1), 2000);
    return () => clearTimeout(timer);
  }, [tracked]);

  function insert(token: string) {
    const el = textRef.current;
    if (!el) return setBody((b) => b + token);
    const start = el.selectionStart,
      end = el.selectionEnd;
    setBody((b) => b.slice(0, start) + token + b.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !chosen.length || !title.trim() || !body.trim() || (!email && !app)) return;
    const ways = [email && "email", app && "an app notification"].filter(Boolean).join(" and ");
    if (
      !(await confirm({
        title: `Send to ${chosen.length} student${chosen.length === 1 ? "" : "s"}?`,
        message: `Each gets their own copy by ${ways}. ${chosen.length - reachable ? `${chosen.length - reachable} cannot be reached that way and will be skipped. ` : ""}This cannot be undone.`,
        confirmLabel: "Send",
      }))
    )
      return;
    setBusy(true);
    try {
      const r = await request<{ batchId: string; total: number; queued: number; app: number; skipped: number }>(
        "/web/messages/commands?" + contextQuery(choice),
        {
          method: "POST",
          csrf,
          signal: AbortSignal.timeout(120000),
          body: {
            action: "bulk.send",
            operationId: crypto.randomUUID(),
            studentIds: chosen.map((s) => s.id),
            email,
            app,
            title: title.trim(),
            body: body.trim(),
            audience: { label },
          },
        },
      );
      notify.success(`Message sent to ${r.total} student${r.total === 1 ? "" : "s"}.${r.queued ? " Emails are going out now." : ""}`);
      setTracking(r.batchId);
      setBatchRevision((n) => n + 1);
    } catch (err) {
      notify.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const visible = students.filter((s) => !search.trim() || `${s.name} ${s.admissionNumber ?? ""} ${s.course ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  const example = chosen[0];
  return (
    <div className="institution-feature applications-feature classroom communications-feature">
      <StatCards label="Communication summary">
        <StatCard size="compact" tone="blue" icon="users" label="Students" value={data ? active.length : "—"} note="Active" />
        <StatCard size="compact" tone="green" icon="mail" label="With email" value={data ? active.filter((s) => s.hasEmail).length : "—"} note={data?.mailReady ? "Mail is set up" : "Mail not set up yet"} />
        <StatCard size="compact" tone="purple" icon="bell" label="With the app" value={data ? active.filter((s) => s.hasApp).length : "—"} note="Get app notifications" />
        <StatCard size="compact" tone="orange" icon="send" label="Bulk sends" value={batches ? batches.rows.length : "—"} note="Recent" />
      </StatCards>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p role="status">Loading students…</p>
      ) : (
        <form className="panel communications-compose" onSubmit={send}>
          <header>
            <h2>New message</h2>
            <p className="text-secondary">One message to many students. Each student gets their own copy, filled in with their details.</p>
          </header>
          <fieldset className="communications-step">
            <legend>1. Send to</legend>
            <div className="communications-row">
              <label>
                Students
                <select value={group} onChange={(e) => setGroup(e.target.value as Group)} disabled={busy}>
                  {GROUPS.map(([g, l]) => (
                    <option key={g} value={g}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              {group === "cohort" && (
                <label>
                  Cohort
                  <select value={cohort} onChange={(e) => setCohort(e.target.value)} disabled={busy}>
                    <option value="">Choose a cohort</option>
                    {cohorts.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              )}
              {group === "course" && (
                <label>
                  Course
                  <select value={course} onChange={(e) => setCourse(e.target.value)} disabled={busy}>
                    <option value="">Choose a course</option>
                    {courses.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {group === "pick" && (
              <div className="communications-picker">
                <div className="communications-picker-head">
                  <input type="search" placeholder="Search name, admission number or course" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search students" />
                  <button type="button" className="text-button" onClick={() => setPicked(new Set([...picked, ...visible.map((s) => s.id)]))}>
                    Select all shown
                  </button>
                  <button type="button" className="text-button" onClick={() => setPicked(new Set())}>
                    Clear
                  </button>
                </div>
                <ul>
                  {visible.map((s) => (
                    <li key={s.id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={picked.has(s.id)}
                          onChange={(e) => {
                            const next = new Set(picked);
                            if (e.target.checked) next.add(s.id);
                            else next.delete(s.id);
                            setPicked(next);
                          }}
                        />
                        <span>
                          <strong>{s.name}</strong>
                          <small className="text-secondary">
                            {[s.admissionNumber, s.course, s.active ? "" : "Archived"].filter(Boolean).join(" · ")}
                          </small>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="communications-count" aria-live="polite">
              <strong>
                {chosen.length} student{chosen.length === 1 ? "" : "s"}
              </strong>{" "}
              · {withEmail} with an email · {withApp} can get app notifications
            </p>
          </fieldset>
          <fieldset className="communications-step">
            <legend>2. Send by</legend>
            <div className="communications-channels">
              <label className={"communications-channel channel-email" + (email ? " on" : "")}>
                <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} disabled={busy} />
                <Icon name="mail" size={18} />
                <span>
                  <strong>Email</strong>
                  <small>{data.mailReady ? "Through the school's mail server" : "Mail is not set up yet: emails will fail"}</small>
                </span>
              </label>
              <label className={"communications-channel channel-app" + (app ? " on" : "")}>
                <input type="checkbox" checked={app} onChange={(e) => setApp(e.target.checked)} disabled={busy} />
                <Icon name="bell" size={18} />
                <span>
                  <strong>App notification</strong>
                  <small>The bell, a push to their phone, and their Messages page</small>
                </span>
              </label>
            </div>
            <p className="text-secondary communications-hint">WhatsApp cannot send to many people at once; use the message button beside a student for WhatsApp.</p>
          </fieldset>
          <fieldset className="communications-step">
            <legend>3. Message</legend>
            <label>
              Subject
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="e.g. Fee balance reminder" disabled={busy} required />
            </label>
            <div className="communications-placeholders" aria-label="Insert a detail">
              <span className="text-secondary">Insert:</span>
              {PLACEHOLDERS.map(([token, l]) => (
                <button key={token} type="button" className="secondary" onClick={() => insert(token)} disabled={busy}>
                  {l}
                </button>
              ))}
            </div>
            <label>
              Message
              <textarea ref={textRef} value={body} onChange={(e) => setBody(e.target.value)} rows={9} maxLength={10000} disabled={busy} required />
            </label>
            {example && (title || body) && (
              <div className="communications-preview">
                <span className="text-secondary">How {example.name} will see it</span>
                <strong>{personalise(title, example, data.institution) || "(no subject)"}</strong>
                <p>{personalise(body, example, data.institution)}</p>
              </div>
            )}
          </fieldset>
          <footer className="communications-footer">
            <button type="submit" disabled={busy || !chosen.length || !title.trim() || !body.trim() || (!email && !app)}>
              <Icon name="send" size={16} />
              {busy ? "Sending…" : `Send to ${chosen.length} student${chosen.length === 1 ? "" : "s"}`}
            </button>
          </footer>
        </form>
      )}
      {tracked && (
        <section className="panel communications-progress" aria-live="polite">
          <h3>{tracked.emailQueued ? "Sending…" : "Sent"}: {tracked.title}</h3>
          {tracked.email && (
            <>
              <div className="communications-bar" role="progressbar" aria-valuemin={0} aria-valuemax={tracked.emailSent + tracked.emailQueued + tracked.emailFailed} aria-valuenow={tracked.emailSent + tracked.emailFailed}>
                <span style={{ width: `${((tracked.emailSent + tracked.emailFailed) / Math.max(1, tracked.emailSent + tracked.emailQueued + tracked.emailFailed)) * 100}%` }} />
              </div>
              <p>
                Email: {tracked.emailSent} sent{tracked.emailQueued ? `, ${tracked.emailQueued} waiting` : ""}
                {tracked.emailFailed ? <span className="communications-failed">, {tracked.emailFailed} failed</span> : null}
              </p>
            </>
          )}
          {tracked.app && <p>App: {tracked.appSent} delivered</p>}
          {tracked.lastError && <p className="communications-failed">Last email error: {tracked.lastError}</p>}
        </section>
      )}
      <section className="panel communications-history">
        <div className="application-list-heading">
          <h2>Recent bulk messages</h2>
          <button type="button" className="text-button" onClick={() => setBatchRevision((n) => n + 1)}>
            Refresh
          </button>
        </div>
        {!batches?.rows.length ? (
          <p className="text-secondary">Messages you send to many students appear here with how many went out.</p>
        ) : (
          <div className="table-scroll">
            <table className="application-table classroom-table">
              <thead>
                <tr>
                  <th>Sent</th>
                  <th>Subject</th>
                  <th>To</th>
                  <th>Email</th>
                  <th>App</th>
                </tr>
              </thead>
              <tbody>
                {batches.rows.map((b) => (
                  <tr key={b.id}>
                    <td data-label="Sent">
                      {when(b.createdAt)}
                      <span>{b.sentBy ?? ""}</span>
                    </td>
                    <td data-label="Subject">{b.title}</td>
                    <td data-label="To">
                      {b.audience || "Students"}
                      <span>{b.total} students</span>
                    </td>
                    <td data-label="Email">
                      {b.email ? (
                        <>
                          {b.emailSent} sent
                          {b.emailQueued ? `, ${b.emailQueued} waiting` : ""}
                          {b.emailFailed ? <span className="communications-failed">{b.emailFailed} failed</span> : null}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td data-label="App">{b.app ? `${b.appSent} delivered` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <button type="button" className="text-button communications-reload" onClick={() => setRevision((n) => n + 1)}>
        Reload students
      </button>
    </div>
  );
}
