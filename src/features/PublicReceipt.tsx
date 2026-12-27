import { useEffect, useLayoutEffect, useState } from "react";
import { apiUrl, errorMessage, request } from "../lib/api";
import { feeDay, kes } from "../lib/fees";
import { toneStyle } from "../lib/tones";
import { applyTheme, DEFAULT_THEME } from "../lib/theme";

// Public page at /receipt/<token>: the link in a payment message. Anyone with the link sees that
// one receipt and can print it, open it as a PDF or download the PDF.
type Receipt = {
  institution: string;
  receipt: {
    number: string;
    amountMinor: string;
    paidOn: string;
    paymentMethod: string;
    reference: string;
    description: string;
    cancelled: boolean;
  };
  student: { name: string; admissionNumber: string; course: string };
  balanceMinor: string;
};
export function PublicReceipt({ token }: { token: string }) {
  const [data, setData] = useState<Receipt | null>(null),
    [error, setError] = useState("");
  useLayoutEffect(() => applyTheme(DEFAULT_THEME), []);
  useEffect(() => {
    request<Receipt>("/web/public/receipts?" + new URLSearchParams({ token }))
      .then((r) => {
        setData(r);
        document.title = `Receipt ${r.receipt.number} · ${r.institution}`;
      })
      .catch((e) => setError(e?.status === 404 ? "This receipt link is not valid. Ask the school for a new one." : errorMessage(e)));
  }, [token]);
  const pdf = (download: boolean) => apiUrl("/web/public/receipts/pdf?" + new URLSearchParams({ token, ...(download ? { download: "1" } : {}) }));
  return (
    <main className="verify-page receipt-page">
      {error ? (
        <section className="panel verify-panel">
          <h1>Receipt not found</h1>
          <p role="alert">{error}</p>
        </section>
      ) : !data ? (
        <p role="status">Loading receipt…</p>
      ) : (
        <article className="panel fee-document public-receipt">
          <header className="fee-document-head">
            <div>
              <h1>{data.institution}</h1>
              <p>Payment receipt {data.receipt.number}</p>
            </div>
            {data.receipt.cancelled && (
              <span className="status-badge" style={toneStyle("slate")}>
                Cancelled
              </span>
            )}
          </header>
          <div className="receipt-amount">
            <span>Amount received</span>
            <strong>{kes(data.receipt.amountMinor)}</strong>
          </div>
          <dl className="fee-document-facts">
            {(
              [
                ["Received from", data.student.name],
                ["Admission no.", data.student.admissionNumber],
                ["Course", data.student.course],
                ["Date", feeDay(data.receipt.paidOn)],
                ["Paid by", data.receipt.paymentMethod],
                ["Reference", data.receipt.reference],
                ["For", data.receipt.description],
                ["Balance now", kes(data.balanceMinor)],
              ] as [string, string][]
            ).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v || "—"}</dd>
              </div>
            ))}
          </dl>
          <p className="text-secondary">Recorded by the institution. This receipt is not a payment-provider confirmation.</p>
          <div className="application-actions no-print">
            <button type="button" className="secondary" onClick={() => window.print()}>
              Print
            </button>
            <a className="secondary" href={pdf(false)} target="_blank" rel="noreferrer">
              View as PDF
            </a>
            <a className="primary" href={pdf(true)}>
              Download PDF
            </a>
          </div>
        </article>
      )}
    </main>
  );
}
