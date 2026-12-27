import { createRoot } from "react-dom/client";
import App from "./App";
import { PublicApplication } from "./features/PublicApplication";
import { VerifyCertificate } from "./features/VerifyCertificate";
import { PublicReceipt } from "./features/PublicReceipt";
import { ScholarToaster } from "./components/ScholarToaster";
import { ConfirmationProvider } from "./components/ConfirmationProvider";
import { InstallButton } from "./components/InstallButton";
import { registerServiceWorker } from "./lib/push";
import "./styles.css";
import "./applications.css";
import "./classroom.css";
import "./fees.css";
import "./graduation.css";
import "./messages.css";
const applicationRoute = /^\/apply\/([a-z0-9-]+)\/?$/.exec(
  window.location.pathname,
);
const verifyRoute = /^\/verify\/([a-z0-9-]+)\/?$/.exec(window.location.pathname);
const receiptRoute = /^\/receipt\/([A-Za-z0-9_-]{43})\/?$/.exec(window.location.pathname);
// Receives push notifications (see public/sw.js); it caches nothing.
registerServiceWorker();
createRoot(document.getElementById("root")!).render(
  <ConfirmationProvider>
    {applicationRoute ? (
      <PublicApplication slug={applicationRoute[1]} />
    ) : verifyRoute ? (
      <VerifyCertificate slug={verifyRoute[1]} />
    ) : receiptRoute ? (
      <PublicReceipt token={receiptRoute[1]} />
    ) : (
      <>
        <App />
        <InstallButton />
      </>
    )}
    <ScholarToaster />
  </ConfirmationProvider>,
);
