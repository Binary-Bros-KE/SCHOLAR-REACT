import { useEffect, useState } from "react";
import { request, type Choice } from "../../lib/api";
import { contextQuery } from "../../lib/staff";
import { useLoad } from "../../lib/classroom";

// The student's Messages page: everything the school sent to their app, newest first. A push
// notification opens this page; the newest message shows first and is marked read when shown.
type Message = { id: string; title: string; body: string; kind: string; createdAt: string; readAt: string | null };
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function StudentMessages({ choice, csrf, onAccessDenied }: { choice: Choice; csrf: string; onAccessDenied: () => void }) {
  const { data, error } = useLoad<{ institution: string; rows: Message[] }>(choice, "/web/my-messages", {}, 0, onAccessDenied);
  const [open, setOpen] = useState<string | null>(null),
    [read, setRead] = useState<Set<string>>(new Set());
  const rows = data?.rows ?? [];
  const current = rows.find((m) => m.id === open) ?? rows[0];
  useEffect(() => {
    if (!current || current.readAt || read.has(current.id)) return;
    setRead((r) => new Set(r).add(current.id));
    request("/web/my-messages/read?" + contextQuery(choice), { method: "POST", csrf, body: { id: current.id } }).catch(() => {});
  }, [current, read, choice, csrf]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading your messages…</p>;
  if (!rows.length)
    return (
      <div className="institution-feature classroom">
        <div className="panel application-empty">
          <h3>No messages yet</h3>
          <p>Messages from {data.institution} appear here, and you get a notification when one arrives.</p>
        </div>
      </div>
    );
  return (
    <div className="institution-feature classroom student-messages">
      <ul className="panel student-message-list" aria-label="Your messages">
        {rows.map((m) => {
          const unread = !m.readAt && !read.has(m.id);
          return (
            <li key={m.id}>
              <button type="button" aria-current={m.id === current?.id ? "true" : undefined} className={"secondary student-message-item" + (unread ? " unread" : "")} onClick={() => setOpen(m.id)}>
                <strong>{m.title}</strong>
                <span className="text-secondary">{when(m.createdAt)}</span>
                <span className="student-message-snippet">{m.body.replace(/\s+/g, " ").slice(0, 90)}</span>
                {unread && <span className="sr-only">Unread</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {current && (
        <article className="panel student-message" aria-live="polite">
          <header>
            <span className="eyebrow">{data.institution}</span>
            <h2>{current.title}</h2>
            <p className="text-secondary">{when(current.createdAt)}</p>
          </header>
          <p className="student-message-body">{current.body}</p>
        </article>
      )}
    </div>
  );
}
