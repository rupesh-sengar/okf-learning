import { useState } from "react";
import {
  Check,
  Clock3,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useWorkspace } from "../context";
import { post } from "../api";
import type { Proposal } from "../types";
import { Avatar, Badge, Empty, relativeTime } from "../ui";

export default function Approvals() {
  const { data, ask } = useWorkspace();
  const [tab, setTab] = useState("pending");
  const proposals = data.proposals.filter((p) =>
    tab === "pending" ? p.status === "pending" : p.status !== "pending",
  );
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOU MAKE THE CALL</div>
          <h1>
            A helping hand. Your control<span className="greeting-dot">.</span>
          </h1>
          <p>Review what Orbit proposes before anything changes.</p>
        </div>
        <span className="pill">
          <ShieldCheck size={15} />
          Human approval required
        </span>
      </div>
      <div className="approval-explainer">
        <span className="approval-explainer-icon">
          <ShieldCheck size={24} />
        </span>
        <div>
          <h3>Thoughtful automation starts with trust.</h3>
          <p>
            Every assistant action waits here for an owner or manager. Review
            the details, then approve or decline.
          </p>
        </div>
      </div>
      <div className="page-tabs">
        <button
          className={tab === "pending" ? "active" : ""}
          onClick={() => setTab("pending")}
        >
          Needs your review
          <span>
            {data.proposals.filter((p) => p.status === "pending").length}
          </span>
        </button>
        <button
          className={tab === "history" ? "active" : ""}
          onClick={() => setTab("history")}
        >
          Review history
        </button>
      </div>
      <div className="proposal-list">
        {proposals.map((p) => (
          <ProposalCard key={p.id} proposal={p} />
        ))}
      </div>
      {!proposals.length && (
        <div className="panel">
          <Empty
            icon={<ShieldCheck size={30} />}
            title={
              tab === "pending"
                ? "Nothing waiting on you"
                : "A clear record, from the start"
            }
            detail={
              tab === "pending"
                ? "When Orbit proposes a change, you can review it here before it happens."
                : "Approved and declined proposals will appear here."
            }
          >
            {tab === "pending" && (
              <button
                className="button"
                onClick={() => ask("Find overdue tasks and propose follow-ups")}
              >
                <Sparkles size={15} />
                Ask Orbit to propose follow-ups
              </button>
            )}
          </Empty>
        </div>
      )}
    </div>
  );
}

function ProposalCard({ proposal }: { proposal: Proposal }) {
  const { data, refresh, notify } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canReview = ["owner", "manager"].includes(data.user.role);
  const args = proposal.arguments;
  const task = data.tasks.find((t) => t.id === args.task_id);
  const ticket = data.tickets.find((t) => t.id === args.ticket_id);
  const project = data.projects.find(
    (p) => p.id === args.project_id || p.id === task?.project_id,
  );
  const title = String(
    args.title || task?.title || ticket?.subject || "Workspace change",
  );
  async function review(decision: string) {
    setBusy(true);
    setError("");
    try {
      await post(`/proposals/${proposal.id}/review`, { decision });
      await refresh();
      notify(
        decision === "approve"
          ? "Approved. The change is now live."
          : "Proposal declined. No changes made.",
      );
    } catch (e) {
      setError((e as Error).message);
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  const requester = data.users.find((u) => u.id === proposal.requester_id);
  return (
    <article className="proposal-card panel">
      <div className="proposal-heading">
        <span className="proposal-icon">
          <Sparkles size={18} />
        </span>
        <div>
          <span className="field-label">
            {proposal.tool_name.replaceAll("_", " ").toUpperCase()}
          </span>
          <h3>{title}</h3>
        </div>
        <Badge value={proposal.status} />
      </div>
      <div className="proposal-changes">
        {project && (
          <div>
            <span>Project</span>
            <strong>{project.name}</strong>
          </div>
        )}
        {Object.entries(args)
          .filter(
            ([key]) =>
              ![
                "project_id",
                "task_id",
                "ticket_id",
                "title",
                "description",
                "expected_version",
              ].includes(key),
          )
          .map(([key, value]) => (
            <div key={key}>
              <span>{key.replaceAll("_", " ")}</span>
              <strong>
                {key === "assignee_id"
                  ? data.users.find((u) => u.id === value)?.name || "Unassigned"
                  : String(value ?? "Not set").replaceAll("_", " ")}
              </strong>
            </div>
          ))}
        {args.description ? (
          <div className="proposal-description">
            <span>Description</span>
            <p>{String(args.description)}</p>
          </div>
        ) : null}
        {task && (
          <div>
            <span>Current status</span>
            <Badge value={task.status} />
          </div>
        )}
      </div>
      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}
      <div className="proposal-footer">
        <div>
          <Avatar user={requester} small />
          <span>
            Requested by {requester?.name.split(" ")[0]}
            <small>
              <Clock3 size={11} />
              {relativeTime(proposal.created_at)}
            </small>
          </span>
        </div>
        {proposal.status === "pending" && canReview ? (
          <div className="proposal-buttons">
            <button
              className="button"
              disabled={busy}
              onClick={() => review("reject")}
            >
              <X size={15} />
              Decline
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={() => review("approve")}
            >
              {busy ? (
                <LoaderCircle size={15} className="spin" />
              ) : (
                <Check size={15} />
              )}
              Approve change
            </button>
          </div>
        ) : proposal.status === "pending" ? (
          <span className="muted">An owner or manager can review this.</span>
        ) : (
          <span className="reviewed-label">
            {proposal.status === "approved" ? "Applied" : "Declined"} by{" "}
            {data.users.find((u) => u.id === proposal.reviewer_id)?.name}
          </span>
        )}
      </div>
    </article>
  );
}
