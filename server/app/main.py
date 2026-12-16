"""LifeSync thin AI service in Python (PRD p.10).

POST /v1/analyze
  Authorization: Bearer <Supabase access token>
  Body: {"text": "...", "context": {...}}  ->  {"analysis": {...}}

The model only classifies and extracts. It has no database or scheduling access: the app
validates the result again, shows a proposal and saves nothing until the user confirms.

Error codes match the earlier Edge Function, so the app needs no other change:
400 invalid_request · 401 unauthorized · 429 rate_limited · 500 server_misconfigured
502 invalid_model_output · 504 timeout
"""
from __future__ import annotations

import json
import logging
import time
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Callable

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from .config import Settings
from .models import AnalysisModel, AnalyzeRequest
from .services import (
    MOCK_USER, RateLimiter, UpstreamError, call_claude, parse_instant, server_context, user_tag, verify_user,
)

log = logging.getLogger("lifesync.ai")
if not log.handlers:  # show sanitized diagnostics in the uvicorn terminal
    _h = logging.StreamHandler()
    _h.setFormatter(logging.Formatter("lifesync %(message)s"))
    log.addHandler(_h)
    log.setLevel(logging.INFO)
MAX_BODY_BYTES = 16_384


def _event(**fields) -> None:
    """Sanitized diagnostics: never the message text, extracted content or user id."""
    log.info(json.dumps(fields, separators=(",", ":")))


def _error(code: str, status: int) -> JSONResponse:
    return JSONResponse({"error": code}, status_code=status)


def create_app(
    settings: Settings | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
    clock: Callable[[], datetime] | None = None,
) -> FastAPI:
    settings = settings or Settings.from_env()
    limiter = RateLimiter(settings.rate_limit_per_minute)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.http = httpx.AsyncClient(transport=transport)
        yield
        await app.state.http.aclose()

    app = FastAPI(title="LifeSync AI service", version="0.1.0", lifespan=lifespan, docs_url=None, redoc_url=None)

    @app.get("/healthz")
    async def healthz():
        return {"ok": True, "model": settings.claude_model, "keyConfigured": bool(settings.anthropic_api_key)}

    @app.post("/v1/analyze")
    async def analyze(request: Request):
        started = time.monotonic()
        http: httpx.AsyncClient = request.app.state.http

        user_id = await verify_user(http, settings, request.headers.get("authorization", ""))
        if not user_id:
            return _error("unauthorized", 401)
        tag = user_tag(user_id)

        if limiter.limited(user_id):
            _event(evt="rate_limited", user=tag)
            return _error("rate_limited", 429)

        raw_body = await request.body()
        if len(raw_body) > MAX_BODY_BYTES:
            return _error("invalid_request", 400)
        try:
            req = AnalyzeRequest.model_validate_json(raw_body)
        except ValidationError:
            return _error("invalid_request", 400)

        now = clock() if clock else None
        if user_id == MOCK_USER:
            # Local testing only (mock login must be switched on): the eval pins "now" to the date
            # its messages were labelled against. Real users always get the server clock.
            now = parse_instant(req.context.referenceInstant) or now
        context = server_context(req.context.model_dump(), now)

        # One retry if Claude's output fails the schema; then fail safely (nothing is saved).
        for attempt in (1, 2):
            try:
                raw = await call_claude(http, settings, req.text, context)
            except UpstreamError as e:
                _event(evt="upstream_error", user=tag, attempt=attempt, reason=e.reason)
                if e.reason == "timeout":
                    return _error("timeout", 504)
                if e.reason == "missing_key" or e.reason.startswith(("upstream_400", "upstream_401", "upstream_403", "upstream_404")):
                    # Bad request, wrong key, no access or unknown model: retrying can't help. Check the terminal log.
                    return _error("server_misconfigured", 500)
                continue
            try:
                analysis = AnalysisModel.model_validate(raw)
            except ValidationError as ve:
                # Field names and error kinds only, never the values.
                bad = [f"{'.'.join(map(str, er['loc']))}:{er['type']}" for er in ve.errors()][:6]
                _event(evt="schema_reject", user=tag, attempt=attempt, fields=bad)
                continue
            _event(
                evt="analysis", user=tag, attempt=attempt, model=settings.claude_model,
                ms=round((time.monotonic() - started) * 1000), intent=analysis.intent,
                missing=len(analysis.missingFields),
            )
            return {"analysis": analysis.model_dump()}
        return _error("invalid_model_output", 502)

    return app


app = create_app()  # uvicorn app.main:app
