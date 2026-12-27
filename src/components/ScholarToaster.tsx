import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import toast, { Toaster, ToastBar, useToasterStore } from "react-hot-toast";
export function ScholarToaster() {
  const [layer] = useState(() => {
    const element = document.createElement("div");
    element.className = "notification-layer";
    if (typeof element.showPopover === "function") element.popover = "manual";
    return element;
  });
  const { toasts } = useToasterStore();
  const toastIds = toasts.map((t) => t.id).join("|");
  const [ready, setReady] = useState(false);
  const raiseLayer = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const place = (raise = false) => {
      const dialogs = Array.from(
        document.querySelectorAll<HTMLDialogElement>("dialog[open]"),
      );
      const target =
        document.activeElement?.closest("dialog[open]") ??
        dialogs.at(-1) ??
        document.fullscreenElement ??
        document.body;
      const moved = layer.parentElement !== target;
      if (moved) {
        layer.hidePopover?.();
        target.appendChild(layer);
      }
      // Native dialogs render above every z-index; use the browser top layer too.
      if (
        layer.showPopover &&
        (raise || moved || !layer.matches(":popover-open"))
      ) {
        layer.hidePopover();
        layer.showPopover();
      }
    };
    place(true);
    // Mount ToastBar only after the portal is visible so its height is measurable.
    // Keep this transparent layer mounted between notifications.
    setReady(true);
    raiseLayer.current = () => place(true);
    const observer = new MutationObserver(() => place());
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    const fullscreen = () => place(true);
    document.addEventListener("fullscreenchange", fullscreen);
    return () => {
      observer.disconnect();
      document.removeEventListener("fullscreenchange", fullscreen);
      raiseLayer.current = null;
      layer.hidePopover?.();
      layer.remove();
    };
  }, [layer]);
  useLayoutEffect(() => {
    if (toastIds) raiseLayer.current?.();
  }, [toastIds]);
  if (!ready) return null;
  return createPortal(
    <Toaster
      position="top-right"
      gutter={10}
      containerClassName="scholar-toaster"
      containerStyle={{
        top: "max(12px, env(safe-area-inset-top))",
        right: "max(12px, env(safe-area-inset-right))",
        left: 12,
        zIndex: 2147483647,
      }}
      toastOptions={{
        duration: 5000,
        // Tone colors live in styles.css (.scholar-toast.is-*), independent of tenant theme.
        className: "scholar-toast is-info",
        style: {
          background: "var(--toast-soft)",
          border: "1px solid color-mix(in srgb, var(--toast-tone) 28%, var(--color-surface))",
          borderInlineStart: "4px solid var(--toast-tone)",
          color: "var(--color-text)",
          fontFamily: "var(--font-body)",
          fontSize: 12,
          fontWeight: 600,
          lineHeight: 1.5,
          padding: "12px 14px",
          boxShadow: "0 8px 28px var(--color-shadow)",
          maxWidth: 420,
        },
        iconTheme: {
          primary: "var(--color-info-text)",
          secondary: "var(--color-surface)",
        },
        success: {
          className: "scholar-toast is-success",
          iconTheme: {
            primary: "var(--color-success-text)",
            secondary: "var(--color-surface)",
          },
        },
        error: {
          duration: 7000,
          className: "scholar-toast is-error",
          iconTheme: {
            primary: "var(--color-danger-text)",
            secondary: "var(--color-surface)",
          },
        },
      }}
    >
      {(t) => (
        <ToastBar toast={t} position="top-right">
          {({ icon, message }) => (
            <>
              {t.type === "blank" ? (
                <span className="toast-info-icon" aria-hidden="true">
                  {t.className?.includes("is-warning") ? "!" : "i"}
                </span>
              ) : (
                icon
              )}
              {message}
              <button
                type="button"
                className="toast-dismiss secondary"
                aria-label="Dismiss notification"
                onClick={() => toast.dismiss(t.id)}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="m6 6 12 12M6 18 18 6" />
                </svg>
              </button>
            </>
          )}
        </ToastBar>
      )}
    </Toaster>,
    layer,
  );
}
