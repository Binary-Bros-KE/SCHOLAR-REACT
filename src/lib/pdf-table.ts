// A list as a landscape A4 PDF, written directly (text, lines and fills in the standard Helvetica
// fonts), so no PDF library is needed. The same layout drives the on-screen preview, so what is
// previewed is what downloads. Text outside Latin-1 becomes "?".
export type TableDoc = {
  institution: string;
  title: string;
  subtitle: string;
  header: string[];
  align: ("left" | "right")[];
  rows: string[][];
};
export type TableLayout = {
  doc: TableDoc;
  // Column widths in points, and each page's rows with text cut to fit its column.
  widths: number[];
  pages: string[][][];
};

export const PAGE = { width: 842, height: 595, margin: 36 };
export const SIZES = { body: 8.5, institution: 10, title: 16, subtitle: 9, footer: 7.5 };
const TOP_BAND = 70,
  HEAD_ROW = 18,
  ROW = 16,
  PAD = 5;
// Rows fill the page between the header band and the bottom margin; the footer sits in the margin.
export const ROWS_PER_PAGE = Math.floor((PAGE.height - PAGE.margin - TOP_BAND - HEAD_ROW - PAGE.margin) / ROW);

const SAFE: Record<string, string> = { "—": "-", "–": "-", "‘": "'", "’": "'", "“": '"', "”": '"', "…": "...", "•": "-" };
export const latin1 = (s: string) =>
  String(s ?? "")
    .replace(/[—–‘’“”…•]/g, (c) => SAFE[c]!)
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
// Helvetica is narrower than this on average; erring wide keeps text inside its column.
export const textWidth = (s: string, size: number, bold = false) => latin1(s).length * size * (bold ? 0.6 : 0.56);
function fit(s: string, size: number, room: number, bold = false) {
  let t = latin1(s);
  if (textWidth(t, size, bold) <= room) return t;
  while (t.length > 1 && textWidth(t + "...", size, bold) > room) t = t.slice(0, -1);
  return t.trimEnd() + "...";
}

export function layoutTable(doc: TableDoc): TableLayout {
  const available = PAGE.width - 2 * PAGE.margin;
  // Each column as wide as its widest text; then wide columns are capped so the table fits,
  // or all are widened evenly when it is narrower than the page.
  const natural = doc.header.map((h, i) =>
    Math.max(40, textWidth(h, SIZES.body, true) + 2 * PAD, ...doc.rows.slice(0, 1000).map((r) => textWidth(r[i] ?? "", SIZES.body) + 2 * PAD)),
  );
  let widths = natural;
  const total = natural.reduce((a, b) => a + b, 0);
  if (total > available) {
    let lo = 0,
      hi = Math.max(...natural);
    for (let k = 0; k < 40; k++) {
      const cap = (lo + hi) / 2;
      if (natural.reduce((a, w) => a + Math.min(w, cap), 0) > available) hi = cap;
      else lo = cap;
    }
    widths = natural.map((w) => Math.min(w, lo));
  } else widths = natural.map((w) => (w / total) * available);
  const cut = doc.rows.map((r) => doc.header.map((_, i) => fit(r[i] ?? "", SIZES.body, widths[i]! - 2 * PAD)));
  const pages: string[][][] = [];
  for (let i = 0; i < Math.max(cut.length, 1); i += ROWS_PER_PAGE) pages.push(cut.slice(i, i + ROWS_PER_PAGE));
  return { doc: { ...doc, header: doc.header.map((h, i) => fit(h, SIZES.body, widths[i]! - 2 * PAD, true)) }, widths, pages };
}

const esc = (s: string) => latin1(s).replace(/[\\()]/g, (x) => "\\" + x);
const n = (v: number) => (Math.round(v * 100) / 100).toString();
function text(x: number, y: number, s: string, size: number, bold = false) {
  return `BT /${bold ? "F2" : "F1"} ${n(size)} Tf ${n(x)} ${n(y)} Td (${esc(s)}) Tj ET\n`;
}

export function tablePdf(layout: TableLayout) {
  const { doc, widths, pages } = layout,
    { width: W, height: H, margin: M } = PAGE;
  const streams = pages.map((rows, p) => {
    let s = "";
    let y = H - M - SIZES.institution;
    s += "0.35 0.4 0.45 rg\n" + text(M, y, doc.institution, SIZES.institution, true);
    y -= 24;
    s += "0.08 0.1 0.13 rg\n" + text(M, y, doc.title, SIZES.title, true);
    y -= 16;
    s += "0.35 0.4 0.45 rg\n" + text(M, y, doc.subtitle, SIZES.subtitle);
    let top = H - M - TOP_BAND;
    // Header row on a light band.
    s += `0.91 0.93 0.96 rg ${n(M)} ${n(top - HEAD_ROW)} ${n(W - 2 * M)} ${n(HEAD_ROW)} re f\n`;
    s += "0.08 0.1 0.13 rg\n";
    let x = M;
    doc.header.forEach((h, i) => {
      const right = doc.align[i] === "right";
      s += text(right ? x + widths[i]! - PAD - textWidth(h, SIZES.body, true) : x + PAD, top - HEAD_ROW + 6, h, SIZES.body, true);
      x += widths[i]!;
    });
    top -= HEAD_ROW;
    rows.forEach((row, r) => {
      if (r % 2) s += `0.97 0.98 0.98 rg ${n(M)} ${n(top - ROW)} ${n(W - 2 * M)} ${n(ROW)} re f\n`;
      s += "0.13 0.15 0.18 rg\n";
      x = M;
      row.forEach((cellText, i) => {
        const right = doc.align[i] === "right";
        s += text(right ? x + widths[i]! - PAD - textWidth(cellText, SIZES.body) : x + PAD, top - ROW + 5, cellText, SIZES.body);
        x += widths[i]!;
      });
      top -= ROW;
      s += `0.88 0.9 0.92 RG 0.5 w ${n(M)} ${n(top)} m ${n(W - M)} ${n(top)} l S\n`;
    });
    if (!rows.length) s += "0.35 0.4 0.45 rg\n" + text(M + PAD, top - ROW + 5, "No records.", SIZES.body);
    s += "0.45 0.5 0.55 rg\n" + text(M, M - 12, "School Desk - School Management by TANZ", SIZES.footer);
    const label = `Page ${p + 1} of ${pages.length}`;
    s += text(W - M - textWidth(label, SIZES.footer), M - 12, label, SIZES.footer);
    return s;
  });
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 5 + 2 * i);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  streams.forEach((content, i) => {
    objects[5 + 2 * i] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + 2 * i} 0 R >>`;
    objects[6 + 2 * i] = `<< /Length ${content.length} >>\nstream\n${content}endstream`;
  });
  const info = objects.length;
  objects[info] = `<< /Title (${esc(doc.title)}) /Producer (School Desk) >>`;
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) out += String(offsets[id]).padStart(10, "0") + " 00000 n \n";
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Every character is a single Latin-1 byte, so offsets counted in characters are byte offsets.
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return new Blob([bytes], { type: "application/pdf" });
}
