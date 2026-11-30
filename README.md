# REACT - institution application

Independent React application for institution Admin, Tutor and Student workspaces. Node.js 24. Run from this directory:

```powershell
npm.cmd ci
npm.cmd run dev
npm.cmd run build
```

Local URL: http://127.0.0.1:5173. Build output: dist. The development /web proxy targets http://127.0.0.1:3000; SCHOLAR_API_TARGET can override that target for a local API fixture. Configure matching WEB_ORIGIN in SERVER.

Institution owner activation remains on this application's login page. Platform administration and platform login are in the independent ADMIN application. No platform management module is bundled here.

All dependencies, advisory display calculations, API types and assets are local to this folder. SERVER remains authoritative for validation, authorization and committed data. No root packages or sibling code imports are used. npm.cmd run check enforces the local import boundary and type checks with this app's own TypeScript compiler.

Production hosting must route /web API requests to the central SERVER; that routing and tenant subdomains will be configured during deployment. No database credentials belong in this frontend. No offline cache or background sync is implemented.

Institution owners can open **Redeem institution licence** after signing in and selecting their institution. It is available while subscription coverage is blocked and applies a private, single-use key issued through ADMIN. Server authorization requires the institution owner; an institution Super Admin role alone is insufficient. No key is stored in browser persistence. See [Web 10 usage](../docs/WEB-10-BILLING-LICENCES.md).

The entry page now supports Request password recovery. Valid requests receive a generic response; local instructions are captured in SERVER's encrypted CLI inbox, not emailed externally. Password reset affects the identity's sessions across memberships and retains any platform MFA enrollment. Institution accounts are not newly required to use MFA in this phase. See [Web 12](../docs/WEB-12-SECURITY.md).

Institution owners and Super Admins can open Institution setup from the sidebar or overview. Readiness comes from saved tenant data; links open the academic record type or selected intake checklist. See [Web 13](../docs/WEB-13-SETUP.md).

Student journey connects the selected application, student registration and initial billing account. Registrar and Accountant views retain separate access; selection stays only in page memory. See [Web 14](../docs/WEB-14-STUDENT-JOURNEY.md).

Work queues provides live, paginated follow-up lists for Registrars and Accountants, with Super Admin oversight, saved in-memory filters and links to student journeys or marked invoices. See [Web 15](../docs/WEB-15-WORK-QUEUES.md).

Teaching operations connects assigned open offerings, dated attendance, the next seven days of scheduled sessions and assessment follow-up. The marking screen checks enrollment on the selected date. See [Web 16](../docs/WEB-16-TEACHING-DAY.md).

Web 17 adds My studies & fees to the Student workspace with read-only invoices, receipts and exact KES account balances, plus navigation to published learning. No browser persistence or offline finance is used. See ../docs/WEB-17-STUDENT-PORTAL.md.

Web 18: Reporting ? Reports & reconciliation adds live filters, exact finance checks and page CSV downloads. See ../docs/WEB-18-REPORTS.md.

Web 19 adds Academic review / Semester progression for published evidence, Registrar decisions and Super Admin closure checks. See ../docs/WEB-19-PROGRESSION.md.

Web 20 adds Academic records for authorized institution staff and My academic record for students. Registrar/Super Admin can issue and revoke numbered published-results transcripts; valid documents support print/PDF. See ../docs/WEB-20-ACADEMIC-RECORDS.md.

Web 21 adds Grading policies under Academic review: drafts, immutable publication, optional grade points, completion configuration and a saved-policy calculator. Migration 022; no student records or transcripts are regraded. See ../docs/WEB-21-GRADING-POLICIES.md.

Web 22 adds Completion review under Academic review, curriculum policy assignment and versioned Registrar Approve/Hold decisions. SERVER migration 023 applies on startup; npm run test:completion and npm run test:ui:completion verify the workflow. No program statuses or transcript snapshots are changed. See ../docs/WEB-22-COMPLETION-REVIEW.md.

Tenant management now uses Tenants ? New tenant, with immediate owner access, an editable suggested slug, a free-trial option and tenant-scoped local subdomains. Owner activation is no longer part of the UI. See ../docs/TENANT-MANAGEMENT.md.

School-wide colors and fonts are available under System > Appearance for institution Super Admins. See [Appearance and semantic component tokens](../docs/INSTITUTION-APPEARANCE.md).
