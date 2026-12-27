// Staff sidebar tabs and the access levels whose server permissions can serve each one.
// Keep in step with the page gates in App.tsx: a role can only show a tab its access level supports.
// Students have their own fixed dashboard and are not configured here.
export const ACCESS_LABELS: Record<string, { label: string; hint: string }> = {
  super_admin: { label: "Super admin", hint: "Everything, including settings and employees" },
  registrar: { label: "Registrar", hint: "Admissions, applications, students and registration" },
  accountant: { label: "Accountant", hint: "Finance and fee records" },
  reception: { label: "Reception", hint: "Front desk: dashboard, students and classes" },
  academic_admin: { label: "Academic admin", hint: "Teaching, academic records and reviews" },
  auditor: { label: "Auditor", hint: "Read-only finance, reports and audit" },
  tutor: { label: "Tutor", hint: "The tutor dashboard: cohorts, class plans, attendance, quizzes and grades" },
};
const staff = ["super_admin", "registrar", "accountant", "reception", "academic_admin", "auditor"];
type Tab = { group: string; name: string; levels: string[]; always?: boolean };
export const TABS: Tab[] = [
  { group: "OVERVIEW", name: "Dashboard", levels: [...staff, "tutor"], always: true },
  { group: "OVERVIEW", name: "Courses", levels: ["super_admin", "registrar", "academic_admin", "accountant", "auditor"] },
  { group: "STUDENTS", name: "Admissions", levels: ["super_admin", "registrar"] },
  { group: "STUDENTS", name: "Applications", levels: ["super_admin", "registrar"] },
  { group: "STUDENTS", name: "Students", levels: staff },
  { group: "STUDENTS", name: "Alumni", levels: ["super_admin", "registrar", "academic_admin", "auditor"] },
  { group: "CLASSES", name: "Cohorts", levels: ["super_admin", "registrar", "academic_admin"] },
  { group: "CLASSES", name: "Graduation", levels: ["super_admin", "registrar", "academic_admin"] },
  { group: "EMPLOYEE & STAFF", name: "Employees", levels: ["super_admin"] },
  { group: "EMPLOYEE & STAFF", name: "Departments", levels: ["super_admin"] },
  { group: "EMPLOYEE & STAFF", name: "Roles & permissions", levels: ["super_admin"] },
  { group: "FINANCE", name: "Fees", levels: ["super_admin", "accountant", "auditor"] },
  { group: "FINANCE", name: "Finance", levels: ["super_admin", "accountant", "auditor"] },
  { group: "FINANCE", name: "Transactions", levels: ["super_admin", "accountant", "auditor"] },
  // The tutor dashboard.
  ...["My cohorts", "Class plans", "Attendance"].map((name) => ({ group: "CLASSES", name, levels: ["tutor"] })),
  ...["Quizzes", "Grades"].map((name) => ({ group: "ASSESSMENT", name, levels: ["tutor"] })),
  { group: "INSTITUTION OVERSIGHT", name: "Reports", levels: ["super_admin", "auditor"] },
  { group: "INSTITUTION OVERSIGHT", name: "Audit trail", levels: ["super_admin", "auditor"] },
  { group: "COMMUNICATION", name: "Communications", levels: ["super_admin", "registrar", "accountant", "academic_admin"] },
  ...["Institution", "Admissions & email", "Payment methods", "Appearance"].map((name) => ({ group: "SYSTEM", name, levels: ["super_admin"] })),
  { group: "ACCOUNT", name: "Settings", levels: [...staff, "tutor"], always: true },
];
// Tabs renamed since roles were saved; a saved old name still shows the new tabs.
const RENAMED: Record<string, string[]> = { "Reports & audit": ["Reports", "Audit trail"] };
export const savedTabs = (tabs: string[]) => [...new Set(tabs.flatMap((t) => RENAMED[t] ?? [t]))];
export const ALWAYS_VISIBLE = TABS.filter((t) => t.always).map((t) => t.name);
// Tabs a role can be given, which is every tab its access level supports.
export const tabsFor = (access: string) => TABS.filter((t) => t.levels.includes(access) && !t.always).map((t) => t.name);
// A role's saved tabs; null means it shows everything its level supports.
export const visibleTabs = (access: string, tabs: string[] | null) => (tabs ? savedTabs(tabs) : tabsFor(access));
