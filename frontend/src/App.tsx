import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BookOpen,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Command,
  FolderKanban,
  LayoutDashboard,
  ListTodo,
  LoaderCircle,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket,
  X,
} from "lucide-react";
import { api, post } from "./api";
import { WorkspaceContext, useWorkspace } from "./context";
import { Avatar, Empty, Modal } from "./ui";
import type { Task, Workspace } from "./types";
import {
  Dashboard,
  Projects,
  Tasks,
  Support,
  Approvals,
  AgentActivity,
  TaskForm,
} from "./pages";
import Assistant from "./Assistant";

const Knowledge = lazy(() => import("./pages/Knowledge"));

const navItems = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/tasks", label: "Tasks", icon: ListTodo },
  { to: "/knowledge", label: "Knowledge", icon: BookOpen },
  { to: "/support", label: "Support inbox", icon: Ticket },
];

function Login({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState("alex@orbit.demo");
  const [password, setPassword] = useState("orbit-demo");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <div className="login-page">
      <div className="login-story">
        <a href="/" className="brand light">
          <img src="/orbit.svg" alt="" />
          orbit<span className="brand-tag">workspace</span>
        </a>
        <div className="login-pitch">
          <div className="eyebrow light-text">
            A LITTLE CLARITY. A LOT OF MOMENTUM.
          </div>
          <h1>
            Great work starts
            <br />
            with a clear view.
          </h1>
          <p>
            Your projects, people, and knowledge.
            <br />
            One connected workspace, with an AI that can help.
          </p>
          <div className="login-preview">
            <div className="preview-top">
              <span className="tiny-orbit" /> Your workspace, in focus{" "}
              <span className="live-label">LIVE</span>
            </div>
            <div className="preview-metrics">
              <div>
                <span>Active projects</span>
                <strong>04</strong>
              </div>
              <div>
                <span>Tasks in motion</span>
                <strong>11</strong>
              </div>
              <div>
                <span>One shared view</span>
                <Sparkles size={30} />
              </div>
            </div>
            <div className="preview-line">
              <CheckCheck size={17} />
              <span>Projects connected. Context included.</span>
            </div>
            <div className="preview-line">
              <ShieldCheck size={17} />
              <span>You stay in control of every AI action.</span>
            </div>
          </div>
        </div>
        <div className="login-footer">
          Built for thoughtful teams. Ready for agentic work.
        </div>
      </div>
      <div className="login-form-side">
        <div className="login-form">
          <span className="pill">
            <span className="green-dot" /> Your workspace is ready
          </span>
          <h2>Welcome to Orbit</h2>
          <p>Make room for your best work.</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setPending(true);
              setError("");
              try {
                const result = await post<{ access_token: string }>(
                  "/auth/login",
                  { email, password },
                );
                sessionStorage.setItem("orbit-token", result.access_token);
                onLogin();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setPending(false);
              }
            }}
          >
            <label>
              Email address
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
              />
            </label>
            <label>
              Password
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </label>
            {error && (
              <div className="error-message" role="alert">
                {error}
              </div>
            )}
            <button className="button primary full" disabled={pending}>
              {pending ? <LoaderCircle size={17} className="spin" /> : null}
              Enter workspace
            </button>
          </form>
          <div className="demo-accounts">
            <span className="field-label">EXPLORE A DEMO ROLE</span>
            <div className="role-buttons">
              {[
                ["alex", "Owner"],
                ["maya", "Manager"],
                ["james", "Member"],
                ["sam", "Viewer"],
              ].map(([name, role]) => (
                <button
                  key={name}
                  className={email.startsWith(name) ? "selected" : ""}
                  onClick={() => {
                    setEmail(`${name}@orbit.demo`);
                    setPassword("orbit-demo");
                  }}
                >
                  {role}
                </button>
              ))}
            </div>
            <p>
              Seeded demo accounts · password <code>orbit-demo</code>
            </p>
          </div>
          <div className="login-note">
            <ShieldCheck size={18} />
            <span>
              Assistant changes require approval.
              <br />
              Your team stays in control.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const client = useQueryClient();
  const [signedIn, setSignedIn] = useState(
    !!sessionStorage.getItem("orbit-token"),
  );
  const [assistantOpen, setAssistantOpen] = useState(window.innerWidth > 1200);
  const [assistantPrompt, setAssistantPrompt] = useState<{
    text: string;
    nonce: number;
  } | null>(null);
  const [taskModal, setTaskModal] = useState<{
    task?: Task;
    projectId?: string;
  } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const location = useLocation();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ["workspace"],
    queryFn: () => api<Workspace>("/workspace"),
    enabled: signedIn,
  });
  const logout = () => {
    sessionStorage.removeItem("orbit-token");
    setSignedIn(false);
    client.clear();
    setAccountOpen(false);
    navigate("/");
  };
  useEffect(() => {
    const expired = () => {
      sessionStorage.removeItem("orbit-token");
      setSignedIn(false);
      client.clear();
    };
    window.addEventListener("orbit-session-expired", expired);
    return () => window.removeEventListener("orbit-session-expired", expired);
  }, [client]);
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k" && signedIn) {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [signedIn]);
  useEffect(() => {
    setMobileNav(false);
  }, [location.pathname]);
  const notify = (message: string) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4500);
  };
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["workspace"] });
  };
  const ask = (text?: string) => {
    setAssistantOpen(true);
    if (text) setAssistantPrompt({ text, nonce: Date.now() });
  };
  if (!signedIn)
    return (
      <Login
        onLogin={() => {
          client.clear();
          setSignedIn(true);
        }}
      />
    );
  if (query.isPending)
    return (
      <div className="app-loading">
        <img src="/orbit.svg" alt="Orbit" />
        <LoaderCircle className="spin" />
        <span>Bringing your workspace together…</span>
      </div>
    );
  if (query.isError || !query.data)
    return (
      <div className="app-loading">
        <Empty
          icon={<CircleHelp />}
          title="Couldn't load your workspace"
          detail={query.error?.message || "Please try again."}
        >
          <button className="button primary" onClick={() => query.refetch()}>
            Try again
          </button>
          <button className="button" onClick={logout}>
            Sign out
          </button>
        </Empty>
      </div>
    );
  const data = query.data;
  const writable = data.user.role !== "viewer";
  const pending = data.proposals.filter((p) => p.status === "pending").length;
  const pageName =
    [
      ...navItems,
      { to: "/approvals", label: "Approvals" },
      { to: "/activity", label: "Agent activity" },
    ].find((item) => item.to === location.pathname)?.label || "Workspace";
  return (
    <WorkspaceContext.Provider
      value={{
        data,
        refresh,
        notify,
        editTask: (task, projectId) => setTaskModal({ task, projectId }),
        ask,
        writable,
      }}
    >
      <div className="app-shell">
        {mobileNav && (
          <button
            aria-label="Close navigation"
            className="nav-shade"
            onClick={() => setMobileNav(false)}
          />
        )}
        <aside className={`sidebar ${mobileNav ? "mobile-open" : ""}`}>
          <NavLink to="/" className="brand">
            <img src="/orbit.svg" alt="" />
            orbit
          </NavLink>
          <div className="workspace-switch">
            <div className="workspace-icon">
              N<span>✦</span>
            </div>
            <div>
              <strong>{data.workspace.name}</strong>
              <span>Team workspace</span>
            </div>
            <ChevronDown size={15} />
          </div>
          <span className="nav-label">WORKSPACE</span>
          <nav aria-label="Workspace">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  `nav-item ${isActive ? "active" : ""}`
                }
              >
                <item.icon size={18} />
                <span>{item.label}</span>
                {item.to === "/tasks" && (
                  <span className="nav-count">{data.summary.active_tasks}</span>
                )}
                {item.to === "/support" && (
                  <span className="nav-count">{data.summary.open_tickets}</span>
                )}
              </NavLink>
            ))}
          </nav>
          <span className="nav-label agent-label">WORK WITH AI</span>
          <nav aria-label="Agent workspace">
            <NavLink
              to="/activity"
              className={({ isActive }) =>
                `nav-item ${isActive ? "active" : ""}`
              }
            >
              <Activity size={18} />
              <span>Agent activity</span>
            </NavLink>
            <NavLink
              to="/approvals"
              className={({ isActive }) =>
                `nav-item ${isActive ? "active" : ""}`
              }
            >
              <ShieldCheck size={18} />
              <span>Approvals</span>
              {pending > 0 && (
                <span className="nav-count approval-count">{pending}</span>
              )}
            </NavLink>
          </nav>
          <div className="sidebar-bottom">
            <div className="sidebar-assistant">
              <div className="assistant-card-icon">
                <Sparkles size={19} />
                <span>YOUR WORK, CONNECTED</span>
              </div>
              <strong>
                A little help goes
                <br />a long way.
              </strong>
              <p>Find answers. Move work forward.</p>
              <button onClick={() => ask()}>
                <Sparkles size={15} />
                Ask Orbit
              </button>
            </div>
            <div className="sidebar-bottom-links">
              <a href="/api/docs" target="_blank" rel="noreferrer">
                <CircleHelp size={16} />
                API explorer
              </a>
              <span>v0.1</span>
            </div>
          </div>
          <div className="account">
            <button
              className="account-button"
              onClick={() => setAccountOpen(!accountOpen)}
              aria-expanded={accountOpen}
            >
              <Avatar user={data.user} />
              <span>
                <strong>{data.user.name}</strong>
                <small>{data.user.role} account</small>
              </span>
              <ChevronDown size={15} />
            </button>
            {accountOpen && (
              <div className="account-menu">
                <span>{data.user.email}</span>
                <button onClick={logout}>
                  <LogOut size={15} />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </aside>
        <div className="workspace-shell">
          <header className="topbar">
            <div className="breadcrumb">
              <button
                className="icon-button mobile-menu"
                aria-label="Open navigation"
                onClick={() => setMobileNav(true)}
              >
                <Menu size={20} />
              </button>
              <span>Workspace</span>
              <ChevronRight size={14} />
              <strong>{pageName}</strong>
            </div>
            <div className="topbar-actions">
              <button
                className="global-search"
                onClick={() => setSearchOpen(true)}
              >
                <Search size={16} />
                <span>Search anything…</span>
                <kbd>
                  <Command size={11} />K
                </kbd>
              </button>
              <button
                className="notification-button icon-button"
                title={`${pending} pending approvals`}
                aria-label={`Approvals: ${pending} pending`}
                onClick={() => navigate("/approvals")}
              >
                <ShieldCheck size={19} />
                {pending > 0 && <i />}
              </button>
              <div className="topbar-divider" />
              <button
                className={`button assistant-toggle ${assistantOpen ? "pressed" : ""}`}
                onClick={() => setAssistantOpen(!assistantOpen)}
              >
                <Sparkles size={16} />
                <span>Ask Orbit</span>
              </button>
            </div>
          </header>
          <div className="workspace-body">
            <main className="page-content" id="main-content">
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/projects" element={<Projects />} />
                <Route path="/tasks" element={<Tasks />} />
                <Route
                  path="/knowledge"
                  element={
                    <Suspense
                      fallback={<p className="page">Loading knowledge…</p>}
                    >
                      <Knowledge />
                    </Suspense>
                  }
                />
                <Route path="/support" element={<Support />} />
                <Route path="/approvals" element={<Approvals />} />
                <Route path="/activity" element={<AgentActivity />} />
                <Route
                  path="*"
                  element={
                    <Empty
                      icon={<Search />}
                      title="Page not found"
                      detail="Return to your workspace overview."
                    >
                      <button
                        className="button primary"
                        onClick={() => navigate("/")}
                      >
                        Go to overview
                      </button>
                    </Empty>
                  }
                />
              </Routes>
              <footer className="page-footer">
                <span>
                  <img src="/orbit.svg" alt="" />A clear view. A better way to
                  work.
                </span>
                <span>Northstar × Orbit</span>
              </footer>
            </main>
            {assistantOpen && (
              <Assistant
                prompt={assistantPrompt}
                onClose={() => setAssistantOpen(false)}
                onPromptConsumed={() => setAssistantPrompt(null)}
              />
            )}
          </div>
        </div>
        {taskModal && (
          <Modal
            title={taskModal.task ? taskModal.task.key : "Create a task"}
            subtitle={
              taskModal.task
                ? "Keep the details clear and the work moving."
                : "A small step toward the next big thing."
            }
            onClose={() => setTaskModal(null)}
          >
            <TaskForm
              task={taskModal.task}
              projectId={taskModal.projectId}
              onClose={() => setTaskModal(null)}
            />
          </Modal>
        )}
        {searchOpen && <SearchModal onClose={() => setSearchOpen(false)} />}
        <div
          className={`toast ${toast ? "visible" : ""}`}
          role="status"
          aria-hidden={!toast}
        >
          <CheckCheck size={17} />
          {toast}
          <button
            aria-label="Dismiss notification"
            tabIndex={toast ? 0 : -1}
            onClick={() => setToast("")}
          >
            <X size={15} />
          </button>
        </div>
      </div>
    </WorkspaceContext.Provider>
  );
}

