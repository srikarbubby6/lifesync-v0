"""Auth check, rate limit, server-side context and the Claude call."""
from __future__ import annotations

import hashlib
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Any, Callable
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx

from .config import Settings
from .prompt import SYSTEM, TOOL, TOOL_NAME, user_content


class UpstreamError(Exception):
    """Claude could not be reached or answered with an error. `reason` is safe to log."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


# ---------- F01: who is calling ----------
MOCK_USER = "mock-user"  # only ever returned when LIFESYNC_ALLOW_MOCK_AUTH=true (local testing)

async def verify_user(client: httpx.AsyncClient, settings: Settings, auth_header: str) -> str | None:
    """Return the Supabase user id for a valid access token, else None.

    Asks Supabase Auth itself (GET /auth/v1/user), so expired, revoked or forged tokens fail
    without the service holding any signing secret.
    """
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if not token:
        return None
    if settings.allow_mock_auth and token == "mock-token":
        return MOCK_USER
    if not settings.supabase_url or not settings.supabase_anon_key:
        return None
    try:
        res = await client.get(
            f"{settings.supabase_url}/auth/v1/user",
            headers={"Authorization": f"Bearer {token}", "apikey": settings.supabase_anon_key},
            timeout=settings.auth_timeout_s,
        )
    except httpx.HTTPError:
        return None
    if res.status_code != 200:
        return None
    user_id = (res.json() or {}).get("id")
    return user_id if isinstance(user_id, str) and user_id else None


def user_tag(user_id: str) -> str:
    """Short one-way tag so logs can group requests without storing the user id."""
    return hashlib.sha256(user_id.encode()).hexdigest()[:8]


# ---------- Rate limit (best effort, per process) ----------
class RateLimiter:
    def __init__(self, per_minute: int, now: Callable[[], float] = time.monotonic):
        self.per_minute = per_minute
        self.now = now
        self.hits: dict[str, deque[float]] = defaultdict(deque)

    def limited(self, key: str) -> bool:
        t = self.now()
        q = self.hits[key]
        while q and t - q[0] >= 60:
            q.popleft()
        q.append(t)
        return len(q) > self.per_minute


# ---------- F04: context the model sees ----------
def parse_instant(value: str) -> datetime | None:
    """ISO 8601 instant with a zone (e.g. 2026-11-24T08:30:00Z) -> aware datetime, else None."""
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return None
    return dt if dt.tzinfo else None


def server_context(context: dict[str, Any], now: datetime | None = None) -> dict[str, Any]:
    """Replace the app's clock with the server clock; keep only the user's time zone.

    A wrong or stale phone clock can't shift "tomorrow". Unknown zones fall back to UTC.
    """
    now = now or datetime.now(timezone.utc)
    try:
        tz = ZoneInfo(context["timeZone"])
        zone = context["timeZone"]
    except (ZoneInfoNotFoundError, ValueError, KeyError):
        tz, zone = ZoneInfo("UTC"), "UTC"
    local = now.astimezone(tz)
    return {
        **context,
        "timeZone": zone,
        "referenceInstant": now.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"),
        "localDate": local.strftime("%Y-%m-%d"),
        "localTime": local.strftime("%H:%M"),
        "weekday": local.strftime("%A"),
    }


# ---------- F06/F07: Claude ----------
async def call_claude(client: httpx.AsyncClient, settings: Settings, text: str, context: dict) -> Any:
    """Force Claude to answer through the single tool and return its raw input (unvalidated)."""
    if not settings.anthropic_api_key:
        raise UpstreamError("missing_key")
    try:
        res = await client.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "content-type": "application/json",
                "x-api-key": settings.anthropic_api_key,
                "anthropic-version": "2023-06-01",
            },
            json={
                "model": settings.claude_model,
                "max_tokens": 600,
                "system": SYSTEM,
                "tools": [TOOL],
                "tool_choice": {"type": "tool", "name": TOOL_NAME},
                "messages": [{"role": "user", "content": user_content(text, context)}],
            },
            timeout=settings.upstream_timeout_s,
        )
    except httpx.TimeoutException as e:
        raise UpstreamError("timeout") from e
    except httpx.HTTPError as e:
        raise UpstreamError("network") from e
    if res.status_code != 200:
        # Anthropic's error type (e.g. authentication_error, not_found_error) is safe to log: no user data.
        try:
            kind = (res.json() or {}).get("error", {}).get("type", "unknown")
        except ValueError:
            kind = "unknown"
        raise UpstreamError(f"upstream_{res.status_code}:{kind}")
    blocks = (res.json() or {}).get("content") or []
    block = next((b for b in blocks if isinstance(b, dict) and b.get("type") == "tool_use"), None)
    return block.get("input") if block else None
