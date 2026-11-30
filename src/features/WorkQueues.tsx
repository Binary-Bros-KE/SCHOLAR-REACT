import { useEffect, useState, type FormEvent } from "react";
import { request, errorMessage, ApiError, type Choice } from "../lib/api";
import { formatKES } from "../domain/finance.js";
import type { JourneySelection } from "./StudentJourney";
import type { SetupDestination } from "./InstitutionSetup";
export type QueueSelection = {
  queue?: string;
  search?: string;
  status?: string;
  after?: string;
};
type Item = {
  id: string;
  kind: "application" | "student";
  name: string;
  reference: string;
  status: string;
  program_name: string | null;
  intake_name: string | null;
  student_id?: string;
  registration_id?: string;
  student_active?: boolean;
  invoice_number?: string;
  period_name?: string;
  due_on?: string;
  outstanding_minor?: string;
};
type QueueData = {
  queue: string;
  queues: { id: string; title: string; description: string }[];
  statuses: string[];
  records: Item[];
  total: string;
  next: string | null;
  checkedAt: string;
  schoolDay: string;
};
const pretty = (s: string) => s.replaceAll("_", " ");
export function WorkQueues({
  choice,
  initial,
  onSelect,
  onJourney,
  onOpen,
  onAccessDenied,
}: {
  choice: Choice;
  initial: QueueSelection | null;
  onSelect: (s: QueueSelection) => void;
  onJourney: (s: JourneySelection) => void;
  onOpen: (d: SetupDestination) => void;
  onAccessDenied: () => void;
}) {
  const permitted =
    choice.role === "accountant"
      ? ["billing", "overdue"]
      : choice.role === "registrar"
        ? ["admissions", "registration"]
        : ["admissions", "registration", "billing", "overdue"];
  const starting =
    initial?.queue && !permitted.includes(initial.queue) ? {} : (initial ?? {});
  const [selection, setSelection] = useState<QueueSelection>(starting),
    [text, setText] = useState(starting.search ?? ""),
    [data, setData] = useState<QueueData | null>(null),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0);
  function select(s: QueueSelection) {
    setSelection(s);
    onSelect(s);
  }
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setData(null);
    setError("");
    const offline = () => {
      controller.abort();
      setData(null);
      setError("Connection lost. Reconnect and refresh work queues.");
    };
    window.addEventListener("offline", offline);
    const q = new URLSearchParams({
      schoolId: choice.schoolId,
      workspace: choice.workspace,
      legacy: String(choice.legacy),
    });
    for (const [key, value] of Object.entries(selection))
      if (value) q.set(key, value);
    void request<QueueData>("/web/work-queues?" + q, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    })
      .then((r) => {
        if (active && !controller.signal.aborted) setData(r);
      })
      .catch((e) => {
        if (!active || controller.signal.aborted) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && [401, 403, 423].includes(e.status))
          onAccessDenied();
      });
    return () => {
      active = false;
      controller.abort();
      window.removeEventListener("offline", offline);
    };
  }, [
    choice.schoolId,
    choice.workspace,
    choice.legacy,
    selection.queue,
    selection.search,
    selection.status,
    selection.after,
    refresh,
  ]);
  return (
    <section
      className="panel institution-feature work-queue-feature"
      aria-label="Work queues"
    >
      <div className="panel-heading">
        <div>
          <span className="eyebrow">INSTITUTION FOLLOW-UP</span>
          <h2>Work queues</h2>
          <p className="muted">
            Current tasks for your role. Open a record to review and complete
            the action in its existing workflow.
          </p>
        </div>
        <button className="secondary" onClick={() => setRefresh((x) => x + 1)}>
          Refresh queues
        </button>
      </div>
      {error && (
        <>
          <p className="alert" role="alert">
            {error}
          </p>
          <button
            className="secondary"
            onClick={() => {
              setText("");
              select({});
              setRefresh((x) => x + 1);
            }}
          >
            Reset filters
          </button>
        </>
      )}
      {!data && !error && <p role="status">Loading work queues...</p>}
      {data && (
        <>
          <label>
            Queue
            <select
              aria-label="Queue"
              value={data.queue}
              onChange={(e) => {
                setText("");
                select({ queue: e.target.value });
              }}
            >
              {data.queues.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title}
                </option>
              ))}
            </select>
          </label>
          <p>{data.queues.find((q) => q.id === data.queue)?.description}</p>
          <form
            className="feature-actions"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              select({
                ...selection,
                queue: data.queue,
                search: text,
                after: undefined,
              });
            }}
          >
            <label>
              Search queue
              <input
                maxLength={200}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Name, reference, program or intake"
              />
            </label>
            {!!data.statuses.length && (
              <label>
                Application status
                <select
                  aria-label="Application status"
                  value={selection.status ?? ""}
                  onChange={(e) =>
                    select({
                      ...selection,
                      queue: data.queue,
                      status: e.target.value || undefined,
                      after: undefined,
                    })
                  }
                >
                  <option value="">All follow-up states</option>
                  {data.statuses.map((s) => (
                    <option key={s} value={s}>
                      {pretty(s)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button>Search</button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setText("");
                select({ queue: data.queue });
              }}
            >
              Clear filters
            </button>
          </form>
          <p role="status">
            {data.total} matching item(s). Showing {data.records.length} on this
            page. Checked for {data.schoolDay} in Africa/Nairobi.
          </p>
          <div className="table-scroll" tabIndex={0} aria-label="Queue results">
            <table>
              <thead>
                <tr>
                  <th>Person / reference</th>
                  <th>Program / intake</th>
                  <th>Status</th>
                  {data.queue === "overdue" && <th>Invoice / outstanding</th>}
                  <th>Next action</th>
                </tr>
              </thead>
              <tbody>
                {data.records.map((item) => (
                  <tr key={item.id}>
                    <td data-label="Person / reference">
                      <strong>{item.name}</strong>
                      <br />
                      {item.reference}
                    </td>
                    <td data-label="Program / intake">
                      {item.program_name ?? "Unavailable program"}
                      <br />
                      {item.intake_name ?? "Unavailable intake"}
                    </td>
                    <td data-label="Status">
                      {pretty(item.status)}
                      {item.student_active === false && (
                        <p>Inactive student — review lifecycle</p>
                      )}
                    </td>
                    {data.queue === "overdue" && (
                      <td data-label="Invoice / outstanding">
                        <strong>{item.invoice_number}</strong>
                        <br />
                        {item.period_name ?? "Unavailable period"}
                        <br />
                        Due {item.due_on}
                        <br />
                        {formatKES(item.outstanding_minor ?? "0")}
                      </td>
                    )}
                    <td data-label="Next action">
                      {data.queue === "overdue" && (
                        <button
                          onClick={() =>
                            onOpen({
                              page: "Finance",
                              studentId: item.student_id,
                              registrationId: item.registration_id,
                              invoiceId: item.id,
                            })
                          }
                        >
                          Review invoice
                        </button>
                      )}
                      <button
                        className="secondary"
                        onClick={() =>
                          onJourney(
                            item.kind === "application"
                              ? { kind: "application", id: item.id }
                              : {
                                  kind: "student",
                                  id: item.student_id,
                                  registrationId: item.registration_id,
                                },
                          )
                        }
                      >
                        Open journey
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.records.length && (
            <p>
              No items match these filters. Other workflow stages may still have
              work; this view does not certify that all institution tasks are
              complete.
            </p>
          )}
          <div className="feature-actions">
            {selection.after && (
              <button
                className="secondary"
                onClick={() => select({ ...selection, after: undefined })}
              >
                First page
              </button>
            )}
            {data.next && (
              <button
                className="secondary"
                onClick={() =>
                  select({ ...selection, queue: data.queue, after: data.next! })
                }
              >
                Next page
              </button>
            )}
          </div>
          <p className="muted">
            Checked {new Date(data.checkedAt).toLocaleString()}. Refresh after
            changes. Lists can change as colleagues work; every command rechecks
            its own requirements. Opening a task does not change its status.
          </p>
        </>
      )}
    </section>
  );
}
