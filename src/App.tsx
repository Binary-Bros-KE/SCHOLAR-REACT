import { Appearance } from "./features/Appearance";
import {
  applyTheme,
  DEFAULT_THEME,
  type Theme,
  type AppearanceRecord,
} from "./lib/theme";
import { CompletionReview } from "./features/CompletionReview";
import { GradingPolicies } from "./features/GradingPolicies";
import { AcademicRecords } from "./features/AcademicRecords";
import { Progression } from "./features/Progression";
import { InstitutionReports } from "./features/InstitutionReports";
import { StudentPortal } from "./features/StudentPortal";
import { People } from "./features/People";
import { Academics } from "./features/Academics";
import { Admissions } from "./features/Admissions";
import { Students } from "./features/Students";
import { WorkQueues, type QueueSelection } from "./features/WorkQueues";
import {
  StudentJourney,
  type JourneySelection,
} from "./features/StudentJourney";
import { Finance } from "./features/Finance";
import { Teaching } from "./features/Teaching";
import {
  TeachingOperations,
  type TeachingSelection,
} from "./features/TeachingOperations";
import { Operations } from "./features/Operations";
import { Records } from "./features/Records";
import { EntryAccess } from "./features/EntryAccess";
import { LicenceAccess } from "./features/LicenceAccess";
import {
  InstitutionSetup,
  type SetupDestination,
} from "./features/InstitutionSetup";
import React, {
  useEffect,
  useRef,
  useState,
  useLayoutEffect,
  useCallback,
} from "react";
import {
  ApiError,
  request,
  errorMessage,
  type Choice,
  type Session,
  type Workspace,
} from "./lib/api";
import { Icon } from "./components/Icon";
import { Brand } from "./components/Brand";
const pretty = (s: string) =>
  s.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
