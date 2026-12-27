import { useEffect, useRef, useState } from "react";
import { request, errorMessage, apiUrl } from "../lib/api";
import { notify } from "../lib/notifications";
import { useConfirm } from "../components/ConfirmationProvider";
import { fileBase64 } from "../lib/photo";

// Documents on a student's record: upload a PDF or picture (up to 3 MB), open it, or remove it.
type Doc = { id: string; kind: string; name: string; contentType: string; sizeBytes: number; createdAt: string; uploadedBy: string | null };
const KINDS: [string, string][] = [
  ["national_id", "National ID / passport"],
  ["birth_certificate", "Birth certificate"],
  ["academic_certificate", "Academic certificate"],
  ["passport_photo", "Passport photo"],
  ["sponsor_letter", "Sponsor letter"],
  ["medical", "Medical form"],
  ["other", "Other"],
];
const TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function StudentDocuments({ studentId, q, csrf }: { studentId: string; q: string; csrf: string }) {
  const confirm = useConfirm();
  const [rows, setRows] = useState<Doc[] | null>(null),
    [error, setError] = useState(""),
    [kind, setKind] = useState("national_id"),
    [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const c = new AbortController();
    request<{ rows: Doc[] }>("/web/student-documents?" + q + "&" + new URLSearchParams({ studentId }), { signal: c.signal })
      .then((r) => setRows(r.rows))
      .catch((e) => !c.signal.aborted && setError(errorMessage(e)));
    return () => c.abort();
  }, [studentId, q]);
  const command = (action: string, body: Record<string, unknown>) =>
    request<{ rows: Doc[] }>("/web/student-documents/commands?" + q, { method: "POST", csrf, body: { action, input: body } });
  async function upload(file: File | undefined) {
    if (!file || busy) return;
    if (!TYPES.includes(file.type)) return notify.error("Upload a PDF, JPEG, PNG or WebP file.");
    if (file.size > 3 * 1024 * 1024) return notify.error("Files can be up to 3 MB. Scan at a lower resolution or compress the PDF.");
    setBusy(true);
    try {
      const r = await command("document.upload", { studentId, kind, name: file.name, contentType: file.type, data: await fileBase64(file) });
      setRows(r.rows);
      notify.success(`${file.name} uploaded.`);
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  async function open(d: Doc) {
    try {
      // Fetched with the session, then shown from memory, so the file never sits at a shareable URL.
      const r = await fetch(apiUrl("/web/student-documents/file?" + q + "&" + new URLSearchParams({ id: d.id })), { credentials: "include" });
      if (!r.ok) throw new Error();
      const url = URL.createObjectURL(await r.blob());
      const w = window.open(url, "_blank", "noopener");
      if (!w) {
        const a = document.createElement("a");
        a.href = url;
        a.download = d.name;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      notify.error("The file couldn't be opened. Refresh and try again.");
    }
  }
  async function remove(d: Doc) {
    if (!(await confirm({ title: `Remove ${d.name}?`, message: "It disappears from this student's record. The removal is recorded in the audit trail.", confirmLabel: "Remove", variant: "danger" })))
      return;
    try {
      setRows((await command("document.delete", { id: d.id })).rows);
      notify.success(`${d.name} removed.`);
    } catch (e) {
      notify.error(errorMessage(e));
    }
  }
  return (
    <section className="application-review-section">
      <h3>Documents</h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : !rows ? (
        <p role="status">Loading documents…</p>
      ) : rows.length ? (
        <ul className="student-courses student-documents">
          {rows.map((d) => (
            <li key={d.id}>
              <span>
                <strong>{d.name}</strong>
                <span className="text-secondary">
                  {KINDS.find(([k]) => k === d.kind)?.[1] ?? d.kind} · {size(d.sizeBytes)} · {new Date(d.createdAt).toLocaleDateString()}
                  {d.uploadedBy ? ` · ${d.uploadedBy}` : ""}
                </span>
              </span>
              <span className="student-document-actions">
                <button type="button" className="secondary" onClick={() => void open(d)}>
                  Open
                </button>
                <button type="button" className="text-button danger-text" onClick={() => void remove(d)}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-secondary">No documents yet.</p>
      )}
      <div className="student-document-upload">
        <select aria-label="Document type" value={kind} onChange={(e) => setKind(e.target.value)} disabled={busy}>
          {KINDS.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <input ref={input} type="file" hidden accept={TYPES.join(",")} aria-label="Choose a document" onChange={(e) => void upload(e.target.files?.[0])} />
        <button type="button" className="secondary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Uploading…" : "Upload document"}
        </button>
        <span className="text-secondary">PDF or picture, up to 3 MB</span>
      </div>
    </section>
  );
}
