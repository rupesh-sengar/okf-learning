"""SQL aggregates let agents answer exact questions without reading every record."""

from datetime import date

from sqlalchemy import func, select

from .models import Activity, Document, Project, Task, Ticket, User


async def task_statistics(db, user, conditions=(), applied_filters=None):
    filters = [Task.workspace_id == user.workspace_id, *conditions]

    async def count(*extra):
        return await db.scalar(
            select(func.count()).select_from(Task).where(*filters, *extra)
        )

    async def grouped(column):
        return dict(
            (
                await db.execute(
                    select(column, func.count()).where(*filters).group_by(column)
                )
            ).all()
        )

    active = Task.status != "done"
    late = Task.due_date < date.today()
    projects = (
        await db.execute(
            select(Task.project_id, Project.name, func.count())
            .join(Project, Project.id == Task.project_id)
            .where(*filters)
            .group_by(Task.project_id, Project.name)
            .order_by(func.count().desc())
        )
    ).all()
    owners = (
        await db.execute(
            select(Task.assignee_id, User.name, func.count())
            .outerjoin(User, User.id == Task.assignee_id)
            .where(*filters, active)
            .group_by(Task.assignee_id, User.name)
            .order_by(func.count().desc())
        )
    ).all()
    matches = {
        "total_tasks": await count(),
        "active_tasks": await count(active),
        "completed_tasks": await count(Task.status == "done"),
        "overdue_tasks": await count(active, late),
        "unassigned_tasks": await count(Task.assignee_id.is_(None)),
        "active_unassigned_tasks": await count(active, Task.assignee_id.is_(None)),
        "by_status": await grouped(Task.status),
        "by_priority": await grouped(Task.priority),
        "by_project": [
            {"project_id": pid, "name": name, "count": count}
            for pid, name, count in projects
        ],
        "active_by_assignee": [
            {"assignee_id": uid, "name": name or "Unassigned", "count": count}
            for uid, name, count in owners
        ],
    }
    return {
        "applied_filters": applied_filters or {},
        "workspace_totals": await workspace_statistics(db, user),
        "matches": matches,
    }


async def support_statistics(db, user):
    filters = [Ticket.workspace_id == user.workspace_id]
    grouped = {}
    for field in ["status", "priority", "customer"]:
        column = getattr(Ticket, field)
        grouped[f"by_{field}"] = dict(
            (
                await db.execute(
                    select(column, func.count()).where(*filters).group_by(column)
                )
            ).all()
        )
    total = await db.scalar(select(func.count()).select_from(Ticket).where(*filters))
    unresolved = await db.scalar(
        select(func.count())
        .select_from(Ticket)
        .where(*filters, Ticket.status != "resolved")
    )
    return {
        "total_tickets": total,
        "open_tickets": unresolved,
        "distinct_customers": len(grouped["by_customer"]),
        **grouped,
    }


async def workspace_statistics(db, user):
    async def count(model, *conditions):
        return await db.scalar(
            select(func.count())
            .select_from(model)
            .where(model.workspace_id == user.workspace_id, *conditions)
        )

    return {
        "total_tasks": await count(Task),
        "completed_tasks": await count(Task, Task.status == "done"),
        "active_tasks": await count(Task, Task.status != "done"),
        "overdue_tasks": await count(
            Task, Task.status != "done", Task.due_date < date.today()
        ),
        "active_projects": await count(Project),
        "open_tickets": await count(Ticket, Ticket.status != "resolved"),
        "total_tickets": await count(Ticket),
        "team_members": await count(User),
        "knowledge_documents": await count(Document),
        "audit_events": await count(Activity),
    }
