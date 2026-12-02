"""Read the repository's shared, read-only Open Knowledge Format bundle."""

import re
from datetime import UTC, date, datetime, time
from pathlib import Path
from urllib.parse import quote

from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder
from ruamel.yaml import YAML, YAMLError

BUNDLE_ROOT = Path(__file__).resolve().parents[2] / "knowledge" / "okf"
MAX_PAGE_BYTES = 64 * 1024
RFC3339 = re.compile(
    r"\d{4}-\d{2}-\d{2}(?:[Tt]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2}))?"
)
ACTOR = re.compile(r"(?:[^\s/:]+/\S+|[a-zA-Z][a-zA-Z0-9+.-]*:\S+)")


def _frontmatter(markdown: str) -> tuple[dict, str]:
    lines = markdown.splitlines(keepends=True)
    if not lines or lines[0].rstrip("\r\n") != "---":
        return {}, markdown
    for index, line in enumerate(lines[1:], start=1):
        if line.rstrip("\r\n") == "---":
            yaml = YAML(typ="safe")
            yaml.version = (1, 2)
            metadata = yaml.load("".join(lines[1:index]))
            if metadata is None:
                metadata = {}
            if not isinstance(metadata, dict):
                raise ValueError("Expected a YAML mapping")
            return metadata, "".join(lines[index + 1 :])
    raise ValueError("Missing closing frontmatter delimiter")


def _timestamp(value) -> datetime | None:
    if isinstance(value, datetime):
        return value if value.tzinfo is not None else None
    if isinstance(value, date):
        return datetime.combine(value, time.min, tzinfo=UTC)
    if not isinstance(value, str) or not RFC3339.fullmatch(value):
        return None
    try:
        if len(value) == 10:
            return datetime.combine(date.fromisoformat(value), time.min, tzinfo=UTC)
        return datetime.fromisoformat(value.upper())
    except ValueError:
        return None


def _trust(metadata: dict) -> str:
    generated = metadata.get("generated")
    generated_at = (
        _timestamp(generated.get("at")) if isinstance(generated, dict) else None
    )
    if generated and generated_at is None:
        return "unverified"
    events = metadata.get("verified")
    if isinstance(events, dict):
        events = [events]
    tier = "unverified"
    for event in events if isinstance(events, list) else []:
        if not isinstance(event, dict):
            continue
        actor, at = event.get("by"), _timestamp(event.get("at"))
        if not isinstance(actor, str) or not ACTOR.fullmatch(actor) or at is None:
            continue
        if generated_at is not None and at < generated_at:
            continue
        if actor.startswith("human:"):
            return "human-reviewed"
        tier = "machine-confirmed"
    return tier


def read_page(path: str = "index.md") -> dict:
    root = BUNDLE_ROOT.resolve()
    parts = path.split("/")
    if not path.endswith(".md") or any(
        not part or part.startswith(".") for part in parts
    ):
        raise HTTPException(404, "OKF page not found")
    try:
        file = root.joinpath(*parts).resolve()
        if not file.is_relative_to(root):
            raise HTTPException(404, "OKF page not found")
        if (
            file.suffix != ".md"
            or any(part.startswith(".") for part in file.relative_to(root).parts)
            or not file.is_file()
        ):
            raise HTTPException(404, "OKF page not found")
        with file.open("rb") as stream:
            content = stream.read(MAX_PAGE_BYTES + 1)
        if len(content) > MAX_PAGE_BYTES:
            raise HTTPException(422, "OKF page exceeds the read limit")
        metadata, body = _frontmatter(content.decode("utf-8"))
    except (OSError, RuntimeError, ValueError, YAMLError):
        raise HTTPException(422, "OKF page could not be read")

    if file.name in {"index.md", "log.md"}:
        kind = file.stem
    elif isinstance(metadata.get("type"), str) and metadata["type"].strip():
        kind = "concept"
    else:
        raise HTTPException(404, "OKF concept not found")
    result = {
        "path": path,
        "kind": kind,
        "metadata": jsonable_encoder(metadata),
        "body": body,
        "url": f"/knowledge?okf={quote(path, safe='')}",
    }
    if kind == "concept":
        stale_after = metadata.get("stale_after")
        freshness = "unspecified"
        if stale_after not in (None, "", []):
            cutoff = _timestamp(stale_after)
            freshness = (
                "malformed"
                if cutoff is None
                else "stale"
                if datetime.now(UTC) >= cutoff
                else "fresh"
            )
        result.update(
            concept_id=path.removesuffix(".md"),
            status=metadata.get("status") or "stable",
            trust=_trust(metadata),
            freshness=freshness,
        )
    return result
