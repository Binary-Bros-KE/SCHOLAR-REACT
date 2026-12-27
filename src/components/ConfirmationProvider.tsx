import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type ConfirmationOptions = {
  message: string;
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "primary" | "danger";
};
type Pending = ConfirmationOptions & {
  id: string;
  owner: symbol;
  resolve: (answer: boolean) => void;
};
type ConfirmationContextValue = {
  ask: (options: ConfirmationOptions, owner: symbol) => Promise<boolean>;
  cancelOwner: (owner: symbol) => void;
};
const ConfirmationContext = createContext<ConfirmationContextValue | null>(
  null,
);

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const queue = useRef<Pending[]>([]);
  const [active, setActive] = useState<Pending | null>(null);
  const dialog = useRef<HTMLDialogElement>(null),
    cancelButton = useRef<HTMLButtonElement>(null);
  const titleId = useId(),
    messageId = useId();
  const ask = useCallback(
    (options: ConfirmationOptions, owner: symbol) =>
      new Promise<boolean>((resolve) => {
        queue.current.push({
          ...options,
          id: crypto.randomUUID(),
          owner,
          resolve,
        });
        setActive(queue.current[0]);
      }),
    [],
  );
  const finish = useCallback((id: string, answer: boolean) => {
    if (queue.current[0]?.id !== id) return;
    const current = queue.current.shift()!;
    current.resolve(answer);
    setActive(queue.current[0] ?? null);
  }, []);
  const cancelOwner = useCallback((owner: symbol) => {
    const removed = queue.current.filter((item) => item.owner === owner);
    queue.current = queue.current.filter((item) => item.owner !== owner);
    for (const item of removed) item.resolve(false);
    if (removed.length) setActive(queue.current[0] ?? null);
  }, []);
  useEffect(
    () => () => {
      for (const item of queue.current.splice(0)) item.resolve(false);
    },
    [],
  );
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (active) {
      if (!element.open) element.showModal();
      cancelButton.current?.focus();
    } else if (element.open) element.close();
  }, [active?.id]);
  const value = useMemo(() => ({ ask, cancelOwner }), [ask, cancelOwner]);
  return (
    <ConfirmationContext.Provider value={value}>
      {children}
      <dialog
        ref={dialog}
        className={
          "confirmation-dialog" +
          (active?.variant === "danger" ? " is-danger" : "")
        }
        role="alertdialog"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        onCancel={(e) => {
          e.preventDefault();
          if (active) finish(active.id, false);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget && active) {
            const r = e.currentTarget.getBoundingClientRect();
            if (
              e.clientX < r.left ||
              e.clientX > r.right ||
              e.clientY < r.top ||
              e.clientY > r.bottom
            )
              finish(active.id, false);
          }
        }}
      >
        {active && (
          <>
            <div className="confirmation-heading">
              <span className="confirmation-icon" aria-hidden="true">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v6m0 3v1" />
                </svg>
              </span>
              <h2 id={titleId}>{active.title ?? "Are you sure?"}</h2>
            </div>
            <p id={messageId} className="confirmation-message">
              {active.message}
            </p>
            <div className="confirmation-actions">
              <button
                ref={cancelButton}
                type="button"
                className="secondary"
                onClick={() => finish(active.id, false)}
              >
                {active.cancelLabel ?? "Cancel"}
              </button>
              <button
                type="button"
                className="confirmation-accept"
                onClick={() => finish(active.id, true)}
              >
                {active.confirmLabel ?? "Confirm"}
              </button>
            </div>
          </>
        )}
      </dialog>
    </ConfirmationContext.Provider>
  );
}

/** Await the user's answer. Escape, backdrop and caller unmount resolve false. */
export function useConfirm() {
  const context = useContext(ConfirmationContext);
  if (!context) throw new Error("useConfirm requires ConfirmationProvider");
  const [owner] = useState(() => Symbol("confirmation-owner"));
  const { ask, cancelOwner } = context;
  useEffect(() => () => cancelOwner(owner), [cancelOwner, owner]);
  return useCallback(
    (options: ConfirmationOptions) => ask(options, owner),
    [ask, owner],
  );
}
