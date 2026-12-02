from datetime import date, timedelta

from sqlalchemy import select

from .models import Activity, Document, Project, Task, Ticket, User, Workspace, now
from .security import hash_password


async def seed(db):
    if await db.scalar(select(Workspace.id).limit(1)):
        return
    today = date.today()
    workspace = Workspace(id="ws-northstar", name="Northstar Studio")
    db.add(workspace)
    await db.flush()
    people = [
        ("user-alex", "Alex Morgan", "alex@orbit.demo", "owner", "#d7e9e1"),
        ("user-maya", "Maya Chen", "maya@orbit.demo", "manager", "#e7def4"),
        ("user-james", "James Wilson", "james@orbit.demo", "member", "#dce9fc"),
        ("user-sam", "Sam Rivera", "sam@orbit.demo", "viewer", "#fce5cd"),
    ]
    password_hash = hash_password("orbit-demo")
    for user_id, name, email, role, color in people:
        db.add(
            User(
                id=user_id,
                workspace_id=workspace.id,
                name=name,
                email=email,
                role=role,
                color=color,
                password_hash=password_hash,
            )
        )
    await db.flush()
    projects = [
        (
            "project-web",
            "Website refresh",
            "WEB",
            "#7264c4",
            "on_track",
            12,
            "A clearer story, a faster experience. Reimagining the Northstar website from the ground up.",
        ),
        (
            "project-app",
            "Customer portal",
            "APP",
            "#4485c5",
            "at_risk",
            7,
            "Give every customer a single place for their projects, invoices, and conversations.",
        ),
        (
            "project-brand",
            "Brand evolution",
            "BRD",
            "#d68a43",
            "on_track",
            21,
            "Build a thoughtful identity system for the next chapter of Northstar.",
        ),
        (
            "project-ops",
            "Internal operations",
            "OPS",
            "#44977d",
            "on_track",
            30,
            "Make the everyday work flow better, from onboarding to release day.",
        ),
    ]
    for pid, name, code, color, status, offset, description in projects:
        db.add(
            Project(
                id=pid,
                workspace_id=workspace.id,
                name=name,
                code=code,
                color=color,
                status=status,
                due_date=today + timedelta(days=offset),
                description=description,
            )
        )
    await db.flush()
    task_data = [
        (
            "WEB-101",
            "Finalize homepage explorations",
            "project-web",
            "user-maya",
            "in_progress",
            "high",
            1,
            ["Design"],
        ),
        (
            "WEB-102",
            "Review landing page copy",
            "project-web",
            "user-alex",
            "in_review",
            "medium",
            0,
            ["Content"],
        ),
        (
            "WEB-103",
            "Audit mobile accessibility",
            "project-web",
            "user-james",
            "todo",
            "high",
            -2,
            ["Engineering"],
        ),
        (
            "WEB-104",
            "Set up performance budgets",
            "project-web",
            "user-james",
            "done",
            "medium",
            -3,
            ["Engineering"],
        ),
        (
            "WEB-105",
            "Build reusable navigation components",
            "project-web",
            "user-james",
            "done",
            "medium",
            -5,
            ["Engineering"],
        ),
        (
            "WEB-106",
            "Document the content model",
            "project-web",
            "user-maya",
            "done",
            "low",
            -1,
            ["Content"],
        ),
        (
            "APP-201",
            "Connect customer authentication",
            "project-app",
            "user-james",
            "in_progress",
            "urgent",
            -1,
            ["Engineering"],
        ),
        (
            "APP-202",
            "Map the onboarding journey",
            "project-app",
            "user-maya",
            "in_review",
            "high",
            2,
            ["Design"],
        ),
        (
            "APP-203",
            "Implement project activity feed",
            "project-app",
            "user-james",
            "todo",
            "medium",
            4,
            ["Engineering"],
        ),
        (
            "APP-204",
            "Test invoice export flow",
            "project-app",
            "user-alex",
            "todo",
            "high",
            3,
            ["QA"],
        ),
        (
            "APP-205",
            "Define API response contracts",
            "project-app",
            "user-james",
            "done",
            "medium",
            -4,
            ["Engineering"],
        ),
        (
            "BRD-301",
            "Explore a warmer color palette",
            "project-brand",
            "user-maya",
            "in_progress",
            "medium",
            3,
            ["Design"],
        ),
        (
            "BRD-302",
            "Prepare stakeholder moodboards",
            "project-brand",
            "user-alex",
            "done",
            "medium",
            -2,
            ["Design"],
        ),
        (
            "BRD-303",
            "Write voice and tone guidelines",
            "project-brand",
            "user-maya",
            "todo",
            "low",
            8,
            ["Content"],
        ),
        (
            "OPS-401",
            "Update the release checklist",
            "project-ops",
            "user-alex",
            "todo",
            "medium",
            2,
            ["Operations"],
        ),
        (
            "OPS-402",
            "Review workspace permissions",
            "project-ops",
            "user-alex",
            "done",
            "high",
            -1,
            ["Operations"],
        ),
        (
            "OPS-403",
            "Document incident response process",
            "project-ops",
            "user-james",
            "todo",
            "high",
            6,
            ["Operations"],
        ),
        (
            "OPS-404",
            "Automate weekly project reporting",
            "project-ops",
            "user-alex",
            "in_progress",
            "medium",
            5,
            ["Operations"],
        ),
    ]
    for index, (key, title, pid, assignee, status, priority, offset, tags) in enumerate(
        task_data
    ):
        created = now() - timedelta(days=10 - index % 8)
        db.add(
            Task(
                id=f"task-{key.lower()}",
                workspace_id=workspace.id,
                key=key,
                title=title,
                description=f"Coordinate with the team to deliver this work for {next(p[1] for p in projects if p[0] == pid)}.\n\nAcceptance criteria:\n- Review the implementation with the project owner\n- Document decisions and verify the result",
                project_id=pid,
                assignee_id=assignee,
                status=status,
                priority=priority,
                due_date=today + timedelta(days=offset),
                tags=tags,
                created_at=created,
                completed_at=now() - timedelta(days=index % 7)
                if status == "done"
                else None,
            )
        )
    documents = [
        (
            "doc-release",
            "The release checklist",
            "Engineering",
            "# The release checklist\n\nBefore every release, the owner must complete these checks.\n\n## Quality gates\n- Run backend tests and the frontend production build.\n- Verify keyboard navigation and mobile layouts.\n- Check database migrations against a fresh database.\n\n## Approval\nThe project owner approves the release. High-impact changes require a second reviewer.\n\n## Rollback\nKeep the previous release available. If error rates rise, roll back immediately and open an incident ticket.",
        ),
        (
            "doc-brand",
            "Brand foundations",
            "Design",
            "# Brand foundations\n\nNorthstar is thoughtful, clear, and quietly confident.\n\n## Voice\nUse plain language. Lead with what matters. Write to one person.\n\n## Visual direction\nUse forest green as the primary color, soft neutral surfaces, generous space, and purposeful typography.\n\n## Accessibility\nMaintain WCAG AA contrast, visible focus indicators, and descriptive labels.",
        ),
        (
            "doc-onboarding",
            "Customer onboarding playbook",
            "Operations",
            "# Customer onboarding playbook\n\n## Day one\nAssign a project owner and schedule a discovery call. Collect the customer's goals and success criteria.\n\n## First week\nCreate a shared project, agree on milestones, and invite stakeholders to the customer portal.\n\n## Ongoing\nShare a weekly update every Friday. Escalate overdue milestones to the project owner.",
        ),
        (
            "doc-auth",
            "Customer portal authentication",
            "Engineering",
            "# Customer portal authentication\n\nThe customer portal uses short-lived access tokens.\n\n## Current blocker\nThe identity provider callback is returning an invalid audience error in staging. James owns the fix.\n\n## Resolution plan\nAlign the staging audience with the configured API identifier, rotate staging credentials, and rerun the sign-in integration checks.\n\n## Support\nLink authentication incidents to the Customer portal project.",
        ),
        (
            "doc-agents",
            "Working with the Orbit assistant",
            "Operations",
            "# Working with the Orbit assistant\n\nThe assistant reads workspace data through typed tools. It never receives direct database access.\n\n## Changes\nEvery assistant write creates a pending proposal. A workspace owner or manager must approve it before data changes. Stale proposals cannot overwrite newer task versions.\n\n## Model connection\nDeepSeek is the default model provider. The model chooses typed tools and generates answers from their live results. OpenAI is also supported. If no API key is configured, chat shows setup instructions. There are no keyword-based reply fallbacks.\n\n## Traceability\nRead tool inputs and outputs in Agent activity. Knowledge search returns document IDs and excerpts for citations.",
        ),
    ]
    for did, title, category, content in documents:
        db.add(
            Document(
                id=did,
                workspace_id=workspace.id,
                title=title,
                category=category,
                content=content,
                author_id="user-maya",
            )
        )
    for index, (subject, description, customer, priority, status, pid) in enumerate(
        [
            (
                "Unable to sign in to the customer portal",
                "Sign-in redirects back to the login screen in the staging environment.",
                "Lumen Labs",
                "urgent",
                "open",
                "project-app",
            ),
            (
                "Invoice PDF is missing the company logo",
                "The exported invoice shows an empty space where the logo should be.",
                "Acme Studio",
                "medium",
                "in_progress",
                "project-app",
            ),
            (
                "Mobile navigation overlaps the hero",
                "On smaller screens the navigation covers the homepage headline.",
                "Fieldwork Co.",
                "high",
                "open",
                "project-web",
            ),
            (
                "Request access to brand assets",
                "Please share the latest approved logos and typography files.",
                "Lumen Labs",
                "low",
                "resolved",
                "project-brand",
            ),
        ]
    ):
        db.add(
            Ticket(
                id=f"ticket-{index + 1}",
                workspace_id=workspace.id,
                key=f"SUP-{101 + index}",
                subject=subject,
                description=description,
                customer=customer,
                priority=priority,
                status=status,
                project_id=pid,
            )
        )
    await db.flush()
    for index, (actor, summary, action, entity_id) in enumerate(
        [
            (
                "user-maya",
                "updated homepage explorations",
                "task.updated",
                "task-web-101",
            ),
            (
                "user-james",
                "completed performance budgets",
                "task.updated",
                "task-web-104",
            ),
            (
                "user-alex",
                "reviewed workspace permissions",
                "task.updated",
                "task-ops-402",
            ),
            (
                "user-maya",
                "published the customer onboarding playbook",
                "document.created",
                "doc-onboarding",
            ),
        ]
    ):
        db.add(
            Activity(
                workspace_id=workspace.id,
                actor_id=actor,
                action=action,
                entity_type="document" if "document" in action else "task",
                entity_id=entity_id,
                summary=summary,
                created_at=now() - timedelta(minutes=18 + index * 43),
            )
        )
