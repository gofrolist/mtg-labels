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

from src.config import (
    FONT_SIZE_ROW1,
    FONT_SIZE_ROW2,
    LABEL_TEMPLATES,
    MAX_INPUT_ITEMS,
    MAX_LABELS_PER_AXIS,
    MAX_TEMPLATE_DIMENSION,
    RARITIES,
)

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


@pytest.mark.unit
def test_frontend_min_label_height_matches_the_label_layout():
    """MIN_LABEL_HEIGHT_PT is Classic's content plus equal space above and below.

    Classic (label_layouts/classic.py) hangs the set name's line (FONT_SIZE_ROW1
    tall) from the top inset, puts the second line's baseline FONT_SIZE_ROW1 + 4
    below that, and the second line's descenders reach below its baseline.
    """
    from reportlab.pdfbase import pdfmetrics

    from src.api.form_parsing import _CUSTOM_TEMPLATE_DEFAULTS
    from src.services import pdf_generator  # noqa: F401  (registers the fonts)

    inset = float(_CUSTOM_TEMPLATE_DEFAULTS["label_margin_y"])  # type: ignore[arg-type]
    descent = -pdfmetrics.getFont("SourceSansProRegular").face.descent / 1000 * FONT_SIZE_ROW2  # type: ignore[attr-defined]
    content = FONT_SIZE_ROW1 + FONT_SIZE_ROW1 + 4 + descent
    expected = round(inset + content + inset, 1)
    limits = _read("src/constants/limits.ts")
    assert _ts_number(limits, "MIN_LABEL_HEIGHT_PT") == expected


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
def test_frontend_rarities_match_the_backend():
    """The Matrix tab offers the rarities the backend accepts, in its order and colors."""
    source = _read("src/constants/rarities.ts")
    entries = re.findall(r"\{ id: '(\w+)', label: '([^']+)', color: '(#[0-9A-Fa-f]{6})' \}", source)
    assert entries, "no rarities found in frontend/src/constants/rarities.ts"
    assert [(key, label, color.upper()) for key, label, color in entries] == [
        (key, label, color.upper()) for key, (label, color) in RARITIES.items()
    ]
