# Orbit

A working project operations app for practising agentic development. FastAPI owns the data and business rules; React + Vite provides the workspace; a chatbot uses typed, observable tools to read data and propose changes.

## Run locally

Requirements: Node 22.12+ (Node 24 recommended), npm, Python 3.12+, and [uv](https://docs.astral.sh/uv/getting-started/installation/). uv can download Python 3.12 if needed.

```sh
uv sync --python 3.12
npm ci
cp .env.example .env
npm run dev
```

On this machine, dependencies are already installed and `.env` has been prepared. Add your DeepSeek key there, then run `npm run dev`. The workspace also runs without a model key; chat shows setup instructions until a key is configured.

- App: http://127.0.0.1:5173
- Interactive API explorer: http://127.0.0.1:8000/api/docs
- OpenAPI schema: http://127.0.0.1:8000/api/openapi.json

The API startup script applies Alembic migrations and seeds a new database when it has no workspace. This checkout is configured to use the local PostgreSQL learning database described below. A fresh checkout can also use the SQLite default in `.env.example`. Restarting preserves your changes. Stop the two app servers with Ctrl+C. Session tokens last 12 hours and are stored in browser session storage.

## Demo accounts

All demo passwords are `orbit-demo`. The sign-in page lets you choose a role.

| Email | Role | Access |
| --- | --- | --- |
| alex@orbit.demo | Owner | Read, write, review assistant proposals |
| maya@orbit.demo | Manager | Read, write, review assistant proposals |
| james@orbit.demo | Member | Read, write, propose assistant changes |
| sam@orbit.demo | Viewer | Read and use read-only assistant tools |

These accounts and the default secret are intended for local learning.

## What's working

- Dashboard with live counts, completion history, project progress, overdue tasks, and team activity.
- Projects with create forms, linked task views, deadlines, and completion bars.
- Task list and Kanban views; project, status, priority, ownership, and overdue filters; create, edit, assign, complete, and reopen tasks.
- Markdown knowledge documents with keyword search and assistant source links.
- Customer support tickets connected to projects, with priority and status management.
- Persistent private chat conversations and conversation history.
- Thirteen discoverable tools with typed inputs, server-side permissions, exact SQL statistics, paginated searches, and execution traces.
- Human approval for every assistant mutation. Review is atomic; repeated approvals cannot execute a change twice. Stale proposals cannot overwrite newer task or ticket versions.
- Workspace-scoped data, owner-only conversations, role enforcement, and audit events for changes.
- DeepSeek Chat Completions tool calling, with an optional OpenAI Responses API adapter through the same orchestrator.

## Learn Open Knowledge Format (OKF)

Start with the [OKF v0.3 specification](https://github.com/open-knowledge-format/open-knowledge-format/blob/527e81aff55992be21507e97004286789126f88c/SPEC.md) and Orbit's [bundle index](knowledge/okf/index.md). OKF defines how knowledge is structured and exchanged. Orbit's Python orchestrator controls the tool loop and approvals. DeepSeek chooses which available tools to call.

### Follow one question through the app

1. Open **Knowledge → Browse OKF bundle → Tasks and metrics → Overdue tasks**. The indexes help you locate the concept before loading its body. Open **OKF frontmatter** to inspect its type, source reference, and lifecycle metadata.
2. Start a new chat and ask **“Which commitments count as late, and how many currently meet that definition? Cite the workspace definition.”** Try phrasing it another way. The intent stays the same.
3. In **Agent activity**, find `read_okf` opening the bundle and the metric concept. Follow the concept link to [Workspace tasks](knowledge/okf/tasks/task-records.md) for the underlying fields and the difference between a search page and an aggregate count.
4. Inspect the live statistics call. The concept explains the cutoff and status rule. PostgreSQL computes the current count. Compare the returned number with **Needs attention** on the dashboard.
5. Open the concept link in the answer. Check that the answer excludes tasks due today, tasks without due dates, and completed tasks. Check that it cites the definition and gives a live count without creating a proposal.

```text
Author a concept → validate the OKF bundle → discover via index.md
  → read concept and provenance → query live records through a typed tool
  → cite the concept and explain the result → inspect tool traces
```

The shared bundle describes Orbit's schema and metric semantics. Its concepts are drafts and carry no human verification. The browser and the model use the same read-only bundle reader. Existing PostgreSQL documents remain searchable independently. Producing the bundle and consuming it are separate operations.

Once you've traced this example, the next OKF exercise is to add a second metric and check that paraphrased questions lead to the intended concept and SQL tool. For metrics that require proof of how a value was obtained, v0.3 also defines an attested computation with a runtime receipt and deterministic verification. Orbit's current counts use typed SQL tools. [OKF specification, attested computations](https://github.com/open-knowledge-format/open-knowledge-format/blob/527e81aff55992be21507e97004286789126f88c/SPEC.md#10-attested-computations)

## Try the complete agent workflow

1. Configure the model as described below, then sign in as Alex and open **Ask Orbit**.
2. Ask `Summarize Customer portal` to read project data through a tool.
3. Ask `What is our release checklist?` to retrieve documents with source links.
4. Ask `Find overdue tasks and propose follow-ups`.
5. Open **Approvals**. Inspect the proposed task titles, owners, priority, and dates. Nothing has been created yet.
6. Approve one proposal, then find the new task in **Tasks**.
7. Open **Agent activity** to inspect tool inputs, outputs, timings, and audit history.
8. Sign in as Sam to see the same workspace with read-only permissions.

Other example requests:

```text
Create a high priority task called Prepare launch checklist in Website refresh
Mark WEB-103 as done
Show high priority tasks
Summarize open support tickets
```

These are examples, not command patterns. The configured model interprets arbitrary requests, chooses tools, reads their results, and writes its own answer. Projects and tasks start with sample data; tool queries read the current database. Knowledge retrieval currently uses keyword search. The previous keyword-based assistant and scripted replies have been removed.

## Connect DeepSeek

Edit the untracked `.env` file and restart the API:

```dotenv
ASSISTANT_PROVIDER=deepseek
DEEPSEEK_API_KEY=your-key
DEEPSEEK_MODEL=deepseek-flash
DEEPSEEK_THINKING=false
```

The default model name follows the [DeepSeek API quickstart](https://api-docs.deepseek.com/). You can set another tool-capable model available to your account. Enable `DEEPSEEK_THINKING=true` for thinking mode; reasoning fields are preserved between tool calls in memory and are not published in chat or audit output.

The server sends up to 20 conversation messages and the tool schemas to the model. The model can query live data, resolve team members, and propose actions. The orchestrator validates every tool call, returns its result to the model, and repeats until the model finishes. The default budgets are eight model steps and 24 tool calls, configurable with `AGENT_MAX_STEPS` and `AGENT_MAX_TOOL_CALLS`. Every write still requires approval.

Keys stay on the server and are masked in settings representations. The browser receives only the provider, model name, and whether a key is configured. Configured status does not certify provider connectivity. Missing keys and provider failures return explicit errors, with no scripted fallback. If a model request fails after proposing changes, that request's unsaved proposals are rolled back.

The DeepSeek adapter follows the [tool-calling guide](https://api-docs.deepseek.com/guides/tool_calls/). The key is never needed for automated tests, which intercept the actual SDK HTTP requests in memory.

To use OpenAI instead:

```dotenv
ASSISTANT_PROVIDER=openai
OPENAI_API_KEY=your-key
OPENAI_MODEL=gpt-4.1-mini
```

That adapter follows the [OpenAI function-calling guide](https://developers.openai.com/api/docs/guides/function-calling) and uses `store=False`. Restart the API after changing `.env`; then refresh the workspace or use **Refresh connection** in the assistant panel. Existing chat history is preserved, including any earlier demo replies; start a new conversation to use a clean context.

## Local PostgreSQL learning database

The current app uses PostgreSQL 17 on `127.0.0.1:55432`, database `orbit_learning`, with the application role `orbit_app`. Its cluster lives in `.local/postgres/data`, separate from other database services on the machine. The password is generated locally and stored in ignored, private configuration files; it is not in repository source.

The existing SQLite workspace, user password hashes, and chat history were copied into PostgreSQL before adding synthetic records. `orbit.db` remains available as the original copy. Your DeepSeek settings in `.env` are preserved.

The first generated dataset, dated November 27, 2026, contains:

| Records | Count |
| --- | ---: |
| Workspaces | 1 |
| Team members | 40 |
| Projects | 24 |
| Tasks | 2,400 |
| Support tickets | 600 |
| Knowledge documents | 120 |
| Activity records | 7,200 |
| Distinct customer names in tickets | 30 |

The added records are synthetic, with connected assignments, project links, historical dates, priorities, completed work, overdue tasks, runbooks, and customer issues. Customers are currently names on ticket records rather than a separate customer table. Initially there are 1,193 completed tasks, 1,207 active tasks, **375 overdue tasks**, and **243 unresolved tickets**. These counts change as you work and dates advance.

```sh
npm run db:start       # start this checkout's database
npm run db:status      # check its process
npm run db:counts      # compute current counts directly from SQL
npm run db:shell       # open psql without printing the password
npm run db:stop        # stop the database and keep its data
```

To reproduce the setup on another machine with PostgreSQL binaries installed:

```sh
npm run db:setup
```

This starts an isolated cluster, applies migrations, imports `orbit.db` only when the destination is empty, fills the learning dataset up to its target sizes, and updates only `DATABASE_URL` in `.env`. Set `ORBIT_PG_BIN` to your PostgreSQL `bin` directory if needed. `npm run db:seed` can be run again: existing records are retained and target counts are not duplicated. Larger counts can be requested with `backend/manage_data.py --seed-realistic --tasks 5000` using the project Python interpreter. The latest count report is saved in `.local/dataset-report.json`.

Try these questions in Orbit and inspect **Agent activity** afterward:

- “How much work should already have been finished by now? Give the exact count and three examples.”
- “Which teammates have the largest active workload?”
- “How many customer issues are unresolved, and which customers have raised the most tickets overall?”
- “Propose follow-ups for three overdue high-priority tasks.” Then inspect and approve the proposals.

`get_task_statistics` and `get_support_statistics` compute exact counts with SQL. Task statistics explicitly separate `workspace_totals` from `matches` selected by `applied_filters`. `search_tasks` and `list_tickets` return a page of records with `count`, `total_count`, `offset`, and `has_more`. The model is instructed to preserve those scopes and use aggregates for totals. The task list displays 50 matching tasks per page; the workspace snapshot currently still loads the complete task collection for filtering and dashboard charts.

Useful checks in `npm run db:shell`:

```sql
SELECT status, COUNT(*) FROM tasks GROUP BY status ORDER BY status;
SELECT COUNT(*) AS overdue_tasks
FROM tasks WHERE status <> 'done' AND due_date < CURRENT_DATE;
SELECT customer, COUNT(*) AS tickets
FROM tickets GROUP BY customer ORDER BY tickets DESC, customer LIMIT 5;
```

Run backend tests against PostgreSQL with `.venv/bin/python -m pytest --postgres`. Each test gets its own temporary schema, which is removed afterward; learning workspace rows are left intact.

## PostgreSQL with Docker

With Docker Desktop running:

```sh
docker compose up --build
```

Open http://127.0.0.1:8080. Compose starts PostgreSQL 17, the API with migrations, and Nginx serving the built React app. The database persists in the `orbit-postgres` volume. The web server proxies `/api` to FastAPI. `.env` assistant settings also apply to Compose.

```sh
docker compose down
```

This stops the containers and keeps the data volume. PostgreSQL/containers have not been runtime-tested in the initial environment because its Docker daemon was stopped.

## Repository map

```text
backend/app/
  main.py           HTTP routes and application lifecycle
  models.py         Workspace, project, task, knowledge, support, and agent records
  schemas.py        Typed request and tool arguments
  services.py       Shared mutation rules, version checks, and auditing
  tools.py          Tool registry, execution, proposals, and atomic review
  assistant.py      Model-driven orchestrator and bounded tool loop
  providers.py      DeepSeek and OpenAI wire-format adapters
  security.py       Password hashing, JWT authentication, and role checks
  seed.py           Connected demo data, dated relative to first startup
backend/migrations/ Alembic schema history
backend/tests/      API workflow, permission, tenancy, and approval tests
frontend/src/
  App.tsx           Authentication, workspace shell, global search, routing
  Assistant.tsx     Chat, history, sources, and tool results
  pages/            Dashboard, tasks, projects, knowledge, support, approvals, traces
  api.ts            Authenticated API transport
  types.ts          Frontend data contracts
```

The frontend uses TanStack Query for server state and React Router for navigation. REST routes and approved agent tools call the same service functions; the assistant never receives arbitrary SQL access.

## Checks and migrations

```sh
npm test
npm run test:web
npm run build
npm run db:migrate
uv run alembic check
```

Schema changes should get a migration:

```sh
uv run alembic revision --autogenerate -m "Describe the schema change"
uv run alembic upgrade head
```

Review generated migrations before applying them. Backend workflow tests use isolated temporary databases and do not modify `orbit.db`. Frontend workflow tests use React Testing Library and JSDOM with a mocked API. They cover sign-in, task creation, assistant proposals and approval, prompt replay prevention, and viewer controls. CI runs both suites, the frontend type check/build, and migration checks.

## Practice next

The first app is deliberately complete enough to extend. Useful next exercises are task dependencies, document uploads and vector retrieval, streamed assistant responses, background automations, tool retry policies, and agent evaluations. Each should be a separate change with clear acceptance criteria and appropriate workflow tests. Registration, invitations, hosted identity, rate limiting, and deployment hardening are also future work; this is a local learning workspace.

Initial verification covers API workflows, frontend DOM workflow tests, type checking, production bundling, HTTP/proxy smoke checks, and SQLite migrations. Browser visual verification was unavailable because no browser was connected. DeepSeek and OpenAI requests are tested using the real SDK with a mock HTTP transport, including tool selection, proposal creation, permissions, malformed arguments, thinking-mode continuation, and error handling. A live DeepSeek request still requires your API key.
