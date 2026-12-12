"""Runtime settings for the LifeSync AI service, read from environment variables.

Secrets (ANTHROPIC_API_KEY) are read only here, on the server. They are never sent to the
app, never logged and never returned in a response.
"""
from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    anthropic_api_key: str | None
    claude_model: str
    supabase_url: str
    supabase_anon_key: str
    rate_limit_per_minute: int
    upstream_timeout_s: float
    auth_timeout_s: float
    allow_mock_auth: bool

    @staticmethod
    def from_env() -> "Settings":
        return Settings(
            anthropic_api_key=os.environ.get("ANTHROPIC_API_KEY") or None,
            claude_model=os.environ.get("CLAUDE_MODEL", "claude-haiku-5-5"),
            supabase_url=os.environ.get("SUPABASE_URL", "").rstrip("/"),
            supabase_anon_key=os.environ.get("SUPABASE_ANON_KEY", ""),
            rate_limit_per_minute=int(os.environ.get("RATE_LIMIT_PER_MINUTE", "20")),
            upstream_timeout_s=float(os.environ.get("UPSTREAM_TIMEOUT_S", "12")),
            auth_timeout_s=float(os.environ.get("AUTH_TIMEOUT_S", "5")),
            # Local development only: accepts the token "mock-token" without calling Supabase.
            allow_mock_auth=os.environ.get("LIFESYNC_ALLOW_MOCK_AUTH", "false").lower() == "true",
        )
