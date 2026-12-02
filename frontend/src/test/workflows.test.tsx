import { beforeEach, expect, test, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import type { Task, Workspace } from "../types";

let data: Workspace;
let chatCalls: number;

test("an unconfigured assistant shows setup and sends no canned reply", async () => {
  const user = mount();
  data.assistant.configured = false;
  data.assistant_mode = "unconfigured";
  await signIn(user);
  await user.click(
    within(screen.getByRole("banner")).getByRole("button", {
      name: "Ask Orbit",
    }),
  );
  await screen.findByRole("heading", { name: "Connect DeepSeek to start" });
  expect(
    (
      screen.getByRole("textbox", {
        name: "Message Orbit",
      }) as HTMLTextAreaElement
    ).disabled,
  ).toBe(true);
  expect(screen.getByText(/DEEPSEEK_API_KEY=your-key/)).not.toBeNull();
  expect(chatCalls).toBe(0);
});

beforeEach(() => {
  chatCalls = 0;
  const owner = {
    id: "alex",
    name: "Alex Morgan",
    email: "alex@orbit.demo",
    role: "owner",
    color: "#d7e9e1",
  };
  data = {
    user: owner,
    workspace: { id: "workspace", name: "Northstar Studio" },
    users: [
      owner,
      {
        id: "sam",
        name: "Sam Rivera",
        email: "sam@orbit.demo",
        role: "viewer",
        color: "#fce5cd",
      },
    ],
    projects: [
      {
        id: "project-web",
        name: "Website refresh",
        description: "A clearer story, a faster experience.",
        code: "WEB",
        color: "#7264c4",
        status: "on_track",
        due_date: "2026-12-01",
      },
    ],
    tasks: [
      {
        id: "task-one",
        key: "WEB-101",
        title: "Audit mobile accessibility",
        description: "Check the mobile navigation.",
        project_id: "project-web",
        assignee_id: "alex",
        status: "todo",
        priority: "high",
        due_date: "2020-01-01",
        tags: ["Design"],
        version: 1,
        created_at: new Date().toISOString(),
        completed_at: null,
      },
    ],
    documents: [],
    tickets: [],
    proposals: [],
    activities: [],
    tool_calls: [],
    assistant_mode: "deepseek",
    assistant: {
      provider: "deepseek",
      model: "deepseek-flash",
      configured: true,
      key_variable: "DEEPSEEK_API_KEY",
    },
    summary: {
      active_projects: 1,
      active_tasks: 1,
      total_tasks: 1,
      completed_tasks: 0,
      overdue_tasks: 1,
      open_tickets: 0,
    },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const json = (value: unknown) =>
        new Response(JSON.stringify(value), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      if (path === "/api/auth/login") {
        data.user = data.users.find((u) => u.email === body.email)!;
        return json({ access_token: "test-session", user: data.user });
      }
      if (path === "/api/workspace") return json(data);
      const okfPages: Record<string, { path: string; body: string }> = {
        "/api/okf?path=index.md": {
          path: "index.md",
          body: "# Operations knowledge\n\n[Tasks and metrics](tasks/)",
        },
        "/api/okf?path=tasks%2Findex.md": {
          path: "tasks/index.md",
          body: "# Tasks and metrics\n\n[Overdue tasks](overdue.md)",
        },
        "/api/okf?path=tasks%2Foverdue.md": {
          path: "tasks/overdue.md",
          body: "# Overdue tasks\n\n[Workspace tasks](/tasks/task-records.md)",
        },
      };
      if (okfPages[path])
        return json({
          ...okfPages[path],
          metadata: {},
          kind: path.endsWith("overdue.md") ? "concept" : "index",
        });
      if (path === "/api/tasks" && init?.method === "POST") {
        const task = {
          ...data.tasks[0],
          ...body,
          id: "new-task",
          key: "WEB-102",
          version: 1,
        } as Task;
        data.tasks.push(task);
        return json(task);
      }
      if (path === "/api/chat") {
        chatCalls++;
        data.proposals.push({
          id: "proposal-one",
          requester_id: "alex",
          reviewer_id: null,
          tool_name: "create_task",
          arguments: {
            title: "Follow up: mobile accessibility",
            project_id: "project-web",
            priority: "high",
          },
          status: "pending",
          created_at: new Date().toISOString(),
          result: null,
        });
        return json({
          thread_id: "thread-one",
          mode: "deepseek",
          message: {
            id: `reply-${chatCalls}`,
            role: "assistant",
            content:
              "I've prepared a follow-up proposal. Review it in Approvals before it is applied.",
            tool_results: [
              {
                tool: "create_task",
                status: "needs_approval",
                proposal_id: "proposal-one",
                trace_id: "trace-one",
              },
            ],
            created_at: new Date().toISOString(),
          },
        });
      }
      if (path === "/api/proposals/proposal-one/review") {
        data.proposals[0].status =
          body.decision === "approve" ? "approved" : "rejected";
        data.proposals[0].reviewer_id = "alex";
        if (body.decision === "approve")
          data.tasks.push({
            ...data.tasks[0],
            id: "follow-up",
            key: "WEB-103",
            title: "Follow up: mobile accessibility",
          });
        return json(data.proposals[0]);
      }
      throw new Error(`Unexpected test request: ${path}`);
    }),
  );
});

function mount() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity },
      mutations: { retry: false },
    },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

