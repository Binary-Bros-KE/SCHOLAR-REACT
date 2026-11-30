import { useEffect, useState, type FormEvent } from "react";
import type { Choice } from "../lib/api";
import { schemas, type Field } from "./academic-schema";
import { useInstitution, type Entity } from "./useInstitution";
const title = (s: string) =>
  s
    .replace(/([A-Z])/g, " $1")
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase());
const name = (r: Entity) =>
  [r.payload.code, r.payload.name ?? r.payload.section]
    .filter(Boolean)
    .join(" - ");
export function Academics(props: {
  choice: Choice;
  csrf: string;
  onAccessDenied: () => void;
  initialKind?: string;
}) {
  const api = useInstitution(
      props.choice,
      props.csrf,
      "academics",
      props.onAccessDenied,
    ),
    [kind, setKind] = useState(
      props.initialKind && schemas[props.initialKind]
        ? props.initialKind
        : "campus",
    ),
    [editor, setEditor] = useState<{
      id?: string;
      version?: number;
      p: Record<string, any>;
    } | null>(null),
    [search, setSearch] = useState("");
  const records = api.data?.records ?? [];
  useEffect(() => setEditor(null), [api.confirmed]);
  function open(r?: Entity, clone = false) {
    const p = r
      ? structuredClone(r.payload)
      : {
          status: ["program", "curriculum"].includes(kind)
            ? "draft"
            : ["period", "intake", "offering"].includes(kind)
              ? "planned"
              : kind === "year"
                ? "open"
                : "active",
        };
    if (clone) {
      p.status = "draft";
      p.versionNumber =
        Math.max(
          ...records
            .filter(
              (x) =>
                x.kind === "curriculum" && x.payload.programId === p.programId,
            )
            .map((x) => x.payload.versionNumber),
          0,
        ) + 1;
    }
    setEditor({
      id: clone ? undefined : r?.id,
      version: clone ? undefined : r?.version,
      p,
    });
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editor) return;
    const f = new FormData(e.currentTarget),
      p: Record<string, any> = {};
    for (const [key, , type, extra] of schemas[kind]) {
      const value = String(f.get(key) ?? "");
      p[key] =
        value === "" && extra === true
          ? null
          : type === "number"
            ? Number(value)
            : value;
    }
    if (kind === "curriculum") {
      p.status = editor.p.status ?? "draft";
      p.units = f.getAll("unitIds").map((id) => ({
        unitId: id,
        semester: Number(f.get("semester:" + id)),
        creditHundredths:
          f.get("credits:" + id) === ""
            ? null
            : Math.round(Number(f.get("credits:" + id)) * 100),
        requirement: f.get("requirement:" + id),
        electiveGroup: String(f.get("group:" + id) || "") || null,
        prerequisiteIds: f.getAll("prerequisites:" + id),
      }));
    }
    if (kind === "offering") p.curriculumIds = f.getAll("curriculumIds");
    if (
      await api.command(
        editor.id ? "update" : "create",
        editor.id ?? crypto.randomUUID(),
        {
          kind,
          payload: p,
          ...(editor.id ? { version: editor.version } : {}),
        },
      )
    )
      setEditor(null);
  }
  function field([key, label, type, extra]: Field) {
    const value = editor?.p[key] ?? (type === "number" ? 1 : undefined),
      optional = extra === true;
    const options =
      type === "select"
        ? (extra as string[]).map((x) => ({ id: x, name: title(x) }))
        : type === "employeeDepartment"
          ? (api.data?.employeeDepartments ?? [])
          : records
              .filter(
                (x) =>
                  x.kind === type &&
                  (type !== "curriculum" || x.payload.status === "published"),
              )
              .map((x) => ({
                id: x.id,
                name:
                  name(x) +
                  (type === "curriculum" ? " v" + x.payload.versionNumber : ""),
              }));
    return (
      <label key={key}>
        {label}
        {["text", "number", "date"].includes(type) ? (
          <input
            name={key}
            type={type}
            defaultValue={value ?? ""}
            required={!optional}
            min={type === "number" ? 0 : undefined}
            step={type === "number" ? 1 : undefined}
          />
        ) : (
          <select
            aria-label={label}
            name={key}
            defaultValue={value ?? (type === "select" ? options[0]?.id : "")}
            required={!optional}
          >
            {type !== "select" && (
              <option value="">{optional ? "No link" : "Choose..."}</option>
            )}
            {options.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        )}
      </label>
    );
  }
  return (
    <section className="panel institution-feature">
      <div className="panel-heading">
        <div>
          <h2>Academic configuration</h2>
          <p className="muted">
            Configure campuses and departments, then programs, units, curricula
            and intakes.
          </p>
        </div>
        <button
          className="secondary"
          disabled={api.busy || !!api.pending}
          onClick={api.refresh}
        >
          Refresh
        </button>
      </div>
      {api.error && (
        <p className="alert" role="alert">
          {api.error}. Refresh to review current records before trying a changed
          request.
        </p>
      )}
      {api.pending && !api.busy && (
        <p className="notice">
          The server response was interrupted. Keep this page open and retry the
          same request to confirm its result.{" "}
          <button disabled={api.busy} onClick={() => void api.retry()}>
            Retry last request
          </button>
        </p>
      )}
      <div className="inline-fields">
        <label>
          Record type
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setEditor(null);
            }}
          >
            {Object.keys(schemas).map((k) => (
              <option key={k} value={k}>
                {title(k)}
              </option>
            ))}
            <option value="legacyMap">Legacy mapping</option>
          </select>
        </label>
        <label>
          Search
          <input value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {kind !== "legacyMap" && (
          <button
            disabled={!api.data || api.busy || !!api.pending}
            onClick={() => open()}
          >
            Add {title(kind).toLowerCase()}
          </button>
        )}
      </div>
      {api.busy && <p role="status">Contacting the institution server...</p>}
      {!editor && kind !== "legacyMap" && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Version</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {records
                .filter(
                  (x) =>
                    x.kind === kind &&
                    name(x).toLowerCase().includes(search.toLowerCase()),
                )
                .map((r) => (
                  <tr key={r.id}>
                    <td>
                      {name(r)}
                      {kind === "curriculum" && " v" + r.payload.versionNumber}
                    </td>
                    <td>{r.payload.status}</td>
                    <td>{r.version}</td>
                    <td>
                      <button
                        className="text-button"
                        disabled={api.busy || !!api.pending}
                        onClick={() => open(r)}
                      >
                        View / edit
                      </button>
                      {kind === "curriculum" &&
                        r.payload.status !== "draft" && (
                          <button
                            className="text-button"
                            onClick={() => open(r, true)}
                          >
                            Create next version
                          </button>
                        )}
                      {kind === "curriculum" &&
                        r.payload.status === "draft" && (
                          <button
                            className="text-button"
                            disabled={api.busy || !!api.pending}
                            onClick={() =>
                              void api.command("update", r.id, {
                                kind,
                                payload: { ...r.payload, status: "published" },
                                version: r.version,
                              })
                            }
                          >
                            Publish curriculum
                          </button>
                        )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          {api.data && !records.some((x) => x.kind === kind) && (
            <p>No {title(kind).toLowerCase()} records yet.</p>
          )}
        </div>
      )}
      {editor && api.data && (
        <form key={editor.id ?? "new"} onSubmit={save}>
          <h3>
            {editor.id ? "Edit" : "Create"} {title(kind).toLowerCase()}
          </h3>
          {kind === "curriculum" && editor.p.status !== "draft" && (
            <p className="notice">
              Published curriculum contents are locked. Create a new version to
              change the curriculum.
            </p>
          )}
          <fieldset
            disabled={
              api.busy ||
              !!api.pending ||
              (kind === "curriculum" && editor.p.status !== "draft")
            }
          >
            <div className="form-grid">{schemas[kind].map(field)}</div>
            {kind === "curriculum" && (
              <>
                <h3>Curriculum units</h3>
                <p>
                  Prerequisites must be included units from earlier semesters.
                  Credits are optional.
                </p>
                {records
                  .filter((x) => x.kind === "unit")
                  .map((u) => {
                    const entry = editor.p.units?.find(
                      (x: any) => x.unitId === u.id,
                    );
                    return (
                      <fieldset key={u.id}>
                        <legend>
                          <label>
                            <input
                              type="checkbox"
                              name="unitIds"
                              value={u.id}
                              defaultChecked={!!entry}
                            />
                            {name(u)}
                          </label>
                        </legend>
                        <div className="form-grid">
                          <label>
                            Semester
                            <input
                              type="number"
                              name={"semester:" + u.id}
                              min="1"
                              max="30"
                              defaultValue={entry?.semester ?? 1}
                            />
                          </label>
                          <label>
                            Credits
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              name={"credits:" + u.id}
                              defaultValue={
                                entry?.creditHundredths == null
                                  ? ""
                                  : entry.creditHundredths / 100
                              }
                            />
                          </label>
                          <label>
                            Requirement
                            <select
                              name={"requirement:" + u.id}
                              defaultValue={entry?.requirement ?? "required"}
                            >
                              <option value="required">Required</option>
                              <option value="elective">Elective</option>
                            </select>
                          </label>
                          <label>
                            Elective group
                            <input
                              name={"group:" + u.id}
                              defaultValue={entry?.electiveGroup ?? ""}
                            />
                          </label>
                          <label>
                            Prerequisites
                            <select
                              multiple
                              name={"prerequisites:" + u.id}
                              defaultValue={entry?.prerequisiteIds ?? []}
                            >
                              {records
                                .filter(
                                  (x) => x.kind === "unit" && x.id !== u.id,
                                )
                                .map((x) => (
                                  <option key={x.id} value={x.id}>
                                    {name(x)}
                                  </option>
                                ))}
                            </select>
                          </label>
                        </div>
                      </fieldset>
                    );
                  })}
              </>
            )}
            {kind === "offering" && (
              <label>
                Eligible published curricula
                <select
                  multiple
                  required
                  name="curriculumIds"
                  defaultValue={editor.p.curriculumIds ?? []}
                >
                  {records
                    .filter(
                      (x) =>
                        x.kind === "curriculum" &&
                        x.payload.status === "published",
                    )
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {name(x)} v{x.payload.versionNumber}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <button>Save to server</button>
          </fieldset>
          <button
            type="button"
            className="secondary"
            disabled={api.busy || !!api.pending}
            onClick={() => setEditor(null)}
          >
            Close editor
          </button>
        </form>
      )}
      {kind === "legacyMap" && (
        <>
          <p>
            Explicitly adopt existing years and terms or link classes to
            cohorts. This preserves original student placements and attendance.
          </p>
          {api.data?.legacy?.map((source) => {
            const mapped = records.find(
              (x) =>
                x.kind === "legacyMap" &&
                x.payload.sourceId === source.entityId,
            );
            return (
              <form
                key={source.entityId}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void api.command(
                    source.entityType === "class"
                      ? "legacy.mapClass"
                      : source.entityType === "term"
                        ? "legacy.adoptTerm"
                        : "legacy.adoptYear",
                    crypto.randomUUID(),
                    {
                      sourceId: source.entityId,
                      ...(source.entityType === "class"
                        ? { cohortId: f.get("cohortId") }
                        : source.entityType === "term"
                          ? {
                              ordinal: Number(f.get("ordinal")),
                              kind: "semester",
                            }
                          : {}),
                    },
                  );
                }}
              >
                <h3>
                  {source.payload.name} ({source.entityType})
                </h3>
                {mapped ? (
                  <p>
                    {mapped.payload.sourceVersion === source.version
                      ? "Mapped"
                      : "Source changed since mapping; review required."}
                  </p>
                ) : (
                  <fieldset disabled={api.busy || !!api.pending}>
                    {source.entityType === "class" && (
                      <label>
                        Cohort
                        <select required name="cohortId">
                          <option value="">Choose...</option>
                          {records
                            .filter((x) => x.kind === "cohort")
                            .map((x) => (
                              <option key={x.id} value={x.id}>
                                {name(x)}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                    {source.entityType === "term" && (
                      <label>
                        Period number
                        <input required min="1" type="number" name="ordinal" />
                      </label>
                    )}
                    <button>Confirm mapping</button>
                  </fieldset>
                )}
              </form>
            );
          })}
          {!api.data?.legacy?.length && <p>No legacy records to map.</p>}
        </>
      )}
    </section>
  );
}
