---
type: Metric
title: Overdue tasks
description: Defines which tasks count as overdue and where to get the current count.
tags: [tasks, deadlines, operations]
status: draft
generated:
  by: codex/orbit-okf
  at: "2026-11-27T06:57:50Z"
sources:
  - id: task-records
    resource: task-records.md
    title: Workspace tasks
---
# Definition

A task is overdue when its due date falls strictly before the server's current calendar date and its status is anything other than `done`. Tasks due today and tasks without a due date are excluded.[^task-records]

# Live count

The live workspace count is `overdue_tasks` from `get_workspace_summary`. For a filtered breakdown, `get_task_statistics` with `overdue: true` returns counts under `matches` and workspace-wide totals under `workspace_totals`. Use `search_tasks` with the overdue filter for individual examples.

See [Workspace tasks](task-records.md) for status, date, and page-count semantics.

[^task-records]: Workspace tasks.
