import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CalendarDays,
  Check,
  Columns3,
  List,
  ListTodo,
  LoaderCircle,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { useWorkspace } from "../context";
import { patch, post } from "../api";
import type { Task } from "../types";
import {
  Avatar,
  Badge,
  Empty,
  Priority,
  STATUS,
  dateLabel,
  overdue,
} from "../ui";

export default function Tasks() {
  const { data, editTask, writable, refresh, notify } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState("list");
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("");
  const [mine, setMine] = useState(false);
  const [updating, setUpdating] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const projectId = params.get("project") || "";
  const status = params.get("status") || "";
  const onlyOverdue = params.get("overdue") === "true";
  const project = data.projects.find((p) => p.id === projectId);
  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };
  const tasks = data.tasks.filter(
    (t) =>
      (!projectId || t.project_id === projectId) &&
      (!status || t.status === status) &&
      (!priority || t.priority === priority) &&
      (!mine || t.assignee_id === data.user.id) &&
      (!onlyOverdue || overdue(t)) &&
      `${t.title} ${t.key}`.toLowerCase().includes(search.toLowerCase()),
  );
  useEffect(
    () => setPageIndex(0),
    [projectId, status, priority, mine, onlyOverdue, search],
  );
  const currentPage = Math.min(
    pageIndex,
    Math.max(0, Math.ceil(tasks.length / 50) - 1),
  );
  const visibleTasks = tasks.slice(currentPage * 50, (currentPage + 1) * 50);
  async function toggle(task: Task) {
    if (!writable || updating) return;
    setUpdating(task.id);
    try {
      await patch(`/tasks/${task.id}`, {
        expected_version: task.version,
        status: task.status === "done" ? "todo" : "done",
      });
      await refresh();
      notify(
        task.status === "done"
          ? "Task reopened"
          : "One more task complete. Nice work.",
      );
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setUpdating(null);
    }
  }
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">MAKE THE NEXT MOVE</div>
          <h1>
            {project?.name || "A place for every task"}
            <span className="greeting-dot">.</span>
          </h1>
          <p>
            {project?.description ||
              "From the first idea to the final detail. Keep work moving."}
          </p>
        </div>
        {writable && (
          <button
            className="button primary"
            onClick={() => editTask(undefined, projectId)}
          >
            <Plus size={16} />
            Create task
          </button>
        )}
      </div>
      <div className="page-tabs">
        <button
          className={!mine ? "active" : ""}
          onClick={() => setMine(false)}
        >
          All tasks<span>{data.tasks.length}</span>
        </button>
        <button className={mine ? "active" : ""} onClick={() => setMine(true)}>
          Assigned to me
          <span>
            {data.tasks.filter((t) => t.assignee_id === data.user.id).length}
          </span>
        </button>
        <div className="view-toggle">
          <button
            className={view === "list" ? "selected" : ""}
            onClick={() => setView("list")}
            aria-label="List view"
          >
            <List size={17} />
          </button>
          <button
            className={view === "board" ? "selected" : ""}
            onClick={() => setView("board")}
            aria-label="Board view"
          >
            <Columns3 size={17} />
          </button>
        </div>
      </div>
      <div className="filter-bar">
        <div className="search-input-wrap">
          <Search size={16} />
          <input
            aria-label="Search tasks"
            placeholder="Search tasks…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          aria-label="Filter by project"
          value={projectId}
          onChange={(e) => setFilter("project", e.target.value)}
        >
          <option value="">All projects</option>
          {data.projects.map((p) => (
            <option value={p.id} key={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => setFilter("status", e.target.value)}
        >
          <option value="">All statuses</option>
          {["todo", "in_progress", "in_review", "done"].map((s) => (
            <option value={s} key={s}>
              {STATUS[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by priority"
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
        >
          <option value="">All priorities</option>
          {["urgent", "high", "medium", "low"].map((s) => (
            <option value={s} key={s}>
              {s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
        <button
          className={`button filter-overdue ${onlyOverdue ? "pressed" : ""}`}
          onClick={() => setFilter("overdue", onlyOverdue ? "" : "true")}
        >
          <SlidersHorizontal size={14} />
          Overdue
        </button>
      </div>
      {tasks.length === 0 ? (
        <div className="panel">
          <Empty
            icon={<ListTodo size={28} />}
            title="A little room for what's next"
            detail="No tasks match these filters. Adjust your view or create a new task."
          >
            {writable && (
              <button
                className="button primary"
                onClick={() => editTask(undefined, projectId)}
              >
                <Plus size={15} />
                Create task
              </button>
            )}
          </Empty>
        </div>
      ) : view === "list" ? (
        <div className="task-table panel">
          <div className="task-table-header">
            <span>Task name</span>
            <span>Status</span>
            <span>Priority</span>
            <span>Due date</span>
            <span>Owner</span>
          </div>
          {visibleTasks.map((t) => (
            <div
              className={`task-table-row ${t.status === "done" ? "completed" : ""}`}
              key={t.id}
            >
              <div className="task-name-cell">
                <button
                  className={`task-checkbox ${t.status === "done" ? "checked" : ""}`}
                  aria-label={`${t.status === "done" ? "Reopen" : "Complete"} ${t.key}`}
                  disabled={!writable || updating === t.id}
                  onClick={() => toggle(t)}
                >
                  {updating === t.id ? (
                    <LoaderCircle size={12} className="spin" />
                  ) : t.status === "done" ? (
                    <Check size={12} />
                  ) : null}
                </button>
                <button
                  className="task-title-button"
                  aria-label={`${t.key}: ${t.title}`}
                  onClick={() => editTask(t)}
                >
                  <span className="task-key">{t.key}</span>
                  <span>{t.title}</span>
                  <small>
                    {data.projects.find((p) => p.id === t.project_id)?.name}
                  </small>
                </button>
              </div>
              <Badge value={t.status} />
              <Priority value={t.priority} />
              <span className={`task-date ${overdue(t) ? "overdue-text" : ""}`}>
                <CalendarDays size={13} />
                {dateLabel(t.due_date)}
              </span>
              <Avatar
                user={data.users.find((u) => u.id === t.assignee_id)}
                small
              />
            </div>
          ))}
          <div className="table-footer">
            <span>
              Showing {currentPage * 50 + 1}–
              {Math.min((currentPage + 1) * 50, tasks.length)} of{" "}
              {tasks.length.toLocaleString()} tasks
            </span>
            <div className="table-page-controls">
              <button
                className="button"
                disabled={currentPage === 0}
                onClick={() => setPageIndex(currentPage - 1)}
              >
                Previous
              </button>
              <span>
                Page {currentPage + 1} of {Math.ceil(tasks.length / 50)}
              </span>
              <button
                className="button"
                disabled={(currentPage + 1) * 50 >= tasks.length}
                onClick={() => setPageIndex(currentPage + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="kanban">
          {["todo", "in_progress", "in_review", "done"].map((s) => (
            <section className={`kanban-column ${s}`} key={s}>
              <div className="kanban-heading">
                <Badge value={s} />
                <span>{tasks.filter((t) => t.status === s).length}</span>
                {writable && (
                  <button
                    className="icon-button"
                    aria-label={`Add task to ${STATUS[s]}`}
                    onClick={() => editTask(undefined, projectId)}
                  >
                    <Plus size={15} />
                  </button>
                )}
              </div>
              {tasks
                .filter((t) => t.status === s)
                .map((t) => (
                  <button
                    className="kanban-card"
                    key={t.id}
                    onClick={() => editTask(t)}
                  >
                    <span className="task-key">{t.key}</span>
                    <h3>{t.title}</h3>
                    <div className="kanban-tags">
                      {t.tags.map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                    </div>
                    <div className="kanban-card-bottom">
                      <Priority value={t.priority} />
                      <Avatar
                        user={data.users.find((u) => u.id === t.assignee_id)}
                        small
                      />
                    </div>
                    <span
                      className={`kanban-date ${overdue(t) ? "overdue-text" : ""}`}
                    >
                      <CalendarDays size={12} />
                      {dateLabel(t.due_date)}
                    </span>
                  </button>
                ))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export function TaskForm({
  task,
  projectId,
  onClose,
}: {
  task?: Task;
  projectId?: string;
  onClose: () => void;
}) {
  const { data, refresh, notify, writable } = useWorkspace();
  const [title, setTitle] = useState(task?.title || "");
  const [description, setDescription] = useState(task?.description || "");
  const [project, setProject] = useState(
    task?.project_id || projectId || data.projects[0]?.id || "",
  );
  const [status, setStatus] = useState(task?.status || "todo");
  const [priority, setPriority] = useState(task?.priority || "medium");
  const [assignee, setAssignee] = useState(task?.assignee_id || "");
  const [dueDate, setDueDate] = useState(task?.due_date || "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="record-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        setError("");
        try {
          const body = {
            title,
            description,
            status,
            priority,
            assignee_id: assignee || null,
            due_date: dueDate || null,
          };
          if (task)
            await patch(`/tasks/${task.id}`, {
              ...body,
              expected_version: task.version,
            });
          else await post("/tasks", { ...body, project_id: project });
          await refresh();
          notify(task ? "Task updated" : "A new task, ready to go.");
          onClose();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setPending(false);
        }
      }}
    >
      <label>
        Task title
        <input
          required
          maxLength={240}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What needs to happen?"
          disabled={!writable}
        />
      </label>
      <label>
        Description
        <textarea
          rows={5}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="A little context goes a long way…"
          disabled={!writable}
        />
      </label>
      <div className="form-row">
        <label>
          Project
          <select
            required
            value={project}
            onChange={(e) => setProject(e.target.value)}
            disabled={!!task || !writable}
          >
            {data.projects.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Assigned to
          <select
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            disabled={!writable}
          >
            <option value="">Unassigned</option>
            {data.users.map((u) => (
              <option value={u.id} key={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="form-row">
        <label>
          Status
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            disabled={!writable}
          >
            {["todo", "in_progress", "in_review", "done"].map((s) => (
              <option value={s} key={s}>
                {STATUS[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            disabled={!writable}
          >
            {["low", "medium", "high", "urgent"].map((s) => (
              <option value={s} key={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Due date
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          disabled={!writable}
        />
      </label>
      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}
      <div className="form-footer">
        <button type="button" className="button" onClick={onClose}>
          {writable ? "Cancel" : "Close"}
        </button>
        {writable && (
          <button className="button primary" disabled={pending || !project}>
            {pending && <LoaderCircle size={15} className="spin" />}
            {task ? "Save changes" : "Create task"}
          </button>
        )}
      </div>
    </form>
  );
}
