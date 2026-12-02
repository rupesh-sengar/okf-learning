import { useState } from "react";
import {
  ChevronDown,
  LifeBuoy,
  LoaderCircle,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { useWorkspace } from "../context";
import { patch, post } from "../api";
import { Badge, Empty, Modal, Priority, dateLabel } from "../ui";

export default function Support() {
  const { data, writable, refresh, notify, ask } = useWorkspace();
  const [filter, setFilter] = useState("active");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [create, setCreate] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const tickets = data.tickets.filter(
    (t) =>
      (filter === "all" ||
        (filter === "active"
          ? t.status !== "resolved"
          : t.status === "resolved")) &&
      `${t.subject} ${t.customer} ${t.key}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">EVERY CONVERSATION MATTERS</div>
          <h1>
            A little closer to customers<span className="greeting-dot">.</span>
          </h1>
          <p>Turn customer questions into thoughtful, connected action.</p>
        </div>
        {writable && (
          <button className="button primary" onClick={() => setCreate(true)}>
            <Plus size={16} />
            New ticket
          </button>
        )}
      </div>
      <div className="support-summary">
        <div>
          <span className="support-summary-icon">
            <LifeBuoy size={21} />
          </span>
          <div>
            <strong>
              {data.summary.open_tickets} conversations in progress
            </strong>
            <p>Every open ticket is a chance to make someone's day better.</p>
          </div>
        </div>
        <button
          className="button"
          onClick={() => ask("Summarize our open support tickets")}
        >
          <Sparkles size={15} />
          Get a summary
        </button>
      </div>
      <div className="page-tabs">
        {[
          ["active", "Open conversations"],
          ["resolved", "Resolved"],
          ["all", "All tickets"],
        ].map(([value, label]) => (
          <button
            key={value}
            className={filter === value ? "active" : ""}
            onClick={() => setFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="filter-bar">
        <div className="search-input-wrap">
          <Search size={16} />
          <input
            aria-label="Search support"
            placeholder="Search conversations…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <span className="muted">{tickets.length} conversations</span>
      </div>
      <div className="ticket-list">
        {tickets.map((t) => (
          <article
            className={`ticket-card panel ${selected === t.id ? "expanded" : ""}`}
            key={t.id}
          >
            <button
              className="ticket-main"
              onClick={() => setSelected(selected === t.id ? null : t.id)}
              aria-expanded={selected === t.id}
            >
              <span className="customer-avatar">{t.customer[0]}</span>
              <div className="ticket-title">
                <span className="task-key">
                  {t.key}
                  <span>·</span>
                  {t.customer}
                </span>
                <h3>{t.subject}</h3>
                <p>{t.description}</p>
              </div>
              <div className="ticket-labels">
                <Priority value={t.priority} />
                <Badge value={t.status} />
              </div>
              <ChevronDown size={16} />
            </button>
            {selected === t.id && (
              <div className="ticket-detail">
                <div>
                  <span className="field-label">CONNECTED PROJECT</span>
                  <p>
                    {data.projects.find((p) => p.id === t.project_id)?.name ||
                      "No connected project"}
                  </p>
                </div>
                <div>
                  <span className="field-label">OPENED</span>
                  <p>{dateLabel(t.created_at)}</p>
                </div>
                <label>
                  Ticket status
                  <select
                    aria-label={`Status for ${t.key}`}
                    value={t.status}
                    disabled={!writable || busy === t.id}
                    onChange={async (e) => {
                      setBusy(t.id);
                      try {
                        await patch(`/tickets/${t.id}`, {
                          expected_version: t.version,
                          status: e.target.value,
                        });
                        await refresh();
                        notify("Conversation updated");
                      } catch (e) {
                        notify((e as Error).message);
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In progress</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </label>
              </div>
            )}
          </article>
        ))}
      </div>
      {!tickets.length && (
        <div className="panel">
          <Empty
            icon={<LifeBuoy size={28} />}
            title="A quiet inbox"
            detail="No conversations match this view."
          />
        </div>
      )}
      {create && (
        <Modal
          title="Start a conversation"
          subtitle="Connect a customer issue to the right work."
          onClose={() => setCreate(false)}
        >
          <TicketForm onClose={() => setCreate(false)} />
        </Modal>
      )}
    </div>
  );
}

function TicketForm({ onClose }: { onClose: () => void }) {
  const { data, refresh, notify } = useWorkspace();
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
          await post("/tickets", {
            ...Object.fromEntries(form),
            project_id: form.get("project_id") || null,
          });
          await refresh();
          notify("A new conversation, ready for your team.");
          onClose();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setPending(false);
        }
      }}
    >
      <label>
        Subject
        <input
          name="subject"
          required
          maxLength={240}
          placeholder="How can we help?"
        />
      </label>
      <label>
        Customer
        <input
          name="customer"
          required
          maxLength={160}
          placeholder="Customer or company name"
        />
      </label>
      <label>
        Description
        <textarea
          name="description"
          required
          rows={4}
          placeholder="What's happening?"
        />
      </label>
      <div className="form-row">
        <label>
          Project
          <select name="project_id">
            <option value="">No project</option>
            {data.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select name="priority" defaultValue="medium">
            <option>low</option>
            <option>medium</option>
            <option>high</option>
            <option>urgent</option>
          </select>
        </label>
      </div>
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
          {pending && <LoaderCircle size={15} className="spin" />}Create ticket
        </button>
      </div>
    </form>
  );
}
