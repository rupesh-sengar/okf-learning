---
type: Reference
title: Workspace tasks
description: Describes the fields and tools used to count and inspect workspace tasks.
tags: [tasks, data, tools]
status: draft
generated:
  by: codex/orbit-okf
  at: "2026-11-27T06:57:50Z"
sources:
  - id: orbit-task-services
    resource: "Orbit backend source: app/models.py, app/analytics.py, and app/tools.py"
    title: Orbit task model and tool implementation
---
# Schema

| Field | Meaning |
| --- | --- |
| `status` | One of `todo`, `in_progress`, `in_review`, or `done`. |
| `due_date` | Optional calendar date. A missing date cannot satisfy a deadline comparison. |
| `workspace_id` | Workspace scope applied by server tools using the signed-in account. |

# Reading results

Statistics tools compute aggregate counts from the current database. For a search result, `count` is the size of the returned page and `total_count` is the number of matching records across pages.[^orbit-task-services]

For the business definition, see [Overdue tasks](/tasks/overdue.md).

[^orbit-task-services]: Orbit task model and tool implementation.
