from app.models import Project, User, Workspace
from app.security import hash_password
from conftest import auth


async def test_authentication_and_private_fields(client):
    assert (await client.get("/api/workspace")).status_code == 401
    assert (
        await client.post(
            "/api/auth/login", json={"email": "alex@orbit.demo", "password": "wrong"}
        )
    ).status_code == 401
    headers = await auth(client)
    response = await client.get("/api/workspace", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert len(body["projects"]) == 4
    assert len(body["tasks"]) == 18
    assert body["summary"]["overdue_tasks"] == 2
    assert all("password_hash" not in user for user in body["users"])


async def test_task_lifecycle_and_conflict(client):
    headers = await auth(client)
    created = await client.post(
        "/api/tasks",
        headers=headers,
        json={
            "title": "Verify a release",
            "project_id": "project-web",
            "priority": "high",
        },
    )
    assert created.status_code == 201
    task = created.json()
    assert task["version"] == 1
    changed = await client.patch(
        f"/api/tasks/{task['id']}",
        headers=headers,
        json={"expected_version": 1, "status": "done"},
    )
    assert changed.status_code == 200
    assert changed.json()["version"] == 2
    assert changed.json()["completed_at"] is not None
    stale = await client.patch(
        f"/api/tasks/{task['id']}",
        headers=headers,
        json={"expected_version": 1, "status": "todo"},
    )
    assert stale.status_code == 409
    snapshot = (await client.get("/api/workspace", headers=headers)).json()
    assert (
        next(t for t in snapshot["tasks"] if t["id"] == task["id"])["status"] == "done"
    )
    assert any(
        a["action"] == "task.created" and a["entity_id"] == task["id"]
        for a in snapshot["activities"]
    )


async def test_viewer_cannot_write_directly_or_via_tool(client):
    headers = await auth(client, "sam")
    assert (
        await client.post(
            "/api/tasks",
            headers=headers,
            json={"title": "Forbidden", "project_id": "project-web"},
        )
    ).status_code == 403
    tool = await client.post(
        "/api/tools/create_task/execute",
        headers=headers,
        json={"arguments": {"title": "Forbidden", "project_id": "project-web"}},
    )
    assert tool.json()["status"] == "denied"
    snapshot = (await client.get("/api/workspace", headers=headers)).json()
    assert len(snapshot["tasks"]) == 18
    assert len(snapshot["proposals"]) == 0
    assert snapshot["tool_calls"][0]["status"] == "denied"


async def test_proposal_requires_approval_and_cannot_run_twice(client):
    headers = await auth(client)
    proposal = (
        await client.post(
            "/api/tools/create_task/execute",
            headers=headers,
            json={
                "arguments": {"title": "An approved task", "project_id": "project-web"}
            },
        )
    ).json()
    assert proposal["status"] == "needs_approval"
    before = (await client.get("/api/tasks", headers=headers)).json()
    assert not any(t["title"] == "An approved task" for t in before)
    path = f"/api/proposals/{proposal['proposal_id']}/review"
    approved = await client.post(path, headers=headers, json={"decision": "approve"})
    assert approved.status_code == 200
    assert approved.json()["result"]["title"] == "An approved task"
    assert (
        await client.post(path, headers=headers, json={"decision": "approve"})
    ).status_code == 409
    after = (await client.get("/api/tasks", headers=headers)).json()
    assert sum(t["title"] == "An approved task" for t in after) == 1


async def test_member_cannot_review_and_rejection_changes_nothing(client):
    member = await auth(client, "james")
    owner = await auth(client)
    proposal = (
        await client.post(
            "/api/tools/create_task/execute",
            headers=member,
            json={"arguments": {"title": "Not approved", "project_id": "project-web"}},
        )
    ).json()
    path = f"/api/proposals/{proposal['proposal_id']}/review"
    assert (
        await client.post(path, headers=member, json={"decision": "approve"})
    ).status_code == 403
    assert (await client.post(path, headers=owner, json={"decision": "reject"})).json()[
        "status"
    ] == "rejected"
    assert len((await client.get("/api/tasks", headers=owner)).json()) == 18


async def test_stale_proposal_does_not_overwrite_current_data(client):
    headers = await auth(client)
    proposal = (
        await client.post(
            "/api/tools/update_task/execute",
            headers=headers,
            json={
                "arguments": {
                    "task_id": "task-web-101",
                    "expected_version": 1,
                    "status": "done",
                }
            },
        )
    ).json()
    await client.patch(
        "/api/tasks/task-web-101",
        headers=headers,
        json={"expected_version": 1, "title": "A newer title"},
    )
    reviewed = await client.post(
        f"/api/proposals/{proposal['proposal_id']}/review",
        headers=headers,
        json={"decision": "approve"},
    )
    assert reviewed.status_code == 409
    snapshot = (await client.get("/api/workspace", headers=headers)).json()
    task = next(t for t in snapshot["tasks"] if t["id"] == "task-web-101")
    assert task["title"] == "A newer title"
    assert task["status"] == "in_progress"
    assert snapshot["proposals"][0]["status"] == "pending"


async def test_cross_workspace_records_are_inaccessible(client, database):
    async with database() as db:
        db.add(Workspace(id="other-workspace", name="Private workspace"))
        await db.flush()
        db.add(
            User(
                id="other-user",
                workspace_id="other-workspace",
                name="Other User",
                email="other@example.test",
                role="owner",
                password_hash=hash_password("test"),
            )
        )
        db.add(
            Project(
                id="other-project",
                workspace_id="other-workspace",
                name="Secret project",
                code="SEC",
            )
        )
        await db.commit()
    headers = await auth(client)
    assert (
        await client.post(
            "/api/tasks",
            headers=headers,
            json={"title": "Cross workspace", "project_id": "other-project"},
        )
    ).status_code == 404
    assert (
        await client.post(
            "/api/tasks",
            headers=headers,
            json={
                "title": "Wrong assignee",
                "project_id": "project-web",
                "assignee_id": "other-user",
            },
        )
    ).status_code == 404
    result = (
        await client.post(
            "/api/tools/get_project_summary/execute",
            headers=headers,
            json={"arguments": {"project_id": "other-project"}},
        )
    ).json()
    assert result["status"] == "error" and result["code"] == 404
    assert (
        "Secret project"
        not in (await client.get("/api/workspace", headers=headers)).text
    )


async def test_conversations_are_private(client, model_stub):
    owner = await auth(client)
    manager = await auth(client, "maya")
    sent = (
        await client.post(
            "/api/chat", headers=owner, json={"message": "Summarize Customer portal"}
        )
    ).json()
    thread = sent["thread_id"]
    assert "Customer portal" in sent["message"]["content"]
    assert (
        len((await client.get(f"/api/chat/threads/{thread}", headers=owner)).json())
        == 2
    )
    assert (
        await client.get(f"/api/chat/threads/{thread}", headers=manager)
    ).status_code == 404
    assert (
        await client.post(
            "/api/chat", headers=manager, json={"thread_id": thread, "message": "Hello"}
        )
    ).status_code == 404


async def test_missing_provider_key_returns_setup_error_without_creating_records(
    client,
):
    headers = await auth(client)
    reply = await client.post(
        "/api/chat",
        headers=headers,
        json={"message": "Find overdue tasks and propose follow-ups"},
    )
    assert reply.status_code == 503
    assert "DEEPSEEK_API_KEY" in reply.json()["detail"]
    snapshot = (await client.get("/api/workspace", headers=headers)).json()
    assert len(snapshot["tasks"]) == 18
    assert snapshot["proposals"] == []
    assert snapshot["tool_calls"] == []
    assert (await client.get("/api/chat/threads", headers=headers)).json() == []


async def test_knowledge_returns_sources_for_the_model(client):
    headers = await auth(client)
    reply = (
        await client.post(
            "/api/tools/search_knowledge/execute",
            headers=headers,
            json={"arguments": {"query": "release checklist"}},
        )
    ).json()
    assert reply["status"] == "success"
    assert reply["data"]["sources"][0]["url"] == "/knowledge?doc=doc-release"


async def test_invalid_tool_arguments_are_traced(client):
    headers = await auth(client)
    response = (
        await client.post(
            "/api/tools/create_task/execute",
            headers=headers,
            json={"arguments": {"title": "", "project_id": "project-web"}},
        )
    ).json()
    assert response["status"] == "error" and response["code"] == 422
    snapshot = (await client.get("/api/workspace", headers=headers)).json()
    assert snapshot["tool_calls"][0]["status"] == "error"
    assert len(snapshot["proposals"]) == 0


async def test_search_escapes_sql_wildcards_and_validation_rejects_nulls(client):
    headers = await auth(client)
    assert (await client.get("/api/tasks?q=%25", headers=headers)).json() == []
    assert (
        await client.patch(
            "/api/tasks/task-web-101",
            headers=headers,
            json={"expected_version": 1, "title": None},
        )
    ).status_code == 422
    assert (
        await client.post(
            "/api/tasks",
            headers=headers,
            json={
                "title": "Invalid",
                "project_id": "project-web",
                "status": "invented",
            },
        )
    ).status_code == 422


async def test_ticket_update_and_audit(client):
    headers = await auth(client)
    updated = await client.patch(
        "/api/tickets/ticket-1",
        headers=headers,
        json={"expected_version": 1, "status": "resolved"},
    )
    assert updated.status_code == 200 and updated.json()["version"] == 2
    snapshot = (await client.get("/api/workspace", headers=headers)).json()
    assert snapshot["summary"]["open_tickets"] == 2
    assert any(a["action"] == "ticket.updated" for a in snapshot["activities"])


async def test_project_codes_are_unique_within_a_workspace(client):
    headers = await auth(client)
    first = await client.post(
        "/api/projects",
        headers=headers,
        json={"name": "A fresh project", "code": "NEW"},
    )
    assert first.status_code == 201
    duplicate = await client.post(
        "/api/projects",
        headers=headers,
        json={"name": "Another project", "code": "NEW"},
    )
    assert duplicate.status_code == 409


async def test_tools_catalog_exposes_valid_schemas(client):
    headers = await auth(client)
    tools = (await client.get("/api/tools", headers=headers)).json()
    assert len(tools) == 13
    assert all(tool["parameters"]["additionalProperties"] is False for tool in tools)
    assert next(t for t in tools if t["name"] == "create_task")["requires_approval"]
