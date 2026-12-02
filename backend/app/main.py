from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .analytics import workspace_statistics
from .assistant import chat
from .config import get_settings
from .db import Session, engine, get_db
from .models import (
    Activity,
    Base,
    ChatThread,
    Document,
    Message,
    Project,
    Proposal,
    Task,
    Ticket,
    ToolCall,
    User,
    Workspace,
)
from .okf import read_page
from .schemas import (
    ChatInput,
    DocumentCreate,
    Login,
    ProjectCreate,
    ReviewInput,
    TaskCreate,
    TaskUpdate,
    TicketCreate,
    TicketUpdate,
    ToolInput,
)
from .security import can_write, create_token, current_user, verify_password
from .seed import seed
from .services import (
    audit,
    create_task,
    scoped,
    serialize,
    update_task,
    update_ticket,
)
from .tools import catalog, invoke_tool, review_proposal

settings = get_settings()


@asynccontextmanager
async def lifespan(_):
    if settings.auto_create_tables:
        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)
    if settings.seed_demo:
        async with Session() as session:
            await seed(session)
            await session.commit()
    yield
    await engine.dispose()


app = FastAPI(
    title="Orbit Operations API",
    version="0.1.0",
    description="An agent-ready workspace. Authenticate, explore /api/tools, and inspect every proposed change.",
    lifespan=lifespan,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/api/health", tags=["system"])
async def health(db: AsyncSession = Depends(get_db, scope="function")):
    await db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "database_engine": db.bind.dialect.name,
        "assistant_mode": settings.assistant_mode,
        "assistant": settings.assistant_status(),
    }


@app.post("/api/auth/login", tags=["auth"])
async def login(data: Login, db: AsyncSession = Depends(get_db, scope="function")):
    user = await db.scalar(select(User).where(User.email == data.email.lower()))
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Email or password is incorrect")
    return {
        "access_token": create_token(user),
        "token_type": "bearer",
        "user": serialize(user),
    }


@app.get("/api/auth/me", tags=["auth"])
async def me(user: User = Depends(current_user)):
    return serialize(user)


