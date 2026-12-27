import { useFeedback } from "../lib/notifications";
import { useEffect, useRef, useState } from "react";
import { ApiError, request, errorMessage, type Choice } from "../lib/api";
import { notify } from "../lib/notifications";
export type Entity = {
  id: string;
  kind: string;
  version: number;
  payload: Record<string, any>;
};
export type Catalog = {
  records: Entity[];
  revision: string;
  next: string | null;
  academics?: Entity[];
  policies?: {
    intakeId: string;
    version: number;
    payload: { documents: any[] };
  }[];
  employeeDepartments?: { id: string; name: string }[];
  legacy?: any[];
};
type Command = {
  operationId: string;
  subjectId: string;
  action: string;
  input: Record<string, unknown>;
};
export function useInstitution(
  choice: Choice,
  csrf: string,
  module: "academics" | "admissions" | "students" | "finance" | "teaching",
  onAccessDenied: () => void,
) {
  const [data, setData] = useState<Catalog | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0),
    [pending, setPending] = useState<Command | null>(null);
  useFeedback(error);
  const [confirmed, setConfirmed] = useState(0);
  const alive = useRef(true),
    locked = useRef(false);
  const query = new URLSearchParams({
    schoolId: choice.schoolId,
    workspace: choice.workspace,
    legacy: String(choice.legacy),
  }).toString();
  const url = (suffix = "") => "/web/" + module + suffix + "?" + query;
  function failure(e: unknown) {
    if (!alive.current) return;
    if (
      e instanceof ApiError &&
      (e.status === 401 ||
        [
          "FORBIDDEN",
          "ADMIN_CONTEXT_REQUIRED",
          "SCHOOL_SESSION_REVOKED",
        ].includes(e.code))
    ) {
      setData(null);
      setPending(null);
      onAccessDenied();
    }
    setError(errorMessage(e));
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setBusy(true);
    setError("");
    async function load() {
      let result: Catalog | undefined,
        after: string | null = null;
      do {
        const page: Catalog = await request(
          url() +
            (after
              ? "&after=" +
                encodeURIComponent(after) +
                "&revision=" +
                encodeURIComponent(result!.revision)
              : ""),
          { signal: controller.signal },
        );
        if (result) result.records.push(...page.records);
        else result = page;
        after = page.next;
      } while (after);
      if (!controller.signal.aborted) setData(result!);
    }
    void load()
      .catch((e) => {
        if (!controller.signal.aborted) failure(e);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [query, module, reload]);
  async function send(command: Command) {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setError("");
    setPending(command);
    try {
      await request(url("/commands"), { method: "POST", csrf, body: command });
      if (alive.current) {
        setPending(null);
        setConfirmed((x) => x + 1);
        notify.success("Changes saved.");
        setReload((x) => x + 1);
      }
      return true;
    } catch (e) {
      if (alive.current && e instanceof ApiError && e.status < 500)
        setPending(null);
      failure(e);
      return false;
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return {
    data,
    error,
    busy,
    pending,
    confirmed,
    url,
    reportFailure: failure,
    refresh: () => setReload((x) => x + 1),
    retry: () => pending && send(pending),
    command: (
      action: string,
      subjectId: string,
      input: Record<string, unknown>,
    ) => send({ operationId: crypto.randomUUID(), subjectId, action, input }),
  };
}
