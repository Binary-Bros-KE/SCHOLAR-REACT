import { useFeedback } from "./lib/notifications";
import { Appearance } from "./features/Appearance";
import { Courses } from "./features/Courses";
import {
  applyTheme,
  DEFAULT_THEME,
  rememberTheme,
  rememberedTheme,
  rememberSignInPhoto,
  rememberedSignInPhoto,
  rememberBrand,
  rememberedBrand,
  type RememberedBrand,
  type Theme,
  type AppearanceRecord,
} from "./lib/theme";
import { StudentAdmission } from "./features/StudentAdmission";
import { Applications } from "./features/Applications";
import { AdmissionSettings } from "./features/AdmissionSettings";
import { PaymentMethods } from "./features/PaymentMethods";
import { Dashboard } from "./features/Dashboard";
import { StudentsDirectory } from "./features/StudentsDirectory";
import { Employees } from "./features/Employees";
import { Departments } from "./features/Departments";
import { RolesPermissions } from "./features/RolesPermissions";
import { Cohorts } from "./features/Cohorts";
import { TutorDashboard } from "./features/tutor/TutorDashboard";
import { TutorCohorts } from "./features/tutor/TutorCohorts";
import { ClassPlans } from "./features/tutor/ClassPlans";
import { Attendance } from "./features/tutor/Attendance";
import { Quizzes } from "./features/tutor/Quizzes";
import { Grades } from "./features/tutor/Grades";
import { StudentDashboard } from "./features/student/StudentDashboard";
import { StudentClasses } from "./features/student/StudentClasses";
import { StudentQuizzes } from "./features/student/StudentQuizzes";
import { StudentResults } from "./features/student/StudentResults";
import { Settings } from "./features/Settings";
import { ALWAYS_VISIBLE, savedTabs } from "./lib/tabs";
import { Institution } from "./features/Institution";
import { Finance } from "./features/Finance";
import { Transactions } from "./features/Transactions";
import { Fees } from "./features/Fees";
import { Graduation } from "./features/Graduation";
import { Alumni } from "./features/Alumni";
import { Communications } from "./features/Communications";
import { Reports } from "./features/Reports";
import { NotificationBell } from "./components/NotificationBell";
import { ProfileAvatar } from "./components/ProfileAvatar";
import { StudentFees } from "./features/student/StudentFees";
import { StudentMessages } from "./features/student/StudentMessages";
import { applyInstallBrand } from "./lib/install-brand";
import { Operations } from "./features/Operations";
import { Records } from "./features/Records";
import { EntryAccess } from "./features/EntryAccess";
// Opens Finance or Student registration at a particular record.
type SetupDestination = {
  page: string;
  studentId?: string;
  registrationId?: string;
  invoiceId?: string;
  kind?: string;
};
import React, {
  useEffect,
  useRef,
  useState,
  useLayoutEffect,
  useCallback,
  useMemo,
} from "react";
import {
  ApiError,
  request,
  errorMessage,
  type Choice,
  type Session,
  type Workspace,
  brandImageUrl,
} from "./lib/api";
import { Icon } from "./components/Icon";
import { clearNotifications } from "./lib/notifications";
import { Brand, BrandMark, setSchoolBrand } from "./components/Brand";
import { disablePush } from "./lib/push";
import { SignInStory } from "./components/SignInStory";
const pretty = (s: string) =>
  s.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
