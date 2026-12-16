"""Request and response contracts (F04 context, F06 intent, F07 extraction).

These mirror src/ai/schema.ts in the app exactly. Model output that fails AnalysisModel is
rejected and can never become a draft or an event (PRD F07: invalid output cannot be saved).
"""
from __future__ import annotations

from typing import Annotated, Literal

import re

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

MAX_TEXT = 1000

LocalDate = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}-\d{2}$")]
LocalTime = Annotated[str, StringConstraints(pattern=r"^\d{2}:\d{2}$")]

Intent = Literal["future_plan", "tentative", "ordinary_or_past", "unsupported_change"]
MissingField = Literal["title", "date", "time", "am_pm"]
PartOfDay = Literal["morning", "afternoon", "evening", "night"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class WorkingHours(Strict):
    start: LocalTime
    end: LocalTime


class AIContext(Strict):
    """F04: only the fields the model needs. No name, profession, credentials or chat history."""

    referenceInstant: str
    timeZone: Annotated[str, StringConstraints(min_length=1, max_length=64)]
    localDate: LocalDate
    localTime: LocalTime
    weekday: str
    workingHours: WorkingHours | None
    relevantInterests: Annotated[list[Annotated[str, StringConstraints(max_length=30)]], Field(max_length=5)]


class AnalyzeRequest(Strict):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_TEXT)]
    context: AIContext


class AnalysisModel(Strict):
    """Only `intent` is required. Optional details the model leaves out become null / [],
    which can only make the app ask more questions, never invent a value."""

    intent: Intent
    pastReference: bool = False
    candidateCount: Annotated[int, Field(ge=0, le=10)] = 1
    options: Annotated[list[Annotated[str, StringConstraints(min_length=1, max_length=80)]], Field(max_length=5)] = []
    title: Annotated[str, StringConstraints(min_length=1, max_length=80)] | None = None
    dateExpression: Annotated[str, StringConstraints(max_length=60)] | None = None
    localDate: LocalDate | None = None
    localTime: LocalTime | None = None
    timeCandidates: Annotated[list[LocalTime], Field(max_length=2)] = []
    partOfDay: PartOfDay | None = None
    durationMinutes: Annotated[int, Field(ge=1, le=1440)] | None = None
    location: Annotated[str, StringConstraints(min_length=1, max_length=120)] | None = None
    missingFields: list[MissingField] = []

    @field_validator("title", "dateExpression", "localDate", "localTime", "partOfDay", "location", mode="before")
    @classmethod
    def _blank_is_null(cls, v):
        return None if isinstance(v, str) and not v.strip() else v

    @field_validator("localTime", mode="before")
    @classmethod
    def _pad_time(cls, v):
        return _pad(v)

    @field_validator("timeCandidates", mode="before")
    @classmethod
    def _pad_times(cls, v):
        return [_pad(t) for t in v] if isinstance(v, list) else v

    @field_validator("options", "missingFields", "timeCandidates", mode="before")
    @classmethod
    def _null_list(cls, v):
        return [] if v is None else v


def _pad(v):
    """'6:00' -> '06:00'. Anything else is left for validation to accept or reject."""
    if isinstance(v, str) and re.fullmatch(r"\d:\d{2}", v.strip()):
        return "0" + v.strip()
    return v


class AnalyzeResponse(BaseModel):
    analysis: AnalysisModel