async function signIn(
  user: ReturnType<typeof userEvent.setup>,
  viewer = false,
) {
  if (viewer) await user.click(screen.getByRole("button", { name: "Viewer" }));
  await user.click(screen.getByRole("button", { name: "Enter workspace" }));
  await screen.findByRole("heading", {
    name: /Good (morning|afternoon|evening), (Alex|Sam)/,
  });
}

test("browse OKF indexes and open a linked concept in Knowledge", async () => {
  const user = mount();
  await signIn(user);
  await user.click(screen.getByRole("link", { name: "Knowledge" }));
  await user.click(
    await screen.findByRole("link", { name: "Browse OKF bundle" }),
  );
  await user.click(
    await screen.findByRole("link", { name: "Tasks and metrics" }),
  );
  await user.click(await screen.findByRole("link", { name: "Overdue tasks" }));
  const related = await screen.findByRole("link", { name: "Workspace tasks" });
  expect(related.getAttribute("href")).toBe(
    "/knowledge?okf=tasks%2Ftask-records.md",
  );
  expect(screen.getByText("OKF frontmatter")).not.toBeNull();
});

test("sign in, create a task, and find it in the task list", async () => {
  const user = mount();
  await signIn(user);
  await user.click(
    within(screen.getByRole("navigation", { name: "Workspace" })).getByRole(
      "link",
      { name: /^Tasks/ },
    ),
  );
  await user.click(screen.getByRole("button", { name: "Create task" }));
  const dialog = screen.getByRole("dialog");
  await user.type(
    within(dialog).getByRole("textbox", { name: "Task title" }),
    "Prepare launch assets",
  );
  await user.click(within(dialog).getByRole("button", { name: "Create task" }));
  await screen.findByText("Prepare launch assets");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(data.tasks).toHaveLength(2);
});

test("large task lists paginate and changing a filter returns to the first page", async () => {
  const template = data.tasks[0];
  data.tasks = Array.from({ length: 55 }, (_, index) => ({
    ...template,
    id: `task-${index}`,
    key: `WEB-${1000 + index}`,
    title: `Work item ${index + 1}`,
  }));
  const user = mount();
  await signIn(user);
  await user.click(
    within(screen.getByRole("navigation", { name: "Workspace" })).getByRole(
      "link",
      { name: /^Tasks/ },
    ),
  );
  expect(screen.getByText("Showing 1–50 of 55 tasks")).not.toBeNull();
  expect(
    screen.queryByRole("button", { name: "WEB-1054: Work item 55" }),
  ).toBeNull();
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(
    screen.getByRole("button", { name: "WEB-1054: Work item 55" }),
  ).not.toBeNull();
  expect(screen.getByText("Showing 51–55 of 55 tasks")).not.toBeNull();
  await user.type(
    screen.getByRole("textbox", { name: "Search tasks" }),
    "Work item 1",
  );
  expect(screen.getByText("Showing 1–11 of 11 tasks")).not.toBeNull();
  await user.clear(screen.getByRole("textbox", { name: "Search tasks" }));
  expect(screen.getByText("Showing 1–50 of 55 tasks")).not.toBeNull();
});

test("assistant proposal stays unapplied until the owner approves it", async () => {
  const user = mount();
  await signIn(user);
  await user.click(
    screen.getByRole("button", { name: "Let Orbit help you follow up" }),
  );
  await screen.findByText(/I've prepared a follow-up proposal/);
  expect(data.tasks).toHaveLength(1);
  await user.click(
    within(
      screen.getByRole("navigation", { name: "Agent workspace" }),
    ).getByRole("link", { name: /^Approvals/ }),
  );
  await screen.findByRole("heading", {
    name: "Follow up: mobile accessibility",
  });
  await user.click(screen.getByRole("button", { name: "Approve change" }));
  await waitFor(() => expect(data.proposals[0].status).toBe("approved"));
  expect(data.tasks).toHaveLength(2);
  await screen.findByText("Nothing waiting on you");
});

test("reopening the assistant does not submit its previous suggested prompt again", async () => {
  const user = mount();
  await signIn(user);
  await user.click(
    screen.getByRole("button", { name: "Let Orbit help you follow up" }),
  );
  await screen.findByText(/I've prepared a follow-up proposal/);
  await user.click(screen.getByRole("button", { name: "Close assistant" }));
  await user.click(
    within(screen.getByRole("banner")).getByRole("button", {
      name: "Ask Orbit",
    }),
  );
  await screen.findByText(/I've prepared a follow-up proposal/);
  expect(chatCalls).toBe(1);
});

test("viewer can inspect a task while edit controls remain disabled", async () => {
  const user = mount();
  await signIn(user, true);
  expect(screen.queryByRole("button", { name: "Create task" })).toBeNull();
  await user.click(
    within(screen.getByRole("navigation", { name: "Workspace" })).getByRole(
      "link",
      { name: /^Tasks/ },
    ),
  );
  await user.click(
    screen.getByRole("button", { name: /WEB-101: Audit mobile accessibility/ }),
  );
  const dialog = screen.getByRole("dialog");
  expect(
    (
      within(dialog).getByRole("textbox", {
        name: "Task title",
      }) as HTMLInputElement
    ).disabled,
  ).toBe(true);
  expect(
    within(dialog).queryByRole("button", { name: "Save changes" }),
  ).toBeNull();
});
