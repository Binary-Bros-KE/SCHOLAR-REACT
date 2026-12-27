# REACT - institution application

Independent React application for institution Admin, Tutor and Student workspaces. Node.js 24. Run from this directory:

```powershell
npm.cmd ci
npm.cmd run dev
npm.cmd run build
```

Local URL: http://localhost:5173. Build output: dist. All API calls go through src/lib/api.ts to the Scholar API at VITE_API_URL (default http://localhost:3000; copy .env.example to .env to change it). Configure matching WEB_ORIGIN in SERVER. Deployment to Cloudflare: see [DEPLOY.md](DEPLOY.md).

Accounts work as soon as they are created; there is no activation step. Platform administration and platform login are in the independent ADMIN application. No platform management module is bundled here.

All dependencies, advisory display calculations, API types and assets are local to this folder. SERVER remains authoritative for validation, authorization and committed data. No root packages or sibling code imports are used. npm.cmd run check enforces the local import boundary and type checks with this app's own TypeScript compiler.

Production hosting must route /web API requests to the central SERVER; that routing and tenant subdomains will be configured during deployment. No database credentials belong in this frontend. No offline cache or background sync is implemented.

Licensing is managed entirely in ADMIN. Institution users never enter a key. The app checks access every 30 seconds and on focus; every data request also enforces tenant status and subscription coverage. See [Internal tenant licensing](https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/INTERNAL-TENANT-LICENSING.md).

The entry page now supports Request password recovery. Valid requests receive a generic response; local instructions are captured in SERVER's encrypted CLI inbox, not emailed externally. Password reset affects the identity's sessions across memberships and retains any platform MFA enrollment. Institution accounts are not newly required to use MFA in this phase. See [Web 12](https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/WEB-12-SECURITY.md).

Institution owners and Super Admins can open Institution setup from the sidebar or overview. Readiness comes from saved tenant data; links open the academic record type or selected intake checklist. See [Web 13](https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/WEB-13-SETUP.md).

Student journey connects the selected application, student registration and initial billing account. Registrar and Accountant views retain separate access; selection stays only in page memory. See [Web 14](https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/WEB-14-STUDENT-JOURNEY.md).

Work queues provides live, paginated follow-up lists for Registrars and Accountants, with Super Admin oversight, saved in-memory filters and links to student journeys or marked invoices. See [Web 15](https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/WEB-15-WORK-QUEUES.md).

Teaching operations connects assigned open offerings, dated attendance, the next seven days of scheduled sessions and assessment follow-up. The marking screen checks enrollment on the selected date. See [Web 16](https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/WEB-16-TEACHING-DAY.md).

Web 17 adds My studies & fees to the Student workspace with read-only invoices, receipts and exact KES account balances, plus navigation to published learning. No browser persistence or offline finance is used. See https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/WEB-17-STUDENT-PORTAL.md.

Web 18: Reporting ? Reports & reconciliation adds live filters, exact finance checks and page CSV downloads. See https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/WEB-18-REPORTS.md.

Web 19 adds Academic review / Semester progression for published evidence, Registrar decisions and Super Admin closure checks. See https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/WEB-19-PROGRESSION.md.

Web 20 adds Academic records for authorized institution staff and My academic record for students. Registrar/Super Admin can issue and revoke numbered published-results transcripts; valid documents support print/PDF. See https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/WEB-20-ACADEMIC-RECORDS.md.

Web 21 adds Grading policies under Academic review: drafts, immutable publication, optional grade points, completion configuration and a saved-policy calculator. Migration 022; no student records or transcripts are regraded. See https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/WEB-21-GRADING-POLICIES.md.

Web 22 adds Completion review under Academic review, curriculum policy assignment and versioned Registrar Approve/Hold decisions. SERVER migration 023 applies on startup; npm run test:completion and npm run test:ui:completion verify the workflow. No program statuses or transcript snapshots are changed. See https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/WEB-22-COMPLETION-REVIEW.md.

Tenant management now uses Tenants ? New tenant, with immediate owner access, an editable suggested slug, a free-trial option and tenant-scoped local subdomains. Owner activation is no longer part of the UI. See https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/TENANT-MANAGEMENT.md.

School-wide colors and fonts are available under System > Appearance for institution Super Admins. See [Appearance and semantic component tokens](https://github.com/tanztechhub/SCHOOL-DESK-SERVER/blob/main/docs/INSTITUTION-APPEARANCE.md).

Navigation remembers the last allowed tab in this browser, separately for each user, institution and workspace. Only the tab name is saved in localStorage; records and API responses remain online-only. Unknown or no-longer-authorized tabs fall back to Dashboard. If browser storage is unavailable, navigation continues without persistence.

Notifications use react-hot-toast through components/ScholarToaster.tsx and lib/notifications.ts. Use notify.success, notify.error or notify.info; useFeedback connects existing inline feedback. Toast surfaces, text, borders, icons and font use the active school theme, including live Appearance previews. Toasts can be dismissed and are cleared on account/workspace changes. Keep actionable validation and retry instructions inline.

Toasts sit 12px from the viewport top-right at z-index 2147483647. The notification portal uses the browser top layer and follows active dialogs/fullscreen containers, so native modals cannot cover it.

Toast visibility regression: with the local UI and API running, npm run test:toasts verifies visible opacity and nonzero height for first/repeated notifications, top-right position, dismissal above native dialogs and mobile. It uses a fresh browser context on the public sign-in page and does not change school records. SCHOLAR_REVIEW_ORIGIN can override the local UI URL.

Reusable confirmations are provided by components/ConfirmationProvider.tsx, mounted around the institution app in main.tsx. Use the hook inside a component:

```tsx
const confirm = useConfirm();
const approved = await confirm({
  title: "Delete record?",
  message: "Are you sure you want to delete this record?",
  confirmLabel: "Delete",
  cancelLabel: "Keep record",
  variant: "danger", // or "primary"
});
if (!approved) return;
// Run the authorized API command here.
```

The promise resolves true only for the confirm button. Cancel, Escape, backdrop clicks and caller unmount resolve false. The provider queues concurrent requests, focuses Cancel by default and uses native modal focus trapping. Labels, message, title and button variant are customizable; colors and fonts follow the school theme. Course archiving, grading-policy publication and completion-policy/decision confirmations use this component. Browser window.confirm/alert/prompt should not be used for institution actions.

With the local app/API running, npm run test:confirmations checks boolean outcomes, queue handling, focus, cancellation on unmount, themed/mobile layout and toast stacking. Its development-only harness is not imported into the production app.

Sign-in page: on desktop the left half shows a cover photo with the message set on solid plates. Phones skip the photo so the form comes first. Super Admins can upload a school photo in System > Appearance; otherwise the shipped default at `public/sign-in/default.jpg` is used (landscape JPEG, about 2400 x 1500 px, under 500 KB). If neither loads, the panel falls back to solid school colours.

Per-school address (like production): open `http://<school-slug>.localhost:5173`, e.g. `http://scholar-dev.localhost:5173` for the local test school. The page then knows the school before sign-in (name, colours, photo) and calls the API at `<school-slug>.localhost:3000`. Plain `http://localhost:5173` also works but only knows the school this browser last signed in to.
