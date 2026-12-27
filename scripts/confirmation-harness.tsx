// Browser regression harness, loaded only by check-confirmations.mjs in development.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ConfirmationProvider,
  useConfirm,
  type ConfirmationOptions,
} from "../src/components/ConfirmationProvider";
declare global {
  interface Window {
    confirmationReview: {
      results: boolean[];
      ask: (options: ConfirmationOptions) => void;
      unmount: () => void;
    };
  }
}
window.confirmationReview = { results: [], ask: () => {}, unmount: () => {} };
function Caller() {
  const confirm = useConfirm();
  window.confirmationReview.ask = (options) => {
    void confirm(options).then((answer) =>
      window.confirmationReview.results.push(answer),
    );
  };
  return null;
}
function Harness() {
  const [mounted, setMounted] = useState(true);
  window.confirmationReview.unmount = () => setMounted(false);
  return <ConfirmationProvider>{mounted && <Caller />}</ConfirmationProvider>;
}
const host = document.createElement("div");
document.body.appendChild(host);
createRoot(host).render(<Harness />);
