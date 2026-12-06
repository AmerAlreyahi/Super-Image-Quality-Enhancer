"""Rule model and Python evaluator used by Flow condition blocks."""

from datetime import UTC, date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

Field_ = Literal[
    "orientation",
    "width",
    "height",
    "megapixels",
    "aspect",
    "format",
    "color",
    "tag",
    "sharpness",
    "has_gps",
    "ai_result",
    "duplicate",
    "taken",
    "added_days",
    "name",
    "folder",
    "faces",
]
Op = Literal["is", "is_not", "gte", "lte", "approx", "has", "after", "before", "contains", "starts_with"]

OPS: dict[str, tuple[str, ...]] = {
    "orientation": ("is", "is_not"),
    "width": ("gte", "lte"),
    "height": ("gte", "lte"),
    "megapixels": ("gte", "lte"),
    "aspect": ("gte", "lte", "approx"),
    "format": ("is", "is_not"),
    "color": ("is", "is_not"),
    "tag": ("has", "is_not"),
    "sharpness": ("gte", "lte"),
    "has_gps": ("is",),
    "ai_result": ("is",),
    "duplicate": ("is",),
    "taken": ("after", "before"),
    "added_days": ("lte", "gte"),
    "name": ("contains",),
    "folder": ("starts_with",),
    "faces": ("gte", "lte"),
}
NUMERIC = frozenset({"width", "height", "megapixels", "aspect", "sharpness", "added_days", "faces"})
BOOLEAN = frozenset({"has_gps", "ai_result", "duplicate"})
ORIENTATIONS = ("landscape", "portrait", "square")
SQUARE_TOLERANCE = 0.02
ASPECT_TOLERANCE = 0.03


class Rule(BaseModel):
    field: Field_
    op: Op
    value: str | float | bool

    @model_validator(mode="after")
    def _check(self) -> "Rule":
        if self.op not in OPS[self.field]:
            raise ValueError(f"'{self.op}' can't be used with {self.field}")
        numeric = isinstance(self.value, int | float) and not isinstance(self.value, bool)
        if self.field in NUMERIC and not numeric:
            raise ValueError(f"{self.field} needs a number")
        if self.field in BOOLEAN and not isinstance(self.value, bool):
            raise ValueError(f"{self.field} needs true or false")
        if self.field not in NUMERIC | BOOLEAN:
            if not isinstance(self.value, str) or not self.value.strip():
                raise ValueError(f"{self.field} needs some text")
            self.value = self.value.strip()[:120]
        if self.field == "orientation" and self.value not in ORIENTATIONS:
            raise ValueError("orientation is landscape, portrait or square")
        if self.field == "taken":
            date.fromisoformat(str(self.value))
        return self


class RuleSet(BaseModel):
    match: Literal["all", "any"] = "all"
    rules: list[Rule] = Field(default_factory=list, max_length=20)


def parse(data: dict[str, Any] | None) -> RuleSet:
    return RuleSet.model_validate(data or {})


def _orientation_of(width: int, height: int) -> str:
    if abs(width - height) <= max(width, height) * SQUARE_TOLERANCE:
        return "square"
    return "landscape" if width > height else "portrait"


def matches_rule(rule: Rule, facts: dict[str, Any], *, now: datetime | None = None) -> bool:
    """Check one rule against an image's facts during a Flow run."""
    f, op, v = rule.field, rule.op, rule.value
    width, height = int(facts.get("width") or 0), int(facts.get("height") or 0)
    result: bool
    if f == "orientation":
        result = _orientation_of(width, height) == v
    elif f in ("width", "height", "megapixels", "sharpness", "aspect"):
        value: float | None = {
            "width": float(width),
            "height": float(height),
            "megapixels": width * height / 1e6,
            "sharpness": facts.get("sharpness"),
            "aspect": width / max(height, 1),
        }[f]
        if value is None:
            return False
        number = float(v)
        if op == "approx":
            result = abs(value - number) <= number * ASPECT_TOLERANCE
        else:
            result = value >= number if op == "gte" else value <= number
    elif f == "faces":
        faces = facts.get("faces")
        if faces is None or faces < 0:
            return False
        result = faces >= float(v) if op == "gte" else faces <= float(v)
    elif f in ("format", "color"):
        result = str(facts.get(f) or "").lower() == str(v).lower()
    elif f == "tag":
        result = str(v).lower() in {t.lower() for t in facts.get("tags", [])}
    elif f in ("has_gps", "ai_result", "duplicate"):
        result = bool(facts.get(f)) == bool(v)
    elif f == "taken":
        taken = facts.get("taken_at")
        if taken is None:
            return False
        day = date.fromisoformat(str(v))
        result = taken.date() >= day if op == "after" else taken.date() <= day
    elif f == "added_days":
        created = facts.get("created_at")
        if created is None:
            return False
        age = ((now or datetime.now(UTC)) - created).total_seconds() / 86_400
        result = age <= float(v) if op == "lte" else age > float(v)
    elif f == "name":
        result = str(v).lower() in str(facts.get("name") or "").lower()
    else:  # folder
        result = str(facts.get("folder") or "").startswith(str(v))
    return not result if op == "is_not" else result


def matches(rules: RuleSet, facts: dict[str, Any], *, now: datetime | None = None) -> bool:
    if not rules.rules:
        return True
    results = (matches_rule(r, facts, now=now) for r in rules.rules)
    return all(results) if rules.match == "all" else any(results)
