import { CalendarDays, FolderKanban } from "lucide-react";
import { Link } from "react-router-dom";
import { useWorkspace } from "../context";
import type { Project } from "../types";
import { Avatar, Badge, dateLabel } from "../ui";

export default function ProjectCard({ project }: { project: Project }) {
  const { data } = useWorkspace();
  const tasks = data.tasks.filter((t) => t.project_id === project.id);
  const completed = tasks.filter((t) => t.status === "done").length;
  const percent = tasks.length
    ? Math.round((completed / tasks.length) * 100)
    : 0;
  const members = data.users.filter((u) =>
    tasks.some((t) => t.assignee_id === u.id),
  );
  return (
    <Link to={`/tasks?project=${project.id}`} className="project-card">
      <div className="project-card-top">
        <span
          className="project-icon"
          style={{ background: `${project.color}14`, color: project.color }}
        >
          <FolderKanban size={21} />
        </span>
        <Badge value={project.status} />
      </div>
      <h3>{project.name}</h3>
      <p>{project.description}</p>
      <div className="project-progress-label">
        <span>
          {completed} of {tasks.length} tasks
        </span>
        <strong>{percent}%</strong>
      </div>
      <div className="progress-track">
        <span style={{ width: `${percent}%`, background: project.color }} />
      </div>
      <div className="project-card-bottom">
        <div className="avatar-stack">
          {members.slice(0, 3).map((u) => (
            <Avatar user={u} small key={u.id} />
          ))}
        </div>
        <span>
          <CalendarDays size={13} />
          {dateLabel(project.due_date)}
        </span>
      </div>
    </Link>
  );
}
