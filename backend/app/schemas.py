from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

TaskStatus = Literal["todo", "in_progress", "in_review", "done"]
Priority = Literal["low", "medium", "high", "urgent"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Login(Input):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=200)


class ProjectCreate(Input):
    name: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=10000)
    code: str = Field(min_length=2, max_length=10, pattern=r"^[A-Z][A-Z0-9]+$")
    color: str = Field(default="#6366f1", pattern=r"^#[0-9a-fA-F]{6}$")
    due_date: date | None = None


class TaskCreate(Input):
    title: str = Field(min_length=1, max_length=240)
    description: str = Field(default="", max_length=10000)
    project_id: str
    assignee_id: str | None = None
    status: TaskStatus = "todo"
    priority: Priority = "medium"
    due_date: date | None = None
    tags: list[str] = Field(default_factory=list, max_length=10)


class TaskUpdate(Input):
    expected_version: int = Field(ge=1)
    title: str | None = Field(default=None, min_length=1, max_length=240)
    description: str | None = Field(default=None, max_length=10000)
    status: TaskStatus | None = None
    priority: Priority | None = None
    assignee_id: str | None = None
    due_date: date | None = None


class DocumentCreate(Input):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=100000)
    category: str = Field(default="General", min_length=1, max_length=40)


class TicketCreate(Input):
    subject: str = Field(min_length=1, max_length=240)
    description: str = Field(min_length=1, max_length=10000)
    customer: str = Field(min_length=1, max_length=160)
    priority: Priority = "medium"
    project_id: str | None = None


class TicketUpdate(Input):
    expected_version: int = Field(ge=1)
    status: Literal["open", "in_progress", "resolved"]


class ChatInput(Input):
    message: str = Field(min_length=1, max_length=8000)
    thread_id: str | None = None


class ToolInput(Input):
    arguments: dict = Field(default_factory=dict)


class ReviewInput(Input):
    decision: Literal["approve", "reject"]
