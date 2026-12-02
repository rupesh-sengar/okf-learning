"""Deterministic synthetic operations data, appended without replacing existing rows."""

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import random

from sqlalchemy import func, insert, select
from sqlalchemy.ext.asyncio import create_async_engine

from .models import Activity, Base, Document, Project, Task, Ticket, User, Workspace
from .security import hash_password
from .seed import seed


@dataclass
class DatasetSize:
    users: int = 40
    projects: int = 24
    tasks: int = 2400
    tickets: int = 600
    documents: int = 120
    activities: int = 7200


PROJECTS = [
    ("Website refresh", "WEB", "Marketing website performance and accessibility"),
    ("Customer portal", "APP", "Self-service account access and customer reporting"),
    ("Brand evolution", "BRD", "Brand identity and content guidelines"),
    ("Internal operations", "OPS", "Team workflows and operational reliability"),
    (
        "Payment reliability",
        "PAY",
        "Reliable payment collection, refunds, and reconciliation",
    ),
    (
        "Subscription billing",
        "BILL",
        "Proration, recurring invoices, and tax calculations",
    ),
    ("Mobile checkout", "MOB", "Fast, accessible mobile purchasing experiences"),
    (
        "Partner API",
        "API",
        "Partner authentication, webhooks, and integration contracts",
    ),
    ("Warehouse visibility", "WH", "Stock visibility and shipment exception tracking"),
    ("Customer analytics", "DATA", "Trusted product analytics and customer reporting"),
    ("Identity platform", "IAM", "SSO, account recovery, and workspace permissions"),
    ("Search experience", "SRCH", "Relevant search, filters, and saved views"),
    (
        "Notification service",
        "MSG",
        "Reliable email, push, and notification preferences",
    ),
    ("Design system", "DS", "Reusable, accessible components and design tokens"),
    (
        "Developer experience",
        "DEV",
        "Local development, CI reliability, and release tooling",
    ),
    ("Data migration", "MIG", "Verified, reversible customer data migrations"),
    (
        "Security readiness",
        "SEC",
        "Access reviews, vulnerability remediation, and incident drills",
    ),
    (
        "Customer onboarding",
        "ONB",
        "Faster activation, guided setup, and documentation",
    ),
    ("Reporting exports", "RPT", "Accurate, scheduled CSV and PDF exports"),
    ("Pricing experiments", "PRICE", "Measured packaging and pricing experiments"),
    (
        "Infrastructure efficiency",
        "INFRA",
        "Capacity planning, cost control, and observability",
    ),
    (
        "International expansion",
        "INTL",
        "Localization, currencies, and regional release readiness",
    ),
    ("Help center", "HELP", "Useful support content and self-service troubleshooting"),
    (
        "Reliability program",
        "SRE",
        "Service objectives, incident response, and resilient releases",
    ),
]
PEOPLE = [
    "Avery Patel",
    "Jordan Kim",
    "Priya Shah",
    "Noah Bennett",
    "Sofia Martinez",
    "Liam Brooks",
    "Amara Okafor",
    "Ethan Davis",
    "Isabella Rossi",
    "Arjun Mehta",
    "Grace Park",
    "Oliver Hughes",
    "Zara Khan",
    "Lucas Silva",
    "Chloe Martin",
    "Daniel Lee",
    "Leila Haddad",
    "Henry Evans",
    "Anika Rao",
    "Mateo Garcia",
    "Ella Thompson",
    "Kai Nakamura",
    "Mila Novak",
    "Oscar Reed",
    "Nina Fischer",
    "Theo Walker",
    "Riya Kapoor",
    "Leo Anderson",
    "Freya Wilson",
    "Adam Hassan",
    "Eva Laurent",
    "Felix Chen",
    "Isha Nair",
    "Max Turner",
    "Hana Ito",
    "Ben Cooper",
]
CUSTOMERS = [
    "Lumen Labs",
    "Acme Studio",
    "Fieldwork Co.",
    "Cedar Commerce",
    "Harbor Supply",
    "Atlas Works",
    "Maple Cloud",
    "Juniper Retail",
    "Willow Systems",
    "Summit Logistics",
    "Copper Finch",
    "Bluefern Media",
    "Pinecone Labs",
    "Silverline Goods",
    "Mosaic Studio",
    "Riverbend Tech",
    "Sage Orchard",
    "Ember Supply",
    "Brightpath Learning",
    "Evergreen Tools",
    "Meadow Analytics",
    "Coastline Digital",
    "Oakbridge Services",
    "Coral Ventures",
    "Sunbeam Software",
    "Granite Commerce",
    "Cloudberry Apps",
    "Foxglove Design",
    "Birchwood Partners",
    "Windward Products",
]
WORK = [
    ("Implement", "retry handling", "Engineering"),
    ("Review", "permission boundaries", "Security"),
    ("Validate", "edge-case calculations", "QA"),
    ("Design", "the empty-state experience", "Design"),
    ("Resolve", "duplicate event processing", "Engineering"),
    ("Document", "the rollback procedure", "Operations"),
    ("Optimize", "slow database queries", "Performance"),
    ("Test", "the account recovery flow", "QA"),
    ("Audit", "keyboard navigation", "Accessibility"),
    ("Reconcile", "customer reporting totals", "Data"),
    ("Investigate", "intermittent timeouts", "Reliability"),
    ("Prepare", "release acceptance checks", "Operations"),
    ("Configure", "alert thresholds", "Reliability"),
    ("Improve", "error messages", "Design"),
    ("Verify", "webhook signatures", "Security"),
    ("Update", "integration contracts", "Engineering"),
]


