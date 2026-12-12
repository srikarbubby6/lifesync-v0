"""Request and response contracts (F04 context, F06 intent, F07 extraction).

These mirror src/ai/schema.ts in the app exactly. Model output that fails AnalysisModel is
rejected and can never become a draft or an event (PRD F07: invalid output cannot be saved).
"""
from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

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
    intent: Intent
    pastReference: bool
    candidateCount: Annotated[int, Field(ge=0, le=10)]
    options: Annotated[list[Annotated[str, StringConstraints(min_length=1, max_length=80)]], Field(max_length=5)]
    title: Annotated[str, StringConstraints(min_length=1, max_length=80)] | None
    dateExpression: Annotated[str, StringConstraints(max_length=60)] | None
    localDate: LocalDate | None
    localTime: LocalTime | None
    timeCandidates: Annotated[list[LocalTime], Field(max_length=2)]
    partOfDay: PartOfDay | None
    durationMinutes: Annotated[int, Field(ge=1, le=1440)] | None
    location: Annotated[str, StringConstraints(min_length=1, max_length=120)] | None
    missingFields: list[MissingField]


class AnalyzeResponse(BaseModel):
    analysis: AnalysisModel
