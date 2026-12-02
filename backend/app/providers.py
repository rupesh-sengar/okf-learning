"""Wire-format adapters keep the orchestrator independent of the model API."""

import json
from dataclasses import dataclass

from fastapi import HTTPException


@dataclass
class ToolRequest:
    id: str
    name: str
    arguments: str


@dataclass
class ModelTurn:
    content: str
    calls: list[ToolRequest]
    items: list


class DeepSeekAdapter:
    def __init__(self, client, settings):
        self.client, self.settings = client, settings

    def context(self, system, history):
        return [
            {"role": "system", "content": system},
            *[
                {"role": message.role, "content": message.content}
                for message in history
            ],
        ]

    def tools(self, definitions):
        return [
            {
                "type": "function",
                "function": {
                    "name": item["name"],
                    "description": item["description"],
                    "parameters": item["parameters"],
                },
            }
            for item in definitions
        ]

    async def respond(self, context, tools):
        response = await self.client.chat.completions.create(
            model=self.settings.deepseek_model,
            messages=context,
            tools=tools,
            max_tokens=8192 if self.settings.deepseek_thinking else 3000,
            extra_body={
                "thinking": {
                    "type": "enabled" if self.settings.deepseek_thinking else "disabled"
                }
            },
        )
        if not response.choices:
            raise HTTPException(
                502, "The model returned no completion. Please try again."
            )
        choice = response.choices[0]
        if choice.finish_reason in {"length", "content_filter"}:
            raise HTTPException(
                502,
                "The model response was interrupted before it finished. Try a smaller request.",
            )
        message = choice.message
        calls = [
            ToolRequest(call.id, call.function.name, call.function.arguments)
            for call in message.tool_calls or []
        ]
        item = {"role": "assistant", "content": message.content}
        if message.tool_calls:
            item["tool_calls"] = [
                call.model_dump(exclude_none=True) for call in message.tool_calls
            ]
        # Thinking-mode tool rounds require this field on subsequent calls.
        # Keep it in memory; it is not included in chat messages or audit output.
        reasoning = getattr(message, "reasoning_content", None)
        if reasoning is not None:
            item["reasoning_content"] = reasoning
        return ModelTurn(message.content or "", calls, [item])

    def tool_result(self, call, result):
        return {"role": "tool", "tool_call_id": call.id, "content": json.dumps(result)}


class OpenAIAdapter:
    def __init__(self, client, settings):
        self.client, self.settings = client, settings

    def context(self, system, history):
        return [
            {"role": "system", "content": system},
            *[
                {"role": message.role, "content": message.content}
                for message in history
            ],
        ]

    def tools(self, definitions):
        return [
            {
                "type": "function",
                "name": item["name"],
                "description": item["description"],
                "parameters": item["parameters"],
                "strict": False,
            }
            for item in definitions
        ]

    async def respond(self, context, tools):
        response = await self.client.responses.create(
            model=self.settings.openai_model,
            input=context,
            tools=tools,
            max_output_tokens=3000,
            store=False,
            parallel_tool_calls=False,
        )
        if response.status != "completed":
            raise HTTPException(
                502, "The model response did not finish. Try a smaller request."
            )
        calls = [
            ToolRequest(item.call_id, item.name, item.arguments)
            for item in response.output
            if item.type == "function_call"
        ]
        return ModelTurn(response.output_text or "", calls, list(response.output))

    def tool_result(self, call, result):
        return {
            "type": "function_call_output",
            "call_id": call.id,
            "output": json.dumps(result),
        }
