export type User = {
  id: string;
  name: string;
  email: string;
  role: string;
  color: string;
};
export type Project = {
  id: string;
  name: string;
  description: string;
  code: string;
  color: string;
  status: string;
  due_date: string | null;
};
export type Task = {
  id: string;
  key: string;
  title: string;
  description: string;
  project_id: string;
  assignee_id: string | null;
  status: string;
  priority: string;
  due_date: string | null;
  tags: string[];
  version: number;
  created_at: string;
  completed_at: string | null;
};
export type Document = {
  id: string;
  title: string;
  content: string;
  category: string;
  author_id: string;
  created_at: string;
};
export type Ticket = {
  id: string;
  key: string;
  subject: string;
  description: string;
  customer: string;
  priority: string;
  status: string;
  project_id: string | null;
  version: number;
  created_at: string;
};
export type Proposal = {
  id: string;
  requester_id: string;
  reviewer_id: string | null;
  tool_name: string;
  arguments: Record<string, unknown>;
  status: string;
  created_at: string;
  result: Record<string, unknown> | null;
};
export type Activity = {
  id: string;
  actor_id: string;
  action: string;
  summary: string;
  details: Record<string, unknown>;
  entity_type: string;
  created_at: string;
};
export type ToolCall = {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  result: Record<string, unknown>;
  status: string;
  duration_ms: number;
  created_at: string;
  actor_id: string;
};
export type ToolResult = {
  status: string;
  tool: string;
  trace_id: string;
  proposal_id?: string;
  data?: unknown;
  error?: unknown;
};
export type Message = {
  id: string;
  role: string;
  content: string;
  tool_results: ToolResult[];
  created_at: string;
};
export type Thread = { id: string; title: string; created_at: string };
export type Tool = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  requires_approval: boolean;
};
export type Workspace = {
  user: User;
  workspace: { id: string; name: string };
  users: User[];
  projects: Project[];
  tasks: Task[];
  documents: Document[];
  tickets: Ticket[];
  proposals: Proposal[];
  activities: Activity[];
  tool_calls: ToolCall[];
  assistant_mode: string;
  assistant: {
    provider: "deepseek" | "openai";
    model: string;
    configured: boolean;
    key_variable: string;
  };
  summary: {
    active_projects: number;
    active_tasks: number;
    total_tasks: number;
    completed_tasks: number;
    overdue_tasks: number;
    open_tickets: number;
    audit_events?: number;
  };
};
