import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "./Icon";
import { useSchoolBrand } from "./Brand";
import { errorMessage } from "../lib/api";
import { notify } from "../lib/notifications";
import { xlsxBlob } from "../lib/xlsx";
import { layoutTable, tablePdf, PAGE, SIZES, type TableLayout } from "../lib/pdf-table";

// Exports a list as Excel or PDF: every row that matches the list's current search and filter,
// not only the page on screen. A PDF is previewed page by page before it is downloaded.
export type ExportColumn<T> = {
  label: string;
  // The cell's value; numbers stay numbers in Excel.
  value: (row: T) => string | number | null | undefined;
  // How the value reads in the PDF, when it differs (e.g. formatted money).
  text?: (row: T) => string;
  align?: "right";
};
export type ExportSpec<T> = {
  title: string;
  // The downloaded file's name, without the date or extension.
  file: string;
  // What the rows are, e.g. the active filter: "Active students" or "Search: Amina".
  subtitle?: string;
  columns: ExportColumn<T>[];
  load: () => Promise<T[]>;
};

// Reads every page of a paged list (offset, 50 rows a page, hasMore), up to a limit.
export async function allPages<T>(page: (offset: number) => Promise<{ rows: T[]; hasMore: boolean }>, limit = 5000) {
  const rows: T[] = [];
  for (let offset = 0; rows.length < limit; ) {
    const r = await page(offset);
    rows.push(...r.rows);
    if (!r.hasMore || !r.rows.length) break;
    offset += r.rows.length;
  }
  return rows.slice(0, limit);
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const today = () => new Date().toLocaleDateString("en-CA");
const PREVIEW_PAGES = 20;

export function Exporter<T>({ spec }: { spec: ExportSpec<T> }) {
  const school = useSchoolBrand();
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState<"" | "pdf" | "xlsx">(""),
    [preview, setPreview] = useState<TableLayout | null>(null);
  const box = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  useEffect(() => {
    if (preview && !dialog.current?.open) dialog.current?.showModal();
    if (!preview && dialog.current?.open) dialog.current.close();
  }, [preview]);

  async function run(kind: "pdf" | "xlsx") {
    setOpen(false);
    setBusy(kind);
    try {
      const rows = await spec.load();
      const header = spec.columns.map((c) => c.label);
      if (kind === "xlsx") {
        save(
          xlsxBlob(spec.title, header, rows.map((r) => spec.columns.map((c) => c.value(r) ?? null))),
          `${spec.file}-${today()}.xlsx`,
        );
        return;
      }
      const generated = new Date().toLocaleString("en-KE", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
      setPreview(
        layoutTable({
          institution: school?.brand?.name || "School Desk",
          title: spec.title,
          subtitle: [spec.subtitle, `${rows.length} ${rows.length === 1 ? "record" : "records"}`, `Generated ${generated}`].filter(Boolean).join("  ·  "),
          header,
          align: spec.columns.map((c) => c.align ?? "left"),
          rows: rows.map((r) => spec.columns.map((c) => (c.text ? c.text(r) : String(c.value(r) ?? "")))),
        }),
      );
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="exporter" ref={box}>
      <button type="button" className="secondary" aria-haspopup="menu" aria-expanded={open} disabled={!!busy} onClick={() => setOpen(!open)}>
        <Icon name="download" size={16} />
        {busy ? "Preparing…" : "Export"}
      </button>
      {open && (
        <div className="exporter-menu" role="menu">
          <button type="button" role="menuitem" className="secondary" onClick={() => void run("pdf")}>
            PDF <span>Preview, then download</span>
          </button>
          <button type="button" role="menuitem" className="secondary" onClick={() => void run("xlsx")}>
            Excel <span>.xlsx spreadsheet</span>
          </button>
        </div>
      )}
      <dialog ref={dialog} className="web-dialog export-dialog" aria-label={`${spec.title} PDF preview`} onClose={() => setPreview(null)}>
        {preview && (
          <>
            <header className="export-dialog-header">
              <div>
                <h2>{spec.title}</h2>
                <p className="text-secondary">
                  PDF preview · {preview.pages.length} {preview.pages.length === 1 ? "page" : "pages"}
                  {preview.pages.length > PREVIEW_PAGES ? ` (showing the first ${PREVIEW_PAGES}; the download has them all)` : ""}
                </p>
              </div>
              <div className="export-dialog-actions">
                <button type="button" onClick={() => save(tablePdf(preview), `${spec.file}-${today()}.pdf`)}>
                  <Icon name="download" size={16} /> Download PDF
                </button>
                <button type="button" className="secondary" onClick={() => setPreview(null)}>
                  Close
                </button>
              </div>
            </header>
            <PdfPreview layout={preview} />
          </>
        )}
      </dialog>
    </div>
  );
}

// The PDF's pages drawn in HTML at the same proportions: sizes are in points of an A4 page.
function PdfPreview({ layout }: { layout: TableLayout }) {
  const { doc, widths, pages } = layout;
  const pt = (v: number) => `calc(${v} * var(--pt))`;
  return (
    <div className="export-pages">
      {pages.slice(0, PREVIEW_PAGES).map((rows, p) => (
        <section key={p} className="export-page" style={{ padding: pt(PAGE.margin) } as CSSProperties} aria-label={`Page ${p + 1}`}>
          <p className="export-institution" style={{ fontSize: pt(SIZES.institution) }}>{doc.institution}</p>
          <h3 style={{ fontSize: pt(SIZES.title) }}>{doc.title}</h3>
          <p className="export-subtitle" style={{ fontSize: pt(SIZES.subtitle) }}>{doc.subtitle}</p>
          <table style={{ fontSize: pt(SIZES.body) }}>
            <colgroup>
              {widths.map((w, i) => (
                <col key={i} style={{ width: pt(w) }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {doc.header.map((h, i) => (
                  <th key={i} className={doc.align[i] === "right" ? "is-right" : ""}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, n) => (
                <tr key={n}>
                  {r.map((cell, i) => (
                    <td key={i} className={doc.align[i] === "right" ? "is-right" : ""}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={doc.header.length}>No records.</td>
                </tr>
              )}
            </tbody>
          </table>
          <footer style={{ fontSize: pt(SIZES.footer), left: pt(PAGE.margin), right: pt(PAGE.margin), bottom: pt(PAGE.margin - 20) }}>
            <span>School Desk - School Management by TANZ</span>
            <span>
              Page {p + 1} of {pages.length}
            </span>
          </footer>
        </section>
      ))}
    </div>
  );
}
