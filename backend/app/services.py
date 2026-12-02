from datetime import date, datetime, timezone

from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .models import Activity, Project, Task, Ticket, User, uid, now
from .schemas import TaskCreate, TaskUpdate, TicketUpdate
from .security import can_write


def serialize(obj):
    result = {}
    for column in obj.__table__.columns:
        if column.name == "password_hash":
            continue
        value = getattr(obj, column.name)
        # SQLite stores timestamps without timezone information; our timestamps are UTC.
        if isinstance(value, datetime) and value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        result[column.name] = value
    return jsonable_encoder(result)


async def scoped(db: AsyncSession, model, record_id: str, user: User):
    record = await db.scalar(
        select(model).where(
            model.id == record_id, model.workspace_id == user.workspace_id
        )
    )
    if record is None:
        raise HTTPException(404, f"{model.__name__} not found in your workspace")
    return record


def audit(db, user, action, entity_type, entity_id, summary, details=None):
    db.add(
        Activity(
            workspace_id=user.workspace_id,
            actor_id=user.id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            summary=summary,
            details=details or {},
        )
    )


async def create_task(db: AsyncSession, user: User, data: TaskCreate):
    can_write(user)
    project = await scoped(db, Project, data.project_id, user)
    if data.assignee_id:
        await scoped(db, User, data.assignee_id, user)
    task = Task(
        **data.model_dump(),
        workspace_id=user.workspace_id,
        key=f"{project.code}-{uid()[:6].upper()}",
    )
    if task.status == "done":
        task.completed_at = now()
    db.add(task)
    await db.flush()
    audit(
        db, user, "task.created", "task", task.id, f"created {task.key} · {task.title}"
    )
    return task


async def update_task(db: AsyncSession, user: User, task_id: str, data: TaskUpdate):
    can_write(user)
    task = await scoped(db, Task, task_id, user)
    changes = data.model_dump(exclude_unset=True, exclude={"expected_version"})
    if not changes:
        raise HTTPException(422, "Choose at least one field to change")
    if any(
        changes.get(field, "valid") is None
        for field in ["title", "description", "status", "priority"]
    ):
        raise HTTPException(
            422, "Title, description, status, and priority cannot be null"
        )
    if changes.get("assignee_id"):
        await scoped(db, User, changes["assignee_id"], user)
    if "status" in changes:
        changes["completed_at"] = now() if changes["status"] == "done" else None
    result = await db.execute(
        update(Task)
        .where(Task.id == task.id, Task.version == data.expected_version)
        .values(**changes, version=Task.version + 1)
    )
    if result.rowcount != 1:
        raise HTTPException(
            409, "This task changed since you opened it. Refresh and try again."
        )
    await db.refresh(task)
    audit(
        db,
        user,
        "task.updated",
        "task",
        task.id,
        f"updated {task.key} · {task.title}",
        jsonable_encoder(changes),
    )
    return task


async def update_ticket(
    db: AsyncSession, user: User, ticket_id: str, data: TicketUpdate
):
    can_write(user)
    ticket = await scoped(db, Ticket, ticket_id, user)
    result = await db.execute(
        update(Ticket)
        .where(Ticket.id == ticket_id, Ticket.version == data.expected_version)
        .values(status=data.status, version=Ticket.version + 1)
    )
    if result.rowcount != 1:
        raise HTTPException(409, "This ticket has changed. Refresh and try again.")
    await db.refresh(ticket)
    audit(
        db,
        user,
        "ticket.updated",
        "ticket",
        ticket.id,
        f"moved {ticket.key} to {data.status.replace('_', ' ')}",
    )
    return ticket


def workspace_summary(tasks, projects, tickets):
    today = date.today()
    active = [t for t in tasks if t.status != "done"]
    return {
        "total_tasks": len(tasks),
        "completed_tasks": len(tasks) - len(active),
        "active_tasks": len(active),
        "overdue_tasks": sum(
            t.due_date is not None and t.due_date < today for t in active
        ),
        "active_projects": len(projects),
        "open_tickets": sum(t.status != "resolved" for t in tickets),
    }