function SearchModal({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const { data, editTask } = useWorkspace();
  const navigate = useNavigate();
  const text = query.toLowerCase();
  const tasks = data.tasks
    .filter((t) => `${t.title} ${t.key}`.toLowerCase().includes(text))
    .slice(0, 5);
  const documents = data.documents
    .filter((d) => `${d.title} ${d.content}`.toLowerCase().includes(text))
    .slice(0, 3);
  const projects = data.projects
    .filter((p) => p.name.toLowerCase().includes(text))
    .slice(0, 3);
  return (
    <Modal title="Search your workspace" onClose={onClose}>
      <div className="search-dialog">
        <div className="search-input-wrap">
          <Search size={19} />
          <input
            autoFocus
            aria-label="Search workspace"
            placeholder="Find tasks, projects, or knowledge…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd>esc</kbd>
        </div>
        {tasks.length + documents.length + projects.length === 0 && (
          <Empty
            icon={<Search />}
            title="No matches yet"
            detail="Try another keyword or task ID."
          />
        )}
        {projects.length > 0 && (
          <div className="search-group">
            <span className="field-label">PROJECTS</span>
            {projects.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  navigate(`/tasks?project=${p.id}`);
                  onClose();
                }}
              >
                <FolderKanban size={17} />
                <span>{p.name}</span>
                <ChevronRight size={14} />
              </button>
            ))}
          </div>
        )}
        {tasks.length > 0 && (
          <div className="search-group">
            <span className="field-label">TASKS</span>
            {tasks.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  onClose();
                  editTask(t);
                }}
              >
                <ListTodo size={17} />
                <span>
                  <small>{t.key}</small>
                  {t.title}
                </span>
                <ChevronRight size={14} />
              </button>
            ))}
          </div>
        )}
        {documents.length > 0 && (
          <div className="search-group">
            <span className="field-label">KNOWLEDGE</span>
            {documents.map((d) => (
              <button
                key={d.id}
                onClick={() => {
                  navigate(`/knowledge?doc=${d.id}`);
                  onClose();
                }}
              >
                <BookOpen size={17} />
                <span>{d.title}</span>
                <ChevronRight size={14} />
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
