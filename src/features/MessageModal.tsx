import { useEffect, useRef, useState } from "react";
import { ApiError, errorMessage, request, type Choice } from "../lib/api";
import { contextQuery } from "../lib/staff";
import { useDialog, useLoad } from "../lib/classroom";
import { Icon } from "../components/Icon";
import { feeDay, kes } from "../lib/fees";
import {
  draft,
  kindsFor,
  KIND_LABELS,
  validWhatsapp,
  whatsappNumber,
  type Channel,
  type MessageContext,
  type MessageKind,
  type SubjectType,
} from "../lib/messages";

// Message one person from Student List, Applications or Alumni: by email through the school's
// mail server, or by WhatsApp opened on this computer. The wording is a template for the chosen
// kind of message, and everything (address, subject, text) can be changed before sending.
export type MessageTarget = { type: SubjectType; id: string; name: string };

const STAGES = ["Putting the message together", "Preparing the route", "Sending message"] as const;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const failure = (code?: string, detail?: string) =>
  code === "MAIL_NOT_CONFIGURED"
    ? "This school's email is not set up yet. Add the mail server under System → Admissions & email."
    : `The mail server did not accept the message${detail ? `: ${detail}` : "."}`;

// The button beside View / Open / Certificate in each list.
export function MessageButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" className="secondary message-button" aria-label={`Message ${name}`} title="Send a message" onClick={onClick}>
      <Icon name="send" size={16} />
    </button>
  );
}

