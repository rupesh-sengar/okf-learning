import { useState } from "react";
import { FolderKanban, LoaderCircle, Plus } from "lucide-react";
import { useWorkspace } from "../context";
import { post } from "../api";
import { Empty, Modal } from "../ui";
import ProjectCard from "./ProjectCard";

export default function Projects() {
  const { data, writable } = useWorkspace();
  const [create, setCreate] = useState(false);
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">THE BIGGER PICTURE</div>
          <h1>
            Good ideas, going places<span className="greeting-dot">.</span>
          </h1>
          <p>Keep the context close and your team connected.</p>
        </div>
        {writable && (
          <button className="button primary" onClick={() => setCreate(true)}>
            <Plus size={16} />
            New project
          </button>
        )}
      </div>
      <div className="section-heading">
        <h2>
          All projects
          <span className="count-bubble">{data.projects.length}</span>
        </h2>
        <span className="muted">A shared view of what's moving</span>
      </div>
      <div className="project-grid projects-full">
        {data.projects.map((p) => (
          <ProjectCard key={p.id} project={p} />
        ))}
      </div>
      {!data.projects.length && (
        <Empty
          icon={<FolderKanban />}
          title="Make space for your next idea"
          detail="Create a project to bring your team's work together."
        />
      )}
      {create && (
        <Modal
          title="Start something good"
          subtitle="Give your next project a home."
          onClose={() => setCreate(false)}
        >
          <ProjectForm onClose={() => setCreate(false)} />
        </Modal>
      )}
    </div>
  );
}

function ProjectForm({ onClose }: { onClose: () => void }) {
  const { refresh, notify } = useWorkspace();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="record-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        setPending(true);
        setError("");
        try {
          await post("/projects", {
            name: form.get("name"),
            code: form.get("code"),
            description: form.get("description"),
            due_date: form.get("due_date") || null,
            color: form.get("color"),
          });
          await refresh();
          notify("Your new project is ready.");
          onClose();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setPending(false);
        }
      }}
    >
      <label>
        Project name
        <input
          name="name"
          required
          maxLength={160}
          placeholder="Something worth building"
        />
      </label>
      <div className="form-row">
        <label>
          Project code
          <input
            name="code"
            required
            minLength={2}
            maxLength={10}
            pattern="[A-Z][A-Z0-9]+"
            placeholder="e.g. NEW"
            onChange={(e) => {
              e.target.value = e.target.value.toUpperCase();
            }}
          />
        </label>
        <label>
          Project color
          <input name="color" type="color" defaultValue="#7264c4" />
        </label>
      </div>
      <label>
        Description
        <textarea
          name="description"
          rows={4}
          placeholder="What's the bigger picture?"
        />
      </label>
      <label>
        Target date
        <input name="due_date" type="date" />
      </label>
      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}
      <div className="form-footer">
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button className="button primary" disabled={pending}>
          {pending && <LoaderCircle size={15} className="spin" />}Create project
        </button>
      </div>
    </form>
  );
}
