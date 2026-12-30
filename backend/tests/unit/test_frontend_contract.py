"""What the frontend copies from the backend must match the backend.

The frontend's API client is generated from the committed
``frontend/openapi.json``, and it repeats a few backend constants (input caps,
label templates) to validate up front. Nothing linked them, so a backend change
could pass both CIs and break the app. These tests read the frontend files from
the repo; Backend CI also runs when they change.
"""

import json
import re
from pathlib import Path

import pytest
from reportlab.pdfbase import pdfmetrics

from src.config import (
    LABEL_TEMPLATES,
    MAX_INPUT_ITEMS,
    MAX_LABELS_PER_AXIS,
    MAX_SET_NAME_INPUT_LENGTH,
    MAX_TEMPLATE_DIMENSION,
)
from src.games import GAMES
from src.label_layouts.classic import TITLE_FONT

FRONTEND = Path(__file__).resolve().parents[3] / "frontend"


def _read(relative: str) -> str:
    path = FRONTEND / relative
    if not path.exists():
        pytest.skip(f"{path} not found (frontend not checked out)")
    return path.read_text()


@pytest.mark.unit
def test_committed_openapi_spec_matches_the_backend():
    from main import app

    committed = json.loads(_read("openapi.json"))
    assert committed == app.openapi(), (
        "frontend/openapi.json is out of date. Run `make -C backend openapi-export`, "
        "then `bun run api:gen` in frontend/, and commit both."
    )


def _ts_number(source: str, name: str) -> float:
    match = re.search(rf"export const {name} = ([\d_.]+)", source)
    assert match, f"{name} not found in frontend/src/constants/limits.ts"
    return float(match.group(1).replace("_", ""))


@pytest.mark.unit
def test_frontend_limits_match_the_backend_caps():
    limits = _read("src/constants/limits.ts")
    assert _ts_number(limits, "MAX_LABEL_ITEMS") == MAX_INPUT_ITEMS
    assert _ts_number(limits, "MAX_LABELS_PER_AXIS") == MAX_LABELS_PER_AXIS
    assert _ts_number(limits, "MAX_TEMPLATE_DIMENSION_PT") == MAX_TEMPLATE_DIMENSION
    assert _ts_number(limits, "MAX_SET_NAME_INPUT_LENGTH") == MAX_SET_NAME_INPUT_LENGTH


def _ts_templates(source: str) -> dict[str, dict[str, float]]:
    """Parse the numeric fields of each entry in frontend LABEL_TEMPLATES."""
    templates: dict[str, dict[str, float]] = {}
    for block in re.finditer(r"^  '?([\w-]+)'?: \{\n(.*?)^  \},?$", source, re.M | re.S):
        fields = re.findall(r"^\s+(\w+): (-?[\d.]+),?$", block.group(2), re.M)
        templates[block.group(1)] = {key: float(value) for key, value in fields}
    return templates


@pytest.mark.unit
def test_frontend_templates_match_the_backend():
    frontend = _ts_templates(_read("src/constants/templates.ts"))
    assert sorted(frontend) == sorted(LABEL_TEMPLATES)
    for template_id, backend in LABEL_TEMPLATES.items():
        ours = frontend[template_id]
        for key, value in backend.items():
            assert ours[key] == pytest.approx(value), f"{template_id}.{key}"
        assert ours["labels_per_page"] == backend["labels_per_row"] * backend["label_rows"], (
            f"{template_id}.labels_per_page"
        )


@pytest.mark.unit
@pytest.mark.parametrize("game", GAMES)
def test_frontend_rarities_match_the_backend(game):
    """The Matrix tab offers the rarities the backend accepts, in its order, codes and colors."""
    path = f"src/games/{game}/rarities.ts"
    entries = re.findall(
        r"\{ id: '([\w-]+)', label: '([^']+)', code: '(\w+)'(?:, color: '(#[0-9A-Fa-f]{6})')? \}",
        _read(path),
    )
    assert entries, f"no rarities found in frontend/{path}"
    assert [(key, label, code, color.upper()) for key, label, code, color in entries] == [
        (key, rarity.name, rarity.code, rarity.symbol_color or "")
        for key, rarity in GAMES[game].rarities.items()
    ]


def _code_point_ranges(code_points: list[int]) -> str:
    """Sorted code points as inclusive hex ranges: "20-7e a0"."""
    ranges: list[list[int]] = []
    for code_point in code_points:
        if ranges and ranges[-1][1] == code_point - 1:
            ranges[-1][1] = code_point
        else:
            ranges.append([code_point, code_point])
    return " ".join(f"{a:x}-{b:x}" if a != b else f"{a:x}" for a, b in ranges)


@pytest.mark.unit
def test_frontend_knows_the_characters_the_title_font_has():
    """The set name field warns about the others, which are missing from the label."""
    source = _read("src/constants/labelCharacters.ts")
    match = re.search(r"LABEL_CHARACTER_RANGES = `([^`]*)`", source)
    assert match, "LABEL_CHARACTER_RANGES not found in frontend/src/constants/labelCharacters.ts"
    face = pdfmetrics.getFont(TITLE_FONT).face  # type: ignore[attr-defined]
    expected = _code_point_ranges(sorted(c for c in face.charToGlyph if c >= 0x20))
    assert " ".join(match.group(1).split()) == expected, f"LABEL_CHARACTER_RANGES: {expected}"