async def copy_sqlite(db, source_path):
    """Import only into an empty destination; retain IDs, history, and password hashes."""
    if await db.scalar(select(func.count()).select_from(Workspace)):
        return {"status": "skipped", "reason": "Destination already has workspace data"}
    source = create_async_engine(f"sqlite+aiosqlite:///{source_path}")
    counts = {}
    try:
        async with source.connect() as connection:
            for table in Base.metadata.sorted_tables:
                rows = [
                    dict(row)
                    for row in (await connection.execute(select(table))).mappings()
                ]
                for row in rows:
                    for key, value in row.items():
                        if isinstance(value, datetime) and value.tzinfo is None:
                            row[key] = value.replace(tzinfo=timezone.utc)
                for offset in range(0, len(rows), 250):
                    await db.execute(insert(table), rows[offset : offset + 250])
                counts[table.name] = len(rows)
    finally:
        await source.dispose()
    return {"status": "imported", "counts": counts}


async def populate(db, size=None, as_of=None):
    size = size or DatasetSize()
    today = as_of or date.today()
    anchor = datetime.combine(today, datetime.min.time(), tzinfo=timezone.utc)
    rng = random.Random(20261127)
    await seed(db)
    workspace = await db.get(Workspace, "ws-northstar")
    if workspace is None:
        raise ValueError(
            "The Northstar learning workspace is missing; no existing data was replaced."
        )
    ws = workspace.id

    async def rows(model):
        return list(
            (
                await db.scalars(
                    select(model).where(model.workspace_id == ws).order_by(model.id)
                )
            ).all()
        )

    people = await rows(User)
    password_hash = hash_password("orbit-demo")
    for index in range(len(people), size.users):
        name = PEOPLE[(index - 4) % len(PEOPLE)]
        person = User(
            id=f"load-user-{index + 1:03}",
            workspace_id=ws,
            name=name,
            email=f"{name.lower().replace(' ', '.')}@orbit.demo",
            password_hash=password_hash,
            role="manager"
            if index % 8 == 0
            else "viewer"
            if index % 13 == 0
            else "member",
            color=rng.choice(["#d7e9e1", "#e7def4", "#dce9fc", "#fce5cd"]),
            created_at=anchor - timedelta(days=200 + index),
        )
        db.add(person)
        people.append(person)
    await db.flush()
    writers = [person for person in people if person.role != "viewer"]

    projects = await rows(Project)
    for index in range(len(projects), size.projects):
        name, code, goal = PROJECTS[index % len(PROJECTS)]
        if index >= len(PROJECTS):
            name, code = (
                f"{name} phase {index // len(PROJECTS) + 1}",
                f"{code}{index // len(PROJECTS) + 1}",
            )
        project = Project(
            id=f"load-project-{index + 1:03}",
            workspace_id=ws,
            name=name,
            code=code,
            description=f"{goal}. Deliver a production-ready release with customer acceptance checks, operational documentation, and measurable success criteria.",
            color=rng.choice(["#7264c4", "#4485c5", "#d68a43", "#44977d"]),
            status="at_risk" if index % 5 == 0 else "on_track",
            due_date=today + timedelta(days=rng.randint(5, 90)),
            created_at=anchor - timedelta(days=rng.randint(45, 240)),
        )
        db.add(project)
        projects.append(project)
    await db.flush()
    projects.sort(key=lambda project: project.code)

    tasks = await rows(Task)
    for index in range(len(tasks), size.tasks):
        project = projects[index % len(projects)]
        verb, subject, tag = WORK[(index // len(projects) + index % 7) % len(WORK)]
        customer = CUSTOMERS[index % len(CUSTOMERS)]
        status = rng.choices(
            ["done", "in_progress", "todo", "in_review"], [50, 25, 20, 5]
        )[0]
        offset = rng.randint(-100, -1) if status == "done" else rng.randint(-21, 45)
        due = today + timedelta(days=offset)
        created = min(
            anchor - timedelta(days=rng.randint(10, 180)),
            datetime.combine(
                due - timedelta(days=7), datetime.min.time(), tzinfo=timezone.utc
            ),
        )
        completed = (
            min(
                anchor - timedelta(hours=1),
                datetime.combine(due, datetime.min.time(), tzinfo=timezone.utc)
                + timedelta(days=rng.randint(-4, 7)),
            )
            if status == "done"
            else None
        )
        task = Task(
            id=f"load-task-{index + 1:06}",
            workspace_id=ws,
            key=f"{project.code}-{1000 + index}",
            title=f"{verb} {subject} for {project.name} · batch {index // len(projects) + 1}",
            description=f"Context: {customer} depends on {project.name.lower()} for daily operations.\n\nScope: {verb.lower()} {subject}; cover normal, empty, and failure cases.\n\nAcceptance criteria:\n- Verify behavior with representative customer data\n- Add appropriate regression coverage and confirm the result\n- Record rollout and rollback steps in the project runbook\n\nImpact: reduce manual work and support escalations for {customer}.",
            project_id=project.id,
            assignee_id=None if index % 17 == 0 else writers[index % len(writers)].id,
            status=status,
            priority=rng.choices(["urgent", "high", "medium", "low"], [7, 25, 48, 20])[
                0
            ],
            due_date=due,
            tags=[tag, "Customer impact"] if index % 4 == 0 else [tag],
            created_at=created,
            completed_at=completed,
        )
        db.add(task)
        tasks.append(task)
    await db.flush()
    by_project = {
        project.id: [task for task in tasks if task.project_id == project.id]
        for project in projects
    }

    tickets = await rows(Ticket)
    symptoms = [
        "Sign-in callback fails intermittently",
        "Report totals do not match exported data",
        "Webhook deliveries are delayed",
        "Duplicate invoice appears after retry",
        "Keyboard focus is lost after saving",
        "CSV export times out for larger accounts",
        "Notification preferences are not retained",
        "Customer records show stale status",
    ]
    for index in range(len(tickets), size.tickets):
        project = projects[index % len(projects)]
        related = by_project[project.id]
        reference = related[index % len(related)].key if related else project.code
        ticket = Ticket(
            id=f"load-ticket-{index + 1:05}",
            workspace_id=ws,
            key=f"SUP-{1000 + index}",
            subject=f"{symptoms[index % len(symptoms)]} · {project.name}",
            customer=CUSTOMERS[index % len(CUSTOMERS)],
            description=f"Customer scenario: a team member is using {project.name.lower()} during normal business hours.\n\nSteps to reproduce:\n1. Open the customer workspace\n2. Complete the primary workflow using an existing account\n3. Retry after a slow response and compare the resulting state\n\nExpected: one consistent result with a clear success message.\nObserved: {symptoms[index % len(symptoms)].lower()}.\nRelated engineering work: {reference}.\nSupport policy: urgent issues receive an initial response within four business hours.",
            status=rng.choices(["resolved", "in_progress", "open"], [60, 20, 20])[0],
            priority=rng.choices(["urgent", "high", "medium", "low"], [8, 27, 45, 20])[
                0
            ],
            project_id=project.id,
            created_at=anchor
            - timedelta(days=rng.randint(0, 100), hours=rng.randint(0, 23)),
        )
        db.add(ticket)
        tickets.append(ticket)

    documents = await rows(Document)
    kinds = [
        "Operational runbook",
        "Release acceptance plan",
        "Incident response guide",
        "Customer onboarding guide",
        "Architecture decision record",
    ]
    for index in range(len(documents), size.documents):
        project = projects[index % len(projects)]
        kind = kinds[(index // len(projects)) % len(kinds)]
        owner = writers[index % len(writers)]
        content = f"# {project.name}: {kind.lower()}\n\nOwner: {owner.name}. Project code: {project.code}.\n\n## Purpose\n{project.description}\n\n## Operating procedure\n1. Check the project's active tasks and customer support tickets.\n2. Identify the affected workflow, customer impact, and current record version.\n3. Reproduce the issue with a representative customer account.\n4. Agree on an owner and acceptance criteria before implementing a fix.\n\n## Service expectations\nUrgent support requests require an initial response within four business hours. High-priority issues should have a documented next step within one business day.\n\n## Release gates\nRun API tests and the frontend build. Verify authentication, permissions, error handling, and the rollback procedure. The project owner approves the release.\n\n## Escalation\nEscalate overdue high-priority work to {owner.name}. Record decisions in the task and keep customer communications aligned with the support ticket.\n\n## Data note\nThis document belongs to a synthetic local learning dataset; customer and employee scenarios are illustrative."
        db.add(
            Document(
                id=f"load-document-{index + 1:04}",
                workspace_id=ws,
                title=f"{project.name}: {kind}",
                content=content,
                category="Engineering" if index % 3 == 0 else "Operations",
                author_id=owner.id,
                created_at=anchor - timedelta(days=rng.randint(1, 120)),
            )
        )

    count = await db.scalar(
        select(func.count()).select_from(Activity).where(Activity.workspace_id == ws)
    )
    for index in range(count, size.activities):
        task = tasks[index % len(tasks)]
        actor = writers[index % len(writers)]
        action = ["task.created", "task.updated", "task.assigned"][index % 3]
        task_created = (
            task.created_at.replace(tzinfo=timezone.utc)
            if task.created_at.tzinfo is None
            else task.created_at
        )
        created_at = (
            task_created
            if action == "task.created"
            else max(
                task_created,
                anchor
                - timedelta(days=rng.randint(0, 90), minutes=rng.randint(0, 1400)),
            )
        )
        db.add(
            Activity(
                id=f"load-activity-{index + 1:06}",
                workspace_id=ws,
                actor_id=actor.id,
                action=action,
                entity_type="task",
                entity_id=task.id,
                summary=f"{action.split('.')[-1]} {task.key} · {task.title}",
                details={
                    "synthetic": True,
                    "dataset": "operations-v1",
                    "status": task.status,
                    "priority": task.priority,
                },
                created_at=created_at,
            )
        )
    await db.flush()
    return await report(db, today)


async def report(db, as_of=None):
    today = as_of or date.today()
    counts = {
        model.__tablename__: await db.scalar(select(func.count()).select_from(model))
        for model in [Workspace, User, Project, Task, Ticket, Document, Activity]
    }
    status = dict(
        (
            await db.execute(select(Task.status, func.count()).group_by(Task.status))
        ).all()
    )
    priority = dict(
        (
            await db.execute(
                select(Task.priority, func.count()).group_by(Task.priority)
            )
        ).all()
    )
    overdue = await db.scalar(
        select(func.count())
        .select_from(Task)
        .where(Task.status != "done", Task.due_date < today)
    )
    open_tickets = await db.scalar(
        select(func.count()).select_from(Ticket).where(Ticket.status != "resolved")
    )
    customers = await db.scalar(select(func.count(func.distinct(Ticket.customer))))
    return {
        "dataset": "operations-v1",
        "synthetic": True,
        "as_of": today.isoformat(),
        "counts": counts,
        "task_status": status,
        "task_priority": priority,
        "overdue_tasks": overdue,
        "open_tickets": open_tickets,
        "distinct_customers": customers,
    }
