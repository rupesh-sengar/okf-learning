from datetime import date, timedelta

from sqlalchemy import func, select, update

from app.dataset import DatasetSize, populate
from app.models import Activity, Task, User
from conftest import auth


SMALL = DatasetSize(
    users=8, projects=6, tasks=140, tickets=25, documents=12, activities=200
)


async def test_dataset_is_connected_and_repeatable_without_replacing_existing_rows(
    database,
):
    async with database() as db:
        original = await db.get(Task, "task-web-101")
        title = original.title
        first = await populate(db, SMALL)
        await db.commit()
        second = await populate(db, SMALL)
        assert first["counts"] == second["counts"]
        assert second["counts"] == {
            "workspaces": 1,
            "users": 8,
            "projects": 6,
            "tasks": 140,
            "tickets": 25,
            "documents": 12,
            "activities": 200,
        }
        assert sum(second["task_status"].values()) == 140
        assert sum(second["task_priority"].values()) == 140
        await db.refresh(original)
        assert original.title == title
        missing_owner = await db.scalar(
            select(func.count())
            .select_from(Task)
            .outerjoin(User, Task.assignee_id == User.id)
            .where(Task.assignee_id.is_not(None), User.id.is_(None))
        )
        assert missing_owner == 0
        generated = await db.get(Activity, "load-activity-000005")
        assert generated.details["synthetic"] is True


async def test_task_pages_report_exact_totals_and_statistics_include_every_row(
    client, database
):
    async with database() as db:
        await populate(db, SMALL)
        await db.execute(
            update(Task).values(
                status="todo",
                completed_at=None,
                due_date=date.today() - timedelta(days=1),
            )
        )
        finished_ids = list(
            (await db.scalars(select(Task.id).order_by(Task.id).limit(20))).all()
        )
        await db.execute(
            update(Task).where(Task.id.in_(finished_ids)).values(status="done")
        )
        await db.commit()
    headers = await auth(client)
    first = (
        await client.post(
            "/api/tools/search_tasks/execute",
            headers=headers,
            json={"arguments": {"overdue": True, "limit": 100}},
        )
    ).json()["data"]
    second = (
        await client.post(
            "/api/tools/search_tasks/execute",
            headers=headers,
            json={"arguments": {"overdue": True, "limit": 100, "offset": 100}},
        )
    ).json()["data"]
    assert first["total_count"] == 120 and first["count"] == 100 and first["has_more"]
    assert (
        second["total_count"] == 120
        and second["count"] == 20
        and not second["has_more"]
    )
    assert not {task["id"] for task in first["tasks"]} & {
        task["id"] for task in second["tasks"]
    }
    statistics = (
        await client.post(
            "/api/tools/get_task_statistics/execute",
            headers=headers,
            json={"arguments": {"overdue": True}},
        )
    ).json()["data"]
    assert statistics["applied_filters"] == {"overdue": True}
    assert statistics["workspace_totals"]["total_tasks"] == 140
    assert statistics["workspace_totals"]["completed_tasks"] == 20
    matches = statistics["matches"]
    assert matches["total_tasks"] == matches["overdue_tasks"] == 120
    assert matches["by_status"] == {"todo": 120}
    assert sum(row["count"] for row in matches["by_project"]) == 120
    assert sum(row["count"] for row in matches["active_by_assignee"]) == 120
    all_stats = (
        await client.post(
            "/api/tools/get_task_statistics/execute",
            headers=headers,
            json={"arguments": {}},
        )
    ).json()["data"]["matches"]
    unassigned_active = sum(
        row["count"]
        for row in all_stats["active_by_assignee"]
        if row["assignee_id"] is None
    )
    assert all_stats["active_unassigned_tasks"] == unassigned_active
    assert all_stats["active_unassigned_tasks"] < all_stats["unassigned_tasks"]


async def test_support_pages_and_aggregate_counts(client, database):
    async with database() as db:
        await populate(db, SMALL)
        await db.commit()
    headers = await auth(client)
    page = (
        await client.post(
            "/api/tools/list_tickets/execute",
            headers=headers,
            json={"arguments": {"limit": 10}},
        )
    ).json()["data"]
    assert page["count"] == 10 and page["total_count"] == 25 and page["has_more"]
    stats = (
        await client.post(
            "/api/tools/get_support_statistics/execute",
            headers=headers,
            json={"arguments": {}},
        )
    ).json()["data"]
    assert stats["total_tickets"] == 25
    assert sum(stats["by_status"].values()) == 25
    assert sum(stats["by_customer"].values()) == 25


async def test_exact_statistics_are_scoped_to_the_callers_workspace(client, database):
    from app.models import Workspace
    from app.security import hash_password

    async with database() as db:
        db.add(Workspace(id="stats-other", name="Other workspace"))
        await db.flush()
        db.add(
            User(
                id="stats-user",
                workspace_id="stats-other",
                name="Other User",
                email="isolated@example.test",
                role="owner",
                password_hash=hash_password("test"),
            )
        )
        await db.commit()
    headers = await auth(client)
    stats = (
        await client.post(
            "/api/tools/get_task_statistics/execute",
            headers=headers,
            json={"arguments": {}},
        )
    ).json()["data"]
    assert (
        stats["workspace_totals"]["total_tasks"]
        == stats["matches"]["total_tasks"]
        == 18
    )
    members = (
        await client.post(
            "/api/tools/list_members/execute", headers=headers, json={"arguments": {}}
        )
    ).json()["data"]["members"]
    assert all(member["id"] != "stats-user" for member in members)
