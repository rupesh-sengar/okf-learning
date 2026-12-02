from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str = "sqlite+aiosqlite:///./orbit.db"
    secret_key: str = "local-orbit-development-key-change-before-deploying"
    seed_demo: bool = True
    auto_create_tables: bool = False
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    assistant_provider: Literal["deepseek", "openai"] = "deepseek"
    deepseek_api_key: SecretStr = SecretStr("")
    deepseek_model: str = "deepseek-flash"
    deepseek_thinking: bool = False
    openai_api_key: SecretStr = SecretStr("")
    openai_model: str = "gpt-4.1-mini"
    agent_max_steps: int = Field(default=8, ge=1, le=20)
    agent_max_tool_calls: int = Field(default=24, ge=1, le=100)

    @property
    def assistant_key(self) -> str:
        key = (
            self.deepseek_api_key
            if self.assistant_provider == "deepseek"
            else self.openai_api_key
        )
        return key.get_secret_value().strip()

    @property
    def assistant_model(self) -> str:
        return (
            self.deepseek_model
            if self.assistant_provider == "deepseek"
            else self.openai_model
        )

    @property
    def assistant_mode(self) -> str:
        return self.assistant_provider if self.assistant_key else "unconfigured"

    def assistant_status(self) -> dict:
        return {
            "provider": self.assistant_provider,
            "model": self.assistant_model,
            "configured": bool(self.assistant_key),
            "key_variable": "DEEPSEEK_API_KEY"
            if self.assistant_provider == "deepseek"
            else "OPENAI_API_KEY",
        }


@lru_cache
def get_settings():
    return Settings()
