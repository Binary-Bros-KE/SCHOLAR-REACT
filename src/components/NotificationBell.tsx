import { useEffect, useRef, useState } from "react";
import { request, type Choice } from "../lib/api";
import { contextQuery } from "../lib/staff";
import { Icon } from "./Icon";

// The bell in the top bar: what changed for this person. Checks every minute and when the
// window regains focus; opening an item marks it read and goes to its page.
type Item = { id: string; kind: string; title: string; body: string; page: string | null; readAt: string | null; createdAt: string };
function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function NotificationBell({ choice, csrf, pages, onNavigate }: { choice: Choice; csrf: string; pages: string[]; onNavigate: (page: string) => void }) {
  const [data, setData] = useState<{ rows: Item[]; unread: number } | null>(null),
    [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const q = contextQuery(choice);
  async function load() {
    try {
      setData(await request<{ rows: Item[]; unread: number }>("/web/notifications?" + q));
    } catch {
      // The bell stays quiet when offline; the page shows the connection state.
    }
  }
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 60000);
    const focus = () => void load();
    window.addEventListener("focus", focus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", focus);
    };
  }, [q]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  async function read(ids?: string[]) {
    try {
      await request("/web/notifications/commands?" + q, { method: "POST", csrf, body: { action: "read", ...(ids ? { ids } : {}) } });
      await load();
    } catch {
      // Marking read again later is harmless.
    }
  }
  const unread = data?.unread ?? 0;
  return (
    <div className="notification-bell" ref={box}>
      <button
        type="button"
        className="notification-toggle"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="bell" />
        {unread > 0 && <span className="notification-count">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="notification-panel" role="dialog" aria-label="Notifications">
          <header>
            <strong>Notifications</strong>
            {unread > 0 && (
              <button type="button" className="text-button" onClick={() => void read()}>
                Mark all read
              </button>
            )}
          </header>
          {!data?.rows.length ? (
            <p className="text-secondary">Nothing new. Quizzes, results, payments and certificates show here.</p>
          ) : (
            <ul>
              {data.rows.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className={"notification-item" + (n.readAt ? "" : " is-unread")}
                    onClick={() => {
                      if (!n.readAt) void read([n.id]);
                      if (n.page && pages.includes(n.page)) onNavigate(n.page);
                      setOpen(false);
                    }}
                  >
                    <strong>{n.title}</strong>
                    {n.body && <span>{n.body}</span>}
                    <time>{ago(n.createdAt)}</time>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