@app.get("/api/workspace", tags=["workspace"])
async def workspace(
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    result = {
        "user": serialize(user),
        "workspace": serialize(await db.get(Workspace, user.workspace_id)),
        "assistant_mode": settings.assistant_mode,
        "assistant": settings.assistant_status(),
    }
    raw = {}
    for key, model in [
        ("users", User),
        ("projects", Project),
        ("tasks", Task),
        ("documents", Document),
        ("tickets", Ticket),
        ("proposals", Proposal),
        ("activities", Activity),
        ("tool_calls", ToolCall),
    ]:
        query = (
            select(model)
            .where(model.workspace_id == user.workspace_id)
            .order_by(model.created_at.desc())
        )
        if key in {"activities", "tool_calls"}:
            query = query.limit(100)
        raw[key] = (await db.scalars(query)).all()
        result[key] = [serialize(record) for record in raw[key]]
    result["summary"] = await workspace_statistics(db, user)
    return result


@app.get("/api/projects", tags=["projects"])
async def projects(
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return [
        serialize(p)
        for p in (
            await db.scalars(
                select(Project).where(Project.workspace_id == user.workspace_id)
            )
        ).all()
    ]


@app.post("/api/projects", status_code=201, tags=["projects"])
async def add_project(
    data: ProjectCreate,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    can_write(user)
    project = Project(**data.model_dump(), workspace_id=user.workspace_id)
    db.add(project)
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(409, "That project code is already in use")
    audit(db, user, "project.created", "project", project.id, f"created {project.name}")
    return serialize(project)


@app.get("/api/tasks", tags=["tasks"])
async def tasks(
    q: str = Query(default="", max_length=200),
    project_id: str | None = None,
    status: str | None = None,
    priority: str | None = None,
    limit: int = Query(100, ge=1, le=200),
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    query = select(Task).where(Task.workspace_id == user.workspace_id)
    if q:
        query = query.where(
            or_(
                Task.title.icontains(q, autoescape=True),
                Task.key.icontains(q, autoescape=True),
            )
        )
    for field, value in [
        (Task.project_id, project_id),
        (Task.status, status),
        (Task.priority, priority),
    ]:
        if value:
            query = query.where(field == value)
    return [
        serialize(t)
        for t in (
            await db.scalars(query.order_by(Task.created_at.desc()).limit(limit))
        ).all()
    ]


@app.post("/api/tasks", status_code=201, tags=["tasks"])
async def add_task(
    data: TaskCreate,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return serialize(await create_task(db, user, data))


@app.patch("/api/tasks/{task_id}", tags=["tasks"])
async def edit_task(
    task_id: str,
    data: TaskUpdate,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return serialize(await update_task(db, user, task_id, data))


@app.post("/api/documents", status_code=201, tags=["knowledge"])
async def add_document(
    data: DocumentCreate,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    can_write(user)
    document = Document(
        **data.model_dump(), workspace_id=user.workspace_id, author_id=user.id
    )
    db.add(document)
    await db.flush()
    audit(
        db,
        user,
        "document.created",
        "document",
        document.id,
        f"published {document.title}",
    )
    return serialize(document)


@app.post("/api/tickets", status_code=201, tags=["tickets"])
async def add_ticket(
    data: TicketCreate,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    can_write(user)
    if data.project_id:
        await scoped(db, Project, data.project_id, user)
    from .models import uid

    ticket = Ticket(
        **data.model_dump(),
        workspace_id=user.workspace_id,
        key=f"SUP-{uid()[:6].upper()}",
    )
    db.add(ticket)
    await db.flush()
    audit(
        db,
        user,
        "ticket.created",
        "ticket",
        ticket.id,
        f"opened {ticket.key} · {ticket.subject}",
    )
    return serialize(ticket)


@app.patch("/api/tickets/{ticket_id}", tags=["tickets"])
async def edit_ticket(
    ticket_id: str,
    data: TicketUpdate,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return serialize(await update_ticket(db, user, ticket_id, data))


@app.get("/api/tools", tags=["agent tools"])
async def tools(user: User = Depends(current_user)):
    return catalog()


@app.get("/api/okf", tags=["knowledge"])
def okf_page(
    user: Annotated[User, Depends(current_user)],
    path: Annotated[str, Query(min_length=1, max_length=300)] = "index.md",
):
    return read_page(path)


@app.post("/api/tools/{name}/execute", tags=["agent tools"])
async def call_tool(
    name: str,
    data: ToolInput,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return await invoke_tool(db, user, name, data.arguments)


@app.post("/api/proposals/{proposal_id}/review", tags=["approvals"])
async def review(
    proposal_id: str,
    data: ReviewInput,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return await review_proposal(db, user, proposal_id, data.decision)


@app.post("/api/chat", tags=["assistant"])
async def send_chat(
    data: ChatInput,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    thread, message = await chat(db, user, data)
    return {
        "thread_id": thread.id,
        "message": serialize(message),
        "mode": settings.assistant_mode,
    }


@app.get("/api/chat/threads", tags=["assistant"])
async def threads(
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return [
        serialize(t)
        for t in (
            await db.scalars(
                select(ChatThread)
                .where(ChatThread.user_id == user.id)
                .order_by(ChatThread.created_at.desc())
            )
        ).all()
    ]


@app.get("/api/chat/threads/{thread_id}", tags=["assistant"])
async def messages(
    thread_id: str,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    thread = await scoped(db, ChatThread, thread_id, user)
    if thread.user_id != user.id:
        raise HTTPException(404, "Conversation not found")
    return [
        serialize(m)
        for m in (
            await db.scalars(
                select(Message)
                .where(Message.thread_id == thread.id)
                .order_by(Message.created_at)
            )
        ).all()
    ]