export function MessageModal({ choice, csrf, target, onClose }: { choice: Choice; csrf: string; target: MessageTarget | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useDialog(ref, Boolean(target));
  return (
    <dialog ref={ref} className="web-dialog message-dialog" aria-label="Send a message" onClose={(e) => e.target === e.currentTarget && onClose()}>
      {target && <Composer key={target.type + target.id} choice={choice} csrf={csrf} target={target} onClose={onClose} />}
    </dialog>
  );
}

function Composer({ choice, csrf, target, onClose }: { choice: Choice; csrf: string; target: MessageTarget; onClose: () => void }) {
  const [revision, setRevision] = useState(0);
  const { data, error } = useLoad<MessageContext>(choice, "/web/messages/context", { type: target.type, id: target.id }, revision, () => {});
  const [channel, setChannel] = useState<Channel>("email"),
    [email, setEmail] = useState(""),
    [phone, setPhone] = useState(""),
    [kind, setKind] = useState<MessageKind | null>(null),
    [paymentId, setPaymentId] = useState(""),
    [links, setLinks] = useState<Record<string, string>>({}),
    [title, setTitle] = useState(""),
    [body, setBody] = useState(""),
    // -1: not sending; 0..2: the stage in progress; 3: finished.
    [stage, setStage] = useState(-1),
    [result, setResult] = useState<{ ok: boolean; text: string } | null>(null),
    [whatsappUrl, setWhatsappUrl] = useState(""),
    [push, setPush] = useState(true);
  const kinds = data ? kindsFor(data) : [],
    payments = data?.person.payments ?? [],
    payment = payments.find((p) => p.transactionId === paymentId) ?? payments[0];
  // First load: the person's own address and number, and a sensible first kind of message.
  useEffect(() => {
    if (!data || kind) return;
    setEmail(data.person.email);
    setPhone(whatsappNumber(data.person.phone));
    setKind(data.subject.type === "application" ? "acknowledgement" : "statement");
  }, [data, kind]);
  // A receipt message carries a public link to that receipt, made the first time it is chosen.
  useEffect(() => {
    if (kind !== "receipt" || !payment || links[payment.transactionId]) return;
    let live = true;
    request<{ token: string }>("/web/messages/commands?" + contextQuery(choice), {
      method: "POST",
      csrf,
      body: { action: "receipt.link", transactionId: payment.transactionId },
    })
      .then(({ token }) => live && setLinks((l) => ({ ...l, [payment.transactionId]: `${location.origin}/receipt/${token}` })))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [kind, payment, links, choice, csrf]);
  // Choosing another kind (or receipt) writes fresh text; edits are kept until then.
  const receiptLink = payment ? links[payment.transactionId] : undefined;
  useEffect(() => {
    if (!data || !kind) return;
    const d = draft(kind, data, payment, receiptLink);
    setTitle(d.title);
    setBody(d.body);
  }, [data, kind, payment, receiptLink]);

  const recipient = channel === "email" ? email.trim() : whatsappNumber(phone);
  const sending = stage >= 0 && stage < 3;
  const canSend =
    Boolean(data && kind && body.trim()) &&
    !sending &&
    (channel === "email" ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) && Boolean(title.trim()) : validWhatsapp(recipient));

  const toApp = push && Boolean(data?.appReady);
  async function record(channelUsed: Channel) {
    return request<{ status: string; app?: boolean; error?: string; detail?: string }>("/web/messages/commands?" + contextQuery(choice), {
      method: "POST",
      csrf,
      signal: AbortSignal.timeout(60000),
      body: {
        action: "send",
        operationId: crypto.randomUUID(),
        subjectType: data!.subject.type,
        subjectId: data!.subject.id,
        channel: channelUsed,
        kind,
        recipient,
        title: channelUsed === "email" ? title.trim() : "",
        body: body.trim(),
        push: toApp,
      },
    });
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    setResult(null);
    if (channel === "whatsapp") {
      // Opens the WhatsApp app installed on this computer with the text ready to send.
      const text = encodeURIComponent(body.trim());
      setWhatsappUrl(`https://web.whatsapp.com/send?phone=${recipient}&text=${text}`);
      window.location.href = `whatsapp://send?phone=${recipient}&text=${text}`;
      try {
        const r = await record("whatsapp");
        setResult({
          ok: true,
          text: `WhatsApp opened with your message. Press send there to deliver it.${r.app ? " It was also sent to their app." : ""}`,
        });
      } catch (err) {
        setResult({ ok: false, text: errorMessage(err) });
      }
      setRevision((n) => n + 1);
      return;
    }
    setStage(0);
    await pause(450);
    setStage(1);
    await pause(450);
    setStage(2);
    try {
      const r = await record("email");
      setResult(
        r.status === "sent"
          ? { ok: true, text: `Message sent successfully.${r.app ? " It was also sent to their app." : ""}` }
          : { ok: false, text: failure(r.error, r.detail) + (r.app ? " The app notification was still sent." : "") },
      );
    } catch (err) {
      setResult({ ok: false, text: err instanceof ApiError ? errorMessage(err) : "The message could not be sent. Check the connection and try again." });
    }
    setStage(3);
    setRevision((n) => n + 1);
  }

  return (
    <form className="message-composer" onSubmit={send}>
      <header className="course-dialog-header">
        <div>
          <h2>Send a message</h2>
          <p className="text-secondary">
            To {target.name}
            {data?.person.course ? ` · ${data.person.course}` : ""}
          </p>
        </div>
        <button type="button" className="text-button" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data || !kind ? (
        <p role="status">Loading…</p>
      ) : (
        <>
          <div className="course-filter message-channels" role="group" aria-label="Send by">
            {(
              [
                ["email", "Email", "mail"],
                ["whatsapp", "WhatsApp", "chat"],
              ] as const
            ).map(([value, label, icon]) => (
              <button
                key={value}
                type="button"
                className={"secondary channel-" + value}
                aria-pressed={channel === value}
                disabled={sending}
                onClick={() => {
                  setChannel(value);
                  setStage(-1);
                  setResult(null);
                }}
              >
                <Icon name={icon} size={17} />
                {label}
              </button>
            ))}
          </div>
          {channel === "email" && !data.mailReady && (
            <p className="message-note">This school's email is not set up yet, so sending will fail. Add the mail server under System → Admissions & email, or use WhatsApp.</p>
          )}
          <div className="message-fields">
            {channel === "email" ? (
              <label>
                Email address
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" disabled={sending} required />
              </label>
            ) : (
              <label>
                WhatsApp number
                <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="254712345678" disabled={sending} required />
                <small className="text-secondary">With the country code, e.g. 254712345678. A number starting with 07 or 01 is changed for you.</small>
              </label>
            )}
            <label>
              Type of message
              <select value={kind} onChange={(e) => {
                  setKind(e.target.value as MessageKind);
                  setStage(-1);
                  setResult(null);
                }} disabled={sending}>
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
            {kind === "receipt" && payments.length > 1 && (
              <label>
                Receipt
                <select value={payment?.transactionId} onChange={(e) => setPaymentId(e.target.value)} disabled={sending}>
                  {payments.map((p) => (
                    <option key={p.transactionId} value={p.transactionId}>
                      {p.number} · {kes(p.amountMinor)} · {feeDay(p.paidOn)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {channel === "email" && (
              <label>
                Subject
                <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} disabled={sending} required />
              </label>
            )}
            <label>
              Message
              <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={11} maxLength={10000} disabled={sending} required />
            </label>
          </div>
          <label className={"message-push" + (data.appReady ? "" : " disabled")}>
            <input type="checkbox" checked={toApp} disabled={!data.appReady || sending} onChange={(e) => setPush(e.target.checked)} />
            <Icon name="bell" size={17} />
            <span>
              <strong>Also send as an app notification</strong>
              <small className="text-secondary">
                {data.appReady
                  ? "They get a notification on their phone and find the message on their Messages page."
                  : data.subject.type === "application"
                    ? "Applicants do not have the app until they are admitted."
                    : "This student has no app login."}
              </small>
            </span>
          </label>
          {stage >= 0 && channel === "email" && (
            <ol className="message-stages" aria-live="polite">
              {STAGES.map((s, i) => (
                <li key={s} className={stage > i ? "done" : stage === i ? "active" : ""}>
                  {s}
                </li>
              ))}
              {result && <li className={result.ok ? "done result" : "failed result"}>{result.text}</li>}
            </ol>
          )}
          {channel === "whatsapp" && result && (
            <p className={result.ok ? "message-note ok" : "message-note failed"} role="status">
              {result.text}{" "}
              {result.ok && whatsappUrl && (
                <a href={whatsappUrl} target="_blank" rel="noreferrer">
                  Not installed? Use WhatsApp Web
                </a>
              )}
            </p>
          )}
          <footer className="tenant-dialog-footer message-footer">
            <button type="button" className="secondary" onClick={onClose}>
              Close
            </button>
            <button type="submit" disabled={!canSend}>
              <Icon name="send" size={16} />
              {sending ? "Sending…" : channel === "email" ? "Send email" : "Open WhatsApp"}
            </button>
          </footer>
          {data.history.length > 0 && (
            <section className="message-history" aria-label="Earlier messages">
              <h3>Earlier messages</h3>
              <ul>
                {data.history.slice(0, 5).map((h) => (
                  <li key={h.id}>
                    <span className={"message-status " + h.status}>{h.status === "opened" ? "WhatsApp" : h.status === "sent" ? "Sent" : "Failed"}</span>
                    <span>{KIND_LABELS[h.kind]}</span>
                    <span className="text-secondary">
                      {new Date(h.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      {h.sentBy ? ` · ${h.sentBy}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </form>
  );
}
