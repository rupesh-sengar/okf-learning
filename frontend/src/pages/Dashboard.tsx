import {
  Activity,
  CalendarDays,
  Check,
  CircleCheck,
  FolderKanban,
  ListTodo,
  Plus,
  Sparkles,
  Sun,
  TriangleAlert,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useWorkspace } from "../context";
import { Avatar, overdue, relativeTime } from "../ui";
import ProjectCard from "./ProjectCard";

export default function Dashboard() {
  const { data, editTask, ask, writable } = useWorkspace();
  const summary = data.summary;
  const percent = summary.total_tasks
    ? Math.round((summary.completed_tasks / summary.total_tasks) * 100)
    : 0;
  const attention = data.tasks
    .filter(
      (t) => overdue(t) || (t.priority === "urgent" && t.status !== "done"),
    )
    .slice(0, 3);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    return d;
  });
  const completions = days.map(
    (d) =>
      data.tasks.filter(
        (t) =>
          t.completed_at &&
          new Date(t.completed_at).toDateString() === d.toDateString(),
      ).length,
  );
  const maximum = Math.max(...completions, 3);
  const coords = completions.map((n, i) => [
    35 + i * 61,
    137 - (n / maximum) * 108,
  ]);
  const line = coords
    .map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x} ${y}`)
    .join(" ");
  const greeting =
    new Date().getHours() < 12
      ? "Good morning"
      : new Date().getHours() < 17
        ? "Good afternoon"
        : "Good evening";
  return (
    <div className="page dashboard-page">
      <div className="page-heading dashboard-heading">
        <div>
          <div className="eyebrow">
            <Sun size={14} />
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </div>
          <h1>
            {greeting}, {data.user.name.split(" ")[0]}
            <span className="greeting-dot">.</span>
          </h1>
          <p>Here's how things are moving at {data.workspace.name}.</p>
        </div>
        {writable && (
          <button className="button primary" onClick={() => editTask()}>
            <Plus size={16} />
            Create task
          </button>
        )}
      </div>
      <div className="metrics-grid">
        {[
          {
            label: "Active projects",
            value: summary.active_projects,
            detail: "Ideas moving forward",
            icon: FolderKanban,
            tone: "purple",
            path: "/projects",
          },
          {
            label: "Tasks in motion",
            value: summary.active_tasks,
            detail: `${summary.completed_tasks} completed across projects`,
            icon: ListTodo,
            tone: "blue",
            path: "/tasks",
          },
          {
            label: "Needs attention",
            value: summary.overdue_tasks,
            detail: "Overdue tasks to follow up",
            icon: TriangleAlert,
            tone: "orange",
            path: "/tasks?overdue=true",
          },
          {
            label: "Completion rate",
            value: `${percent}%`,
            detail: `${summary.completed_tasks} of ${summary.total_tasks} tasks complete`,
            icon: CircleCheck,
            tone: "green",
            path: "/tasks?status=done",
          },
        ].map((metric) => (
          <Link to={metric.path} className="metric-card" key={metric.label}>
            <div className="metric-top">
              <span>{metric.label}</span>
              <span className={`metric-icon ${metric.tone}`}>
                <metric.icon size={17} />
              </span>
            </div>
            <strong className="metric-value">
              {typeof metric.value === "number"
                ? String(metric.value).padStart(2, "0")
                : metric.value}
            </strong>
            <span className="metric-detail">{metric.detail}</span>
          </Link>
        ))}
      </div>
      <div className="dashboard-middle">
        <section className="panel progress-panel">
          <div className="panel-heading">
            <div>
              <h2>A little progress, every day</h2>
              <p>Tasks completed over the last 7 days</p>
            </div>
            <span className="chart-total">
              {completions.reduce((a, b) => a + b, 0)}
              <small>completed</small>
            </span>
          </div>
          <svg
            viewBox="0 0 430 180"
            className="progress-chart"
            role="img"
            aria-label={`Completed tasks over the last seven days: ${completions.join(", ")}`}
          >
            <defs>
              <linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#348570" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#348570" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 1, 2, 3].map((i) => (
              <g key={i}>
                <line
                  x1="35"
                  y1={137 - i * 36}
                  x2="412"
                  y2={137 - i * 36}
                  stroke="#edf0ee"
                  strokeDasharray="3 5"
                />
                <text x="8" y={141 - i * 36} className="chart-label">
                  {Math.round((i / 3) * maximum)}
                </text>
              </g>
            ))}
            <path d={`${line} L 401 143 L 35 143 Z`} fill="url(#chart-fill)" />
            <path
              d={line}
              fill="none"
              stroke="#2d826c"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {coords.map(([x, y], i) => (
              <g key={i}>
                <circle
                  cx={x}
                  cy={y}
                  r="3.5"
                  fill="white"
                  stroke="#2d826c"
                  strokeWidth="2"
                />
                <text x={x} y="171" textAnchor="middle" className="chart-label">
                  {days[i].toLocaleDateString(undefined, { weekday: "short" })}
                </text>
              </g>
            ))}
          </svg>
          <div className="chart-footnote">
            <span className="green-dot" />
            Small steps add up. Keep going.
          </div>
        </section>
        <section className="panel attention-panel">
          <div className="panel-heading">
            <div>
              <h2>On your radar</h2>
              <p>A few things worth a closer look</p>
            </div>
            <span className="soft-icon">
              <CalendarDays size={18} />
            </span>
          </div>
          <div className="attention-list">
            {attention.length ? (
              attention.map((t) => (
                <button
                  className="attention-item"
                  key={t.id}
                  onClick={() => editTask(t)}
                >
                  <span className="task-ring" />
                  <div>
                    <span>{t.title}</span>
                    <small>
                      <span className="overdue-text">
                        {overdue(t) ? "Overdue" : "Urgent"}
                      </span>
                      <span>·</span>
                      {t.key}
                    </small>
                  </div>
                  <Avatar
                    user={data.users.find((u) => u.id === t.assignee_id)}
                    small
                  />
                </button>
              ))
            ) : (
              <div className="all-clear">
                <CircleCheck size={24} />
                <p>All clear. Nothing overdue.</p>
              </div>
            )}
          </div>
          <button
            className="radar-assistant"
            onClick={() => ask("Find overdue tasks and propose follow-ups")}
          >
            <Sparkles size={15} />
            <span>Let Orbit help you follow up</span>
          </button>
        </section>
      </div>
      <section className="projects-section">
        <div className="section-heading">
          <div>
            <h2>
              Your projects
              <span className="count-bubble">{data.projects.length}</span>
            </h2>
            <p>The bigger picture, one project at a time.</p>
          </div>
          <Link to="/projects" className="text-link">
            View all projects
          </Link>
        </div>
        <div className="project-grid">
          {data.projects.slice(0, 4).map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}
        </div>
      </section>
      <section className="panel dashboard-activity">
        <div className="panel-heading">
          <div>
            <h2>Around the workspace</h2>
            <p>The latest from your team</p>
          </div>
          <Activity size={18} className="muted" />
        </div>
        {data.activities.slice(0, 4).map((a) => {
          const user = data.users.find((u) => u.id === a.actor_id);
          return (
            <div className="activity-row" key={a.id}>
              <Avatar user={user} small />
              <div>
                <strong>{user?.name.split(" ")[0]}</strong> {a.summary}
              </div>
              <time>{relativeTime(a.created_at)}</time>
            </div>
          );
        })}
        {!data.activities.length && (
          <p className="muted padded">Your team's updates will appear here.</p>
        )}
        <Link to="/activity" className="activity-footer">
          <Check size={14} />
          Everything in one shared view
        </Link>
      </section>
    </div>
  );
}
