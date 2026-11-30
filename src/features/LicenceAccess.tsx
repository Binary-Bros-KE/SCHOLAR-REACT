import { useEffect, useState, type FormEvent } from "react";
import { request, ApiError, errorMessage } from "../lib/api";
export function LicenceAccess({
  schoolId,
  csrf,
  onRedeemed,
}: {
  schoolId: string;
  csrf: string;
  onRedeemed: () => void;
}) {
  const [key, setKey] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [pending, setPending] = useState<{
    operationId: string;
    schoolId: string;
    licenceKey: string;
  } | null>(null);
  useEffect(() => {
    const offline = () => {
      setKey("");
      setPending(null);
      setError("Reconnect before redeeming a licence.");
    };
    window.addEventListener("offline", offline);
    return () => window.removeEventListener("offline", offline);
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const body = pending ?? {
      operationId: crypto.randomUUID(),
      schoolId,
      licenceKey: key.trim(),
    };
    setPending(body);
    try {
      await request("/web/subscription/redeem", { method: "POST", body, csrf });
      setPending(null);
      setKey("");
      setNotice("Licence redeemed. The approved coverage has been applied.");
      onRedeemed();
    } catch (e) {
      setError(errorMessage(e));
      if (e instanceof ApiError && e.status < 500) setPending(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="panel">
      <summary>Redeem institution licence</summary>
      <p>
        Institution owners can apply a private licence key supplied by the
        Scholar platform operator. Coverage uses the dates agreed on its
        invoice.
      </p>
      <form onSubmit={submit} aria-label="Redeem institution licence">
        <label>
          Licence key
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            autoComplete="off"
            maxLength={43}
            required
            disabled={busy || !!pending}
          />
        </label>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {pending && !busy && (
          <p>
            The response is uncertain. Retry the same request to confirm it.
          </p>
        )}
        <button type="submit" disabled={busy}>
          {busy
            ? "Confirming licence…"
            : pending
              ? "Retry licence redemption"
              : "Redeem licence"}
        </button>
      </form>
    </details>
  );
}