function choiceKey(c: Choice) {
  return `${c.schoolId}/${c.workspace}/${c.legacy ? "legacy" : "scoped"}`;
}
export default function App() {
  const [session, setSession] = useState<Session | null>(null),
    [booting, setBooting] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [choice, setChoice] = useState<Choice | null>(null),
    [data, setData] = useState<Workspace | null>(null),
    [loading, setLoading] = useState(false),
    [page, setPage] = useState("Dashboard"),
    [menu, setMenu] = useState(false),
    [sidebarCollapsed, setSidebarCollapsed] = useState(false),
    [search, setSearch] = useState(""),
    [refresh, setRefresh] = useState(0);
  const [setupDestination, setSetupDestination] =
    useState<SetupDestination | null>(null);
  const [journeySelection, setJourneySelection] =
    useState<JourneySelection | null>(null);
  const [queueSelection, setQueueSelection] = useState<QueueSelection | null>(
    null,
  );
  const [schoolTheme, setSchoolTheme] = useState<{
    schoolId: string;
    record: AppearanceRecord;
  } | null>(null);
  const [preview, setPreview] = useState<{
    schoolId: string;
    theme: Theme;
  } | null>(null);
  const activeSchool = choice?.schoolId ?? session?.tenant?.id;
  const onThemeSaved = useCallback(
    (record: AppearanceRecord) => {
      if (choice) setSchoolTheme({ schoolId: choice.schoolId, record });
    },
    [choice?.schoolId],
  );
  const onThemePreview = useCallback(
    (theme: Theme | null) =>
      setPreview(theme && choice ? { schoolId: choice.schoolId, theme } : null),
    [choice?.schoolId],
  );
  const currentTheme =
    preview && preview.schoolId === activeSchool
      ? preview.theme
      : schoolTheme && schoolTheme.schoolId === activeSchool
        ? schoolTheme.record.theme
        : session?.tenant && session.tenant.id === activeSchool
          ? (session.tenant.appearance?.theme ?? DEFAULT_THEME)
          : DEFAULT_THEME;
  useLayoutEffect(() => applyTheme(currentTheme), [currentTheme]);
  const requestId = useRef(0);
  const [teachingSelection, setTeachingSelection] =
    useState<TeachingSelection | null>(null);
  const [teachingDestination, setTeachingDestination] = useState<{
    id: string;
    day: string;
  } | null>(null);
  const authChannel = useRef<BroadcastChannel | null>(null);
  async function loadSession() {
    const result = await request<Session>("/web/session");
    setSession(result);
    if (result.authenticated) {
      const hash = decodeURIComponent(location.hash.slice(1));
      setChoice(
        result.choices?.find((c) => choiceKey(c) === hash) ??
          (result.choices?.length === 1 ? result.choices[0] : null),
      );
    } else {
      setChoice(null);
    }
  }
  useEffect(() => {
    void loadSession()
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setBooting(false));
  }, []);
  useEffect(() => {
    const channel = new BroadcastChannel("scholar-auth");
    authChannel.current = channel;
    channel.onmessage = () => {
      ++requestId.current;
      setData(null);
      setChoice(null);
      setSession(null);
      setBooting(true);
      void loadSession()
        .catch((e) => setError(errorMessage(e)))
        .finally(() => setBooting(false));
    };
    return () => {
      channel.close();
      authChannel.current = null;
    };
  }, []);
  useEffect(() => {
    if (!choice || !session?.authenticated) return;
    const controller = new AbortController(),
      id = ++requestId.current;
    setData(null);
    setError("");
    setLoading(true);
    const timeout = setTimeout(() => controller.abort(), 15000);
    void request<Workspace>(
      `/web/workspace?schoolId=${encodeURIComponent(choice.schoolId)}&workspace=${choice.workspace}&legacy=${choice.legacy}`,
      { signal: controller.signal },
    )
      .then((value) => {
        if (id === requestId.current) {
          setData(value);
          setSchoolTheme({
            schoolId: choice.schoolId,
            record: value.appearance,
          });
        }
      })
      .catch((e) => {
        if (id !== requestId.current) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && e.status === 401) {
          setSession({ authenticated: false });
          setChoice(null);
          history.replaceState(null, "", location.pathname);
        }
      })
      .finally(() => {
        clearTimeout(timeout);
        if (id === requestId.current) setLoading(false);
      });
    return () => {
      ++requestId.current;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [choice, session?.authenticated, refresh]);
  useEffect(() => {
    const clear = () => {
      setData(null);
      setLoading(false);
      ++requestId.current;
      setError(
        "Connection lost. Reconnect and refresh to view current records.",
      );
    };
    const restored = () => {
      if (choice) setRefresh((x) => x + 1);
    };
    window.addEventListener("offline", clear);
    window.addEventListener("online", restored);
    return () => {
      window.removeEventListener("offline", clear);
      window.removeEventListener("online", restored);
    };
  }, [choice]);
  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget,
      fields = new FormData(form);
    try {
      await request("/web/auth/login", {
        method: "POST",
        body: { email: fields.get("email"), password: fields.get("password") },
      });
      form.reset();
      await loadSession();
      authChannel.current?.postMessage("changed");
    } catch (e) {
      setError(errorMessage(e));
      (form.elements.namedItem("password") as HTMLInputElement).value = "";
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    setBusy(true);
    setError("");
    ++requestId.current;
    setData(null);
    try {
      await request("/web/auth/logout", {
        method: "POST",
        csrf: session?.csrfToken,
      });
      setSession({ authenticated: false });
      setChoice(null);
      authChannel.current?.postMessage("changed");
      history.replaceState(null, "", location.pathname);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function select(c: Choice) {
    setSetupDestination(null);
    setJourneySelection(null);
    setQueueSelection(null);
    setTeachingSelection(null);
    setTeachingDestination(null);
    setChoice(c);
    setData(null);
    setPage("Dashboard");
    setSearch("");
    setMenu(false);
    history.replaceState(null, "", `${location.pathname}#${choiceKey(c)}`);
  }
  const alert = error ? (
    <div className="alert" role="alert">
      {error}
    </div>
  ) : null;
  if (booting)
    return (
      <div className="loading-screen">
        <Brand />
        <span className="spinner" />
        <p>Connecting to Scholar…</p>
      </div>
    );
  if (!session?.authenticated)
    return (
      <div className="entry">
        <section className="entry-story">
          <Brand light />
          <div className="story-main">
            <span className="eyebrow">YOUR CAMPUS. CONNECTED.</span>
            <h1>
              More time for
              <br />
              what matters.
            </h1>
            <p>
              One place for the people, learning and everyday work that move
              your institution forward.
            </p>
            <div className="story-illustration" aria-hidden="true">
              <div className="orbit orbit-one" />
              <div className="orbit orbit-two" />
              <div className="illustration-book">
                <img src="/scholar-icon.png" alt="" width={128} height={128} />
              </div>
              <span className="illustration-tag tag-one">
                <Icon name="users" /> People
              </span>
              <span className="illustration-tag tag-two">
                <Icon name="check" /> Learning
              </span>
            </div>
          </div>
          <p className="story-foot">Built around your institution.</p>
        </section>
        <main className="entry-form">
          <div className="mobile-brand">
            <Brand />
          </div>
          <div className="signin-box">
            <span className="entry-badge">
              <Icon name="shield" size={17} /> YOUR SCHOLAR WORKSPACE
            </span>
            <h2>{session?.tenant ? session.tenant.name : "Welcome back."}</h2>
            <p className="muted">
              Sign in with your institution account to continue.
            </p>
            {alert}
            <form onSubmit={signIn} aria-label="Sign in">
              <label htmlFor="email">Email address</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="you@institution.ac.ke"
                required
                disabled={busy}
              />
              <label htmlFor="password">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                disabled={busy}
              />
              <button className="primary signin-button" disabled={busy}>
                {busy ? "Signing in…" : "Sign in"}
                <Icon name="arrow" />
              </button>
            </form>
            <EntryAccess />
            <p className="help-text">
              Need an account or help signing in?
              <br />
              Contact your institution administrator.
            </p>
          </div>
          <p className="entry-footer">
            Scholar · A connected institution starts here.
          </p>
        </main>
      </div>
    );
  if (!choice)
    return (
      <main className="choice-page">
        <Brand />
        <div className="choice-heading">
          <span className="eyebrow">
            WELCOME, {session.user?.name.split(" ")[0].toUpperCase()}
          </span>
          <h1>Where would you like to work?</h1>
          <p className="muted">Choose an authorized workspace to continue.</p>
        </div>
        {alert}

        <div className="choice-grid">
          {session.choices?.map((c) => (
            <button
              className="choice-card"
              key={choiceKey(c)}
              onClick={() => select(c)}
            >
              <span className="choice-icon">
                <Icon
                  name={
                    c.workspace === "admin"
                      ? "grid"
                      : c.workspace === "tutor"
                        ? "book"
                        : "users"
                  }
                  size={26}
                />
              </span>
              <strong>{pretty(c.workspace)} workspace</strong>
              <span>{c.institution}</span>
              <small>
                {pretty(c.role === "owner" ? "super_admin" : c.role)}
              </small>
              <Icon name="arrow" />
            </button>
          ))}
        </div>
        {!session.choices?.length && (
          <p>No workspace has been assigned yet. Contact your administrator.</p>
        )}
        <button className="text-button" onClick={signOut} disabled={busy}>
          Sign out
        </button>
      </main>
    );
  const student = choice.workspace === "student",
    tutor = choice.workspace === "tutor",
    directoryTitle = student ? "My profile" : tutor ? "My roster" : "Students",
    classTitle = student ? "My classes" : tutor ? "My classes" : "Classes";
  const pages: [string, [string, string][]][] = [
    ["OVERVIEW", [["Dashboard", "grid"]]],
    [
      "RECORDS",
      [
        [directoryTitle, "users"],
        [classTitle, "book"],
      ],
    ],
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin", "registrar", "accountant"].includes(
      data?.context.role ?? choice.role,
    )
      ? ([
          [
            "STUDENT ONBOARDING",
            [
              ["Work queues", "grid"],
              ["Student journey", "users"],
            ],
          ],
        ] as [string, [string, string][]][])
      : []),
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin"].includes(data?.context.role ?? choice.role)
      ? ([
          ["INSTITUTION SETUP", [["Institution setup", "shield"]]],
          ["PEOPLE & ACCESS", [["Employees", "users"]]],
        ] as [string, [string, string][]][])
      : []),
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin", "registrar"].includes(
      data?.context.role ?? choice.role,
    )
      ? ([
          [
            "ACADEMIC OPERATIONS",
            [
              ...(["owner", "super_admin"].includes(
                data?.context.role ?? choice.role,
              )
                ? [["Academic configuration", "book"]]
                : []),
              ["Admissions", "users"],
              ["Student registration", "book"],
            ],
          ],
        ] as [string, [string, string][]][])
      : []),
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin", "accountant", "auditor"].includes(
      data?.context.role ?? choice.role,
    )
      ? ([["FINANCE", [["Finance", "book"]]]] as [string, [string, string][]][])
      : []),
    ...((choice.workspace === "admin" &&
      ["owner", "super_admin", "academic_admin"].includes(
        data?.context.role ?? choice.role,
      )) ||
    ["tutor", "student"].includes(choice.workspace)
      ? ([
          [
            "TEACHING & LEARNING",
            [
              ...(student
                ? ([["My studies & fees", "book"]] as [string, string][])
                : []),
              ...(!student
                ? ([["Teaching operations", "grid"]] as [string, string][])
                : []),
              [
                choice.workspace === "student" ? "My learning" : "Teaching",
                "book",
              ],
            ],
          ],
        ] as [string, [string, string][]][])
      : []),
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin", "auditor"].includes(
      data?.context.role ?? choice.role,
    )
      ? ([["INSTITUTION OVERSIGHT", [["Reports & audit", "shield"]]]] as [
          string,
          [string, string][],
        ][])
      : []),
    ...(choice.workspace === "admin" &&
    [
      "owner",
      "super_admin",
      "registrar",
      "academic_admin",
      "accountant",
      "auditor",
    ].includes(data?.context.role ?? choice.role)
      ? ([["REPORTING", [["Reports & reconciliation", "grid"]]]] as [
          string,
          [string, string][],
        ][])
      : []),
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin", "registrar", "academic_admin", "auditor"].includes(
      data?.context.role ?? choice.role,
    )
      ? ([
          [
            "ACADEMIC REVIEW",
            [
              ["Semester progression", "book"],
              ["Academic records", "book"],
              ["Grading policies", "book"],
              ["Completion review", "book"],
            ],
          ],
        ] as [string, [string, string][]][])
      : []),
    ...(student
      ? ([["ACADEMIC RECORD", [["My academic record", "book"]]]] as [
          string,
          [string, string][],
        ][])
      : []),
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin"].includes(data?.context.role ?? choice.role)
      ? [["SYSTEM", [["Appearance", "grid"]]] as [string, [string, string][]]]
      : []),
    ["ACCOUNT", [["Account & access", "shield"]]],
  ];
  const names =
    data?.students.filter((s) =>
      `${s.firstName} ${s.lastName} ${s.admissionNumber}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    ) ?? [];
  return (
    <div
      className={`app-shell${sidebarCollapsed ? " is-sidebar-collapsed" : ""}${menu ? " is-sidebar-open" : ""}`}
    >
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside
        id="institution-sidebar"
        className={menu ? "sidebar open" : "sidebar"}
      >
        <Brand light />
        <nav aria-label="Main navigation">
          {pages.map(([group, items]) => (
            <section key={group as string}>
              <p className="nav-group">{group as string}</p>
              <div className="sidebar-nav-links">
                {(items as string[][]).map(([name, icon]) => (
                  <button
                    key={name}
                    className={page === name ? "nav-item selected" : "nav-item"}
                    aria-current={page === name ? "page" : undefined}
                    aria-label={name}
                    title={name}
                    onClick={() => {
                      setSetupDestination(null);
                      setTeachingDestination(null);
                      setPage(name);
                      setMenu(false);
                      setSearch("");
                      setRefresh((x) => x + 1);
                    }}
                  >
                    <Icon name={icon} size={18} />
                    <span className="nav-label">{name}</span>
                    {page === name && <span className="nav-dot" />}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="avatar">{session.user?.name[0]}</div>
          <div>
            <strong>{session.user?.name}</strong>
            <small>
              {pretty(choice.role === "owner" ? "super_admin" : choice.role)}
            </small>
          </div>
          <button
            aria-label="Sign out"
            title="Sign out"
            onClick={signOut}
            disabled={busy}
          >
            <Icon name="logout" />
          </button>
        </div>
      </aside>
      <div className="sidebar-edge-controls" aria-label="Sidebar controls">
        <button
          type="button"
          className="sidebar-edge-button sidebar-collapse-button"
          aria-label={
            sidebarCollapsed && !window.matchMedia("(max-width: 760px)").matches
              ? "Expand sidebar"
              : "Collapse sidebar"
          }
          title={
            sidebarCollapsed && !window.matchMedia("(max-width: 760px)").matches
              ? "Expand sidebar"
              : "Collapse sidebar"
          }
          aria-controls="institution-sidebar"
          aria-expanded={
            window.matchMedia("(max-width: 760px)").matches
              ? menu
              : !sidebarCollapsed
          }
          onClick={() => {
            if (window.matchMedia("(max-width: 760px)").matches) setMenu(false);
            else setSidebarCollapsed((x) => !x);
          }}
        >
          <Icon name="chevron-left" size={17} />
        </button>
        <button
          type="button"
          className="sidebar-edge-button"
          aria-label="Refresh workspace"
          title="Refresh workspace"
          disabled={loading || busy}
          onClick={() => setRefresh((x) => x + 1)}
        >
          <Icon name="refresh" size={16} />
        </button>
      </div>
      <div className="app-body">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="menu-toggle"
              aria-label="Toggle navigation"
              aria-expanded={menu}
              aria-controls="institution-sidebar"
              onClick={() => setMenu(!menu)}
            >
              <Icon name="menu" />
            </button>
            <span>Workspace</span>
            <span>/</span>
            <strong>{page}</strong>
          </div>
          <div className="topbar-actions">
            <span className="online-indicator">
              <span />
              {loading
                ? "Connecting?"
                : data
                  ? "Connected"
                  : "Connection required"}
            </span>
            <button
              className="switch-button"
              onClick={() => {
                ++requestId.current;
                setChoice(null);
                setData(null);
                history.replaceState(null, "", location.pathname);
              }}
            >
              Switch workspace
            </button>
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          {page !== "Dashboard" && (
            <div className="page-heading">
              <div>
                <span className="eyebrow">
                  {pretty(choice.workspace).toUpperCase()} WORKSPACE
                </span>
                <h1>{page}</h1>
                <p className="muted">
                  {page === "Appearance"
                    ? "Configure your school's colors and fonts."
                    : page === "Overview"
                      ? "Here’s your institution at a glance."
                      : page === directoryTitle
                        ? "Current records from your authorized workspace."
                        : page === classTitle
                          ? "Your current academic class records."
                          : ["Academic records", "My academic record"].includes(
                                page,
                              )
                            ? "Published study history and institution-issued transcripts."
                            : page === "Completion review"
                              ? "Review curriculum policy assignments and Registrar completion decisions."
                              : page === "Grading policies"
                                ? "Configure institution grading scales and completion requirements."
                                : page === "Semester progression"
                                  ? "Review published semester results and record Registrar progression decisions."
                                  : page === "Reports & reconciliation"
                                    ? "Review enrollment, unpaid fees, unallocated receipts and finance exceptions."
                                    : page === "My studies & fees"
                                      ? "Your personal learning and read-only fee account."
                                      : page === "Teaching operations"
                                        ? "Plan your teaching day, attendance and assessment follow-up."
                                        : page === "Work queues"
                                          ? "Review admissions, registrations and finance tasks for your role."
                                          : page === "Student journey"
                                            ? "Follow admission, registration and the initial student bill."
                                            : page === "Institution setup"
                                              ? "Prepare academic records, staff access and your first intake."
                                              : page ===
                                                  "Academic configuration"
                                                ? "Configure programs, curricula, semesters and delivery."
                                                : page === "Admissions"
                                                  ? "Review applications and confirm admission to your institution."
                                                  : page ===
                                                      "Student registration"
                                                    ? "Manage student profiles, program history and course enrollment."
                                                    : [
                                                          "Teaching",
                                                          "My learning",
                                                        ].includes(page)
                                                      ? "Course offerings, timetables, attendance and published results."
                                                      : page === "Finance"
                                                        ? "Manage charges, recorded payments, allocations and statements."
                                                        : page ===
                                                            "Reports & audit"
                                                          ? "Review institution totals and audited activity."
                                                          : page === "Employees"
                                                            ? "Manage your institution's employees and account access."
                                                            : "Your sign-in and workspace access."}
                </p>
              </div>
              <button
                className="secondary"
                onClick={() => setRefresh((x) => x + 1)}
                disabled={loading || busy}
              >
                <Icon name="refresh" size={17} />
                {loading ? "Refreshing…" : "Refresh"}
              </button>
            </div>
          )}
          {alert}
          {choice.institutionOwner && (page !== "Dashboard" || !data) && (
            <LicenceAccess
              key={choice.schoolId}
              schoolId={choice.schoolId}
              csrf={session.csrfToken!}
              onRedeemed={() => setRefresh((x) => x + 1)}
            />
          )}
          {loading ? (
            <section className="panel loading-panel" role="status">
              <span className="spinner" /> Loading current records…
            </section>
          ) : !data ? (
            <section className="panel empty-state">
              <Icon name="refresh" size={30} />
              <h2>Current data is unavailable</h2>
              <p>
                Scholar needs a connection to its server. Refresh to try again.
              </p>
            </section>
          ) : (
            <>
              {(page === directoryTitle || page === classTitle) && (
                <Records
                  key={choiceKey(choice) + page}
                  choice={choice}
                  type={page === directoryTitle ? "student" : "class"}
                  refresh={refresh}
                />
              )}
              {((page === "Academic records" &&
                choice.workspace === "admin" &&
                [
                  "owner",
                  "super_admin",
                  "registrar",
                  "academic_admin",
                  "auditor",
                ].includes(data?.context.role ?? choice.role)) ||
                (page === "My academic record" && student)) && (
                <AcademicRecords
                  key={choiceKey(choice)}
                  choice={choice}
                  csrf={session.csrfToken!}
                  onAccessDenied={() => setRefresh((x) => x + 1)}
                />
              )}
              {page === "Appearance" &&
                choice.workspace === "admin" &&
                ["owner", "super_admin"].includes(
                  data?.context.role ?? choice.role,
                ) && (
                  <Appearance
                    key={choiceKey(choice)}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onPreview={onThemePreview}
                    onSaved={onThemeSaved}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Completion review" &&
                choice.workspace === "admin" &&
                [
                  "owner",
                  "super_admin",
                  "registrar",
                  "academic_admin",
                  "auditor",
                ].includes(data?.context.role ?? choice.role) && (
                  <CompletionReview
                    key={choiceKey(choice)}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Grading policies" &&
                choice.workspace === "admin" &&
                [
                  "owner",
                  "super_admin",
                  "registrar",
                  "academic_admin",
                  "auditor",
                ].includes(data?.context.role ?? choice.role) && (
                  <GradingPolicies
                    key={choiceKey(choice)}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Semester progression" &&
                choice.workspace === "admin" &&
                [
                  "owner",
                  "super_admin",
                  "registrar",
                  "academic_admin",
                  "auditor",
                ].includes(data?.context.role ?? choice.role) && (
                  <Progression
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Reports & reconciliation" &&
                choice.workspace === "admin" &&
                [
                  "owner",
                  "super_admin",
                  "registrar",
                  "academic_admin",
                  "accountant",
                  "auditor",
                ].includes(data?.context.role ?? choice.role) && (
                  <InstitutionReports
                    choice={choice}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "My studies & fees" && student && (
                <StudentPortal
                  choice={choice}
                  onLearning={() => setPage("My learning")}
                  onAccessDenied={() => setRefresh((x) => x + 1)}
                />
              )}
              {page === "Teaching operations" &&
                (choice.workspace === "tutor" ||
                  (choice.workspace === "admin" &&
                    ["owner", "super_admin", "academic_admin"].includes(
                      data.context.role,
                    ))) && (
                  <TeachingOperations
                    key={choiceKey(choice)}
                    choice={choice}
                    initial={teachingSelection}
                    onSelect={setTeachingSelection}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                    onOpen={(id, day) => {
                      setTeachingDestination({ id, day });
                      setPage("Teaching");
                      setMenu(false);
                      setSearch("");
                    }}
                  />
                )}
              {page === "Teaching operations" &&
                !(
                  choice.workspace === "tutor" ||
                  (choice.workspace === "admin" &&
                    ["owner", "super_admin", "academic_admin"].includes(
                      data.context.role,
                    ))
                ) && (
                  <section className="panel">
                    <h2>Access unavailable</h2>
                    <p>
                      Your current workspace does not permit teaching
                      operations.
                    </p>
                  </section>
                )}
              {page === "Work queues" &&
                choice.workspace === "admin" &&
                ["owner", "super_admin", "registrar", "accountant"].includes(
                  data.context.role,
                ) && (
                  <WorkQueues
                    key={choiceKey(choice)}
                    choice={{ ...choice, role: data.context.role }}
                    initial={queueSelection}
                    onSelect={setQueueSelection}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                    onJourney={(selection) => {
                      setJourneySelection(selection);
                      setSetupDestination(null);
                      setPage("Student journey");
                      setMenu(false);
                      setSearch("");
                    }}
                    onOpen={(destination) => {
                      setSetupDestination(destination);
                      setPage(destination.page);
                      setMenu(false);
                      setSearch("");
                    }}
                  />
                )}
              {page === "Student journey" &&
                choice.workspace === "admin" &&
                ["owner", "super_admin", "registrar", "accountant"].includes(
                  data.context.role,
                ) && (
                  <StudentJourney
                    key={choiceKey(choice)}
                    choice={{ ...choice, role: data.context.role }}
                    initial={journeySelection}
                    onSelect={setJourneySelection}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                    onOpen={(destination) => {
                      setSetupDestination(destination);
                      setPage(destination.page);
                      setMenu(false);
                      setSearch("");
                    }}
                  />
                )}
              {page === "Institution setup" &&
                data.context.actions.includes("academics.update") && (
                  <InstitutionSetup
                    key={choiceKey(choice)}
                    choice={choice}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                    onOpen={(destination) => {
                      setSetupDestination(destination);
                      setPage(destination.page);
                      setMenu(false);
                      setSearch("");
                    }}
                  />
                )}
              {page === "Institution setup" &&
                !data.context.actions.includes("academics.update") && (
                  <section className="panel">
                    <h2>Access unavailable</h2>
                    <p>Institution setup requires a Super Admin workspace.</p>
                  </section>
                )}
              {page === "Academic configuration" &&
                data.context.actions.includes("academics.update") && (
                  <Academics
                    key={
                      choiceKey(choice) +
                      ":" +
                      (setupDestination?.kind ?? "default")
                    }
                    initialKind={setupDestination?.kind}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Admissions" &&
                data.context.actions.includes("admissions.manage") && (
                  <Admissions
                    key={choiceKey(choice)}
                    initialApplicationId={setupDestination?.applicationId}
                    initialPolicyIntake={
                      setupDestination?.policy
                        ? setupDestination.intakeId
                        : undefined
                    }
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Student registration" &&
                data.context.actions.includes("registration.manage") && (
                  <Students
                    key={choiceKey(choice)}
                    initialStudentId={setupDestination?.studentId}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Student registration" &&
                !data.context.actions.includes("registration.manage") && (
                  <section className="panel">
                    <h2>Access unavailable</h2>
                    <p>
                      Your current role does not permit student registration.
                    </p>
                  </section>
                )}
              {page === "Employees" &&
                data.context.actions.includes("access.manage") && (
                  <People
                    key={choiceKey(choice)}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Employees" &&
                !data.context.actions.includes("access.manage") && (
                  <section className="panel">
                    <h2>Access unavailable</h2>
                    <p>
                      Your current role does not permit employee administration.
                    </p>
                  </section>
                )}
              {(((page === "Student journey" || page === "Work queues") &&
                !["owner", "super_admin", "registrar", "accountant"].includes(
                  data.context.role,
                )) ||
                (page === "Academic configuration" &&
                  !data.context.actions.includes("academics.update")) ||
                (page === "Admissions" &&
                  !data.context.actions.includes("admissions.manage"))) && (
                <section className="panel">
                  <h2>Access unavailable</h2>
                  <p>
                    Your current role does not permit this workflow. Choose an
                    available page from the sidebar.
                  </p>
                </section>
              )}
              {page === "Finance" &&
                data.context.actions.includes("finance.read") && (
                  <Finance
                    key={choiceKey(choice)}
                    initialStudentId={setupDestination?.studentId}
                    initialRegistrationId={setupDestination?.registrationId}
                    initialInvoiceId={setupDestination?.invoiceId}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Finance" &&
                !data.context.actions.includes("finance.read") && (
                  <section className="panel">
                    <h2>Access unavailable</h2>
                    <p>Your current role does not permit financial access.</p>
                  </section>
                )}
              {["Teaching", "My learning"].includes(page) &&
                data.context.actions.includes("teaching.read") && (
                  <Teaching
                    key={choiceKey(choice)}
                    initialOfferingId={teachingDestination?.id}
                    initialDay={teachingDestination?.day}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {["Teaching", "My learning"].includes(page) &&
                !data.context.actions.includes("teaching.read") && (
                  <section className="panel">
                    <h2>Access unavailable</h2>
                    <p>Your current role does not permit this workflow.</p>
                  </section>
                )}
              {page === "Reports & audit" &&
                data.context.actions.includes("operations.read") && (
                  <Operations
                    key={choiceKey(choice)}
                    choice={choice}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Reports & audit" &&
                !data.context.actions.includes("operations.read") && (
                  <section className="panel">
                    <h2>Access unavailable</h2>
                    <p>
                      Your current role does not permit reports and audit
                      access.
                    </p>
                  </section>
                )}
              {page === "Account & access" && (
                <section className="panel account-panel">
                  <div className="account-avatar">{session.user?.name[0]}</div>
                  <h2>{session.user?.name}</h2>
                  <p className="muted">{session.user?.email}</p>
                  <dl>
                    <div>
                      <dt>Institution</dt>
                      <dd>{choice.institution}</dd>
                    </div>
                    <div>
                      <dt>Workspace</dt>
                      <dd>{pretty(choice.workspace)}</dd>
                    </div>
                    <div>
                      <dt>Role</dt>
                      <dd>
                        {pretty(
                          choice.role === "owner" ? "super_admin" : choice.role,
                        )}
                      </dd>
                    </div>
                  </dl>
                  <p>
                    Need to change your role or account details? Contact your
                    institution administrator.
                  </p>
                  <button
                    className="secondary"
                    onClick={signOut}
                    disabled={busy}
                  >
                    <Icon name="logout" size={17} /> Sign out
                  </button>
                </section>
              )}
            </>
          )}
          <footer>
            Scholar <span>Built around your institution.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
