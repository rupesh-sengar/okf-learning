import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Braces,
  Clock3,
  Code2,
  LoaderCircle,
  Play,
  ShieldCheck,
} from "lucide-react";
import { api, post } from "../api";
import { useWorkspace } from "../context";
import type { Tool } from "../types";
import { Avatar, Badge, Empty, Modal, relativeTime } from "../ui";

export default function AgentActivity() {
  const { data } = useWorkspace();
  const [tab, setTab] = useState("calls");
  const [selected, setSelected] = useState<Tool | null>(null);
  const tools = useQuery({
    queryKey: ["tools"],
    queryFn: () => api<Tool[]>("/tools"),
  });
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">SEE HOW THE WORK HAPPENS</div>
          <h1>
            Every action, in the open<span className="greeting-dot">.</span>
          </h1>
          <p>
            Follow the tools, inspect the context, and learn how your agent
            works.
          </p>
        </div>
        <span className="pill">
          <Code2 size={15} />
          {tools.data?.length || 0} connected tools
        </span>
      </div>
      <div className="agent-metrics">
        <div>
          <span>Tool calls</span>
          <strong>{data.tool_calls.length}</strong>
        </div>
        <div>
          <span>Awaiting approval</span>
          <strong>
            {data.proposals.filter((p) => p.status === "pending").length}
          </strong>
        </div>
        <div>
          <span>Audit events</span>
          <strong>{data.summary.audit_events ?? data.activities.length}</strong>
        </div>
        <div>
          <span>Assistant mode</span>
          <strong className="mode-value">{data.assistant_mode}</strong>
        </div>
      </div>
      <div className="page-tabs">
        {[
          ["calls", "Tool calls"],
          ["audit", "Audit log"],
          ["tools", "Tool catalog"],
        ].map(([value, label]) => (
          <button
            key={value}
            className={tab === value ? "active" : ""}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "calls" && (
        <div className="trace-list">
          {data.tool_calls.map((t) => (
            <details className="trace-card panel" key={t.id}>
              <summary>
                <span className="trace-icon">
                  <Braces size={18} />
                </span>
                <div>
                  <strong>{t.name}</strong>
                  <small>
                    {data.users.find((u) => u.id === t.actor_id)?.name} ·{" "}
                    {relativeTime(t.created_at)}
                  </small>
                </div>
                <span className="trace-time">
                  <Clock3 size={13} />
                  {t.duration_ms} ms
                </span>
                <Badge value={t.status} />
              </summary>
              <div className="trace-body">
                <div>
                  <span className="field-label">INPUT</span>
                  <pre>{JSON.stringify(t.arguments, null, 2)}</pre>
                </div>
                <div>
                  <span className="field-label">OUTPUT</span>
                  <pre>{JSON.stringify(t.result, null, 2)}</pre>
                </div>
                <span className="trace-id">Trace {t.id}</span>
              </div>
            </details>
          ))}
          {!data.tool_calls.length && (
            <div className="panel">
              <Empty
                icon={<Braces size={30} />}
                title="The story behind every answer"
                detail="Ask Orbit a question or run a tool from the catalog. Its inputs, outputs, and timing will appear here."
              />
            </div>
          )}
        </div>
      )}
      {tab === "audit" && (
        <div className="panel audit-list">
          {data.activities.map((a) => (
            <details className="audit-event" key={a.id}>
              <summary>
                <Avatar
                  user={data.users.find((u) => u.id === a.actor_id)}
                  small
                />
                <div>
                  <strong>
                    {data.users.find((u) => u.id === a.actor_id)?.name}
                  </strong>
                  <span>{a.summary}</span>
                </div>
                <code>{a.action}</code>
                <time>{relativeTime(a.created_at)}</time>
              </summary>
              <pre>{JSON.stringify(a.details, null, 2)}</pre>
            </details>
          ))}
          {!data.activities.length && (
            <Empty
              icon={<Activity />}
              title="A fresh start"
              detail="Workspace activity will appear here."
            />
          )}
        </div>
      )}
      {tab === "tools" && (
        <div className="tool-grid">
          {tools.isPending && <p>Loading tools…</p>}
          {tools.isError && (
            <div className="error-message">{tools.error.message}</div>
          )}
          {tools.data?.map((t) => (
            <article className="tool-card panel" key={t.name}>
              <div className="tool-card-heading">
                <Code2 size={20} />
                {t.requires_approval ? (
                  <span className="tool-policy write">
                    <ShieldCheck size={12} />
                    Approval required
                  </span>
                ) : (
                  <span className="tool-policy">Read only</span>
                )}
              </div>
              <h3>{t.name}</h3>
              <p>{t.description}</p>
              <div className="tool-card-bottom">
                <details>
                  <summary>Input schema</summary>
                  <pre>{JSON.stringify(t.parameters, null, 2)}</pre>
                </details>
                <button className="button" onClick={() => setSelected(t)}>
                  <Play size={13} />
                  Run tool
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {selected && (
        <Modal
          title={selected.name}
          subtitle={selected.description}
          onClose={() => setSelected(null)}
        >
          <ToolRunner tool={selected} />
        </Modal>
      )}
    </div>
  );
}

function ToolRunner({ tool }: { tool: Tool }) {
  const { refresh } = useWorkspace();
  const [args, setArgs] = useState("{}");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<unknown>(null);
  const [error, setError] = useState("");
  return (
    <form
      className="record-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        setPending(true);
        try {
          const parsed = JSON.parse(args);
          if (
            parsed === null ||
            Array.isArray(parsed) ||
            typeof parsed !== "object"
          )
            throw new Error("Arguments must be a JSON object.");
          setResult(
            await post(`/tools/${tool.name}/execute`, { arguments: parsed }),
          );
          await refresh();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setPending(false);
        }
      }}
    >
      <label>
        Arguments (JSON)
        <textarea
          className="code-input"
          rows={8}
          value={args}
          onChange={(e) => setArgs(e.target.value)}
          spellCheck={false}
        />
      </label>
      <details className="schema-hint">
        <summary>View input schema</summary>
        <pre>{JSON.stringify(tool.parameters, null, 2)}</pre>
      </details>
      {tool.requires_approval && (
        <p className="tool-run-note">
          <ShieldCheck size={15} />
          This creates a proposal for review in Approvals.
        </p>
      )}
      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}
      {result !== null && (
        <div className="tool-output">
          <span className="field-label">RESULT</span>
          <pre>{JSON.stringify(result, null, 2)}</pre>
        </div>
      )}
      <div className="form-footer">
        <button className="button primary" disabled={pending}>
          {pending ? (
            <LoaderCircle size={15} className="spin" />
          ) : (
            <Play size={15} />
          )}
          Run tool
        </button>
      </div>
    </form>
  );
}