// Sidebar names that differ from the page they open.
const navLabels: Record<string, string> = { Students: "Student List" };
function choiceKey(c: Choice) {
  return `${c.schoolId}/${c.workspace}/${c.legacy ? "legacy" : "scoped"}`;
}
function rememberedTab(key: string | null) {
  try {
    return key ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}
export default function App() {
  const [session, setSession] = useState<Session | null>(null),
    [booting, setBooting] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [choice, setChoice] = useState<Choice | null>(null),
    [data, setData] = useState<Workspace | null>(null),
    [loading, setLoading] = useState(false),
    [navigation, setNavigation] = useState<{
      key: string | null;
      page: string;
    }>({ key: null, page: "Dashboard" }),
    [menu, setMenu] = useState(false),
    [sidebarCollapsed, setSidebarCollapsed] = useState(false),
    [search, setSearch] = useState(""),
    [refresh, setRefresh] = useState(0);
  useFeedback(error);
  const tabStorageKey =
    session?.user && choice
      ? `scholar:last-tab:${session.user.id}:${choiceKey(choice)}`
      : null;
  useLayoutEffect(
    () => clearNotifications(),
    [session?.user?.id, choice?.schoolId, choice?.workspace, choice?.legacy],
  );
  function setPage(nextPage: string) {
    setNavigation({ key: tabStorageKey, page: nextPage });
    try {
      if (tabStorageKey) localStorage.setItem(tabStorageKey, nextPage);
    } catch {
      /* Browser privacy settings may disable preference storage. */
    }
  }
  // A tapped push notification opens its page: ?open= when the app was closed, a message when open.
  const [pushPage, setPushPage] = useState(() => new URLSearchParams(location.search).get("open"));
  useEffect(() => {
    const opened = (e: MessageEvent) => e.data?.type === "open" && setPushPage(String(e.data.page));
    navigator.serviceWorker?.addEventListener("message", opened);
    return () => navigator.serviceWorker?.removeEventListener("message", opened);
  }, []);
  useEffect(() => {
    if (!pushPage || !tabStorageKey) return;
    setPage(pushPage);
    setPushPage(null);
    if (location.search) history.replaceState(null, "", location.pathname + location.hash);
  }, [pushPage, tabStorageKey]);
  const [setupDestination, setSetupDestination] =
    useState<SetupDestination | null>(null);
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
      // Theme saves return only the theme; keep the photo version already known.
      if (choice)
        setSchoolTheme((prev) => ({
          schoolId: choice.schoolId,
          record: { ...(prev?.schoolId === choice.schoolId ? prev.record : {}), ...record },
        }));
    },
    [choice?.schoolId],
  );
  const onThemePreview = useCallback(
    (theme: Theme | null) =>
      setPreview(theme && choice ? { schoolId: choice.schoolId, theme } : null),
    [choice?.schoolId],
  );
  // Before sign-in the school is unknown, so reuse this device's last school theme (and photo).
  // Re-read whenever the sign-in state changes: signing out lands here after they were saved.
  const signedIn = !!session?.authenticated;
  const lastTheme = useMemo(rememberedTheme, [signedIn, activeSchool]);
  const lastPhoto = useMemo(rememberedSignInPhoto, [signedIn, activeSchool]);
  const savedTheme =
    schoolTheme && schoolTheme.schoolId === activeSchool
      ? schoolTheme.record.theme
      : session?.tenant && session.tenant.id === activeSchool
        ? (session.tenant.appearance?.theme ?? DEFAULT_THEME)
        : null;
  const currentTheme =
    preview && preview.schoolId === activeSchool
      ? preview.theme
      : (savedTheme ?? lastTheme); // until the school's own theme loads, keep this device's last one (no flash)
  useLayoutEffect(() => applyTheme(currentTheme), [currentTheme]);
  useEffect(() => {
    if (savedTheme) rememberTheme(savedTheme);
  }, [savedTheme]);
  // Same for the sign-in photo: the school's own one when known, else this device's last one.
  const knownPhoto =
    schoolTheme && schoolTheme.schoolId === activeSchool && schoolTheme.record.signInImage !== undefined
      ? schoolTheme.record.signInImage
      : session?.tenant && session.tenant.id === activeSchool
        ? (session.tenant.appearance?.signInImage ?? null)
        : undefined;
  const signInPhoto =
    knownPhoto !== undefined && activeSchool
      ? knownPhoto === null
        ? null
        : { school: activeSchool, version: knownPhoto }
      : lastPhoto;
  useEffect(() => {
    if (knownPhoto !== undefined && activeSchool)
      rememberSignInPhoto(knownPhoto === null ? null : { school: activeSchool, version: knownPhoto });
  }, [knownPhoto, activeSchool]);
  // And the school's brand (name, short name, logo, favicon from System > Institution).
  const lastBrand = useMemo(rememberedBrand, [signedIn, activeSchool]);
  const knownBrand =
    schoolTheme && schoolTheme.schoolId === activeSchool && schoolTheme.record.brand !== undefined
      ? schoolTheme.record.brand
      : session?.tenant && session.tenant.id === activeSchool
        ? (session.tenant.appearance?.brand ?? null)
        : undefined;
  const schoolBrand: RememberedBrand =
    knownBrand !== undefined && activeSchool
      ? knownBrand
        ? { school: activeSchool, brand: knownBrand }
        : null
      : lastBrand;
  useLayoutEffect(() => setSchoolBrand(schoolBrand), [schoolBrand]);
  useEffect(() => {
    if (knownBrand !== undefined && activeSchool)
      rememberBrand(knownBrand ? { school: activeSchool, brand: knownBrand } : null);
  }, [knownBrand, activeSchool]);
  // The school's favicon replaces School Desk's in the browser tab.
  const favicon = schoolBrand?.brand.favicon
    ? brandImageUrl(schoolBrand.school, "favicon", schoolBrand.brand.version)
    : null;
  useEffect(() => {
    document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach((link) => {
      link.dataset.default ??= link.getAttribute("href") ?? "";
      link.href = favicon ?? link.dataset.default;
    });
  }, [favicon]);
  // Installing the app gives it the school's short name and icon.
  useEffect(() => {
    applyInstallBrand(schoolBrand, session?.tenant?.id ?? null);
  }, [schoolBrand?.school, schoolBrand?.brand.version, schoolBrand?.brand.shortName, schoolBrand?.brand.name, session?.tenant?.id]);
  const schoolName = schoolBrand?.brand.name || session?.tenant?.name || "";
  const requestId = useRef(0);
  useEffect(() => {
    if (!choice || !session?.authenticated) return;
    const controller = new AbortController();
    let checking = false,
      denied = false;
    const check = async () => {
      if (checking || controller.signal.aborted) return;
      checking = true;
      try {
        await request(
          "/web/access?" +
            new URLSearchParams({
              schoolId: choice.schoolId,
              workspace: choice.workspace,
              legacy: String(choice.legacy),
            }),
          {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(15000),
            ]),
          },
        );
        if (denied) {
          denied = false;
          setRefresh((x) => x + 1);
        }
      } catch (e) {
        if (controller.signal.aborted) return;
        denied = true;
        ++requestId.current;
        setData(null);
        setLoading(false);
        setError(errorMessage(e));
        if (e instanceof ApiError && e.status === 401) {
          setSession({ authenticated: false });
          setChoice(null);
          history.replaceState(null, "", location.pathname);
        }
      } finally {
        checking = false;
      }
    };
    const interval = window.setInterval(() => void check(), 30000);
    const focus = () => {
      if (document.visibilityState === "visible") void check();
    };
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    return () => {
      controller.abort();
      clearInterval(interval);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [choice, session?.authenticated]);
  const authChannel = useRef<BroadcastChannel | null>(null);
  async function loadSession() {
    const result = await request<Session>("/web/session");
    setSession(result);
    if (result.authenticated) {
      const hash = decodeURIComponent(location.hash.slice(1));
      setChoice(
        // Each person has a single dashboard, so it opens straight away.
        result.choices?.find((c) => choiceKey(c) === hash) ??
          result.choices?.[0] ??
          null,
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
      // This device stops getting the person's notifications (e.g. a shared office computer).
      if (choice && session?.csrfToken) await disablePush(choice, session.csrfToken).catch(() => {});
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
    setChoice(c);
    setData(null);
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
        <p>Connecting to School Desk…</p>
      </div>
    );
  if (!session?.authenticated)
    return (
      <div className="entry">
        <SignInStory photo={signInPhoto} />
        <main className="entry-form">
          <div className="signin-box">
            <BrandMark className="signin-mark" />
            {schoolName ? (
              <h2 className={schoolName.length > 22 ? "is-long" : ""}>
                <span className="signin-to">Login to</span> {schoolName}
              </h2>
            ) : (
              <h2>Welcome back.</h2>
            )}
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
          </div>
          <p className="entry-foot">School Desk · School Management by TANZ</p>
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
          <h1>No access yet</h1>
          <p className="muted">
            Your account is not set up for this institution yet. Contact your
            administrator.
          </p>
        </div>
        {alert}
        <button className="text-button" onClick={signOut} disabled={busy}>
          Sign out
        </button>
      </main>
    );
  const student = choice.workspace === "student",
    tutor = choice.workspace === "tutor",
    directoryTitle = "Students",
    courseReader =
      choice.workspace === "admin" &&
      [
        "owner",
        "super_admin",
        "registrar",
        "academic_admin",
        "accountant",
        "auditor",
      ].includes(data?.context.role ?? choice.role);
  // Tutors and students each have their own dashboard and sidebar.
  const tutorPages: [string, [string, string][]][] = [
    ["OVERVIEW", [["Dashboard", "dashboard"]]],
    ["CLASSES", [["My cohorts", "users"], ["Class plans", "calendar"], ["Attendance", "clipboard"]]],
    ["ASSESSMENT", [["Quizzes", "quiz"], ["Grades", "pencil"]]],
    ["ACCOUNT", [["Settings", "settings"]]],
  ];
  const studentPages: [string, [string, string][]][] = [
    ["OVERVIEW", [["Dashboard", "dashboard"], ["Messages", "mail"]]],
    ["LEARNING", [["My classes", "book"], ["Quizzes", "quiz"], ["Results", "award"]]],
    ["FINANCE", [["Fees", "wallet"]]],
    ["ACCOUNT", [["Settings", "settings"]]],
  ];
  const adminPages: [string, [string, string][]][] = [
    [
      "OVERVIEW",
      [
        ["Dashboard", "dashboard"],
        ...(courseReader ? ([["Courses", "book"]] as [string, string][]) : []),
      ],
    ],
    [
      "STUDENTS",
      [
        [directoryTitle, "list"],
        ...(choice.workspace === "admin" &&
        ["owner", "super_admin", "registrar"].includes(
          data?.context.role ?? choice.role,
        )
          ? ([
              ["Applications", "inbox"],
              ["Admissions", "user-plus"],
            ] as [string, string][])
          : []),
        ...(choice.workspace === "admin" &&
        ["owner", "super_admin", "registrar", "academic_admin", "auditor"].includes(data?.context.role ?? choice.role)
          ? ([["Alumni", "cap"]] as [string, string][])
          : []),
      ],
    ],
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin", "registrar", "academic_admin"].includes(
      data?.context.role ?? choice.role,
    )
      ? ([["CLASSES", [["Cohorts", "users"], ["Graduation", "award"]]]] as [string, [string, string][]][])
      : []),
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin"].includes(data?.context.role ?? choice.role)
      ? ([
          ["EMPLOYEE & STAFF", [["Employees", "briefcase"], ["Departments", "building"], ["Roles & permissions", "key"]]],
        ] as [string, [string, string][]][])
      : []),
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin", "accountant", "auditor"].includes(
      data?.context.role ?? choice.role,
    )
      ? ([["FINANCE", [["Fees", "wallet"], ["Transactions", "swap"], ["Finance", "coins"]]]] as [string, [string, string][]][])
      : []),
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin", "auditor"].includes(
      data?.context.role ?? choice.role,
    )
      ? ([["INSTITUTION OVERSIGHT", [["Reports", "chart"], ["Audit trail", "history"]]]] as [
          string,
          [string, string][],
        ][])
      : []),
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin", "registrar", "accountant", "academic_admin"].includes(data?.context.role ?? choice.role)
      ? ([["COMMUNICATION", [["Communications", "megaphone"]]]] as [string, [string, string][]][])
      : []),
    ...(choice.workspace === "admin" &&
    ["owner", "super_admin"].includes(data?.context.role ?? choice.role)
      ? [
          [
            "SYSTEM",
            [
              ["Institution", "landmark"],
              ["Admissions & email", "mail"],
              ["Payment methods", "card"],
              ["Appearance", "palette"],
            ],
          ] as [string, [string, string][]],
        ]
      : []),
    ["ACCOUNT", [["Settings", "settings"]]],
  ];
  const allPages = tutor ? tutorPages : student ? studentPages : adminPages;
  // The person's role decides which tabs show. Tabs only hide pages; the server still decides access.
  const allowedTabs = data?.context.tabs ? savedTabs(data.context.tabs) : null;
  const pages = allPages
    .map(
      ([group, links]) =>
        [
          group,
          links.filter(
            ([name]) =>
              !allowedTabs ||
              ALWAYS_VISIBLE.includes(name) ||
              allowedTabs.includes(name),
          ),
        ] as [string, [string, string][]],
    )
    .filter(([, links]) => links.length);
  const requestedPage =
    navigation.key === tabStorageKey
      ? navigation.page
      : rememberedTab(tabStorageKey);
  // Administrators get the full student directory; scoped roles keep their own records view.
  const directoryAdmin =
    choice.workspace === "admin" &&
    ["owner", "super_admin"].includes(data?.context.role ?? choice.role);
  const page = pages.some(([, links]) =>
    links.some(([name]) => name === requestedPage),
  )
    ? requestedPage!
    : "Dashboard";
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
      {/* On phones the open menu covers the page; tapping beside it closes it. */}
      {menu && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          tabIndex={-1}
          onClick={() => setMenu(false)}
        />
      )}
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
                    aria-label={navLabels[name] ?? name}
                    title={navLabels[name] ?? name}
                    onClick={() => {
                      setSetupDestination(null);
                      setPage(name);
                      setMenu(false);
                      setSearch("");
                      setRefresh((x) => x + 1);
                    }}
                  >
                    <Icon name={icon} size={18} />
                    <span className="nav-label">{navLabels[name] ?? name}</span>
                    {page === name && <span className="nav-dot" />}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {data ? <ProfileAvatar key={choiceKey(choice)} choice={choice} name={session.user?.name ?? "?"} /> : <div className="avatar">{session.user?.name[0]}</div>}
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
          <div className="topbar-context">
            <button
              className="menu-toggle"
              aria-label="Toggle navigation"
              aria-expanded={menu}
              aria-controls="institution-sidebar"
              onClick={() => setMenu(!menu)}
            >
              <Icon name="menu" />
            </button>
            <div className="topbar-title">
              <span className="eyebrow">
                {pretty(choice.workspace).toUpperCase()} WORKSPACE
              </span>
              <h1>{page}</h1>
            </div>
          </div>
          <div className="topbar-actions">
            {data && !choice.legacy && (
              <NotificationBell
                key={choiceKey(choice)}
                choice={choice}
                csrf={session.csrfToken!}
                pages={pages.flatMap(([, links]) => links.map(([name]) => name))}
                onNavigate={(p) => {
                  setPage(p);
                  setMenu(false);
                }}
              />
            )}
            <span className="online-indicator">
              <span />
              {loading
                ? "Connecting?"
                : data
                  ? "Connected"
                  : "Connection required"}
            </span>
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          {alert}
          {loading ? (
            <section className="panel loading-panel" role="status">
              <span className="spinner" /> Loading current records…
            </section>
          ) : !data ? (
            <section className="panel empty-state">
              <Icon name="refresh" size={30} />
              <h2>Current data is unavailable</h2>
              <p>
                School Desk needs a connection to its server. Refresh to try again.
              </p>
            </section>
          ) : (
            <>
              {page === "Dashboard" && !tutor && !student && (
                <Dashboard
                  key={choiceKey(choice) + ":" + refresh}
                  choice={choice}
                  institution={choice.institution}
                  onNavigate={setPage}
                  onAccessDenied={() => setRefresh((x) => x + 1)}
                />
              )}
              {tutor && (
                <TutorPage
                  key={choiceKey(choice) + page + ":" + refresh}
                  page={page}
                  choice={choice}
                  csrf={session.csrfToken!}
                  onNavigate={setPage}
                  onAccessDenied={() => setRefresh((x) => x + 1)}
                />
              )}
              {student && (
                <StudentPage
                  key={choiceKey(choice) + page + ":" + refresh}
                  page={page}
                  choice={choice}
                  csrf={session.csrfToken!}
                  onNavigate={setPage}
                  onAccessDenied={() => setRefresh((x) => x + 1)}
                />
              )}
              {page === "Settings" && (
                <Settings
                  key={choiceKey(choice)}
                  choice={choice}
                  csrf={session.csrfToken!}
                  onSignOut={signOut}
                  onAccessDenied={() => setRefresh((x) => x + 1)}
                />
              )}
              {page === "Students" && directoryAdmin && (
                <StudentsDirectory
                  key={choiceKey(choice) + ":" + refresh}
                  choice={choice}
                  csrf={session.csrfToken!}
                  onAccessDenied={() => setRefresh((x) => x + 1)}
                />
              )}
              {page === directoryTitle && !directoryAdmin && !tutor && !student && (
                <Records
                  key={choiceKey(choice) + page}
                  choice={choice}
                  type="student"
                  refresh={refresh}
                />
              )}
              {page === "Courses" && courseReader && (
                <Courses
                  key={choiceKey(choice)}
                  choice={choice}
                  csrf={session.csrfToken!}
                  onAccessDenied={() => setRefresh((x) => x + 1)}
                />
              )}
              {page === "Institution" &&
                choice.workspace === "admin" &&
                ["owner", "super_admin"].includes(
                  data?.context.role ?? choice.role,
                ) && (
                  <Institution
                    key={choiceKey(choice)}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                    onSaved={({ version, profile }) =>
                      setSchoolTheme((prev) =>
                        prev && prev.schoolId === choice.schoolId
                          ? {
                              ...prev,
                              record: {
                                ...prev.record,
                                brand: {
                                  version,
                                  name: profile.name,
                                  shortName: profile.shortName,
                                  logo: !!profile.logo,
                                  favicon: !!profile.favicon,
                                },
                              },
                            }
                          : prev,
                      )
                    }
                  />
                )}
              {page === "Admissions & email" &&
                choice.workspace === "admin" &&
                ["owner", "super_admin"].includes(
                  data?.context.role ?? choice.role,
                ) && (
                  <AdmissionSettings
                    key={choiceKey(choice)}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Payment methods" &&
                choice.workspace === "admin" &&
                ["owner", "super_admin"].includes(
                  data?.context.role ?? choice.role,
                ) && (
                  <PaymentMethods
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
              {page === "Applications" &&
                data.context.actions.includes("admissions.manage") && (
                  <Applications
                    key={choiceKey(choice) + ":" + refresh}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                    onOpenSettings={
                      choice.workspace === "admin" &&
                      ["owner", "super_admin"].includes(
                        data?.context.role ?? choice.role,
                      )
                        ? () => setPage("Admissions & email")
                        : undefined
                    }
                  />
                )}
              {page === "Admissions" &&
                data.context.actions.includes("admissions.manage") && (
                  <StudentAdmission
                    key={choiceKey(choice)}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                    onOpenCourses={
                      courseReader ? () => setPage("Courses") : undefined
                    }
                    onOpenInstitution={
                      ["owner", "super_admin"].includes(
                        data?.context.role ?? choice.role,
                      )
                        ? () => setPage("Institution")
                        : undefined
                    }
                  />
                )}
              {page === "Employees" &&
                data.context.actions.includes("access.manage") && (
                  <Employees
                    key={choiceKey(choice)}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Departments" &&
                data.context.actions.includes("access.manage") && (
                  <Departments
                    key={choiceKey(choice)}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Cohorts" && choice.workspace === "admin" && (
                <Cohorts
                  key={choiceKey(choice)}
                  choice={choice}
                  csrf={session.csrfToken!}
                  onAccessDenied={() => setRefresh((x) => x + 1)}
                />
              )}
              {page === "Graduation" && choice.workspace === "admin" && (
                <Graduation
                  key={choiceKey(choice)}
                  choice={choice}
                  csrf={session.csrfToken!}
                  onAccessDenied={() => setRefresh((x) => x + 1)}
                  onAlumni={() => setPage("Alumni")}
                />
              )}
              {page === "Alumni" && choice.workspace === "admin" && (
                <Alumni
                  key={choiceKey(choice)}
                  choice={choice}
                  csrf={session.csrfToken!}
                  onAccessDenied={() => setRefresh((x) => x + 1)}
                />
              )}
              {page === "Communications" && choice.workspace === "admin" && (
                <Communications
                  key={choiceKey(choice)}
                  choice={choice}
                  csrf={session.csrfToken!}
                  onAccessDenied={() => setRefresh((x) => x + 1)}
                />
              )}
              {page === "Roles & permissions" &&
                data.context.actions.includes("access.manage") && (
                  <RolesPermissions
                    key={choiceKey(choice)}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {(page === "Employees" || page === "Departments" || page === "Roles & permissions") &&
                !data.context.actions.includes("access.manage") && (
                  <section className="panel">
                    <h2>Access unavailable</h2>
                    <p>
                      Your current role does not permit employee administration.
                    </p>
                  </section>
                )}
              {page === "Admissions" &&
                !data.context.actions.includes("admissions.manage") && (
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
              {page === "Fees" &&
                !student &&
                data.context.actions.includes("finance.read") && (
                  <Fees
                    key={choiceKey(choice)}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Transactions" &&
                data.context.actions.includes("finance.read") && (
                  <Transactions
                    key={choiceKey(choice)}
                    choice={choice}
                    csrf={session.csrfToken!}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {["Fees", "Finance", "Transactions"].includes(page) &&
                !student &&
                !data.context.actions.includes("finance.read") && (
                  <section className="panel">
                    <h2>Access unavailable</h2>
                    <p>Your current role does not permit financial access.</p>
                  </section>
                )}
              {page === "Reports" &&
                data.context.actions.includes("operations.read") && (
                  <Reports
                    key={choiceKey(choice)}
                    choice={choice}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {page === "Audit trail" &&
                data.context.actions.includes("operations.read") && (
                  <Operations
                    key={choiceKey(choice)}
                    choice={choice}
                    onAccessDenied={() => setRefresh((x) => x + 1)}
                  />
                )}
              {["Reports", "Audit trail"].includes(page) &&
                !data.context.actions.includes("operations.read") && (
                  <section className="panel">
                    <h2>Access unavailable</h2>
                    <p>
                      Your current role does not permit reports and audit
                      access.
                    </p>
                  </section>
                )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

type WorkspacePage = {
  page: string;
  choice: Choice;
  csrf: string;
  onNavigate: (page: string) => void;
  onAccessDenied: () => void;
};
// The tutor dashboard's pages, all scoped to the cohorts the tutor teaches.
function TutorPage({ page, choice, csrf, onNavigate, onAccessDenied }: WorkspacePage) {
  const shared = { choice, onAccessDenied };
  if (page === "Dashboard") return <TutorDashboard {...shared} onNavigate={onNavigate} />;
  if (page === "My cohorts") return <TutorCohorts {...shared} onNavigate={onNavigate} />;
  if (page === "Class plans") return <ClassPlans {...shared} csrf={csrf} />;
  if (page === "Attendance") return <Attendance {...shared} csrf={csrf} />;
  if (page === "Quizzes") return <Quizzes {...shared} csrf={csrf} />;
  if (page === "Grades") return <Grades {...shared} csrf={csrf} />;
  return null;
}
// The student dashboard's pages, showing only the student's own records.
function StudentPage({ page, choice, csrf, onNavigate, onAccessDenied }: WorkspacePage) {
  const shared = { choice, onAccessDenied };
  if (page === "Dashboard") return <StudentDashboard {...shared} onNavigate={onNavigate} />;
  if (page === "My classes") return <StudentClasses {...shared} />;
  if (page === "Quizzes") return <StudentQuizzes {...shared} csrf={csrf} />;
  if (page === "Results") return <StudentResults {...shared} />;
  if (page === "Fees") return <StudentFees {...shared} />;
  if (page === "Messages") return <StudentMessages {...shared} csrf={csrf} />;
  return null;
}
