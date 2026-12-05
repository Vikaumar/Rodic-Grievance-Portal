import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  CircleAlert,
  Clock3,
  Eye,
  EyeOff,
  FileText,
  Filter,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Users,
  X
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
const API = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "http://localhost:3000" : "");
const USE_VERCEL_BLOB_UPLOADS = import.meta.env.VITE_USE_VERCEL_BLOB === "true";
const categories = [
  ["payment_delay", "Payment delay"],
  ["rfi_inspection_delay", "RFI / inspection delay"],
  ["drawing_approval_delay", "Drawing approval delay"],
  ["land_site_hindrance", "Land / site hindrance"],
  ["utility_shifting", "Utility shifting"],
  ["extension_of_time", "Extension of time"],
  ["other", "Other"]
];
async function request(path, token, init) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...init?.body instanceof FormData ? {} : { "Content-Type": "application/json" },
      Authorization: `Bearer ${token}`,
      ...init?.headers
    }
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(data.error ?? `Request failed (${response.status})`);
    error.data = data;
    throw error;
  }
  if (response.status === 204) return void 0;
  return response.json();
}
async function uploadAttachmentFiles(token, grievanceId, files, target = "grievance", noteId) {
  const { upload } = await import("@vercel/blob/client");
  for (const file of Array.from(files ?? []).slice(0, 5)) {
    await upload(`attachments/${crypto.randomUUID()}`, file, {
      access: "private",
      handleUploadUrl: `${API}/api/blob-upload`,
      clientPayload: JSON.stringify({
        grievanceId,
        target,
        noteId,
        originalName: file.name,
        mimeType: file.type
      }),
      headers: { Authorization: `Bearer ${token}` },
      contentType: file.type,
      multipart: file.size > 5 * 1024 * 1024
    });
  }
}
function formatDate(value) {
  if (!value) return "\u2014";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata"
  }).format(new Date(value));
}
function formatIstDateTimeInput(value) {
  const parts = new Map(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date(value)).map((part) => [part.type, part.value]));
  return `${parts.get("year")}-${parts.get("month")}-${parts.get("day")}T${parts.get("hour")}:${parts.get("minute")}`;
}
function parseIstDateTimeInput(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new Error("Enter a valid simulated time in IST.");
  }
  const date = /* @__PURE__ */ new Date(`${value}:00+05:30`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid simulated time in IST.");
  return date.toISOString();
}
function istDateHeading() {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata"
  }).format(/* @__PURE__ */ new Date()).toUpperCase();
}
function istGreeting() {
  const hour = Number(new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    hourCycle: "h23",
    timeZone: "Asia/Kolkata"
  }).format(/* @__PURE__ */ new Date()));
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
function titleCase(value) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
function initials(name) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}
function StatusPill({ status }) {
  return <span className={`status-pill status-${status}`}>{titleCase(status)}</span>;
}
function AccountMenu({ user, placement, onLogout }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event) {
      if (!menuRef.current?.contains(event.target)) setOpen(false);
    }
    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);
  return <div className={`account-menu-wrap account-menu-${placement}`} ref={menuRef}>
      <button
    ref={triggerRef}
    className={placement === "sidebar" ? "profile-block" : "top-profile"}
    type="button"
    aria-label={`Account menu for ${user.name}`}
    aria-haspopup="true"
    aria-expanded={open}
    onClick={() => setOpen((value) => !value)}
  >
        <span className="profile-avatar">{initials(user.name)}</span>
        {placement === "sidebar" && <span className="profile-text"><b>{user.name}</b><small>{titleCase(user.role)}</small></span>}
        <ChevronDown size={placement === "sidebar" ? 16 : 14} className={`account-chevron ${open ? "account-chevron-open" : ""}`} />
      </button>
      {open && <div className="account-popover" role="group" aria-label="Account options">
          <div className="account-popover-user">
            <span className="profile-avatar">{initials(user.name)}</span>
            <span><b>{user.name}</b><small>{user.email}</small></span>
          </div>
          <div className="account-role-label">{titleCase(user.role)} account</div>
          <button type="button" className="account-signout" onClick={onLogout}>
            <LogOut size={16} /> Sign out
          </button>
        </div>}
    </div>;
}
function HelpDialog({ user, onClose }) {
  const closeButtonRef = useRef(null);
  useEffect(() => {
    const previousFocus = document.activeElement;
    closeButtonRef.current?.focus();
    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, [onClose]);
  const roleGuidance = user.role === "contractor" ? [
    "Raise a grievance for one of your assigned packages and follow replies in its conversation.",
    "If an officer requests information, reply in the grievance to resume the paused SLA.",
    "After resolution, accept it or dispute it within the 10-working-day window."
  ] : user.role === "admin" ? [
    "Use Team & routing to manage users and assign officers by package and category.",
    "Use Settings to manage holidays and, during a demo, advance the development test clock.",
    "The admin dashboard shows grievances across the project; officer accounts see only their assignments."
  ] : [
    "Your queue contains grievances currently assigned to you. Open a case to review its conversation and audit history.",
    "Level 1 acknowledgement starts the Level 1 resolution window; it does not immediately send the case to Level 2.",
    "Unresolved cases automatically move to the next officer after the current SLA deadline. Escalated Level 2 and Level 3 cases receive five working days."
  ];
  return <div className="modal-backdrop help-backdrop" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}>
      <section className="modal-card help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title">
        <div className="modal-header">
          <div><span className="modal-kicker">HELP CENTER</span><h2 id="help-title">Using the grievance portal</h2><p>Quick guidance for your {titleCase(user.role)} account.</p></div>
          <button ref={closeButtonRef} type="button" className="icon-button" onClick={onClose} aria-label="Close help"><X size={19} /></button>
        </div>
        <div className="help-content">
          <section className="help-section">
            <h3>For your role</h3>
            <ul>{roleGuidance.map((item) => <li key={item}>{item}</li>)}</ul>
          </section>
          <section className="help-section">
            <h3>Deadlines and status</h3>
            <p>All deadlines use Indian Standard Time and working days. Sundays, second and fourth Saturdays, and configured holidays are skipped. A grievance waiting for a contractor's information pauses its SLA until the contractor replies.</p>
          </section>
          <section className="help-section help-connectivity">
            <h3>Having trouble connecting?</h3>
            <p>The API health check is at <a href={`${API}/api/health`} target="_blank" rel="noreferrer"><code>{API || ""}/api/health</code></a>. If it reports the database as unavailable, the API will retry automatically; check the MongoDB Atlas cluster status and Network Access IP allowlist.</p>
          </section>
        </div>
        <div className="help-footer"><span><ShieldCheck size={15} /> Internal notes are visible to officers only.</span><button type="button" className="button button-primary" onClick={onClose}>Got it</button></div>
      </section>
    </div>;
}
function Login({ onLogin }) {
  const [email, setEmail] = useState("contractor@rodic.demo");
  const [password, setPassword] = useState("RoadDemo2026!");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch(`${API}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to sign in.");
      onLogin(data.token, data.user);
    } catch (reason) {
      if (reason instanceof TypeError) {
        setError(`Can't reach the API at ${API}. Start the API and MongoDB, then try again.`);
      } else {
        setError(reason instanceof Error ? reason.message : "Unable to sign in.");
      }
    } finally {
      setBusy(false);
    }
  }
  return <main className="login-page">
      <div className="login-art">
        <div className="brand brand-light"><span className="brand-mark">R</span><span>rodic<span className="brand-dot">.</span></span></div>
        <div className="login-art-copy">
          <div className="eyebrow eyebrow-light"><span className="pulse-dot" /> PROJECT DELIVERY PLATFORM</div>
          <h1>Every grievance<br />deserves a clear<br /><em>resolution.</em></h1>
          <p>One place to raise, track, and resolve project concerns—with transparent timelines at every level.</p>
        </div>
        <div className="login-art-footer"><ShieldCheck size={17} /> Secure by design <span>·</span> Built for project teams</div>
        <div className="art-shape art-shape-one" /><div className="art-shape art-shape-two" />
      </div>
      <div className="login-panel">
        <div className="mobile-brand brand"><span className="brand-mark">R</span><span>rodic<span className="brand-dot">.</span></span></div>
        <div className="login-form-wrap">
          <div className="eyebrow">WELCOME BACK</div>
          <h2>Sign in to your portal</h2>
          <p className="muted">Use your project account to continue.</p>
          <form onSubmit={submit} className="login-form">
            <label>Email address</label>
            <div className="input-icon"><UserRound size={17} /><input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
            <label>Password</label>
            <div className="password-field">
              <input type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
              <button type="button" className="password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {error && <div className="inline-error"><CircleAlert size={16} />{error}</div>}
            <button className="button button-primary button-wide" disabled={busy}>{busy ? "Signing in\u2026" : "Sign in"} <ArrowUpRight size={17} /></button>
          </form>
          <div className="demo-box">
            <div className="demo-box-head"><span className="demo-tag">DEMO ACCESS</span><span>All accounts share one password</span></div>
            <div className="demo-accounts">
              <button onClick={() => setEmail("contractor@rodic.demo")}><span className="demo-avatar avatar-sand">C</span><span>Contractor</span></button>
              <button onClick={() => setEmail("l1@rodic.demo")}><span className="demo-avatar avatar-blue">L1</span><span>Officer L1</span></button>
              <button onClick={() => setEmail("l2@rodic.demo")}><span className="demo-avatar avatar-violet">L2</span><span>Director L2</span></button>
              <button onClick={() => setEmail("l3@rodic.demo")}><span className="demo-avatar avatar-violet">L3</span><span>Chief Engineer L3</span></button>
              <button onClick={() => setEmail("admin@rodic.demo")}><span className="demo-avatar avatar-green">A</span><span>Admin</span></button>
            </div>
          </div>
        </div>
        <div className="login-foot">© 2026 Rodic Consultants <span>·</span> Grievance Redressal</div>
      </div>
    </main>;
}
function App() {
  const [token, setToken] = useState(() => localStorage.getItem("rodic-token") ?? "");
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("rodic-user") ?? "null");
    } catch {
      return null;
    }
  });
  const [grievances, setGrievances] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [activePage, setActivePage] = useState("overview");
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [clock, setClock] = useState("");
  const [settingClock, setSettingClock] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const closeHelp = useCallback(() => setShowHelp(false), []);
  const isContractor = user?.role === "contractor";
  const isAdmin = user?.role === "admin";
  const unreadCount = notifications.filter((item) => !item.readAt).length;
  const refresh = useCallback(async () => {
    if (!token || !user) return;
    setLoading(true);
    setError("");
    try {
      const [list, notificationData] = await Promise.all([
        request("/api/grievances", token),
        request("/api/notifications", token)
      ]);
      setGrievances(list.grievances);
      setNotifications(notificationData.notifications);
      if (!isContractor) {
        const stats = await request("/api/dashboard", token);
        setDashboard(stats);
      } else {
        setDashboard(null);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load the portal.");
    } finally {
      setLoading(false);
    }
  }, [token, user, isContractor]);
  useEffect(() => {
    if (token && user) void refresh();
  }, [token, user?.id, refresh]);
  useEffect(() => {
    if (isAdmin && token) {
      void request("/api/admin/test-clock", token).then((value) => {
        setClock(formatIstDateTimeInput(value.now));
      }).catch(() => setClock(""));
    }
  }, [isAdmin, token]);
  function onLogin(nextToken, nextUser) {
    localStorage.setItem("rodic-token", nextToken);
    localStorage.setItem("rodic-user", JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
    setActivePage("overview");
  }
  function logout() {
    localStorage.removeItem("rodic-token");
    localStorage.removeItem("rodic-user");
    setToken("");
    setUser(null);
    setGrievances([]);
    setSelected(null);
    setDetail(null);
  }
  async function openGrievance(item) {
    setSelected(item);
    try {
      const data = await request("/api/grievances/" + item._id, token);
      setDetail(data.grievance);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to open grievance.");
    }
  }
  const filtered = useMemo(() => grievances.filter((item) => {
    const matchesSearch = `${item.grievanceNumber} ${item.subject} ${item.packageId} ${item.category}`.toLowerCase().includes(search.toLowerCase());
    return matchesSearch && (statusFilter === "all" || item.status === statusFilter);
  }), [grievances, search, statusFilter]);
  if (!token || !user) return <Login onLogin={onLogin} />;
  const openCount = grievances.filter((item) => !["resolved", "closed", "breached"].includes(item.status)).length;
  const breachedCount = grievances.filter((item) => item.status === "breached").length;
  const awaitingCount = grievances.filter((item) => item.status === "awaiting_contractor").length;
  return <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <div className="brand brand-light"><span className="brand-mark">R</span><span>rodic<span className="brand-dot">.</span></span></div>
          <button className="mobile-close" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={19} /></button>
        </div>
        <div className="workspace-info"><span className="workspace-icon"><Building2 size={17} /></span><span><b>Project Office</b><small>North Link Highway</small></span></div>
        <div className="nav-label">WORKSPACE</div>
        <nav className="side-nav">
          <button className={activePage === "overview" ? "nav-active" : ""} onClick={() => {
    setActivePage("overview");
    setMobileNav(false);
  }}><LayoutDashboard size={18} />Overview</button>
          <button className={activePage === "grievances" ? "nav-active" : ""} onClick={() => {
    setActivePage("grievances");
    setMobileNav(false);
  }}><FileText size={18} />{isContractor ? "My grievances" : "Grievances"}<span className="nav-count">{openCount}</span></button>
          <button className={activePage === "notifications" ? "nav-active" : ""} onClick={() => {
    setActivePage("notifications");
    setMobileNav(false);
  }}><Bell size={18} />Notifications{unreadCount > 0 && <span className="nav-dot" />}</button>
        </nav>
        {isAdmin && <>
          <div className="nav-label nav-label-spaced">ADMINISTRATION</div>
          <nav className="side-nav">
            <button className={activePage === "settings" ? "nav-active" : ""} onClick={() => {
    setActivePage("settings");
    setMobileNav(false);
  }}><SlidersHorizontal size={18} />Settings</button>
            <button className={activePage === "team" ? "nav-active" : ""} onClick={() => {
    setActivePage("team");
    setMobileNav(false);
  }}><Users size={18} />Team & routing</button>
          </nav>
        </>}
        <div className="sidebar-bottom">
          <button type="button" className="support-card" onClick={() => setShowHelp(true)} aria-haspopup="dialog">
            <span className="support-icon"><MessageSquare size={16} /></span><span className="support-copy"><b>Need a hand?</b><small>Open the help center</small></span><ArrowUpRight size={15} />
          </button>
          <AccountMenu user={user} placement="sidebar" onLogout={logout} />
        </div>
      </aside>
      {mobileNav && <button className="mobile-scrim" onClick={() => setMobileNav(false)} aria-label="Close navigation" />}

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left"><button className="mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={20} /></button><div className="breadcrumb">Workspace <span>/</span> <b>{activePage === "overview" ? "Overview" : titleCase(activePage)}</b></div></div>
          <div className="topbar-right">
            <div className="today-pill"><span className="today-dot" /> Project time <b>{new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(/* @__PURE__ */ new Date())} IST</b></div>
            <button className="top-icon" onClick={() => setActivePage("notifications")} aria-label="Notifications"><Bell size={19} />{unreadCount > 0 && <i />}</button>
            <AccountMenu user={user} placement="topbar" onLogout={logout} />
          </div>
        </header>

        <div className="page-wrap">
          {error && <div className="banner-error"><CircleAlert size={17} />{error}<button onClick={() => setError("")}><X size={16} /></button></div>}
          {activePage === "overview" && <Overview
    user={user}
    grievances={grievances}
    dashboard={dashboard}
    openCount={openCount}
    breachedCount={breachedCount}
    awaitingCount={awaitingCount}
    loading={loading}
    onNew={() => setShowNew(true)}
    onOpen={openGrievance}
    onAll={() => setActivePage("grievances")}
  />}
          {activePage === "grievances" && <GrievanceList
    items={filtered}
    isContractor={isContractor}
    handoffs={dashboard?.handoffs ?? []}
    loading={loading}
    search={search}
    setSearch={setSearch}
    statusFilter={statusFilter}
    setStatusFilter={setStatusFilter}
    onNew={() => setShowNew(true)}
    onOpen={openGrievance}
  />}
          {activePage === "notifications" && <Notifications items={notifications} token={token} onRefresh={refresh} />}
          {activePage === "settings" && isAdmin && <AdminSettings token={token} clock={clock} setClock={setClock} settingClock={settingClock} setSettingClock={setSettingClock} onRefresh={refresh} />}
          {activePage === "team" && isAdmin && <TeamRouting token={token} />}
        </div>
      </main>

      {selected && detail && <GrievanceDetail item={detail} user={user} token={token} onClose={() => {
    setSelected(null);
    setDetail(null);
  }} onRefresh={async () => {
    await refresh();
    await openGrievance(selected);
  }} />}
      {selected && !detail && <div className="modal-backdrop" onClick={() => {
    setSelected(null);
    setDetail(null);
  }}><div className="loading-panel" onClick={(event) => event.stopPropagation()}><div className="spinner" />Loading grievance…</div></div>}
      {showNew && <NewGrievance token={token} user={user} onClose={() => setShowNew(false)} onCreated={async (item, warning) => {
    setShowNew(false);
    await refresh();
    await openGrievance(item);
    if (warning) setError(warning);
  }} />}
      {showHelp && <HelpDialog user={user} onClose={closeHelp} />}
    </div>;
}
function Overview(props) {
  const { user, grievances, dashboard, openCount, breachedCount, awaitingCount, loading, onNew, onOpen, onAll } = props;
  const contractor = user.role === "contractor";
  const isAdmin = user.role === "admin";
  const recent = [...grievances].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)).slice(0, 5);
  const overdue = dashboard?.overdue ?? 0;
  const chartColors = ["#4967e9", "#26a58d", "#e7aa4a", "#b5c3d6"];
  return <>
      <div className="page-heading">
        <div><div className="eyebrow">{istDateHeading()} <span className="heading-line" /></div><h1>{contractor ? `${istGreeting()}, ${user.name.split(" ")[0]}` : "Project overview"}<span className="heading-wave">✳</span></h1><p>{contractor ? "Keep track of your concerns and stay in the loop." : "A clear view of concerns, ownership, and response times."}</p></div>
        {contractor && <button className="button button-primary" onClick={onNew}><Plus size={17} /> Raise a grievance</button>}
      </div>
      <section className="metric-grid">
        <MetricCard label={contractor ? "My open grievances" : "Open grievances"} value={loading ? "\u2014" : openCount} icon={<FileText size={19} />} tone="blue" footer={<><span className="metric-muted">{grievances.length} total filed</span><button type="button" className="metric-link" onClick={onAll}>View all <ArrowUpRight size={13} /></button></>} />
        <MetricCard label="Awaiting my response" value={loading ? "\u2014" : contractor ? grievances.filter((g) => g.status === "resolved").length : awaitingCount} icon={<MessageSquare size={19} />} tone="amber" footer={<><span className="metric-muted">{contractor ? "Resolved, awaiting acceptance" : "Clock paused"}</span><span className="metric-note">Action needed</span></>} />
        <MetricCard label={contractor ? "Breached SLAs" : "SLA breaches"} value={loading ? "\u2014" : breachedCount} icon={<CircleAlert size={19} />} tone="red" footer={<><span className="metric-muted">Across active cases</span><span className="metric-note red-note">{breachedCount === 0 ? "All on track" : "Needs attention"}</span></>} />
        <MetricCard label={contractor ? "Resolved" : "Avg. resolution"} value={loading ? "\u2014" : contractor ? grievances.filter((g) => g.status === "resolved" || g.status === "closed").length : `${dashboard?.averageResolutionWorkingDays ?? 0}d`} icon={<Check size={19} />} tone="green" footer={<><span className="metric-muted">Working-day average</span><span className="metric-note green-note"><Activity size={13} /> {isAdmin ? "Project-wide" : "Assigned cases"}</span></>} />
      </section>
      {!contractor && (dashboard?.handoffs ?? []).length > 0 && <HandoffList handoffs={dashboard.handoffs} />}

      {!contractor && <section className="analytics-grid">
          <div className="panel analytics-main">
            <div className="panel-head"><div><h3>Grievance activity</h3><p>Submissions and resolutions over the last four months</p></div></div>
            <div className="chart-legend"><span><i className="legend-dot blue-fill" /> Submitted</span><span><i className="legend-dot green-fill" /> Resolved</span></div>
            <div className="main-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={dashboard?.activity ?? []} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
              <defs><linearGradient id="openColor" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#506bea" stopOpacity={0.17} /><stop offset="100%" stopColor="#506bea" stopOpacity={0} /></linearGradient><linearGradient id="resolvedColor" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2eb496" stopOpacity={0.12} /><stop offset="100%" stopColor="#2eb496" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="#eef1f6" vertical={false} /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#8b94a5", fontSize: 12 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#8b94a5", fontSize: 12 }} /><Tooltip />
              <Area type="monotone" dataKey="submitted" stroke="#506bea" strokeWidth={2.5} fill="url(#openColor)" />
              <Area type="monotone" dataKey="resolved" stroke="#2eb496" strokeWidth={2.5} fill="url(#resolvedColor)" />
            </AreaChart></ResponsiveContainer></div>
            {overdue > 0 && <div className="chart-alert"><CircleAlert size={15} /><span><b>{overdue} grievance{overdue === 1 ? "" : "s"}</b> have passed their current deadline</span><button onClick={onAll}>Review <ArrowUpRight size={13} /></button></div>}
          </div>
          <div className="panel level-panel">
            <div className="panel-head"><div><h3>By resolution level</h3><p>Active grievance distribution</p></div><button className="icon-quiet"><ArrowUpRight size={16} /></button></div>
            <div className="level-chart">
              <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={dashboard?.byLevel ?? []} dataKey="value" innerRadius={58} outerRadius={76} paddingAngle={5} stroke="none">{(dashboard?.byLevel ?? []).map((item, index) => <Cell key={item.name} fill={chartColors[index]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer>
              <div className="donut-label"><b>{openCount}</b><span>open cases</span></div>
            </div>
            <div className="level-legend">{(dashboard?.byLevel ?? []).map((item, index) => <div key={item.name}><span><i style={{ backgroundColor: chartColors[index] }} />{item.name}</span><b>{item.value}</b></div>)}</div>
          </div>
        </section>}

      {!contractor && <section className="panel category-panel">
        <div className="panel-head"><div><h3>Open grievances by category</h3><p>Current cases grouped by issue type</p></div></div>
        <div className="category-breakdown">{(dashboard?.byCategory ?? []).map((item) => {
    const maximum = Math.max(1, ...(dashboard?.byCategory ?? []).map((entry) => entry.count));
    return <div className="category-row" key={item.name}>
            <span>{titleCase(item.name)}</span><b>{item.count}</b>
            <div className="category-track"><i style={{ width: `${Math.round(item.count / maximum * 100)}%` }} /></div>
          </div>;
  })}</div>
      </section>}

      <section className="lower-grid">
        <div className="panel table-panel">
          <div className="panel-head"><div><h3>{contractor ? "Recent grievances" : "Recently updated"}</h3><p>{contractor ? "Your latest submissions and status" : "The latest activity from your project"}</p></div><button className="text-button" onClick={onAll}>View all <ArrowUpRight size={14} /></button></div>
          <div className="table-scroll"><table><thead><tr><th>GRIEVANCE</th><th>SUBJECT</th><th>LEVEL</th><th>STATUS</th><th>DEADLINE</th></tr></thead>
            <tbody>{recent.map((item) => <tr key={item._id} role="button" tabIndex={0} aria-label={`Open ${item.grievanceNumber}: ${item.subject}`} onClick={() => onOpen(item)} onKeyDown={(event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen(item);
    }
  }}><td><span className="case-id">{item.grievanceNumber}</span><small>{item.packageId}</small></td><td><span className="subject-cell">{item.subject}</span><small>{titleCase(item.category)}</small></td><td><span className="level-tag"><span className={`level-dot level-${item.currentLevel}`} /> L{item.currentLevel}</span></td><td><StatusPill status={item.status} /></td><td><span className="deadline-cell">{formatDate(item.currentDeadlineAt)}</span></td></tr>)}
              {recent.length === 0 && <tr><td colSpan={5}><EmptyState label={loading ? "Loading grievances\u2026" : "No grievances yet"} /></td></tr>}</tbody>
          </table></div>
          <div className="table-footer"><span>Showing <b>{recent.length}</b> of <b>{grievances.length}</b> grievances</span><button className="text-button" onClick={onAll}>All grievances <ArrowUpRight size={14} /></button></div>
        </div>
        {!contractor && <div className="panel ageing-panel">
          <div className="panel-head"><div><h3>Ageing overview</h3><p>Open cases by working-day age</p></div><CalendarClock size={17} className="quiet-icon" /></div>
          <div className="ageing-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={dashboard?.ageing ?? []} margin={{ top: 6, right: 8, left: -27, bottom: 0 }}><CartesianGrid stroke="#eef1f6" vertical={false} /><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#8b94a5", fontSize: 10 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#8b94a5", fontSize: 11 }} /><Tooltip /><Bar dataKey="count" fill="#7285ed" radius={[4, 4, 0, 0]} barSize={28} /></BarChart></ResponsiveContainer></div>
          <div className="ageing-foot"><span><i className="legend-dot blue-fill" /> Total open: <b>{openCount}</b></span><span className="metric-note">{breachedCount} breached</span></div>
        </div>}
      </section>
      {!contractor && <section className="panel breach-panel">
        <div className="panel-head"><div><h3>Breach rate by currently assigned officer</h3><p>Breached grievances as a share of current assignments</p></div><CircleAlert size={17} className="quiet-icon" /></div>
        {(dashboard?.breachRate ?? []).length === 0 ? <EmptyState label="No officer assignment data yet" /> : <div className="breach-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={dashboard?.breachRate ?? []} margin={{ top: 8, right: 14, left: -20, bottom: 0 }}><CartesianGrid stroke="#eef1f6" vertical={false} /><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#8b94a5", fontSize: 10 }} /><YAxis domain={[0, 100]} unit="%" axisLine={false} tickLine={false} tick={{ fill: "#8b94a5", fontSize: 10 }} /><Tooltip formatter={(value) => [`${value}%`, "Breach rate"]} /><Bar dataKey="rate" fill="#df7772" radius={[4, 4, 0, 0]} barSize={30} /></BarChart></ResponsiveContainer></div>}
      </section>}
      <div className="page-footer"><span>© 2026 Rodic Consultants</span><span>All times shown in Indian Standard Time (IST)</span><span className="system-status"><i /> System operational</span></div>
    </>;
}
function MetricCard(props) {
  return <div className="metric-card"><div className="metric-top"><span>{props.label}</span><span className={`metric-icon ${props.tone}`}>{props.icon}</span></div><div className="metric-value">{props.value}</div><div className="metric-footer">{props.footer}</div></div>;
}
function GrievanceList(props) {
  return <>
    <div className="page-heading compact-heading"><div><div className="eyebrow">CASE REGISTER</div><h1>{props.isContractor ? "My grievances" : "Grievances"}</h1><p>Track ownership, status, and response deadlines.</p></div>{props.isContractor && <button className="button button-primary" onClick={props.onNew}><Plus size={17} /> Raise a grievance</button>}</div>
    {!props.isContractor && props.handoffs.length > 0 && <HandoffList handoffs={props.handoffs} />}
    <div className="panel list-panel">
      <div className="list-toolbar"><div className="search-field"><Search size={17} /><input placeholder="Search by id, subject, package…" value={props.search} onChange={(event) => props.setSearch(event.target.value)} /></div><div className="toolbar-right"><div className="filter-select"><Filter size={15} /><select value={props.statusFilter} onChange={(event) => props.setStatusFilter(event.target.value)}><option value="all">All statuses</option>{["submitted", "acknowledged", "under_review", "awaiting_contractor", "resolved", "closed", "breached"].map((status) => <option key={status} value={status}>{titleCase(status)}</option>)}</select><ChevronDown size={14} /></div><button className="button button-light" onClick={() => {
    props.setSearch("");
    props.setStatusFilter("all");
  }}><SlidersHorizontal size={15} /> Reset</button></div></div>
      <div className="table-scroll"><table className="full-table"><thead><tr><th>GRIEVANCE ID</th><th>SUBJECT / CATEGORY</th>{!props.isContractor && <th>COMPANY</th>}<th>LEVEL</th><th>STATUS</th><th>DEADLINE</th><th /></tr></thead><tbody>
        {props.items.map((item) => <tr key={item._id} role="button" tabIndex={0} aria-label={`Open ${item.grievanceNumber}: ${item.subject}`} onClick={() => props.onOpen(item)} onKeyDown={(event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      props.onOpen(item);
    }
  }}><td><span className="case-id">{item.grievanceNumber}</span><small>{item.packageId}</small></td><td><span className="subject-cell">{item.subject}</span><small>{titleCase(item.category)}</small></td>{!props.isContractor && <td><span className="company-cell">{item.companyId}</span></td>}<td><span className="level-tag"><span className={`level-dot level-${item.currentLevel}`} /> Level {item.currentLevel}</span></td><td><StatusPill status={item.status} /></td><td><span className="deadline-cell">{formatDate(item.currentDeadlineAt)}</span></td><td><ArrowUpRight size={16} className="row-arrow" /></td></tr>)}
        {props.items.length === 0 && <tr><td colSpan={props.isContractor ? 6 : 7}><EmptyState label={props.loading ? "Loading grievances\u2026" : "No matching grievances"} /></td></tr>}
      </tbody></table></div>
      <div className="table-footer"><span>Showing <b>{props.items.length}</b> grievances</span><span>Deadlines are calculated in working days</span></div>
    </div>
  </>;
}
function HandoffList({ handoffs }) {
  return <section className="panel handoff-panel">
    <div className="panel-head"><div><h3>Previously assigned · SLA handoffs</h3><p>These cases left your active queue after the recorded deadline. Handoff records are read-only.</p></div></div>
    <div className="handoff-list">{handoffs.map((handoff) => <div className="handoff-row" key={handoff._id}>
      <div className="handoff-case"><b>{handoff.grievanceNumber} · {handoff.packageId}</b><span>{handoff.subject}</span><small>Level {handoff.fromLevel} → Level {handoff.toLevel}</small></div>
      <div className="handoff-meta"><b className="handoff-reason">{handoff.reason}</b><span>Deadline missed: {formatDate(handoff.missedDeadlineAt)}</span><span>Transferred: {formatDate(handoff.transferredAt)}</span>{handoff.deadlineExtension && <span>Admin extension: +{handoff.deadlineExtension.workingDays} working days on {formatDate(handoff.deadlineExtension.extendedAt)}. {handoff.deadlineExtension.reason}</span>}</div>
    </div>)}</div>
  </section>;
}
function EmptyState({ label }) {
  return <div className="empty-state"><span><FileText size={20} /></span><b>{label}</b><small>When a grievance is available, it will appear here.</small></div>;
}
function Notifications({ items, token, onRefresh }) {
  const [error, setError] = useState("");
  async function markRead(id) {
    setError("");
    try {
      await request(`/api/notifications/${id}/read`, token, { method: "PATCH" });
      onRefresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to mark the notification as read.");
    }
  }
  return <>
    <div className="page-heading compact-heading"><div><div className="eyebrow">UPDATES</div><h1>Notifications</h1><p>Keep up with assignments, status changes, and deadlines.</p></div></div>
    <div className="panel notification-panel"><div className="panel-head"><div><h3>Recent notifications</h3><p>Your latest project updates</p></div><span className="notification-count">{items.filter((item) => !item.readAt).length} unread</span></div>
      {error && <div className="inline-error"><CircleAlert size={15} />{error}</div>}
      {items.length === 0 ? <EmptyState label="You're all caught up" /> : <div className="notification-list">{items.map((item) => <div key={item._id} className={`notification-item ${!item.readAt ? "unread" : ""}`}><span className="notification-icon"><Bell size={17} /></span><div className="notification-copy"><b>{item.title}</b><p>{item.message}</p><small>{formatDate(item.createdAt)}</small></div>{!item.readAt && <button className="text-button" onClick={() => void markRead(item._id)}>Mark read</button>}</div>)}</div>}
    </div>
  </>;
}
function NewGrievance(props) {
  const [packageId, setPackageId] = useState(props.user.packageIds[0] ?? "");
  const [category, setCategory] = useState("payment_delay");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [files, setFiles] = useState(null);
  const [duplicate, setDuplicate] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(linkTo) {
    setError("");
    setBusy(true);
    try {
      const data = await request("/api/grievances", props.token, {
        method: "POST",
        body: JSON.stringify({
          packageId,
          category,
          subject,
          description,
          amountInvolved: amount ? Number(amount) : void 0,
          relatedReference: reference || void 0,
          linkTo
        })
      });
      let item = data.grievance;
      if (files?.length) {
        try {
          if (USE_VERCEL_BLOB_UPLOADS) {
            await uploadAttachmentFiles(props.token, item._id, files);
          } else {
            const formData = new FormData();
            Array.from(files).slice(0, 5).forEach((file) => formData.append("attachments", file));
            const attachmentData = await request(`/api/grievances/${item._id}/attachments`, props.token, { method: "POST", body: formData });
            item = { ...item, attachments: attachmentData.attachments };
          }
        } catch (reason) {
          const message = reason instanceof Error ? reason.message : "The files could not be uploaded.";
          props.onCreated(item, `Grievance submitted, but one or more attachments failed to upload: ${message}`);
          return;
        }
      }
      props.onCreated(item);
    } catch (reason) {
      const problem = reason;
      if (problem.data?.possibleDuplicate) {
        setDuplicate(problem.data.possibleDuplicate);
      } else {
        setError(problem instanceof Error ? problem.message : "Unable to submit grievance.");
      }
    } finally {
      setBusy(false);
    }
  }
  return <div className="modal-backdrop" onMouseDown={(event) => {
    if (event.target === event.currentTarget) props.onClose();
  }}>
    <div className="modal-card new-grievance-modal">
      <div className="modal-header"><div><span className="modal-kicker">NEW CASE</span><h2>Raise a grievance</h2><p>Share the details and we'll route it to the right team.</p></div><button className="icon-button" onClick={props.onClose}><X size={19} /></button></div>
      {duplicate ? <div className="duplicate-warning"><span className="warning-icon"><CircleAlert size={20} /></span><div><b>We found a similar grievance</b><p>{duplicate.grievanceNumber} · {duplicate.subject}</p><small>Created {formatDate(duplicate.submittedAt)}. You can link this case instead of creating a duplicate.</small><div className="duplicate-actions"><button className="button button-light" onClick={() => setDuplicate(null)}>Edit details</button><button className="button button-primary" disabled={busy} onClick={() => void submit(duplicate._id)}>Link and submit <ArrowUpRight size={15} /></button></div></div></div> : <form className="new-form" onSubmit={(event) => {
    event.preventDefault();
    void submit();
  }}>
        <div className="form-grid"><div className="form-field"><label>Package <b>*</b></label><select value={packageId} onChange={(event) => setPackageId(event.target.value)} required>{props.user.packageIds.map((id) => <option key={id} value={id}>{id}</option>)}</select></div><div className="form-field"><label>Category <b>*</b></label><select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></div></div>
        <div className="form-field"><label>Subject <b>*</b></label><input minLength={4} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Briefly describe the issue" required /><small>Similar cases from your company will be shown before submission.</small></div>
        <div className="form-field"><label>Description <b>*</b></label><textarea minLength={8} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Include relevant dates, what happened, and the outcome you need…" rows={4} required /></div>
        <div className="form-grid"><div className="form-field"><label>Amount involved <span>(optional)</span></label><div className="rupee-input"><span>₹</span><input type="number" min="0" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></div></div><div className="form-field"><label>Related reference <span>(optional)</span></label><input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Bill no. / RFI no." /></div></div>
        <div className="form-field"><label>Attachments <span>(up to 5 files, 10 MB each)</span></label><input className="file-input" type="file" multiple accept=".pdf,image/jpeg,image/png,image/webp" onChange={(event) => setFiles(event.target.files)} /><small>PDF, JPEG, PNG, or WebP</small></div>
        {error && <div className="inline-error"><CircleAlert size={15} />{error}</div>}
        <div className="modal-footer"><span><ShieldCheck size={15} /> Visible only to your company and assigned officers</span><div><button type="button" className="button button-light" onClick={props.onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? "Submitting\u2026" : "Submit grievance"} <Send size={15} /></button></div></div>
      </form>}
    </div>
  </div>;
}
function GrievanceDetail(props) {
  const { item, user, token } = props;
  const contractor = user.role === "contractor";
  const officer = user.role.startsWith("officer") || user.role === "admin";
  const [reply, setReply] = useState("");
  const [noteFiles, setNoteFiles] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState([]);
  const [extensionDays, setExtensionDays] = useState("1");
  const [extensionReason, setExtensionReason] = useState("");
  const loadHistory = useCallback(async () => {
    try {
      const data = await request(`/api/grievances/${item._id}/history`, token);
      setHistory(data.history);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load activity history.");
    }
  }, [item._id, token]);
  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);
  async function downloadAttachment(url, filename) {
    setError("");
    try {
      const response = await fetch(`${API}${url}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? `Download failed (${response.status})`);
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1e3);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to download attachment.");
    }
  }
  async function doAction(action) {
    setBusy(true);
    setError("");
    try {
      await request(`/api/grievances/${item._id}/actions`, token, {
        method: "POST",
        body: JSON.stringify({ action, reply })
      });
      setReply("");
      await props.onRefresh();
      await loadHistory();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Action could not be completed.");
    } finally {
      setBusy(false);
    }
  }
  async function addInternalNote() {
    setBusy(true);
    setError("");
    let noteSaved = false;
    let attachmentUploadFailed = false;
    try {
      if (USE_VERCEL_BLOB_UPLOADS) {
        const result = await request(`/api/grievances/${item._id}/internal-notes`, token, {
          method: "POST",
          body: JSON.stringify({ text: reply })
        });
        noteSaved = true;
        setReply("");
        const note = result.grievance.internalNotes[result.grievance.internalNotes.length - 1];
        if (noteFiles?.length) {
          try {
            await uploadAttachmentFiles(token, item._id, noteFiles, "internal_note", note._id);
          } catch (reason) {
            attachmentUploadFailed = true;
            throw reason;
          }
        }
      } else {
        const body = new FormData();
        body.append("text", reply);
        if (noteFiles) Array.from(noteFiles).slice(0, 5).forEach((file) => body.append("attachments", file));
        await request(`/api/grievances/${item._id}/internal-notes`, token, {
          method: "POST",
          body
        });
        noteSaved = true;
        setReply("");
      }
      setNoteFiles(null);
      await props.onRefresh();
      await loadHistory();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "The request failed.";
      if (noteSaved && attachmentUploadFailed) {
        try {
          await props.onRefresh();
          await loadHistory();
        } catch (refreshReason) {
          const refreshMessage = refreshReason instanceof Error ? refreshReason.message : "Refresh failed.";
          setError(`Note saved, but attachments failed to upload and the latest view could not be refreshed: ${message} ${refreshMessage}`);
          return;
        }
        setError(`Note saved, but one or more attachments failed to upload: ${message}`);
      } else {
        setError(noteSaved
          ? `Note saved, but the latest view could not be refreshed: ${message}`
          : `Note could not be saved: ${message}`);
      }
    } finally {
      setBusy(false);
    }
  }
  async function extendDeadline() {
    setBusy(true);
    setError("");
    try {
      await request(`/api/grievances/${item._id}/deadline-extensions`, token, {
        method: "POST",
        body: JSON.stringify({ workingDays: Number(extensionDays), reason: extensionReason.trim() })
      });
      setExtensionReason("");
      await props.onRefresh();
      await loadHistory();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The deadline could not be extended.");
    } finally {
      setBusy(false);
    }
  }
  const canAck = officer && user.role !== "officer_l2" && user.role !== "officer_l3" && item.status === "submitted" && item.currentLevel === 1;
  const canReview = officer && ["acknowledged", "reopened"].includes(item.status) || officer && item.status === "submitted" && item.currentLevel > 1;
  const canAskInfo = officer && item.status === "under_review";
  const canResolve = officer && ["acknowledged", "under_review", "reopened"].includes(item.status);
  const canContractorReply = contractor && item.status === "awaiting_contractor";
  const canAccept = contractor && item.status === "resolved";
  const canExtendDeadline = user.role === "admin"
    && ["submitted", "acknowledged", "under_review", "reopened"].includes(item.status)
    && !item.pausedAt;
  const latestStatus = item.status;
  return <div className="detail-backdrop" onMouseDown={(event) => {
    if (event.target === event.currentTarget) props.onClose();
  }}>
    <aside className="detail-drawer">
      <div className="detail-top"><button className="back-button" onClick={props.onClose}><ArrowLeft size={17} /> Back to grievances</button><button className="icon-button" onClick={props.onClose}><X size={18} /></button></div>
      <div className="detail-scroll">
        <div className="detail-kicker-row"><span className="case-id">{item.grievanceNumber}</span><StatusPill status={item.status} /></div>
        <h2 className="detail-title">{item.subject}</h2>
        <div className="detail-subtitle"><span><Building2 size={14} />{item.packageId}</span><span><FileText size={14} />{titleCase(item.category)}</span><span>Raised {formatDate(item.submittedAt)}</span></div>
        <div className="deadline-banner"><span className="deadline-icon"><Clock3 size={17} /></span><div><small>{item.status === "resolved" ? "REOPEN WINDOW ENDS" : "CURRENT SLA DEADLINE"}</small><b>{formatDate(item.currentDeadlineAt)}</b>{item.originalDeadlineAt !== item.currentDeadlineAt && <small className="original-deadline">Original SLA: {formatDate(item.originalDeadlineAt)}</small>}</div><span className="level-chip"><span className={`level-dot level-${item.currentLevel}`} />Level {item.currentLevel}</span></div>
        {canExtendDeadline && <div className="detail-section deadline-extension">
          <div className="section-title"><h3>Extend SLA deadline</h3><span className="private-label">Admin only</span></div>
          <div className="extension-fields">
            <label className="form-field"><span>Additional working days</span><input type="number" min="1" max="30" step="1" value={extensionDays} onChange={(event) => setExtensionDays(event.target.value)} required /></label>
            <label className="form-field"><span>Reason (required)</span><textarea value={extensionReason} onChange={(event) => setExtensionReason(event.target.value)} minLength={10} maxLength={500} rows={2} placeholder="Explain why this deadline needs to change." required /></label>
          </div>
          <button className="button button-light" disabled={busy || !Number.isInteger(Number(extensionDays)) || Number(extensionDays) < 1 || Number(extensionDays) > 30 || extensionReason.trim().length < 10} onClick={() => void extendDeadline()}>Extend deadline</button>
        </div>}
        <div className="detail-section"><div className="section-title"><h3>Grievance details</h3>{item.amountInvolved !== void 0 && <span className="amount-chip">₹{item.amountInvolved.toLocaleString("en-IN")}</span>}</div><p className="detail-description">{item.description}</p>{item.relatedReference && <div className="reference-row"><span>Related reference</span><b>{item.relatedReference}</b></div>}{item.attachments?.length > 0 && <div className="attachment-list">{item.attachments.map((file) => <button key={file._id} onClick={() => void downloadAttachment(`/api/grievances/${item._id}/attachments/${file._id}`, file.originalName)}><FileText size={15} />{file.originalName}<ArrowDownToLine size={14} /></button>)}</div>}</div>
        <div className="detail-section"><div className="section-title"><h3>Conversation</h3><span className="private-label"><ShieldCheck size={13} /> Visible to both parties</span></div>
          {(item.publicMessages ?? []).length === 0 ? <p className="muted small-copy">No messages yet.</p> : <div className="message-list">{item.publicMessages?.map((message) => <div className={`message-card ${message.authorRole === "contractor" ? "message-contractor" : ""}`} key={message._id}><div className="message-head"><b>{message.authorName}</b><span>{titleCase(message.authorRole)}</span><time>{formatDate(message.createdAt)}</time></div><p>{message.text}</p></div>)}</div>}
        </div>
        {officer && <div className="detail-section private-section"><div className="section-title"><h3>Internal notes</h3><span className="private-label private-red"><ShieldCheck size={13} /> Officers only</span></div>
          {(item.internalNotes ?? []).map((note) => <div className="internal-note" key={note._id}><div><b>{note.authorName}</b><time>{formatDate(note.createdAt)}</time></div><p>{note.text}</p>{note.attachments?.map((file) => <button className="attachment-download" key={file._id} onClick={() => void downloadAttachment(`/api/grievances/${item._id}/internal-notes/${note._id}/attachments/${file._id}`, file.originalName)}><FileText size={14} />{file.originalName}<ArrowDownToLine size={13} /></button>)}</div>)}
          <textarea value={reply} onChange={(event) => setReply(event.target.value)} rows={2} placeholder="Add an internal note visible only to officers…" />
          <input className="file-input internal-file-input" type="file" multiple accept=".pdf,image/jpeg,image/png,image/webp" onChange={(event) => setNoteFiles(event.target.files)} aria-label="Attach internal files" />
          <button className="button button-light note-button" disabled={busy || reply.trim().length < 2} onClick={() => void addInternalNote()}>Add internal note</button>
        </div>}
        <div className="detail-section"><div className="section-title"><h3>Activity history</h3><span className="private-label"><Activity size={13} /> Audit trail</span></div>
          {history.length === 0 ? <p className="muted small-copy">No activity recorded yet.</p> : <div className="timeline">{history.map((event) => <div className="timeline-item" key={event._id}><span className="timeline-dot" /><div>
            <b>{event.title}</b>
            <p>{event.actorName}{event.detail ? ` · ${event.detail}` : ""}{event.attachments.length > 0 ? ` · Attachments: ${event.attachments.join(", ")}` : ""}</p>
            {event.action === "escalated" && <p className="activity-detail">{event.reason} · Level {event.fromLevel} → Level {event.toLevel}. Missed deadline: {formatDate(event.oldDeadlineAt)}</p>}
            {event.action === "breached" && <p className="activity-detail">{event.reason}</p>}
            {event.action === "auto_closed" && <p className="activity-detail">{event.reason}</p>}
            {event.action === "deadline_extended" && <p className="activity-detail">{event.extensionWorkingDays} working days · {formatDate(event.oldDeadlineAt)} → {formatDate(event.newDeadlineAt)}. Reason: {event.reason}</p>}
            <time>{formatDate(event.at)}</time>
          </div></div>)}</div>}
        </div>
        {error && <div className="inline-error detail-error"><CircleAlert size={15} />{error}</div>}
        {(canAskInfo || canContractorReply || canResolve || canAccept || canReview || canAck) && <div className="action-panel"><div className="action-label">{contractor ? "Your next step" : "Officer actions"}</div>
            {(canAskInfo || canContractorReply || canResolve || latestStatus === "resolved" && contractor) && <textarea value={reply} onChange={(event) => setReply(event.target.value)} rows={3} placeholder={canContractorReply ? "Provide the requested information\u2026" : canResolve ? "Write a clear response or request for information\u2026" : "Add context for your action\u2026"} />}
            <div className="action-buttons">
              {canAck && <button className="button button-primary" disabled={busy} onClick={() => void doAction("acknowledge")}><Check size={15} /> Acknowledge</button>}
              {canReview && <button className="button button-light" disabled={busy} onClick={() => void doAction("start_review")}>Start review</button>}
              {canAskInfo && <button className="button button-light" disabled={busy || reply.trim().length < 3} onClick={() => void doAction("request_information")}><MessageSquare size={15} /> Request information</button>}
              {canContractorReply && <button className="button button-primary" disabled={busy || reply.trim().length < 2} onClick={() => void doAction("contractor_reply")}><Send size={15} /> Send reply</button>}
              {canResolve && <button className="button button-primary" disabled={busy || reply.trim().length < 3} onClick={() => void doAction("resolve")}><Check size={15} /> Resolve with reply</button>}
              {canAccept && <><button className="button button-light" disabled={busy || reply.trim().length < 3} onClick={() => void doAction("reopen")}>Dispute resolution</button><button className="button button-primary" disabled={busy} onClick={() => void doAction("close")}><Check size={15} /> Accept & close</button></>}
            </div>
          </div>}
      </div>
    </aside>
  </div>;
}
function AdminSettings(props) {
  const [holidays, setHolidays] = useState([]);
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    try {
      const data = await request("/api/admin/holidays", props.token);
      setHolidays(data.holidays);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load holidays.");
    }
  }, [props.token]);
  useEffect(() => {
    void load();
  }, [load]);
  async function addHoliday(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      await request("/api/admin/holidays", props.token, { method: "POST", body: JSON.stringify({ date, name }) });
      setDate("");
      setName("");
      setMessage("Holiday saved. New deadline calculations will use it.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save holiday.");
    }
  }
  async function setTestClock() {
    props.setSettingClock(true);
    setError("");
    setMessage("");
    try {
      await request("/api/admin/test-clock", props.token, { method: "PUT", body: JSON.stringify({ now: parseIstDateTimeInput(props.clock) }) });
      await props.onRefresh();
      setMessage("Test clock updated. SLA checks completed and the dashboard refreshed.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to set the test clock.");
    } finally {
      props.setSettingClock(false);
    }
  }
  async function clearTestClock() {
    props.setSettingClock(true);
    setError("");
    setMessage("");
    try {
      await request("/api/admin/test-clock", props.token, { method: "DELETE" });
      props.setClock("");
      await props.onRefresh();
      setMessage("Test clock cleared. Server-time SLA checks completed and the dashboard refreshed.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to clear the test clock.");
    } finally {
      props.setSettingClock(false);
    }
  }
  return <>
    <div className="page-heading compact-heading"><div><div className="eyebrow">ADMINISTRATION</div><h1>Project settings</h1><p>Manage the business calendar and demo controls.</p></div></div>
    {error && <div className="banner-error"><CircleAlert size={16} />{error}</div>}{message && <div className="banner-success"><Check size={16} />{message}</div>}
    <div className="settings-grid">
      <section className="panel settings-card"><div className="settings-icon"><CalendarClock size={19} /></div><h3>Holiday calendar</h3><p>Weekends and registered holidays are excluded from working-day SLA calculations. The 2nd and 4th Saturdays are non-working.</p>
        <form className="holiday-form" onSubmit={(event) => void addHoliday(event)}><input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /><input placeholder="Holiday name" value={name} onChange={(event) => setName(event.target.value)} required /><button className="button button-primary"><Plus size={15} /> Add holiday</button></form>
        <div className="holiday-list">{holidays.map((holiday) => <div key={holiday._id}><span className="holiday-date">{(/* @__PURE__ */ new Date(`${holiday.date}T12:00:00`)).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</span><b>{holiday.name}</b></div>)}</div>
      </section>
      <section className="panel settings-card clock-card"><div className="settings-icon settings-icon-violet"><Clock3 size={19} /></div><div className="dev-label">DEVELOPMENT ONLY</div><h3>Test clock</h3><p>Set the server clock to rehearse SLA deadlines and escalations. This control is disabled in production.</p>
        <label className="form-field"><span>Simulated time (IST)</span><input type="datetime-local" value={props.clock} onChange={(event) => props.setClock(event.target.value)} /></label>
        <div className="clock-actions"><button className="button button-primary" disabled={props.settingClock || !props.clock} onClick={() => void setTestClock()}>{props.settingClock ? "Applying\u2026" : "Set test time"}</button><button className="button button-light" disabled={props.settingClock} onClick={() => void clearTestClock()}>{props.settingClock ? "Applying\u2026" : "Use server time"}</button></div>
        <div className="clock-tip"><CircleAlert size={15} /><span>SLA checks run immediately after a test clock change and every minute otherwise.</span></div>
      </section>
    </div>
  </>;
}
function TeamRouting({ token }) {
  const [routing, setRouting] = useState([]);
  const [packages, setPackages] = useState([]);
  const [users, setUsers] = useState([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [form, setForm] = useState({ packageId: "PKG-01", category: "payment_delay", level1OfficerId: "", level2OfficerId: "", level3OfficerId: "" });
  const load = useCallback(async () => {
    try {
      const [routes, userData, packageData] = await Promise.all([
        request("/api/admin/routing", token),
        request("/api/admin/users", token),
        request("/api/admin/packages", token)
      ]);
      setRouting(routes.routing);
      setUsers(userData.users);
      setPackages(packageData.packages);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load routing settings.");
    }
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);
  async function saveRouting(event) {
    event.preventDefault();
    setError("");
    setSaved("");
    try {
      await request("/api/admin/routing", token, { method: "PUT", body: JSON.stringify(form) });
      setSaved("Routing saved. Existing grievances keep their original officer assignment.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save routing.");
    }
  }
  async function addPackage(event) {
    event.preventDefault();
    setError("");
    setSaved("");
    const values = new FormData(event.currentTarget);
    try {
      await request("/api/admin/packages", token, { method: "POST", body: JSON.stringify({
        packageId: values.get("packageId"),
        name: values.get("name"),
        contractorCompanyId: values.get("companyId")
      }) });
      setSaved("Package saved.");
      event.currentTarget.reset();
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save package.");
    }
  }
  const officers = (role) => users.filter((item) => item.role === role);
  return <>
    <div className="page-heading compact-heading"><div><div className="eyebrow">ADMINISTRATION</div><h1>Team & routing</h1><p>Update package ownership and the officer path for new cases.</p></div></div>
    {error && <div className="banner-error"><CircleAlert size={16} />{error}</div>}{saved && <div className="banner-success"><Check size={16} />{saved}</div>}
    <div className="settings-grid">
      <section className="panel settings-card"><div className="settings-icon"><SlidersHorizontal size={19} /></div><h3>Routing table</h3><p>Routing changes apply only to new grievances. Existing cases retain their snapshotted officers.</p>
        <form className="routing-form" onSubmit={(event) => void saveRouting(event)}>
          <div className="form-field"><label>Package</label><select value={form.packageId} onChange={(event) => setForm({ ...form, packageId: event.target.value })}>{packages.map((item) => <option key={item.packageId} value={item.packageId}>{item.packageId} · {item.name}</option>)}</select></div>
          <div className="form-field"><label>Category</label><select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          {["level1OfficerId", "level2OfficerId", "level3OfficerId"].map((field, index) => <div className="form-field" key={field}><label>Level {index + 1} officer</label><select value={form[field]} onChange={(event) => setForm({ ...form, [field]: event.target.value })}><option value="">Select officer</option>{officers(`officer_l${index + 1}`).map((officer) => <option key={officer._id} value={officer._id}>{officer.name} · {officer.email}</option>)}</select></div>)}
          <button className="button button-primary"><Check size={15} /> Save routing</button>
        </form>
        <div className="routing-list">{routing.slice(0, 6).map((route, index) => <div key={String(route._id ?? index)}><span className="route-category">{String(route.packageId)} · {titleCase(String(route.category))}</span><span>3 levels assigned</span></div>)}</div>
      </section>
      <section className="panel settings-card"><div className="settings-icon settings-icon-green"><Building2 size={19} /></div><h3>Project packages</h3><p>Packages identify which project team owns a grievance. Contractor access is checked against assigned package IDs.</p>
        <form className="package-form" onSubmit={(event) => void addPackage(event)}><input name="packageId" placeholder="Package ID (e.g. PKG-03)" required /><input name="name" placeholder="Package name" required /><input name="companyId" placeholder="Contractor company id" required /><button className="button button-primary"><Plus size={15} /> Add package</button></form>
        <div className="holiday-list">{packages.map((item) => <div key={item.packageId}><span className="holiday-date">{item.packageId}</span><b>{item.name}</b></div>)}</div>
        <div className="team-summary"><Users size={16} /><span>{users.length} active demo users</span><span>{routing.length} category routes</span></div>
      </section>
    </div>
  </>;
}
export {
  App as default
};
