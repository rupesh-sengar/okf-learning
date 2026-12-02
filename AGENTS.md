# Working in Orbit

This repository is a local learning app: FastAPI and async SQLAlchemy in `backend/app`, React + Vite + TypeScript in `frontend/src`.

- Run `uv sync` and `npm ci` to install locked dependencies. Python 3.12 and Node 22.12+ are supported.
- Run `npm run dev` for both servers, `npm test` for backend workflow tests, `npm run test:web` for frontend DOM workflows, and `npm run build` for frontend type checking and production bundling.
- Put task/ticket mutations in `backend/app/services.py`. UI routes and approved tools must share those services.
- Every database lookup must be scoped to the authenticated workspace. Conversations are additionally scoped to their owner.
- Assistant writes must create proposals through `tools.py`; never bypass approval inside a provider adapter.
- Preserve optimistic version checks and the atomic proposal status transition. A repeated approval must not apply a change twice.
- Add meaningful workflow tests when changing permissions, approval behavior, tenancy, or tool execution.
- `npm run db:setup` prepares an isolated local PostgreSQL learning database; `db:start`, `db:stop`, `db:counts`, and `db:shell` manage it. Run `.venv/bin/python -m pytest --postgres` for isolated PostgreSQL schema tests.
- Agent list tools are paginated. Keep exact `total_count` separate from page `count`, and use SQL aggregate tools for totals and workload comparisons.
- Add Alembic migrations for schema changes. Do not alter an existing database or remove user data to make a migration pass.
- Keep secrets out of tracked files. Chat responses must come from the configured model. Missing credentials and provider failures must stay explicit; do not add scripted reply fallbacks.
