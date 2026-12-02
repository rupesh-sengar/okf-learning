"""Exercise the actual SDK wire formats using an in-memory HTTP transport."""

import json

import httpx
import pytest
from app.config import get_settings
from conftest import auth
from openai import AsyncOpenAI
from pydantic import SecretStr


def completion(content=None, name=None, arguments=None, reasoning=None):
    message = {"role": "assistant", "content": content}
    if name:
        message["tool_calls"] = [
            {
                "id": "call-test",
                "type": "function",
                "function": {
                    "name": name,
                    "arguments": arguments
                    if isinstance(arguments, str)
                    else json.dumps(arguments or {}),
                },
            }
        ]
    if reasoning:
        message["reasoning_content"] = reasoning
    return {
        "id": "chatcmpl-test",
        "object": "chat.completion",
        "created": 1,
        "model": "deepseek-flash",
        "choices": [
            {
                "index": 0,
                "finish_reason": "tool_calls" if name else "stop",
                "message": message,
            }
        ],
    }


@pytest.fixture
def provider(monkeypatch):
    def install(replies, name="deepseek", thinking=False):
        settings = get_settings()
        monkeypatch.setattr(settings, "assistant_provider", name)
        monkeypatch.setattr(settings, f"{name}_api_key", SecretStr("test-only-key"))
        monkeypatch.setattr(settings, "deepseek_thinking", thinking)
        requests = []
        responses = iter(replies)

        def handle(request):
            requests.append(
                {"url": str(request.url), "body": json.loads(request.content)}
            )
            response = next(responses)
            if isinstance(response, tuple):
                return httpx.Response(response[0], json=response[1])
            return httpx.Response(200, json=response)

        def client_factory(**options):
            options["max_retries"] = 0
            return AsyncOpenAI(
                **options,
                http_client=httpx.AsyncClient(transport=httpx.MockTransport(handle)),
            )

        monkeypatch.setattr("app.assistant.AsyncOpenAI", client_factory)
        return requests

    return install


async def send(client, message="What's happening in our workspace?", user="alex"):
    return await client.post(
        "/api/chat", headers=await auth(client, user), json={"message": message}
    )


async def test_deepseek_selects_tools_and_receives_live_database_results(
    client, provider
):
    requests = provider(
        [
            completion(name="get_workspace_summary"),
            completion("Your workspace has four projects and two overdue tasks."),
        ]
    )
    response = await send(
        client, "Give me an overview in your own words, with the important numbers."
    )
    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == "deepseek"
    assert (
        body["message"]["content"]
        == "Your workspace has four projects and two overdue tasks."
    )
    assert body["message"]["tool_results"][0]["data"]["active_projects"] == 4
    assert requests[0]["url"] == "https://api.deepseek.com/chat/completions"
    assert requests[0]["body"]["messages"][-1]["content"].startswith(
        "Give me an overview"
    )
    assert requests[0]["body"]["thinking"] == {"type": "disabled"}
    assert len(requests[0]["body"]["tools"]) == 13
    result = json.loads(requests[1]["body"]["messages"][-1]["content"])
    assert result["data"]["overdue_tasks"] == 2
    assert requests[1]["body"]["messages"][-1]["tool_call_id"] == "call-test"


async def test_chat_can_combine_an_okf_definition_with_a_live_workspace_count(
    client, provider
):
    requests = provider(
        [
            completion(name="read_okf"),
            completion(name="read_okf", arguments={"path": "tasks/index.md"}),
            completion(name="read_okf", arguments={"path": "tasks/overdue.md"}),
            completion(name="get_workspace_summary"),
            completion(
                "Two tasks meet the [definition](/knowledge?okf=tasks%2Foverdue.md)."
            ),
        ]
    )
    response = await send(
        client, "Which commitments count as late, and how many qualify?", user="sam"
    )
    assert response.status_code == 200
    message = response.json()["message"]
    assert [result["tool"] for result in message["tool_results"]] == [
        "read_okf",
        "read_okf",
        "read_okf",
        "get_workspace_summary",
    ]
    received_definition = json.loads(requests[3]["body"]["messages"][-1]["content"])
    assert received_definition["data"]["concept_id"] == "tasks/overdue"
    assert "strictly before" in received_definition["data"]["body"]
    live_result = json.loads(requests[4]["body"]["messages"][-1]["content"])
    assert live_result["data"]["overdue_tasks"] == 2
    assert received_definition["data"]["url"] in message["content"]


async def test_model_can_read_then_propose_but_cannot_apply_a_write(client, provider):
    provider(
        [
            completion(name="search_tasks", arguments={"overdue": True}),
            completion(
                name="create_task",
                arguments={
                    "title": "Review the accessibility blocker",
                    "project_id": "project-web",
                    "priority": "high",
                },
            ),
            completion(
                "I've proposed a follow-up task. Approve it in Approvals before it is created."
            ),
        ]
    )
    response = await send(
        client, "Assess what's slipping and queue a sensible next step."
    )
    assert response.status_code == 200
    results = response.json()["message"]["tool_results"]
    assert [result["tool"] for result in results] == ["search_tasks", "create_task"]
    assert results[1]["status"] == "needs_approval"
    headers = await auth(client)
    snapshot = (await client.get("/api/workspace", headers=headers)).json()
    assert len(snapshot["tasks"]) == 18
    assert len(snapshot["proposals"]) == 1
    assert snapshot["proposals"][0]["status"] == "pending"


