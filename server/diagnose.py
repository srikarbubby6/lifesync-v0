"""One-off check: calls Claude exactly like the server does and prints what went wrong.
Never prints your API key. Run: .venv/bin/python diagnose.py"""
import json, os, pathlib
import httpx
from pydantic import ValidationError
from app.models import AnalysisModel
from app.prompt import SYSTEM, TOOL, TOOL_NAME, user_content

env = {}
for line in pathlib.Path(".env").read_text().splitlines():
    if "=" in line and not line.lstrip().startswith("#"):
        k, v = line.split("=", 1); env[k.strip()] = v.strip()
key, model = env.get("ANTHROPIC_API_KEY", ""), env.get("CLAUDE_MODEL", "")
print("model:", model, "| key set:", bool(key), "| key starts with sk-ant-:", key.startswith("sk-ant-"))
ctx = {"referenceInstant": "2026-12-15T04:30:00Z", "timeZone": "Asia/Kolkata", "localDate": "2026-12-15",
       "localTime": "10:00", "weekday": "Tuesday", "workingHours": None, "relevantInterests": []}
r = httpx.post("https://api.anthropic.com/v1/messages", timeout=30, headers={
    "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
    json={"model": model, "max_tokens": 600, "system": SYSTEM, "tools": [TOOL],
          "tool_choice": {"type": "tool", "name": TOOL_NAME},
          "messages": [{"role": "user", "content": user_content("Cricket tomorrow at 6, usual ground", ctx)}]})
print("HTTP status:", r.status_code)
if r.status_code != 200:
    print("Claude error:", r.text[:400]); raise SystemExit
block = next((b for b in r.json().get("content", []) if b.get("type") == "tool_use"), None)
print("Claude answer:", json.dumps(block and block["input"], indent=1))
try:
    AnalysisModel.model_validate(block["input"]); print("RESULT: valid - server should work")
except (ValidationError, TypeError) as e:
    print("RESULT: schema problem ->", e)
