import { useFeedback } from "../lib/notifications";
import { useEffect, useState } from "react";
import { request, errorMessage, type Choice, type Workspace } from "../lib/api";
import { StudentTable } from "../components/StudentTable";
type ClassRow = Workspace["classes"][number];
export function Records({
  choice,
  type,
  refresh = 0,
}: {
  choice: Choice;
  type: "student" | "class";
  refresh?: number;
}) {
  const [rows, setRows] = useState<
      (Workspace["students"][number] | ClassRow)[]
    >([]),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [after, setAfter] = useState<string | null>(null),
    [next, setNext] = useState<string | null>(null),
    [stack, setStack] = useState<(string | null)[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useFeedback(error);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setRows([]);
    setError("");
    const p = new URLSearchParams({
      schoolId: choice.schoolId,
      workspace: choice.workspace,
      legacy: String(choice.legacy),
      type,
      search: query,
      ...(after ? { after } : {}),
    });
    void request<{ records: typeof rows; next: string | null }>(
      "/web/records?" + p,
      { signal: controller.signal },
    )
      .then((r) => {
        setRows(r.records);
        setNext(r.next);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(errorMessage(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [choice, type, after, query, refresh]);
  return (
    <section className="panel">
      <form
        className="panel-heading"
        onSubmit={(e) => {
          e.preventDefault();
          setAfter(null);
          setStack([]);
          setQuery(search);
        }}
      >
        <h2>{type === "student" ? "Student records" : "Class records"}</h2>
        <div className="inline-fields">
          <input
            aria-label={
              "Search " + (type === "student" ? "students" : "classes")
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search records"
          />
          <button className="secondary" disabled={busy}>
            Search
          </button>
        </div>
      </form>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {busy ? (
        <p role="status">Loading records...</p>
      ) : type === "student" ? (
        <StudentTable students={rows as Workspace["students"]} />
      ) : rows.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Class</th>
                <th>Status</th>
                <th>Capacity</th>
              </tr>
            </thead>
            <tbody>
              {(rows as ClassRow[]).map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td>
                  <td>{r.active ? "Active" : "Archived"}</td>
                  <td>{r.capacity ?? "Not set"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No permitted class records.</p>
      )}
      {type === "student" && choice.workspace === "student" && rows[0] && (
        <p>
          Birth date:{" "}
          {(rows[0] as Workspace["students"][number]).birthDate ??
            "Not recorded"}
        </p>
      )}
      <div className="pagination">
        <button
          className="secondary"
          disabled={busy || !stack.length}
          onClick={() => {
            setAfter(stack.at(-1) ?? null);
            setStack(stack.slice(0, -1));
          }}
        >
          Previous
        </button>
        <span>Page {stack.length + 1}</span>
        <button
          className="secondary"
          disabled={busy || !next}
          onClick={() => {
            setStack([...stack, after]);
            setAfter(next);
          }}
        >
          Next
        </button>
      </div>
    </section>
  );
}