async def test_thinking_context_is_preserved_in_memory_and_not_published(
    client, provider
):
    requests = provider(
        [
            completion(name="list_projects", reasoning="private model reasoning"),
            completion("There are four projects."),
        ],
        thinking=True,
    )
    response = await send(client)
    assert response.status_code == 200
    assistant_turn = next(
        item for item in requests[1]["body"]["messages"] if item["role"] == "assistant"
    )
    assert assistant_turn["reasoning_content"] == "private model reasoning"
    assert requests[0]["body"]["thinking"] == {"type": "enabled"}
    assert "private model reasoning" not in response.text
    snapshot = await client.get("/api/workspace", headers=await auth(client))
    assert "private model reasoning" not in snapshot.text


async def test_model_can_repair_invalid_arguments_using_traced_validation_feedback(
    client, provider
):
    requests = provider(
        [
            completion(name="search_tasks", arguments="{invalid"),
            completion(name="search_tasks", arguments={"overdue": True}),
            completion("Two tasks are overdue."),
        ]
    )
    response = await send(client)
    assert response.status_code == 200
    assert [
        result["status"] for result in response.json()["message"]["tool_results"]
    ] == ["error", "success"]
    assert json.loads(requests[1]["body"]["messages"][-1]["content"])["code"] == 422


async def test_model_tool_calls_obey_the_signed_in_viewer_role(client, provider):
    requests = provider(
        [
            completion(
                name="create_task",
                arguments={
                    "title": "Should not be created",
                    "project_id": "project-web",
                },
            ),
            completion(
                "Your account has read-only access, so I could not propose this change."
            ),
        ]
    )
    response = await send(client, user="sam")
    assert response.status_code == 200
    assert response.json()["message"]["tool_results"][0]["status"] == "denied"
    assert json.loads(requests[1]["body"]["messages"][-1]["content"])["code"] == 403
    snapshot = (await client.get("/api/workspace", headers=await auth(client))).json()
    assert snapshot["proposals"] == []


@pytest.mark.parametrize("status,expected", [(401, 503), (429, 503), (400, 502)])
async def test_provider_failures_are_errors_and_never_scripted_answers(
    client, provider, status, expected
):
    provider(
        [
            (
                status,
                {
                    "error": {
                        "message": "private provider error",
                        "type": "invalid_request_error",
                    }
                },
            )
        ]
    )
    response = await send(client)
    assert response.status_code == expected
    assert "message" not in response.json()
    assert "private provider error" not in response.text
    assert (
        await client.get("/api/chat/threads", headers=await auth(client))
    ).json() == []


async def test_provider_failure_rolls_back_unseen_proposals(client, provider):
    provider(
        [
            completion(
                name="create_task",
                arguments={"title": "Unseen proposal", "project_id": "project-web"},
            ),
            (400, {"error": {"message": "failed", "type": "invalid_request_error"}}),
        ]
    )
    response = await send(client)
    assert response.status_code == 502
    snapshot = (await client.get("/api/workspace", headers=await auth(client))).json()
    assert snapshot["proposals"] == []
    assert len(snapshot["tasks"]) == 18


async def test_agent_tool_budget_is_enforced_without_saving_partial_writes(
    client, provider, monkeypatch
):
    monkeypatch.setattr(get_settings(), "agent_max_steps", 2)
    provider(
        [
            completion(
                name="create_task",
                arguments={"title": "Partial work", "project_id": "project-web"},
            ),
            completion(name="list_projects"),
        ]
    )
    response = await send(client)
    assert response.status_code == 502
    assert "tool budget" in response.json()["detail"]
    snapshot = (await client.get("/api/workspace", headers=await auth(client))).json()
    assert snapshot["proposals"] == []


async def test_openai_responses_adapter_remains_supported(client, provider):
    def response(output):
        return {
            "id": "resp-test",
            "object": "response",
            "created_at": 1,
            "status": "completed",
            "model": "gpt-4.1-mini",
            "output": output,
        }

    requests = provider(
        [
            response(
                [
                    {
                        "type": "function_call",
                        "id": "fc-test",
                        "call_id": "call-openai",
                        "name": "get_workspace_summary",
                        "arguments": "{}",
                    }
                ]
            ),
            response(
                [
                    {
                        "type": "message",
                        "id": "msg-test",
                        "role": "assistant",
                        "status": "completed",
                        "content": [
                            {
                                "type": "output_text",
                                "text": "Four projects are active.",
                                "annotations": [],
                            }
                        ],
                    }
                ]
            ),
        ],
        name="openai",
    )
    result = await send(client)
    assert result.status_code == 200
    assert result.json()["mode"] == "openai"
    assert result.json()["message"]["content"] == "Four projects are active."
    assert requests[0]["url"] == "https://api.openai.com/v1/responses"
    assert requests[0]["body"]["store"] is False
    assert requests[1]["body"]["input"][-1]["type"] == "function_call_output"


async def test_status_does_not_expose_credentials(client, provider):
    provider([])
    snapshot = await client.get("/api/workspace", headers=await auth(client))
    assert snapshot.json()["assistant"] == {
        "provider": "deepseek",
        "model": "deepseek-flash",
        "configured": True,
        "key_variable": "DEEPSEEK_API_KEY",
    }
    assert "test-only-key" not in snapshot.text
    assert "test-only-key" not in repr(get_settings())
