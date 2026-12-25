# Label Layout — Backend (PR 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The PDF backend draws every label from a block layout (JSON), takes an optional user layout in `/generate-pdf`, and prints exactly what it prints today when none is sent (Classic, generated per template).

**Architecture:** A new package `backend/src/label_layouts/` holds the font registry, the Pydantic layout model, field resolution, text fitting, a pure planner (layout + label size + field values + icon sizes → draw operations) and the Classic builder. `PDFGenerator._draw_label` resolves the label's icons, asks the planner for operations, and draws them with the existing SVG cache / form XObject / rarity-tint machinery. A golden capture of today's renderer, taken before anything changes, proves Classic reproduces it. An export module writes the parity fixtures the frontend PRs will consume.

**Tech Stack:** Python 3.15, FastAPI, Pydantic 2.14, ReportLab, svglib, pytest, fontTools (one-off, via `uv run --with fonttools`).

**Spec:** `docs/archive/superpowers/specs/2026-12-17-label-layout-editor-design.md` (sections 1, 3, 4, 5; PR 1 of section 6).

## Global Constraints

- Work in `backend/`; run every command from `backend/` unless a step says otherwise.
- Branch: `feat/label-layout-backend` from updated `main` (the spec branch `feat/label-layout-editor-spec` is merged into it or rebased first — the spec and this plan ride along in the PR).
- Commit and PR titles: Conventional Commits. Code tasks use `feat(backend): …`, test-only tasks `test(backend): …`; the squash-merged PR title is `feat(backend): draw labels from block layouts`.
- Ruff (line length 100, double quotes), Pyright basic, pre-commit hooks must pass on every commit.
- Tests run offline (`tests/conftest.py` blocks the network). New tests get `@pytest.mark.unit` (or `integration` for endpoint tests).
- Coverage floor 80 % (`make test`).
- Layout JSON keys are camelCase (`showWhen`, `minSize`, `lineHeight`); Python attributes are snake_case (Pydantic alias generator).
- Layout limits (verbatim from the spec): `version == 1`; 1–40 blocks; unique block ids; ≤ 4 `showWhen` conditions per block; `0 ≤ x, y < 1`, `w, h > 0`, `x + w ≤ 1`, `y + h ≤ 1` (float tolerance); `text` ≤ 200 chars; ≤ 5 fallbacks; tokens reference known non-icon fields; format strings ≤ 20 chars; `font` in the allowlist; `4 ≤ minSize ≤ size ≤ 72`; `1 ≤ lineHeight ≤ 3`; `0 ≤ gap ≤ 20`.
- A bad `label_layout` is a **400** through the existing error envelope (`HTTPException(400, detail=…)`), like the other form fields.
- Truncation appends `...` (three ASCII dots).
- Label-local coordinates everywhere in `label_layouts`: origin at the label's top-left, y grows downward, units are points.

## File Structure

| File | Responsibility |
|---|---|
| `backend/scripts/fetch_fonts.py` (create) | One-off: download variable fonts from google/fonts at a pinned commit and save static instances + licences into `backend/fonts/`. |
| `backend/fonts/*.ttf`, `backend/fonts/OFL-*.txt` (create) | The 8 new font faces and their licences. |
| `backend/src/label_layouts/__init__.py` (create) | Package docstring only. |
| `backend/src/label_layouts/fonts.py` (create) | Font ids → files, registration with ReportLab, metrics, `string_width`. |
| `backend/src/label_layouts/fields.py` (create) | Field ids, `{field:format}` template parsing/resolution, date formatting, `label_fields(item, view_mode)`, `mana_color(item, view_mode)`. |
| `backend/src/label_layouts/model.py` (create) | Pydantic `LabelLayout` / `TextBlock` / `IconBlock` / `Condition`; `parse_label_layout`. |
| `backend/src/label_layouts/text_fit.py` (create) | `truncate`, `wrap_lines`, `fit_text` (candidates × overflow modes). |
| `backend/src/label_layouts/planner.py` (create) | `plan_label` → `TextOp` / `IconOp`; `showWhen`, empty-token rule, stacking, `avoid`, alignment. |
| `backend/src/label_layouts/classic.py` (create) | `classic_layout(template)`. |
| `backend/src/label_layouts/export.py` (create) | Writes `font-metrics.json`, `classic-layouts.json`, `planner-cases.json`. |
| `backend/src/services/pdf_generator.py` (modify) | Use the planner; icon loading split from drawing; old layout code removed. |
| `backend/src/services/helpers.py` (modify) | Remove `letter_baseline_y` (moves into `classic.py` logic). |
| `backend/src/api/routes.py`, `backend/src/api/form_parsing.py` (modify) | `label_layout` form field. |
| `backend/tests/label_recorder.py` (create) | Records what a `PDFGenerator` draws on each label (texts and icons). |
| `backend/tests/fixtures/label_layouts/legacy-golden.json` (create) | Golden capture of today's renderer. |
| `backend/tests/fixtures/label_layouts/{font-metrics,classic-layouts,planner-cases}.json` (create) | Parity fixtures (generated). |
| `backend/tests/unit/test_label_*.py` (create) | Unit tests per module. |
| `backend/tests/unit/test_classic_golden.py` (create) | Classic == golden. |

---

### Task 1: Golden capture of today's renderer

Records what the current `_draw_label` prints for every label kind on every template, before any change. Later tasks must keep this test green.

**Files:**
- Create: `backend/tests/label_recorder.py`
- Create: `backend/tests/unit/test_classic_golden.py`
- Create: `backend/tests/fixtures/label_layouts/legacy-golden.json` (generated)

**Interfaces:**
- Produces: `record_labels(generator) -> list[list[dict]]` (one list of drawn items per label, in label order); items are `{"kind": "text", "text", "font", "size", "x", "y"}` or `{"kind": "icon", "icon", "x", "y", "scale"}` with x/y relative to the label's bottom-left corner in PDF points (y up). `GOLDEN_CASES` and `golden_generator(case)` in `test_classic_golden.py`.

- [ ] **Step 1: Write the recorder**

`backend/tests/label_recorder.py`:

```python
"""Record what a PDFGenerator draws on each label: its strings and its icons.

Strings come from ``canvas.drawString``. Icons are recorded where they are
painted — ``PDFGenerator._draw_svg_at_origin`` (inline) or ``canvas.doForm``
(a form XObject) — from the canvas transform at that moment, so the record is
the same whichever way an icon is written. Painting inside a form definition
(``beginForm`` … ``endForm``) is not a placement and is skipped.

Positions are relative to the label's bottom-left corner, in PDF points.
"""

from typing import Any
from unittest.mock import patch

from src.services.pdf_generator import PDFGenerator


def _label_origin(generator: PDFGenerator, index: int) -> tuple[float, float]:
    t = generator.template
    row = index // int(t["labels_per_row"])
    col = index % int(t["labels_per_row"])
    x = t["left_margin"] + col * (t["label_width"] + t["horizontal_gap"])
    top = t["page_height"] - t["top_margin"] - row * (t["label_height"] + t["vertical_gap"])
    return x, top - t["label_height"]


def record_labels(generator: PDFGenerator, icon_names: dict[str, str]) -> list[list[dict]]:
    """Generate the PDF and return the items drawn on each label, in label order.

    Args:
        generator: A generator over items that fit on one page.
        icon_names: SVG path -> short name to record icons by (paths are temp files).
    """
    canvas = generator.canvas
    labels: list[list[dict]] = []
    font: dict[str, Any] = {}
    in_form = False
    original_draw_label = generator._draw_label
    original_draw_string = canvas.drawString
    original_set_font = canvas.setFont
    original_begin_form = canvas.beginForm
    original_end_form = canvas.endForm
    original_do_form = canvas.doForm
    original_at_origin = generator._draw_svg_at_origin
    form_icons: dict[str, str] = {}
    current_icon: dict[str, str] = {}

    def draw_label(item: dict) -> None:
        labels.append([])
        original_draw_label(item)

    def origin() -> tuple[float, float]:
        return _label_origin(generator, generator.current_label)

    def set_font(name: str, size: float, *args: Any, **kwargs: Any) -> None:
        font.update(name=name, size=size)
        original_set_font(name, size, *args, **kwargs)

    def draw_string(x: float, y: float, text: str, *args: Any, **kwargs: Any) -> None:
        ox, oy = origin()
        labels[-1].append(
            {
                "kind": "text",
                "text": text,
                "font": font["name"],
                "size": round(float(font["size"]), 4),
                "x": round(x - ox, 4),
                "y": round(y - oy, 4),
            }
        )
        original_draw_string(x, y, text, *args, **kwargs)

    def record_icon(name: str) -> None:
        a, _, _, _, e, f = canvas._currentMatrix  # type: ignore[attr-defined]
        ox, oy = origin()
        labels[-1].append(
            {
                "kind": "icon",
                "icon": name,
                "x": round(e - ox, 4),
                "y": round(f - oy, 4),
                "scale": round(a, 6),
            }
        )

    def begin_form(name: str, *args: Any, **kwargs: Any) -> None:
        nonlocal in_form
        in_form = True
        form_icons[name] = current_icon["name"]
        original_begin_form(name, *args, **kwargs)

    def end_form(*args: Any, **kwargs: Any) -> None:
        nonlocal in_form
        original_end_form(*args, **kwargs)
        in_form = False

    def do_form(name: str) -> None:
        record_icon(form_icons[name])
        original_do_form(name)

    def at_origin(drawing: Any, box: Any) -> None:
        if not in_form:
            record_icon(current_icon["name"])
        original_at_origin(drawing, box)

    original_svg_form = generator._svg_form

    def svg_form(icon_key: str, drawing: Any, set_name: str) -> str | None:
        path, _, rarity = icon_key.partition("#")
        name = icon_names.get(path, path)
        current_icon["name"] = f"{name}#{rarity}" if rarity else name
        return original_svg_form(icon_key, drawing, set_name)

    with (
        patch.object(generator, "_draw_label", side_effect=draw_label),
        patch.object(canvas, "drawString", side_effect=draw_string),
        patch.object(canvas, "setFont", side_effect=set_font),
        patch.object(canvas, "beginForm", side_effect=begin_form),
        patch.object(canvas, "endForm", side_effect=end_form),
        patch.object(canvas, "doForm", side_effect=do_form),
        patch.object(generator, "_draw_svg_at_origin", side_effect=at_origin),
        patch.object(generator, "_svg_form", side_effect=svg_form),
    ):
        generator.generate()
    return labels
```

Note: `_svg_form` is called by both today's `_draw_svg_symbol` and the new `_draw_icon` (Task 8) right before an icon is painted, which is what makes the recorder work on both.

- [ ] **Step 2: Write the golden test with a regeneration switch**

`backend/tests/unit/test_classic_golden.py`:

```python
"""Classic layout prints what the hard-coded renderer printed.

``legacy-golden.json`` was recorded from the renderer before label layouts
existed (regenerate only on purpose: ``GOLDEN_REGENERATE=1 uv run pytest
tests/unit/test_classic_golden.py``). Every template, every label kind.
"""

import json
import os
from pathlib import Path
from unittest.mock import patch

import pytest

from src.config import LABEL_TEMPLATES
from src.services.pdf_generator import PDFGenerator
from tests.label_recorder import record_labels

GOLDEN = Path(__file__).resolve().parents[1] / "fixtures" / "label_layouts" / "legacy-golden.json"

SQUARE_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">'
    '<rect width="10" height="10"/></svg>'
)
WIDE_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10">'
    '<rect width="20" height="10"/></svg>'
)

_BASE = dict(LABEL_TEMPLATES["avery5160"])
CUSTOM_TEMPLATES: dict[str, dict[str, float]] = {
    "custom-narrow": {
        **_BASE,
        "labels_per_row": 3,
        "label_rows": 10,
        "label_width": 50,
        "label_height": 40,
        "label_margin_x": 5,
        "label_margin_y": 5,
    },
    "custom-tall": {
        **_BASE,
        "labels_per_row": 2,
        "label_rows": 4,
        "label_width": 250,
        "label_height": 150,
        "label_margin_x": 7.2,
        "label_margin_y": 7.2,
    },
}
TEMPLATES = {**LABEL_TEMPLATES, **CUSTOM_TEMPLATES}

SET = {"id": "s-plain", "name": "Duskmourn", "code": "dsk", "released_at": "2024-09-27"}
SET_ITEMS: dict[str, dict] = {
    "plain": SET,
    "long-name": {
        "id": "s-long",
        "name": "The Extremely Long Fictional Set Name Of Testing",
        "code": "xln",
        "released_at": "2017-09-29",
    },
    "no-date": {"id": "s-nodate", "name": "Undated", "code": "und"},
    "bad-date": {"id": "s-baddate", "name": "Odd", "code": "odd", "released_at": "2024"},
    "rarity": {**SET, "rarity": "rare"},
    "letter": {**SET, "letter": "A"},
    "letter-w": {**SET, "name": "Wilds of Eldraine", "letter": "W"},
    "rarity-letter": {**SET, "rarity": "mythic", "letter": "M"},
    "type": {**SET, "divider_color": "White", "divider_type": "Creature"},
    "type-letter": {**SET, "divider_color": "Blue", "divider_type": "Instant", "letter": "B"},
    "type-rarity": {
        **SET,
        "divider_color": "Multicolor",
        "divider_type": "Planeswalker",
        "rarity": "uncommon",
    },
    "wide-icon": {**SET, "id": "s-wide"},
}
TYPE_ITEMS: dict[str, dict] = {
    "types-white": {"color": "White", "type": "Creature", "name": "Creature", "id": "White:Creature"},
    "types-long": {
        "color": "Colorless",
        "type": "Legendary Enchantment Artifact Creature",
        "name": "Legendary Enchantment Artifact Creature",
        "id": "Colorless:Legendary",
    },
}

# Letter dividers on labels too narrow for the letter: today's renderer drops
# the letter, Classic prints it (accepted in the spec). Not compared.
SKIP = {("custom-narrow", name) for name in ("letter", "letter-w", "rarity-letter", "type-letter")}


@pytest.fixture
def icon_files(tmp_path):
    square = tmp_path / "square.svg"
    square.write_text(SQUARE_SVG)
    wide = tmp_path / "wide.svg"
    wide.write_text(WIDE_SVG)
    mana = tmp_path / "mana.svg"
    mana.write_text(SQUARE_SVG)
    return {"square": str(square), "wide": str(wide), "mana": str(mana)}


def _record(template_id: str, view_mode: str, items: list[dict], icon_files) -> list[list[dict]]:
    generator = PDFGenerator(items, view_mode=view_mode, template_config=TEMPLATES[template_id])

    def set_icon(item: dict) -> str:
        return icon_files["wide"] if item.get("id") == "s-wide" else icon_files["square"]

    names = {path: name for name, path in icon_files.items()}
    with (
        patch("src.services.pdf_generator.get_symbol_file", side_effect=set_icon),
        patch.object(PDFGenerator, "_get_mana_symbol_file", return_value=icon_files["mana"]),
    ):
        return record_labels(generator, names)


def _capture(icon_files) -> dict[str, dict[str, list[dict]]]:
    captured: dict[str, dict[str, list[dict]]] = {}
    for template_id in TEMPLATES:
        sets = _record(template_id, "sets", list(SET_ITEMS.values()), icon_files)
        types = _record(template_id, "types", list(TYPE_ITEMS.values()), icon_files)
        per_item = dict(zip([*SET_ITEMS, *TYPE_ITEMS], [*sets, *types], strict=True))
        captured[template_id] = per_item
    return captured


def _sort_key(item: dict) -> tuple:
    return (item["kind"], item.get("text", item.get("icon")), item["x"], item["y"])


@pytest.mark.unit
def test_classic_matches_the_legacy_renderer(icon_files):
    captured = _capture(icon_files)
    if os.environ.get("GOLDEN_REGENERATE"):
        GOLDEN.parent.mkdir(parents=True, exist_ok=True)
        GOLDEN.write_text(json.dumps(captured, indent=1, sort_keys=True) + "\n")
        pytest.skip("golden regenerated")
    golden = json.loads(GOLDEN.read_text())
    for template_id, items in golden.items():
        for item_name, expected in items.items():
            if (template_id, item_name) in SKIP:
                continue
            actual = captured[template_id][item_name]
            where = f"{template_id}/{item_name}"
            assert len(actual) == len(expected), f"{where}: {actual} != {expected}"
            for got, want in zip(
                sorted(actual, key=_sort_key), sorted(expected, key=_sort_key), strict=True
            ):
                assert got["kind"] == want["kind"], where
                if want["kind"] == "text":
                    assert (got["text"], got["font"]) == (want["text"], want["font"]), where
                    assert got["size"] == pytest.approx(want["size"], abs=0.01), where
                else:
                    assert got["icon"] == want["icon"], where
                    assert got["scale"] == pytest.approx(want["scale"], abs=0.01), where
                assert got["x"] == pytest.approx(want["x"], abs=0.5), where
                assert got["y"] == pytest.approx(want["y"], abs=0.5), where
```

- [ ] **Step 3: Record the golden from today's renderer**

Run: `GOLDEN_REGENERATE=1 uv run pytest tests/unit/test_classic_golden.py -v`
Expected: `SKIPPED (golden regenerated)`; `tests/fixtures/label_layouts/legacy-golden.json` exists.

- [ ] **Step 4: Sanity-check the capture**

Run: `uv run python -c "import json; g=json.load(open('tests/fixtures/label_layouts/legacy-golden.json')); print(json.dumps(g['avery5160']['type-letter'], indent=1)); print({t: sum(len(v) for v in items.values()) for t, items in g.items()})"`
Expected: `type-letter` on avery5160 has 5 items — texts `Duskmourn`, `Blue - Instant`, `B`, icons `mana` and `square`; every template has a non-zero count. If an icon is missing or recorded twice, fix the recorder before continuing (the golden is only as good as this capture).

- [ ] **Step 5: Run the test against the golden**

Run: `uv run pytest tests/unit/test_classic_golden.py -v`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add tests/label_recorder.py tests/unit/test_classic_golden.py tests/fixtures/label_layouts/legacy-golden.json
git commit -m "test(backend): golden capture of today's label rendering"
```

---

### Task 2: Fonts

**Files:**
- Create: `backend/scripts/fetch_fonts.py`
- Create: `backend/fonts/EBGaramond-Regular.ttf`, `EBGaramond-Italic.ttf`, `SourceSans3-Bold.ttf`, `Cinzel-Bold.ttf`, `Oswald-Regular.ttf`, `LibreBaskerville-Regular.ttf`, `Inter-Regular.ttf`, `JetBrainsMono-Regular.ttf`, and `OFL-<family>.txt` for each family (generated)
- Create: `backend/src/label_layouts/__init__.py`, `backend/src/label_layouts/fonts.py`
- Modify: `backend/src/services/pdf_generator.py` (registration moves out)
- Test: `backend/tests/unit/test_label_fonts.py`

**Interfaces:**
- Produces: `FONTS: dict[str, FontFace]` (`FontFace(id, label, path)`), `FontMetrics(ascent, descent, cap_height)` (fractions of 1 pt size; descent negative), `font_metrics(font_id) -> FontMetrics`, `string_width(text, font_id, size) -> float`, `register_fonts() -> None` (called at import).

- [ ] **Step 1: Write the fetch script**

`backend/scripts/fetch_fonts.py`:

```python
# pyright: reportMissingImports=false
# (fontTools is not a project dependency; the script runs with `uv run --with fonttools`.)
"""Fetch the label-layout fonts as static TTFs into backend/fonts/.

google/fonts ships these families as variable fonts, which ReportLab can't
instance, so each face is instanced at a fixed weight with fontTools. Pinned
to one google/fonts commit so a re-run produces the same files.

Run from backend/:  uv run --with fonttools python scripts/fetch_fonts.py
"""

import io
import urllib.parse
import urllib.request
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

COMMIT = "731277002495d04cd9790f1ae3eddd88ec55a887"
RAW = f"https://raw.githubusercontent.com/google/fonts/{COMMIT}/"
FONTS_DIR = Path(__file__).resolve().parents[1] / "fonts"

# (google/fonts path, axis values, output file)
FACES = [
    ("ofl/ebgaramond/EBGaramond[wght].ttf", {"wght": 400}, "EBGaramond-Regular.ttf"),
    ("ofl/ebgaramond/EBGaramond-Italic[wght].ttf", {"wght": 400}, "EBGaramond-Italic.ttf"),
    ("ofl/sourcesans3/SourceSans3[wght].ttf", {"wght": 700}, "SourceSans3-Bold.ttf"),
    ("ofl/cinzel/Cinzel[wght].ttf", {"wght": 700}, "Cinzel-Bold.ttf"),
    ("ofl/oswald/Oswald[wght].ttf", {"wght": 400}, "Oswald-Regular.ttf"),
    (
        "ofl/librebaskerville/LibreBaskerville[wght].ttf",
        {"wght": 400},
        "LibreBaskerville-Regular.ttf",
    ),
    ("ofl/inter/Inter[opsz,wght].ttf", {"opsz": 14, "wght": 400}, "Inter-Regular.ttf"),
    ("ofl/jetbrainsmono/JetBrainsMono[wght].ttf", {"wght": 400}, "JetBrainsMono-Regular.ttf"),
]
LICENSES = {
    "ebgaramond": "OFL-EBGaramond.txt",
    "sourcesans3": "OFL-SourceSans3.txt",
    "cinzel": "OFL-Cinzel.txt",
    "oswald": "OFL-Oswald.txt",
    "librebaskerville": "OFL-LibreBaskerville.txt",
    "inter": "OFL-Inter.txt",
    "jetbrainsmono": "OFL-JetBrainsMono.txt",
}


def fetch(path: str) -> bytes:
    url = RAW + urllib.parse.quote(path)
    with urllib.request.urlopen(url, timeout=60) as response:
        return response.read()


def main() -> None:
    for source, axes, target in FACES:
        variable = TTFont(io.BytesIO(fetch(source)))
        static = instancer.instantiateVariableFont(variable, axes)
        static.save(FONTS_DIR / target)
        print(f"{target}: {(FONTS_DIR / target).stat().st_size} bytes")
    for family, target in LICENSES.items():
        (FONTS_DIR / target).write_bytes(fetch(f"ofl/{family}/OFL.txt"))
        print(target)


if __name__ == "__main__":
    main()
```

- [ ] **Step 2: Run it**

Run: `uv run --with fonttools python scripts/fetch_fonts.py`
Expected: 8 `.ttf` lines (each roughly 100–400 KB) and 7 `OFL-*.txt` lines; files present in `backend/fonts/`.

- [ ] **Step 3: Write the failing font tests**

`backend/tests/unit/test_label_fonts.py`:

```python
import os

import pytest
from reportlab.pdfbase import pdfmetrics

from src.label_layouts.fonts import FONTS, font_metrics, string_width


@pytest.mark.unit
def test_every_font_file_exists_and_is_registered():
    registered = set(pdfmetrics.getRegisteredFontNames())
    assert len(FONTS) == 10
    for face in FONTS.values():
        assert os.path.exists(face.path), face.path
        assert face.id in registered, face.id


@pytest.mark.unit
def test_metrics_are_fractions_of_the_font_size():
    metrics = font_metrics("EBGaramondBold")
    assert metrics.ascent == pytest.approx(1.007)
    assert metrics.descent == pytest.approx(-0.298)
    assert metrics.cap_height == pytest.approx(0.65)


@pytest.mark.unit
def test_string_width_is_reportlab_string_width():
    assert string_width("Duskmourn", "InterRegular", 10) == pytest.approx(
        pdfmetrics.stringWidth("Duskmourn", "InterRegular", 10)
    )
    assert string_width("", "InterRegular", 10) == 0
```

- [ ] **Step 4: Run them to see them fail**

Run: `uv run pytest tests/unit/test_label_fonts.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'src.label_layouts'`.

- [ ] **Step 5: Implement the font registry**

`backend/src/label_layouts/__init__.py`:

```python
"""Label layouts: what is printed on a label, as blocks placed on it."""
```

`backend/src/label_layouts/fonts.py`:

```python
"""Fonts a label layout can use: each id names one TTF face, registered once."""

from dataclasses import dataclass
from pathlib import Path

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

from src.config import FONT_EB_GARAMOND_BOLD, FONT_SOURCE_SANS_PRO_REGULAR, logger

_FONTS_DIR = Path(__file__).resolve().parents[2] / "fonts"


@dataclass(frozen=True)
class FontFace:
    id: str
    label: str
    path: str


FONTS: dict[str, FontFace] = {
    face.id: face
    for face in (
        FontFace("EBGaramondBold", "EB Garamond Bold", FONT_EB_GARAMOND_BOLD),
        FontFace("EBGaramondRegular", "EB Garamond", str(_FONTS_DIR / "EBGaramond-Regular.ttf")),
        FontFace(
            "EBGaramondItalic", "EB Garamond Italic", str(_FONTS_DIR / "EBGaramond-Italic.ttf")
        ),
        FontFace("SourceSansProRegular", "Source Sans Pro", FONT_SOURCE_SANS_PRO_REGULAR),
        FontFace("SourceSans3Bold", "Source Sans 3 Bold", str(_FONTS_DIR / "SourceSans3-Bold.ttf")),
        FontFace("CinzelBold", "Cinzel Bold", str(_FONTS_DIR / "Cinzel-Bold.ttf")),
        FontFace("OswaldRegular", "Oswald", str(_FONTS_DIR / "Oswald-Regular.ttf")),
        FontFace(
            "LibreBaskervilleRegular",
            "Libre Baskerville",
            str(_FONTS_DIR / "LibreBaskerville-Regular.ttf"),
        ),
        FontFace("InterRegular", "Inter", str(_FONTS_DIR / "Inter-Regular.ttf")),
        FontFace(
            "JetBrainsMonoRegular", "JetBrains Mono", str(_FONTS_DIR / "JetBrainsMono-Regular.ttf")
        ),
    )
}


def register_fonts() -> None:
    """Register every face with ReportLab (idempotent)."""
    registered = set(pdfmetrics.getRegisteredFontNames())
    for face in FONTS.values():
        if face.id in registered:
            continue
        try:
            pdfmetrics.registerFont(TTFont(face.id, face.path))
        except Exception:
            logger.warning(f"Could not register font {face.path}")


register_fonts()


@dataclass(frozen=True)
class FontMetrics:
    """Vertical metrics as fractions of the font size (descent is negative)."""

    ascent: float
    descent: float
    cap_height: float


def font_metrics(font_id: str) -> FontMetrics:
    face = pdfmetrics.getFont(font_id).face  # type: ignore[attr-defined]
    return FontMetrics(face.ascent / 1000, face.descent / 1000, face.capHeight / 1000)


def string_width(text: str, font_id: str, size: float) -> float:
    """Advance width of ``text`` in points: ReportLab's sum of glyph widths, no kerning."""
    return pdfmetrics.stringWidth(text, font_id, size)
```

In `backend/src/services/pdf_generator.py`, delete the two `try: pdfmetrics.registerFont(...)` blocks (after the `_tinted` function, under `# Register fonts (should be done once at module import)`), add this line to the `src.` imports (no import cycle: `fonts.py` imports only `src.config`):

```python
import src.label_layouts.fonts  # noqa: F401  (registers every label font with ReportLab)
```

and remove the imports that became unused (`TTFont`, `FONT_EB_GARAMOND_BOLD`, `FONT_SOURCE_SANS_PRO_REGULAR`; `uv run ruff check` lists them).

- [ ] **Step 6: Run the font tests and the full suite**

Run: `uv run pytest tests/unit/test_label_fonts.py -v && uv run pytest -q`
Expected: PASS (the golden test included).

- [ ] **Step 7: Commit**

```bash
git add scripts/fetch_fonts.py fonts/ src/label_layouts/ src/services/pdf_generator.py tests/unit/test_label_fonts.py
git commit -m "feat(backend): bundle eight more label fonts and a font registry"
```

---

### Task 3: Fields and templates

**Files:**
- Create: `backend/src/label_layouts/fields.py`
- Test: `backend/tests/unit/test_label_fields.py`

**Interfaces:**
- Produces: `TEXT_FIELDS: frozenset[str]`, `ICON_FIELDS: frozenset[str]`, `ALL_FIELDS`, `Token(field, fmt)`, `parse_template(text) -> list[str | Token]` (raises `ValueError`), `resolve_template(parts, values) -> str | None` (None = has tokens and all empty), `format_date(raw, fmt) -> str`, `label_fields(item, view_mode) -> dict[str, str]`, `mana_color(item, view_mode) -> str | None`, `rarity_key(item, view_mode) -> str | None`.

- [ ] **Step 1: Write the failing tests**

`backend/tests/unit/test_label_fields.py`:

```python
import pytest

from src.label_layouts.fields import (
    Token,
    format_date,
    label_fields,
    mana_color,
    parse_template,
    rarity_key,
    resolve_template,
)

pytestmark = pytest.mark.unit


class TestParseTemplate:
    def test_literal_and_tokens(self):
        assert parse_template("{code} - {released:MMM yyyy}") == [
            Token("code", None),
            " - ",
            Token("released", "MMM yyyy"),
        ]

    def test_literal_only(self):
        assert parse_template("Bulk") == ["Bulk"]

    @pytest.mark.parametrize(
        "text, message",
        [
            ("{nope}", "Unknown field {nope}"),
            ("{set_symbol}", "Unknown field {set_symbol}"),
            ("{code:yyyy}", "{code} takes no format"),
            ("{released:" + "y" * 21 + "}", "Date format too long"),
            ("open { brace", "Unmatched brace"),
            ("close } brace", "Unmatched brace"),
        ],
    )
    def test_rejects(self, text, message):
        with pytest.raises(ValueError, match=message.replace("{", r"\{").replace("}", r"\}")):
            parse_template(text)


class TestResolveTemplate:
    def test_fills_tokens(self):
        parts = parse_template("{code} - {released}")
        assert resolve_template(parts, {"code": "DSK", "released": "2024-09-27"}) == (
            "DSK - September 2024"
        )

    def test_all_tokens_empty_is_none(self):
        assert resolve_template(parse_template("{rarity} ({rarity_code})"), {}) is None

    def test_some_tokens_empty_keeps_literals(self):
        assert resolve_template(parse_template("{code} - {released}"), {"code": "DSK"}) == "DSK - "

    def test_literal_only_always_prints(self):
        assert resolve_template(parse_template("Bulk"), {}) == "Bulk"


class TestFormatDate:
    @pytest.mark.parametrize(
        "fmt, expected",
        [
            ("MMMM yyyy", "September 2024"),
            ("MMM yyyy", "Sep 2024"),
            ("yyyy", "2024"),
            ("yy", "24"),
            ("dd.MM.yyyy", "07.09.2024"),
            ("Released yyyy", "Released 2024"),
        ],
    )
    def test_formats(self, fmt, expected):
        assert format_date("2024-09-07", fmt) == expected

    def test_unparsable_date_is_returned_as_is(self):
        assert format_date("2024", "MMMM yyyy") == "2024"


class TestLabelFields:
    def test_set_label(self):
        item = {
            "name": "Duskmourn: House of Horror",
            "code": "dsk",
            "released_at": "2024-09-27",
            "set_type": "draft_innovation",
            "card_count": 286,
        }
        values = label_fields(item, "sets")
        assert values["name"] == "Duskmourn: House of Horror"
        assert values["short_name"] == "Duskmourn: House of Horror"
        assert values["code"] == "DSK"
        assert values["released"] == "2024-09-27"
        assert values["set_type"] == "Draft Innovation"
        assert values["card_count"] == "286"
        for empty in ("rarity", "rarity_code", "letter", "divider_color", "divider_type"):
            assert values[empty] == ""
        assert values["card_type"] == values["color"] == ""

    def test_abbreviated_short_name(self):
        values = label_fields({"name": "Final Fantasy Commander", "code": "fic"}, "sets")
        assert values["short_name"] == "CMDR Final Fantasy"

    def test_dividers(self):
        item = {
            "name": "Set",
            "code": "s",
            "rarity": "mythic",
            "letter": "Q",
            "divider_color": "White",
            "divider_type": "Creature",
        }
        values = label_fields(item, "sets")
        assert (values["rarity"], values["rarity_code"]) == ("Mythic", "M")
        assert values["letter"] == "Q"
        assert (values["divider_color"], values["divider_type"]) == ("White", "Creature")

    def test_unknown_rarity_is_empty(self):
        assert label_fields({"name": "Set", "rarity": "legendary"}, "sets")["rarity"] == ""

    def test_types_view(self):
        item = {"color": "White", "type": "Creature", "name": "Creature", "rarity": "rare"}
        values = label_fields(item, "types")
        assert (values["card_type"], values["color"]) == ("Creature", "White")
        assert values["name"] == values["short_name"] == values["code"] == values["rarity"] == ""

    def test_mana_color_and_rarity_key(self):
        divider = {"name": "S", "divider_color": "Red", "divider_type": "Sorcery", "rarity": "rare"}
        assert mana_color(divider, "sets") == "Red"
        assert rarity_key(divider, "sets") == "rare"
        card_type = {"color": "Green", "type": "Land", "rarity": "rare"}
        assert mana_color(card_type, "types") == "Green"
        assert rarity_key(card_type, "types") is None
        assert mana_color({"name": "S"}, "sets") is None
```

- [ ] **Step 2: Run them to see them fail**

Run: `uv run pytest tests/unit/test_label_fields.py -q`
Expected: FAIL — `ModuleNotFoundError: No module named 'src.label_layouts.fields'`.

- [ ] **Step 3: Implement**

`backend/src/label_layouts/fields.py`:

```python
"""The data a label can show, and text templates that use it.

A template is literal text with ``{field}`` or ``{field:format}`` tokens
(format only for ``released``). Every value is a string; an empty string means
the label has no such data (a set label has no card type, a plain set label no
rarity).
"""

import re
from dataclasses import dataclass
from datetime import datetime

from src.config import RARITIES
from src.services.helpers import abbreviate_set_name

TEXT_FIELDS = frozenset(
    {
        "name",
        "short_name",
        "code",
        "released",
        "set_type",
        "card_count",
        "rarity",
        "rarity_code",
        "letter",
        "divider_color",
        "divider_type",
        "card_type",
        "color",
    }
)
ICON_FIELDS = frozenset({"set_symbol", "mana_symbol"})
ALL_FIELDS = TEXT_FIELDS | ICON_FIELDS

DEFAULT_DATE_FORMAT = "MMMM yyyy"
MAX_DATE_FORMAT_LENGTH = 20
_TOKEN = re.compile(r"\{([a-z_]+)(?::([^{}]*))?\}")
_DATE_PART = re.compile(r"yyyy|yy|MMMM|MMM|MM|dd")
_MONTHS = (
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
)


@dataclass(frozen=True)
class Token:
    field: str
    fmt: str | None


def _literal(text: str, template: str) -> str:
    if "{" in text or "}" in text:
        raise ValueError(f"Unmatched brace in {template!r}")
    return text


def parse_template(text: str) -> list[str | Token]:
    """Split a template into literal strings and tokens; ValueError if it's malformed."""
    parts: list[str | Token] = []
    position = 0
    for match in _TOKEN.finditer(text):
        literal = _literal(text[position : match.start()], text)
        if literal:
            parts.append(literal)
        field, fmt = match.group(1), match.group(2)
        if field not in TEXT_FIELDS:
            raise ValueError(f"Unknown field {{{field}}}")
        if fmt is not None and field != "released":
            raise ValueError(f"{{{field}}} takes no format")
        if fmt is not None and len(fmt) > MAX_DATE_FORMAT_LENGTH:
            raise ValueError("Date format too long")
        parts.append(Token(field, fmt))
        position = match.end()
    tail = _literal(text[position:], text)
    if tail:
        parts.append(tail)
    return parts


def format_date(raw: str, fmt: str) -> str:
    """Format a ``YYYY-MM-DD`` date; any other string is returned unchanged."""
    try:
        date = datetime.strptime(raw, "%Y-%m-%d")
    except ValueError:
        return raw
    month = _MONTHS[date.month - 1]
    replacements = {
        "yyyy": f"{date.year:04d}",
        "yy": f"{date.year % 100:02d}",
        "MMMM": month,
        "MMM": month[:3],
        "MM": f"{date.month:02d}",
        "dd": f"{date.day:02d}",
    }
    return _DATE_PART.sub(lambda match: replacements[match.group(0)], fmt)


def resolve_template(parts: list[str | Token], values: dict[str, str]) -> str | None:
    """The template's text for these values, or None if it has tokens and all are empty."""
    out: list[str] = []
    tokens = filled = 0
    for part in parts:
        if isinstance(part, str):
            out.append(part)
            continue
        tokens += 1
        value = values.get(part.field, "")
        if part.field == "released" and value:
            value = format_date(value, part.fmt or DEFAULT_DATE_FORMAT)
        if value:
            filled += 1
        out.append(value)
    if tokens and not filled:
        return None
    return "".join(out)


def rarity_key(item: dict, view_mode: str) -> str | None:
    """The item's ``RARITIES`` key (sets view only), or None."""
    rarity = item.get("rarity") if view_mode == "sets" else None
    return rarity if rarity in RARITIES else None


def mana_color(item: dict, view_mode: str) -> str | None:
    """The color whose mana symbol the label shows, or None."""
    color = item.get("color") if view_mode == "types" else item.get("divider_color")
    return color or None


def label_fields(item: dict, view_mode: str) -> dict[str, str]:
    """Every text field's value for one label item (empty when it doesn't apply)."""
    values = dict.fromkeys(TEXT_FIELDS, "")
    if view_mode == "types":
        values["card_type"] = item.get("type") or item.get("name") or ""
        values["color"] = item.get("color") or ""
        return values

    name = item.get("name") or ""
    values["name"] = name
    values["short_name"] = abbreviate_set_name(name) if name else ""
    values["code"] = (item.get("code") or "").upper()
    values["released"] = item.get("released_at") or ""
    set_type = item.get("set_type") or ""
    values["set_type"] = set_type.replace("_", " ").title()
    card_count = item.get("card_count")
    if isinstance(card_count, int) and not isinstance(card_count, bool):
        values["card_count"] = str(card_count)
    rarity = rarity_key(item, view_mode)
    if rarity:
        values["rarity"] = RARITIES[rarity][0]
        values["rarity_code"] = RARITIES[rarity][0][0]
    values["letter"] = item.get("letter") or ""
    values["divider_color"] = item.get("divider_color") or ""
    values["divider_type"] = item.get("divider_type") or ""
    return values
```

- [ ] **Step 4: Run the tests**

Run: `uv run pytest tests/unit/test_label_fields.py -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/label_layouts/fields.py tests/unit/test_label_fields.py
git commit -m "feat(backend): label fields and {field:format} text templates"
```

---

### Task 4: Layout model and parsing

**Files:**
- Create: `backend/src/label_layouts/model.py`
- Test: `backend/tests/unit/test_label_model.py`

**Interfaces:**
- Consumes: `FONTS` (Task 2), `TEXT_FIELDS`, `ICON_FIELDS`, `ALL_FIELDS`, `parse_template` (Task 3).
- Produces: `Condition(field, present)`, `TextBlock`, `IconBlock`, `Block` (discriminated union on `type`), `LabelLayout(version, id, name, gap, blocks)`, `LabelLayoutError(ValueError)`, `parse_label_layout(raw: str) -> LabelLayout`, `MAX_LAYOUT_JSON_LENGTH`. Attributes are snake_case (`show_when`, `min_size`, `line_height`); JSON is camelCase; `model_dump(mode="json")` emits camelCase.

- [ ] **Step 1: Write the failing tests**

`backend/tests/unit/test_label_model.py`:

```python
import json

import pytest

from src.label_layouts.model import (
    IconBlock,
    LabelLayout,
    LabelLayoutError,
    TextBlock,
    parse_label_layout,
)

pytestmark = pytest.mark.unit


def _text(**overrides) -> dict:
    return {
        "id": "t1",
        "type": "text",
        "x": 0.1,
        "y": 0.1,
        "w": 0.5,
        "h": 0.3,
        "text": "{code}",
        "font": "InterRegular",
        "size": 10,
        **overrides,
    }


def _layout(*blocks: dict, **overrides) -> str:
    return json.dumps(
        {"version": 1, "id": "l1", "name": "Mine", "blocks": list(blocks) or [_text()], **overrides}
    )


def test_parses_camel_case_with_defaults():
    layout = parse_label_layout(
        _layout(
            _text(minSize=6, lineHeight=1.5, showWhen=[{"field": "rarity", "present": True}]),
            {"id": "i1", "type": "icon", "x": 0.8, "y": 0, "w": 0.2, "h": 0.4, "source": "set_symbol"},
        )
    )
    text, icon = layout.blocks
    assert isinstance(text, TextBlock) and isinstance(icon, IconBlock)
    assert (text.min_size, text.line_height) == (6, 1.5)
    assert text.show_when[0].field == "rarity"
    assert (text.align, text.valign, text.overflow, text.avoid) == ("left", "top", "shrink", True)
    assert layout.gap == 5


def test_round_trips_as_camel_case_json():
    layout = parse_label_layout(_layout(_text(minSize=6)))
    dumped = layout.model_dump(mode="json")
    assert dumped["blocks"][0]["minSize"] == 6
    assert "min_size" not in dumped["blocks"][0]
    assert LabelLayout.model_validate(dumped) == layout


@pytest.mark.parametrize(
    "raw, fragment",
    [
        ("not json", "Invalid label layout"),
        (_layout(version=2), "version"),
        (json.dumps({"version": 1, "id": "l", "name": "n", "blocks": []}), "blocks"),
        (_layout(*[_text(id=f"t{i}") for i in range(41)]), "blocks"),
        (_layout(_text(), _text()), "Block ids must be unique"),
        (_layout(_text(x=0.8, w=0.5)), "runs off the label"),
        (_layout(_text(y=1.0)), "y"),
        (_layout(_text(w=0)), "w"),
        (_layout(_text(text="x" * 201)), "text"),
        (_layout(_text(text="")), "text"),
        (_layout(_text(fallbacks=["a"] * 6)), "fallbacks"),
        (_layout(_text(text="{nope}")), "Unknown field {nope}"),
        (_layout(_text(fallbacks=["{code:yyyy}"])), "takes no format"),
        (_layout(_text(font="Comic Sans")), "Unknown font"),
        (_layout(_text(size=80)), "size"),
        (_layout(_text(size=6, minSize=8)), "minSize must not exceed size"),
        (_layout(_text(lineHeight=4)), "lineHeight"),
        (_layout(gap=25), "gap"),
        (_layout(_text(showWhen=[{"field": "rarity", "present": True}] * 5)), "showWhen"),
        (_layout(_text(showWhen=[{"field": "nope", "present": True}])), "field"),
        (_layout(_text(bogus=1)), "bogus"),
        ("x" * 70_000, "too large"),
    ],
)
def test_rejects(raw, fragment):
    with pytest.raises(LabelLayoutError, match="Invalid label layout|too large") as error:
        parse_label_layout(raw)
    assert fragment in str(error.value)
```

- [ ] **Step 2: Run them to see them fail**

Run: `uv run pytest tests/unit/test_label_model.py -q`
Expected: FAIL — `ModuleNotFoundError`.

- [ ] **Step 3: Implement**

`backend/src/label_layouts/model.py`:

```python
"""The label layout document: blocks placed on a label, as the frontend sends it.

Geometry is in fractions of the label (0–1) so one layout fits any template;
font sizes are in points. JSON keys are camelCase; attributes are snake_case.
"""

from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    ValidationError,
    field_validator,
    model_validator,
)
from pydantic.alias_generators import to_camel

from src.label_layouts.fields import ALL_FIELDS, parse_template
from src.label_layouts.fonts import FONTS

MAX_LAYOUT_JSON_LENGTH = 64_000
_EDGE_TOLERANCE = 1e-6


class _Model(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        validate_by_name=True,
        validate_by_alias=True,
        serialize_by_alias=True,
        extra="forbid",
        frozen=True,
    )


class Condition(_Model):
    field: str
    present: bool

    @field_validator("field")
    @classmethod
    def _known_field(cls, value: str) -> str:
        if value not in ALL_FIELDS:
            raise ValueError(f"Unknown field {value}")
        return value


class _BlockBase(_Model):
    id: str = Field(min_length=1, max_length=40)
    x: float = Field(ge=0, lt=1)
    y: float = Field(ge=0, lt=1)
    w: float = Field(gt=0, le=1)
    h: float = Field(gt=0, le=1)
    align: Literal["left", "center", "right"] = "left"
    valign: Literal["top", "middle", "bottom"] = "top"
    show_when: list[Condition] = Field(default_factory=list, max_length=4)
    locked: bool = False

    @model_validator(mode="after")
    def _inside_label(self):
        if self.x + self.w > 1 + _EDGE_TOLERANCE or self.y + self.h > 1 + _EDGE_TOLERANCE:
            raise ValueError("Block runs off the label")
        return self


class TextBlock(_BlockBase):
    type: Literal["text"]
    text: str = Field(min_length=1, max_length=200)
    fallbacks: list[Annotated[str, Field(min_length=1, max_length=200)]] = Field(
        default_factory=list, max_length=5
    )
    font: str
    size: float = Field(ge=4, le=72)
    min_size: float = Field(default=4, ge=4, le=72)
    uppercase: bool = False
    overflow: Literal["shrink", "fit", "truncate", "wrap"] = "shrink"
    line_height: float = Field(default=1.2, ge=1, le=3)
    avoid: bool = True

    @field_validator("font")
    @classmethod
    def _known_font(cls, value: str) -> str:
        if value not in FONTS:
            raise ValueError(f"Unknown font {value}")
        return value

    @field_validator("text")
    @classmethod
    def _valid_text(cls, value: str) -> str:
        parse_template(value)
        return value

    @field_validator("fallbacks")
    @classmethod
    def _valid_fallbacks(cls, value: list[str]) -> list[str]:
        for fallback in value:
            parse_template(fallback)
        return value

    @model_validator(mode="after")
    def _sizes(self):
        if self.min_size > self.size:
            raise ValueError("minSize must not exceed size")
        return self


class IconBlock(_BlockBase):
    type: Literal["icon"]
    source: Literal["set_symbol", "mana_symbol"]


Block = Annotated[TextBlock | IconBlock, Field(discriminator="type")]


class LabelLayout(_Model):
    version: Literal[1]
    id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=80)
    gap: float = Field(default=5, ge=0, le=20)
    blocks: list[Block] = Field(min_length=1, max_length=40)

    @model_validator(mode="after")
    def _unique_ids(self):
        ids = [block.id for block in self.blocks]
        if len(set(ids)) != len(ids):
            raise ValueError("Block ids must be unique")
        return self


class LabelLayoutError(ValueError):
    """A label layout the backend can't use; the message is for the user."""


def parse_label_layout(raw: str) -> LabelLayout:
    """Parse and validate a layout sent as JSON."""
    if len(raw) > MAX_LAYOUT_JSON_LENGTH:
        raise LabelLayoutError("Label layout too large.")
    try:
        return LabelLayout.model_validate_json(raw)
    except ValidationError as error:
        first = error.errors()[0]
        where = ".".join(str(part) for part in first["loc"])
        message = first["msg"].removeprefix("Value error, ")
        raise LabelLayoutError(
            f"Invalid label layout{f' at {where}' if where else ''}: {message}"
        ) from None
```

- [ ] **Step 4: Run the tests**

Run: `uv run pytest tests/unit/test_label_model.py -q`
Expected: PASS. If a `test_rejects` case fails only on its `fragment` (Pydantic words a message differently), print `str(error.value)` for that case and change the fragment to a word from Pydantic's message that names the same field — never loosen the `LabelLayoutError` check.

- [ ] **Step 5: Commit**

```bash
git add src/label_layouts/model.py tests/unit/test_label_model.py
git commit -m "feat(backend): label layout model and validation"
```

---

### Task 5: Text fitting

**Files:**
- Create: `backend/src/label_layouts/text_fit.py`
- Test: `backend/tests/unit/test_label_text_fit.py`

**Interfaces:**
- Consumes: `string_width`, `font_metrics` (Task 2).
- Produces: `ELLIPSIS = "..."`, `truncate(text, font, size, max_width) -> str`, `wrap_lines(text, font, size, max_width) -> list[str]`, `FittedText(lines: tuple[str, ...], size: float)`, `fit_text(candidates, font, size, min_size, overflow, line_height, width, height) -> FittedText`.

- [ ] **Step 1: Write the failing tests**

`backend/tests/unit/test_label_text_fit.py`:

```python
import pytest

from src.label_layouts.fonts import font_metrics, string_width
from src.label_layouts.text_fit import fit_text, truncate, wrap_lines
from src.services.helpers import fit_text_to_width

pytestmark = pytest.mark.unit
FONT = "SourceSansProRegular"


def _width(text: str, size: float = 10) -> float:
    return string_width(text, FONT, size)


class TestTruncate:
    @pytest.mark.parametrize("max_width", [0, 5, 20, 40, 1000])
    def test_matches_the_legacy_truncation(self, max_width):
        from reportlab.pdfgen.canvas import Canvas

        text = "Secrets of Strixhaven"
        legacy = fit_text_to_width(text, FONT, 10, max_width, Canvas("unused.pdf"))
        assert truncate(text, FONT, 10, max_width) == legacy


class TestWrapLines:
    def test_greedy(self):
        width = _width("Secrets of") + 0.01
        assert wrap_lines("Secrets of Strixhaven", FONT, 10, width) == ["Secrets of", "Strixhaven"]

    def test_long_word_gets_its_own_line(self):
        assert wrap_lines("a Strixhaven b", FONT, 10, _width("a b")) == ["a", "Strixhaven", "b"]


class TestFitText:
    def test_first_candidate_that_fits(self):
        candidates = ["DSK - September 2024", "DSK - Sep 2024", "DSK - 2024"]
        fitted = fit_text(candidates, FONT, 10, 4, "truncate", 1.2, _width("DSK - Sep 2024"), 20)
        assert fitted.lines == ("DSK - Sep 2024",) and fitted.size == 10

    def test_truncate_takes_the_last_candidate(self):
        fitted = fit_text(["long text here", "short one"], FONT, 10, 4, "truncate", 1.2, 20, 20)
        assert fitted.lines == (truncate("short one", FONT, 10, 20),)

    def test_shrink_tries_every_candidate_per_size(self):
        target = _width("abcdef", 9)
        fitted = fit_text(["abcdefgh", "abcdef"], FONT, 10, 4, "shrink", 1.2, target, 20)
        assert fitted == fitted.__class__(("abcdef",), 9.0)

    def test_shrink_truncates_at_min_size(self):
        fitted = fit_text(["a very long line of text"], FONT, 10, 8, "shrink", 1.2, 20, 20)
        assert fitted.size == 8
        assert fitted.lines[0].endswith("...")

    def test_fit_grows_to_the_box_height(self):
        metrics = font_metrics(FONT)
        height = 30
        fitted = fit_text(["A"], FONT, 10, 4, "fit", 1.2, 1000, height)
        line = (metrics.ascent - metrics.descent) * fitted.size
        assert line <= height
        assert (metrics.ascent - metrics.descent) * (fitted.size + 0.5) > height

    def test_fit_is_capped_at_72(self):
        assert fit_text(["A"], FONT, 10, 4, "fit", 1.2, 10_000, 10_000).size == 72

    def test_wrap_fits_lines_in_the_height(self):
        width = max(_width("Secrets of"), _width("Strixhaven")) + 0.01
        fitted = fit_text(["Secrets of Strixhaven"], FONT, 10, 4, "wrap", 1.2, width, 100)
        assert fitted.lines == ("Secrets of", "Strixhaven")

    def test_wrap_drops_lines_that_dont_fit_and_marks_the_cut(self):
        width = _width("Secrets of") + 0.01
        metrics = font_metrics(FONT)
        one_line = (metrics.ascent - metrics.descent) * 10
        fitted = fit_text(["Secrets of Strixhaven"], FONT, 10, 4, "wrap", 1.2, width, one_line)
        assert len(fitted.lines) == 1
        assert fitted.lines[0].endswith("...")
        assert _width(fitted.lines[0]) <= width
```

- [ ] **Step 2: Run them to see them fail**

Run: `uv run pytest tests/unit/test_label_text_fit.py -q`
Expected: FAIL — `ModuleNotFoundError`.

- [ ] **Step 3: Implement**

`backend/src/label_layouts/text_fit.py`:

```python
"""Fit a text block's candidates (its text, then its fallbacks) into a span.

Widths are ReportLab advance widths (see fonts.string_width), so the frontend,
measuring with the exported width table, makes the same choices.
"""

import math
from dataclasses import dataclass

from src.label_layouts.fonts import font_metrics, string_width

ELLIPSIS = "..."
SIZE_STEP = 0.5
MAX_FIT_SIZE = 72.0
_EPS = 1e-6


@dataclass(frozen=True)
class FittedText:
    lines: tuple[str, ...]
    size: float


def truncate(text: str, font: str, size: float, max_width: float) -> str:
    """``text`` cut to ``max_width`` with ``...`` appended (helpers.fit_text_to_width's rule)."""
    if string_width(text, font, size) <= max_width:
        return text
    current = text
    while current and string_width(current + ELLIPSIS, font, size) > max_width:
        current = current[:-1]
    return current + ELLIPSIS


def _force_ellipsis(text: str, font: str, size: float, max_width: float) -> str:
    current = text
    while current and string_width(current + ELLIPSIS, font, size) > max_width:
        current = current[:-1]
    return current + ELLIPSIS


def wrap_lines(text: str, font: str, size: float, max_width: float) -> list[str]:
    """Greedy word wrap; a word wider than ``max_width`` gets a line of its own."""
    lines: list[str] = []
    current = ""
    for word in text.split():
        trial = f"{current} {word}" if current else word
        if current and string_width(trial, font, size) > max_width + _EPS:
            lines.append(current)
            current = word
        else:
            current = trial
    if current:
        lines.append(current)
    return lines or [""]


def _sizes_down(start: float, stop: float) -> list[float]:
    """``start``, ``start - 0.5``, … while above ``stop``, then ``stop``."""
    sizes: list[float] = []
    size = start
    while size > stop + _EPS:
        sizes.append(size)
        size -= SIZE_STEP
    sizes.append(stop)
    return sizes


def _line_height(font: str, size: float) -> float:
    metrics = font_metrics(font)
    return (metrics.ascent - metrics.descent) * size


def _fits(text: str, font: str, size: float, width: float) -> bool:
    return string_width(text, font, size) <= width + _EPS


def fit_text(
    candidates: list[str],
    font: str,
    size: float,
    min_size: float,
    overflow: str,
    line_height: float,
    width: float,
    height: float,
) -> FittedText:
    """Choose the candidate, size and lines a text block prints."""
    if overflow == "wrap":
        return _fit_wrap(candidates, font, size, line_height, width, height)

    if overflow == "truncate":
        sizes = [size]
    elif overflow == "shrink":
        sizes = _sizes_down(size, min_size)
    else:  # fit
        tallest = min(MAX_FIT_SIZE, height / (_line_height(font, 1.0)))
        start = max(min_size, math.floor(tallest / SIZE_STEP + _EPS) * SIZE_STEP)
        sizes = _sizes_down(start, min_size)

    for current in sizes:
        for candidate in candidates:
            if _fits(candidate, font, current, width):
                return FittedText((candidate,), current)
    last = sizes[-1]
    return FittedText((truncate(candidates[-1], font, last, width),), last)


def _fit_wrap(
    candidates: list[str], font: str, size: float, line_height: float, width: float, height: float
) -> FittedText:
    step = size * line_height
    first = _line_height(font, size)

    def block_height(count: int) -> float:
        return (count - 1) * step + first

    for candidate in candidates:
        lines = wrap_lines(candidate, font, size, width)
        if block_height(len(lines)) <= height + _EPS and all(
            _fits(line, font, size, width) for line in lines
        ):
            return FittedText(tuple(lines), size)

    lines = wrap_lines(candidates[-1], font, size, width)
    room = max(1, math.floor((height - first) / step + _EPS) + 1) if height >= first else 1
    kept = [truncate(line, font, size, width) for line in lines[:room]]
    if len(lines) > room:
        kept[-1] = _force_ellipsis(lines[room - 1], font, size, width)
    return FittedText(tuple(kept), size)
```

- [ ] **Step 4: Run the tests**

Run: `uv run pytest tests/unit/test_label_text_fit.py -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/label_layouts/text_fit.py tests/unit/test_label_text_fit.py
git commit -m "feat(backend): fit label text by fallbacks, shrink, fit, truncate or wrap"
```

---

### Task 6: Planner

**Files:**
- Create: `backend/src/label_layouts/planner.py`
- Test: `backend/tests/unit/test_label_planner.py`

**Interfaces:**
- Consumes: `LabelLayout`, `TextBlock`, `IconBlock` (Task 4); `parse_template`, `resolve_template`, `TEXT_FIELDS` (Task 3); `fit_text` (Task 5); `font_metrics`, `string_width` (Task 2).
- Produces: `Rect(x, y, w, h)` (+ `right`, `bottom`), `TextOp(block_id, font, size, text, x, baseline)`, `IconOp(block_id, source, x, y, w, h, scale)`, `plan_label(layout, width, height, values, icon_sizes) -> list[TextOp | IconOp]` where `icon_sizes: Mapping[str, tuple[float, float]]` maps each icon source that will print to its drawing's intrinsic (width, height). Operations come back in stacking order (bottom first), lines of one block in order.

- [ ] **Step 1: Write the failing tests**

`backend/tests/unit/test_label_planner.py`:

```python
import pytest

from src.label_layouts.fonts import font_metrics, string_width
from src.label_layouts.model import LabelLayout
from src.label_layouts.planner import IconOp, TextOp, plan_label

pytestmark = pytest.mark.unit
FONT = "SourceSansProRegular"
W, H = 200.0, 100.0


def _text(id="t", **overrides) -> dict:
    return {
        "id": id,
        "type": "text",
        "x": 0.0,
        "y": 0.0,
        "w": 1.0,
        "h": 0.5,
        "text": "{code}",
        "font": FONT,
        "size": 10,
        "overflow": "truncate",
        **overrides,
    }


def _icon(id="i", **overrides) -> dict:
    return {"id": id, "type": "icon", "x": 0, "y": 0, "w": 0.1, "h": 0.25, "source": "mana_symbol", **overrides}


def _plan(*blocks, values=None, icons=None, gap=5):
    layout = LabelLayout.model_validate(
        {"version": 1, "id": "l", "name": "n", "gap": gap, "blocks": list(blocks)}
    )
    return plan_label(layout, W, H, values or {"code": "DSK"}, icons or {})


def test_text_top_left():
    [op] = _plan(_text())
    metrics = font_metrics(FONT)
    assert op == TextOp("t", FONT, 10, "DSK", 0.0, pytest.approx(metrics.ascent * 10))


@pytest.mark.parametrize(
    "align, valign, x, baseline",
    [
        ("center", "middle", "center", "middle"),
        ("right", "bottom", "right", "bottom"),
    ],
)
def test_alignment(align, valign, x, baseline):
    [op] = _plan(_text(align=align, valign=valign))
    metrics = font_metrics(FONT)
    width = string_width("DSK", FONT, 10)
    box_h = 0.5 * H
    expected_x = {"center": (W - width) / 2, "right": W - width}[x]
    expected_baseline = {
        "middle": (box_h - (metrics.ascent - metrics.descent) * 10) / 2 + metrics.ascent * 10,
        "bottom": box_h + metrics.descent * 10,
    }[baseline]
    assert op.x == pytest.approx(expected_x)
    assert op.baseline == pytest.approx(expected_baseline)


def test_all_empty_tokens_hide_the_block():
    assert _plan(_text(text="{rarity}")) == []


def test_show_when():
    shown = _text(showWhen=[{"field": "code", "present": True}, {"field": "rarity", "present": False}])
    assert len(_plan(shown)) == 1
    hidden = _text(showWhen=[{"field": "mana_symbol", "present": True}])
    assert _plan(hidden) == []
    assert len(_plan(hidden, icons={"mana_symbol": (10, 10)})) == 1


def test_fallbacks_and_uppercase():
    narrow = string_width("DSK", FONT, 10) + 0.01
    [op] = _plan(
        _text(w=narrow / W, text="{code} long text", fallbacks=["{code}"], uppercase=True),
        values={"code": "dsk"},
    )
    assert op.text == "DSK"


def test_icon_fits_its_box_keeping_aspect_ratio():
    [op] = _plan(_icon(x=0.5, w=0.2, h=0.5, align="right", valign="middle"), icons={"mana_symbol": (20, 10)})
    # Box 40 x 50: width-limited, scale 2, drawn 40 x 20, centred vertically.
    assert op == IconOp("i", "mana_symbol", 100.0, 15.0, 40.0, 20.0, 2.0)


def test_icon_without_a_drawing_is_skipped():
    assert _plan(_icon()) == []


def test_text_flows_around_a_block_above_it():
    # Mana icon 20 wide x 25 tall at the left, stacked above the text.
    ops = _plan(_text(), _icon(), icons={"mana_symbol": (10, 10)}, gap=5)
    text = next(op for op in ops if isinstance(op, TextOp))
    assert text.x == pytest.approx(20 + 5)


def test_text_ignores_blocks_below_it_and_with_avoid_off():
    below = _plan(_icon(), _text(), icons={"mana_symbol": (10, 10)})
    assert next(op for op in below if isinstance(op, TextOp)).x == 0
    off = _plan(_text(avoid=False), _icon(), icons={"mana_symbol": (10, 10)})
    assert next(op for op in off if isinstance(op, TextOp)).x == 0


def test_text_ignores_blocks_that_dont_overlap_vertically():
    ops = _plan(_text(y=0.6, h=0.3), _icon(), icons={"mana_symbol": (10, 10)})
    assert next(op for op in ops if isinstance(op, TextOp)).x == 0


def test_text_takes_the_widest_free_piece():
    # A letter in the middle-right splits the span; the left piece is wider.
    letter = _text(id="letter", x=0.7, w=0.1, text="{letter}", align="right")
    ops = _plan(_text(text="{code} {code} {code} {code} {code}"), letter, values={"code": "DSK", "letter": "Q"})
    [line] = [op for op in ops if op.block_id == "t"]
    [q] = [op for op in ops if op.block_id == "letter"]
    assert line.x == 0
    assert string_width(line.text, FONT, 10) <= q.x - 5 + 1e-6


def test_wrap_lines_share_alignment():
    ops = _plan(_text(text="{code} {code}", overflow="wrap", w=0.15, h=0.9, lineHeight=1.5), values={"code": "AAAA"})
    assert [op.text for op in ops] == ["AAAA", "AAAA"]
    assert ops[1].baseline - ops[0].baseline == pytest.approx(15)


def test_operations_come_in_stacking_order():
    ops = _plan(_text(), _icon(), icons={"mana_symbol": (10, 10)})
    assert [op.block_id for op in ops] == ["t", "i"]
```

- [ ] **Step 2: Run them to see them fail**

Run: `uv run pytest tests/unit/test_label_planner.py -q`
Expected: FAIL — `ModuleNotFoundError`.

- [ ] **Step 3: Implement**

`backend/src/label_layouts/planner.py`:

```python
"""Turn a layout into draw operations for one label.

Pure: no canvas. Coordinates are label-local points, origin top-left, y down;
a text operation's ``baseline`` is the y of its baseline.
"""

from collections.abc import Mapping
from dataclasses import dataclass

from src.label_layouts.fields import TEXT_FIELDS, parse_template, resolve_template
from src.label_layouts.fonts import font_metrics, string_width
from src.label_layouts.model import IconBlock, LabelLayout, TextBlock
from src.label_layouts.text_fit import fit_text


@dataclass(frozen=True)
class Rect:
    x: float
    y: float
    w: float
    h: float

    @property
    def right(self) -> float:
        return self.x + self.w

    @property
    def bottom(self) -> float:
        return self.y + self.h


@dataclass(frozen=True)
class TextOp:
    block_id: str
    font: str
    size: float
    text: str
    x: float
    baseline: float


@dataclass(frozen=True)
class IconOp:
    block_id: str
    source: str
    x: float
    y: float
    w: float
    h: float
    scale: float


Op = TextOp | IconOp


def plan_label(
    layout: LabelLayout,
    width: float,
    height: float,
    values: Mapping[str, str],
    icon_sizes: Mapping[str, tuple[float, float]],
) -> list[Op]:
    """Draw operations for one label, bottom of the stack first."""
    planned: dict[int, list[Op]] = {}
    drawn_above: list[Rect] = []
    # Top of the stack first: a block's drawn content must be known before the
    # text below it flows around it.
    for index in reversed(range(len(layout.blocks))):
        block = layout.blocks[index]
        if not _shown(block, values, icon_sizes):
            continue
        box = Rect(block.x * width, block.y * height, block.w * width, block.h * height)
        if isinstance(block, IconBlock):
            size = icon_sizes.get(block.source)
            if size is None:
                continue
            icon = _place_icon(block, box, size)
            ops: list[Op] = [icon]
            rects = [Rect(icon.x, icon.y, icon.w, icon.h)]
        else:
            obstacles = drawn_above if block.avoid else []
            ops, rects = _place_text(block, box, values, obstacles, layout.gap)
            if not ops:
                continue
        planned[index] = ops
        drawn_above.extend(rects)
    return [op for index in sorted(planned) for op in planned[index]]


def _shown(
    block: TextBlock | IconBlock,
    values: Mapping[str, str],
    icon_sizes: Mapping[str, tuple[float, float]],
) -> bool:
    for condition in block.show_when:
        if condition.field in TEXT_FIELDS:
            present = bool(values.get(condition.field))
        else:
            present = condition.field in icon_sizes
        if present != condition.present:
            return False
    return True


def _aligned(start: float, span: float, size: float, how: str) -> float:
    if how in ("left", "top"):
        return start
    if how in ("center", "middle"):
        return start + (span - size) / 2
    return start + span - size


def _place_icon(block: IconBlock, box: Rect, size: tuple[float, float]) -> IconOp:
    intrinsic_w, intrinsic_h = size
    scale = min(box.w / intrinsic_w, box.h / intrinsic_h)
    w, h = intrinsic_w * scale, intrinsic_h * scale
    x = _aligned(box.x, box.w, w, block.align)
    y = _aligned(box.y, box.h, h, block.valign)
    return IconOp(block.id, block.source, x, y, w, h, scale)


def _free_span(box: Rect, obstacles: list[Rect], gap: float) -> tuple[float, float]:
    """The widest piece of the box's width not covered by content above it."""
    pieces = [(box.x, box.right)]
    for obstacle in obstacles:
        if obstacle.bottom <= box.y or obstacle.y >= box.bottom:
            continue
        low, high = obstacle.x - gap, obstacle.right + gap
        remaining: list[tuple[float, float]] = []
        for start, end in pieces:
            if high <= start or low >= end:
                remaining.append((start, end))
                continue
            if low > start:
                remaining.append((start, low))
            if high < end:
                remaining.append((high, end))
        pieces = remaining
    if not pieces:
        return box.x, box.x
    return max(pieces, key=lambda piece: (piece[1] - piece[0], -piece[0]))


def _place_text(
    block: TextBlock,
    box: Rect,
    values: Mapping[str, str],
    obstacles: list[Rect],
    gap: float,
) -> tuple[list[Op], list[Rect]]:
    values = dict(values)
    main = resolve_template(parse_template(block.text), values)
    if main is None:
        return [], []
    candidates = [main]
    for fallback in block.fallbacks:
        resolved = resolve_template(parse_template(fallback), values)
        if resolved is not None:
            candidates.append(resolved)
    if block.uppercase:
        candidates = [candidate.upper() for candidate in candidates]

    left, right = _free_span(box, obstacles, gap)
    fitted = fit_text(
        candidates,
        block.font,
        block.size,
        block.min_size,
        block.overflow,
        block.line_height,
        right - left,
        box.h,
    )
    metrics = font_metrics(block.font)
    size = fitted.size
    step = size * block.line_height
    line_box = (metrics.ascent - metrics.descent) * size
    block_h = (len(fitted.lines) - 1) * step + line_box
    top = _aligned(box.y, box.h, block_h, block.valign)

    ops: list[Op] = []
    rects: list[Rect] = []
    for number, line in enumerate(fitted.lines):
        if not line:
            continue
        line_w = string_width(line, block.font, size)
        x = _aligned(left, right - left, line_w, block.align)
        baseline = top + number * step + metrics.ascent * size
        ops.append(TextOp(block.id, block.font, size, line, x, baseline))
        rects.append(Rect(x, baseline - metrics.ascent * size, line_w, line_box))
    return ops, rects
```

Note on `valign: bottom` for a single line: `top = box.bottom - line_box`, so `baseline = box.bottom - line_box + ascent × size = box.bottom + descent × size` — the spec's rule.

- [ ] **Step 4: Run the tests**

Run: `uv run pytest tests/unit/test_label_planner.py -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/label_layouts/planner.py tests/unit/test_label_planner.py
git commit -m "feat(backend): plan a label's text and icons from its layout"
```

---

### Task 7: Classic layout

**Files:**
- Create: `backend/src/label_layouts/classic.py`
- Test: `backend/tests/unit/test_label_classic.py`

**Interfaces:**
- Consumes: `LabelLayout`, `TextBlock`, `IconBlock`, `Condition` (Task 4); `font_metrics` (Task 2); config `FONT_SIZE_ROW1`, `FONT_SIZE_ROW2`, `SET_SYMBOL_MAX_WIDTH`; `letter_font_size` (helpers).
- Produces: `classic_layout(template: Mapping[str, float]) -> LabelLayout` (id `"classic"`, name `"Classic"`), `CLASSIC_ID = "classic"`.

- [ ] **Step 1: Write the failing tests**

`backend/tests/unit/test_label_classic.py`:

```python
import pytest

from src.config import LABEL_TEMPLATES
from src.label_layouts.classic import classic_layout
from src.label_layouts.fonts import font_metrics
from src.label_layouts.model import IconBlock, LabelLayout, TextBlock

pytestmark = pytest.mark.unit


@pytest.mark.parametrize("template_id", list(LABEL_TEMPLATES))
def test_every_builtin_template_gets_a_valid_layout(template_id):
    layout = classic_layout(LABEL_TEMPLATES[template_id])
    assert LabelLayout.model_validate(layout.model_dump(mode="json")) == layout
    ids = [block.id for block in layout.blocks]
    assert ids == [
        "title",
        "title-type",
        "subtitle",
        "subtitle-rarity",
        "subtitle-divider",
        "subtitle-type",
        "set-symbol",
        "mana-symbol",
        "letter",
    ]


def test_title_baseline_matches_the_legacy_position():
    template = LABEL_TEMPLATES["avery5160"]
    layout = classic_layout(template)
    title = layout.blocks[0]
    assert isinstance(title, TextBlock)
    ascent = font_metrics("EBGaramondBold").ascent
    baseline = title.y * template["label_height"] + ascent * title.size
    assert baseline == pytest.approx(template["label_margin_y"] + 11)


def test_narrow_label_uses_a_smaller_symbol_and_gap():
    narrow = {**LABEL_TEMPLATES["avery5160"], "label_width": 50.0, "label_height": 40.0}
    layout = classic_layout(narrow)
    symbol = next(b for b in layout.blocks if b.id == "set-symbol")
    assert isinstance(symbol, IconBlock)
    assert symbol.w * 50 == pytest.approx(20)  # 40 % of 50
    assert layout.gap == 3


def test_mana_symbol_only_on_types_labels_when_set_labels_have_no_room():
    tiny = {
        **LABEL_TEMPLATES["avery5160"],
        "label_width": 45.0,
        "label_height": 40.0,
        "label_margin_x": 5.0,
    }
    [mana] = [block for block in classic_layout(tiny).blocks if block.id == "mana-symbol"]
    assert [(c.field, c.present) for c in mana.show_when] == [("card_type", True)]


def test_mana_symbol_is_left_out_where_no_label_has_room():
    tiny = {
        **LABEL_TEMPLATES["avery5160"],
        "label_width": 20.0,
        "label_height": 40.0,
        "label_margin_x": 5.0,
    }
    assert "mana-symbol" not in [block.id for block in classic_layout(tiny).blocks]


def test_a_label_shorter_than_the_text_still_gets_a_valid_layout():
    short = {**LABEL_TEMPLATES["avery5160"], "label_height": 20.0}
    layout = classic_layout(short)
    assert LabelLayout.model_validate(layout.model_dump(mode="json")) == layout
    # The second line starts below a 20 pt label, so it is left out.
    assert "subtitle" not in [block.id for block in layout.blocks]
```

- [ ] **Step 2: Run them to see them fail**

Run: `uv run pytest tests/unit/test_label_classic.py -q`
Expected: FAIL — `ModuleNotFoundError`.

- [ ] **Step 3: Implement**

`backend/src/label_layouts/classic.py`:

```python
"""Classic: today's label, as a layout built for one template.

Built from the template's own size and inner margins, so it prints what the
hard-coded renderer printed on every template (see test_classic_golden.py).
A layout in fractions can't do that for all templates at once: the inner top
margin and label height differ too much between them.
"""

from collections.abc import Mapping
from typing import Literal

from src.config import FONT_SIZE_ROW1, FONT_SIZE_ROW2, SET_SYMBOL_MAX_WIDTH
from src.label_layouts.fonts import FontMetrics, font_metrics
from src.label_layouts.model import Condition, IconBlock, LabelLayout, TextBlock
from src.services.helpers import letter_font_size

CLASSIC_ID = "classic"
TITLE_FONT = "EBGaramondBold"
SUBTITLE_FONT = "SourceSansProRegular"
LINE_GAP = 4.0
NARROW_LABEL_WIDTH = 60.0
_MIN_FRACTION = 0.01


def classic_layout(template: Mapping[str, float]) -> LabelLayout:
    width = template["label_width"]
    height = template["label_height"]
    margin_x = template["label_margin_x"]
    margin_y = template["label_margin_y"]

    narrow = width < NARROW_LABEL_WIDTH
    symbol_w = min(SET_SYMBOL_MAX_WIDTH, width * 0.4) if narrow else SET_SYMBOL_MAX_WIDTH
    gap = 3.0 if narrow else 5.0
    symbol_h = FONT_SIZE_ROW1 + FONT_SIZE_ROW2 + LINE_GAP
    symbol_area_start = width - margin_x - symbol_w - gap
    right_margin = width - margin_x

    title = font_metrics(TITLE_FONT)
    subtitle = font_metrics(SUBTITLE_FONT)
    baseline1 = margin_y + FONT_SIZE_ROW1
    baseline2 = baseline1 + FONT_SIZE_ROW1 + LINE_GAP

    def span_x(x0: float, x1: float) -> tuple[float, float]:
        """(x, w) as fractions, kept on the label and at least a sliver wide."""
        x0 = min(max(x0, 0.0), width * (1 - _MIN_FRACTION))
        x1 = min(max(x1, x0 + _MIN_FRACTION * width), width)
        return x0 / width, (x1 - x0) / width

    def span_y(top: float, bottom: float, anchor: Literal["top", "bottom"]):
        """(y, h, valign) as fractions, or None when the span is below the label.

        Text is anchored at its baseline through ``anchor``: a box clipped at
        the label's top keeps its bottom edge (valign bottom) and vice versa.
        """
        if top >= height:
            return None
        if top < 0:
            anchor = "bottom"
        if bottom > height:
            anchor = "top"
        y0, y1 = max(top, 0.0), min(bottom, height)
        return y0 / height, max(y1 - y0, _MIN_FRACTION * height) / height, anchor

    def text_line(
        block_id: str,
        text: str,
        x1: float,
        baseline: float,
        metrics: FontMetrics,
        font: str,
        size: float,
        fallbacks: tuple[str, ...] = (),
        show_when: tuple[Condition, ...] = (),
    ) -> TextBlock | None:
        vertical = span_y(baseline - metrics.ascent * size, baseline - metrics.descent * size, "top")
        if vertical is None:
            return None
        y, h, valign = vertical
        x, w = span_x(margin_x, x1)
        return TextBlock(
            type="text",
            id=block_id,
            x=x,
            y=y,
            w=w,
            h=h,
            valign=valign,
            text=text,
            fallbacks=list(fallbacks),
            font=font,
            size=size,
            min_size=4.0,
            overflow="truncate",
            show_when=list(show_when),
        )

    def icon(
        block_id: str,
        source: Literal["set_symbol", "mana_symbol"],
        x0: float,
        align: Literal["left", "right"],
        show_when: tuple[Condition, ...] = (),
    ) -> IconBlock | None:
        vertical = span_y(margin_y, margin_y + symbol_h, "top")
        if vertical is None:
            return None
        y, h, _ = vertical
        x, w = span_x(x0, x0 + symbol_w)
        return IconBlock(
            type="icon",
            id=block_id,
            source=source,
            x=x,
            y=y,
            w=w,
            h=h,
            align=align,
            valign="top",
            show_when=list(show_when),
        )

    no_rarity = Condition(field="rarity", present=False)
    has_rarity = Condition(field="rarity", present=True)
    no_divider = Condition(field="divider_type", present=False)
    row1 = (title, TITLE_FONT, FONT_SIZE_ROW1)
    row2 = (subtitle, SUBTITLE_FONT, FONT_SIZE_ROW2)

    blocks: list[TextBlock | IconBlock | None] = [
        text_line("title", "{short_name}", symbol_area_start, baseline1, *row1),
        text_line("title-type", "{card_type}", right_margin, baseline1, *row1),
        text_line(
            "subtitle",
            "{code} - {released:MMMM yyyy}",
            symbol_area_start,
            baseline2,
            *row2,
            fallbacks=("{code} - {released:MMM yyyy}", "{code} - {released:yyyy}"),
            show_when=(no_rarity, no_divider),
        ),
        text_line(
            "subtitle-rarity",
            "{code} - {rarity}",
            symbol_area_start,
            baseline2,
            *row2,
            show_when=(has_rarity, no_divider),
        ),
        text_line(
            "subtitle-divider",
            "{divider_color} - {divider_type}",
            symbol_area_start,
            baseline2,
            *row2,
        ),
        text_line("subtitle-type", "{color}", right_margin, baseline2, *row2),
        icon("set-symbol", "set_symbol", right_margin - symbol_w, "right"),
    ]

    # The mana symbol pushes the text right by its width and the gap; where
    # that leaves no room for text, the legacy renderer left the symbol out.
    # Types-tab labels have more room (no set symbol), so a label can have room
    # for it there only.
    mana_room = margin_x + min(symbol_w, symbol_h) + gap
    if mana_room < symbol_area_start:
        blocks.append(icon("mana-symbol", "mana_symbol", margin_x, "left"))
    elif mana_room < right_margin:
        types_only = (Condition(field="card_type", present=True),)
        blocks.append(icon("mana-symbol", "mana_symbol", margin_x, "left", types_only))

    # Divider letter: right-aligned before the symbol area, its cap top level
    # with the title's cap top.
    letter_size = max(4.0, letter_font_size(height))
    letter_right = symbol_area_start - gap
    if letter_right > margin_x:
        cap_top = baseline1 - title.cap_height * FONT_SIZE_ROW1
        letter_baseline = cap_top + title.cap_height * letter_size
        vertical = span_y(
            letter_baseline - title.ascent * letter_size,
            letter_baseline - title.descent * letter_size,
            "bottom",
        )
        if vertical is not None:
            y, h, valign = vertical
            x, w = span_x(margin_x, letter_right)
            blocks.append(
                TextBlock(
                    type="text",
                    id="letter",
                    x=x,
                    y=y,
                    w=w,
                    h=h,
                    align="right",
                    valign=valign,
                    text="{letter}",
                    font=TITLE_FONT,
                    size=letter_size,
                    min_size=4.0,
                    overflow="truncate",
                    avoid=False,
                )
            )

    return LabelLayout(
        version=1,
        id=CLASSIC_ID,
        name="Classic",
        gap=gap,
        blocks=[block for block in blocks if block is not None],
    )
```

`span_y` keeps a line's baseline exact whenever one edge of its box is on the label (`valign` anchors that edge); only text taller than the whole label is placed approximately — no golden case has that.

- [ ] **Step 4: Run the tests**

Run: `uv run pytest tests/unit/test_label_classic.py -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/label_layouts/classic.py tests/unit/test_label_classic.py
git commit -m "feat(backend): build the Classic layout for any template"
```

---

### Task 8: Draw labels from layouts

Replaces the hard-coded `_draw_label` with the planner. The golden test (Task 1) is the acceptance test.

**Files:**
- Modify: `backend/src/services/pdf_generator.py`
- Modify: `backend/src/services/helpers.py` (delete `letter_baseline_y`)
- Modify: `backend/tests/unit/test_helpers.py`, `backend/tests/unit/test_pdf_generator.py`, `backend/tests/unit/test_crop_marks.py`, `backend/tests/unit/test_pdf_symbol_caching.py`, `backend/tests/unit/test_pdf_symbol_scaling.py`, `backend/tests/unit/test_frontend_contract.py` (docstring only)

**Interfaces:**
- Consumes: `classic_layout` (Task 7), `plan_label`, `TextOp`, `IconOp` (Task 6), `label_fields`, `mana_color`, `rarity_key` (Task 3), `ICON_FIELDS`, `LabelLayout`.
- Produces: `PDFGenerator(selected_sets, template_name=None, view_mode="sets", template_config=None, crop_marks=False, label_layout: LabelLayout | None = None)`; `PDFGenerator.label_layout`; `PDFGenerator._load_icon(local_file, rarity, set_name) -> LoadedIcon | None`; `PDFGenerator._draw_icon(icon, x, y, scale, set_name)`; `LoadedIcon(key, drawing, width, height)`. Removed: `_draw_label_text`, `_calculate_symbol_position`, `_draw_symbol`, `_draw_svg_symbol`, `effective_symbol_width`, `padding`, `text_block_height`, `_letter_cap_height_ratio`, `helpers.letter_baseline_y`.

- [ ] **Step 1: Add a failing test for a user layout**

Append to `backend/tests/unit/test_pdf_generator.py` (module level, after the class):

```python
@pytest.mark.unit
def test_user_layout_is_drawn_instead_of_classic(tmp_path):
    from src.label_layouts.model import LabelLayout
    from tests.label_recorder import record_labels

    layout = LabelLayout.model_validate(
        {
            "version": 1,
            "id": "mine",
            "name": "Mine",
            "blocks": [
                {
                    "id": "code",
                    "type": "text",
                    "x": 0,
                    "y": 0,
                    "w": 1,
                    "h": 0.5,
                    "text": "[{code}]",
                    "font": "InterRegular",
                    "size": 12,
                    "align": "center",
                }
            ],
        }
    )
    generator = PDFGenerator(
        [{"id": "s1", "name": "Duskmourn", "code": "dsk", "released_at": "2024-09-27"}],
        label_layout=layout,
    )
    with patch("src.services.pdf_generator.get_symbol_file", return_value=None):
        [label] = record_labels(generator, {})
    assert [(item["text"], item["font"], item["size"]) for item in label] == [
        ("[DSK]", "InterRegular", 12.0)
    ]
```

Run: `uv run pytest tests/unit/test_pdf_generator.py::test_user_layout_is_drawn_instead_of_classic -q`
Expected: FAIL — `TypeError: PDFGenerator.__init__() got an unexpected keyword argument 'label_layout'`.

- [ ] **Step 2: Rewrite the label drawing in `pdf_generator.py`**

Imports — replace the `src.config` and `src.services.helpers` import blocks with:

```python
from src.config import (
    CROP_MARK_CROSS_ARM,
    CROP_MARK_CROSS_LINE_WIDTH,
    CROP_MARK_LENGTH,
    CROP_MARK_LINE_WIDTH,
    CROP_MARK_MIN_LENGTH,
    CROP_MARK_OFFSET,
    CURRENT_LABEL_TEMPLATE,
    LABEL_TEMPLATES,
    RARITIES,
    SVG_DRAWING_CACHE_MAX_SIZE,
    logger,
)
from src.label_layouts.classic import classic_layout
from src.label_layouts.fields import ICON_FIELDS, label_fields, mana_color, rarity_key
from src.label_layouts.model import IconBlock, LabelLayout
from src.label_layouts.planner import IconOp, TextOp, plan_label
from src.services.helpers import (
    download_and_cache_symbol,
    get_svg_intrinsic_dimensions,
    get_symbol_file,
)
```

Remove `from datetime import datetime` and `from reportlab.pdfbase import pdfmetrics` if nothing else uses them (ruff will tell you). Add `from dataclasses import dataclass`.

Above `class PDFGenerator`, add:

```python
@dataclass(frozen=True)
class LoadedIcon:
    """An icon ready to place: its parsed (maybe tinted) drawing and intrinsic size."""

    key: str
    drawing: Any
    width: float
    height: float
```

In `__init__`, add the parameter `label_layout: LabelLayout | None = None` (last), document it in the docstring (`label_layout: Blocks to draw on each label. None prints Classic for the template.`), and replace everything from `self.text_block_height = FONT_SIZE_ROW1 + FONT_SIZE_ROW2 + 4` through `self._letter_cap_height_ratio = font_face.capHeight / 1000.0` with:

```python
        self.label_layout = label_layout or classic_layout(self.template)
        # Icon sources the layout can print or test for; others are never looked up.
        self._icon_sources: set[str] = {
            block.source for block in self.label_layout.blocks if isinstance(block, IconBlock)
        } | {
            condition.field
            for block in self.label_layout.blocks
            for condition in block.show_when
            if condition.field in ICON_FIELDS
        }
```

Replace the whole `_draw_label` method and `_draw_label_text` and `_calculate_symbol_position` with:

```python
    def _draw_label(self, set_data: dict) -> None:
        """Draw one label: plan its layout, then draw the text and icons."""
        if set_data.get("__placeholder__"):
            logger.debug(f"Placeholder label at index {self.current_label}, leaving blank")
            return

        template = self.template
        row = self.current_label // int(template["labels_per_row"])
        col = self.current_label % int(template["labels_per_row"])
        label_x = template["left_margin"] + col * (
            template["label_width"] + template["horizontal_gap"]
        )
        label_top = (
            template["page_height"]
            - template["top_margin"]
            - row * (template["label_height"] + template["vertical_gap"])
        )

        name = set_data.get("name", "")
        icons = self._label_icons(set_data, name)
        ops = plan_label(
            self.label_layout,
            template["label_width"],
            template["label_height"],
            label_fields(set_data, self.view_mode),
            {source: (icon.width, icon.height) for source, icon in icons.items()},
        )
        for op in ops:
            if isinstance(op, TextOp):
                self.canvas.setFont(op.font, op.size)
                self.canvas.setFillColorRGB(0, 0, 0)
                self.canvas.drawString(label_x + op.x, label_top - op.baseline, op.text)
            elif isinstance(op, IconOp):
                self._draw_icon(
                    icons[op.source], label_x + op.x, label_top - op.y - op.h, op.scale, name
                )

    def _label_icons(self, set_data: dict, name: str) -> dict[str, LoadedIcon]:
        """The icons this label can print, by source (missing ones left out)."""
        icons: dict[str, LoadedIcon] = {}
        if "set_symbol" in self._icon_sources and self.view_mode == "sets":
            symbol_file = self._set_symbol_file(set_data)
            if symbol_file:
                icon = self._load_icon(symbol_file, rarity_key(set_data, self.view_mode), name)
                if icon:
                    icons["set_symbol"] = icon
        color = mana_color(set_data, self.view_mode)
        if "mana_symbol" in self._icon_sources and color:
            mana_file = self._mana_symbol_file(color)
            if mana_file:
                icon = self._load_icon(mana_file, None, f"{color} {name}")
                if icon:
                    icons["mana_symbol"] = icon
        return icons
```

Replace `_draw_symbol` and `_draw_svg_symbol` with:

```python
    def _load_icon(self, local_file: str, rarity: str | None, set_name: str) -> LoadedIcon | None:
        """Parse an icon (through the SVG cache), tint it for ``rarity``, and size it.

        The size is the drawing's own (that is the space renderPDF.draw renders
        in); the file viewBox is the wrong reference whenever svglib's drawing
        coordinates differ from it (svglib 2 rescales px -> pt).
        """
        cache_key = _svg_cache_key(local_file)
        drawing = self._get_cached_svg_drawing(cache_key) if cache_key else None
        if drawing is None:
            try:
                drawing = svg2rlg(local_file)
                if drawing is not None and cache_key:
                    self._cache_svg_drawing(cache_key, drawing)
            except Exception as e:
                logger.error(f"Error converting SVG to drawing for set '{set_name}': {e}")
                return None
        if drawing is None:
            return None

        icon_key = _icon_key(local_file, rarity)
        if rarity:
            tinted = self._tinted_drawings.get(icon_key)
            if tinted is None:
                tinted = _tinted(drawing, HexColor(RARITIES[rarity][1]))
                self._tinted_drawings[icon_key] = tinted
            drawing = tinted

        width, height = drawing.width, drawing.height
        if width <= 0 or height <= 0:
            # Fallbacks for drawings that don't report a usable size: the tight
            # content bounds, then the file viewBox.
            try:
                bounds = drawing.getBounds()
                width, height = bounds[2] - bounds[0], bounds[3] - bounds[1]
            except Exception as e:
                logger.error(f"Error getting bounds from drawing for set '{set_name}': {e}")
                width = height = 0
            if width <= 0 or height <= 0:
                dimensions = get_svg_intrinsic_dimensions(local_file)
                if dimensions:
                    width, height = dimensions
        return LoadedIcon(icon_key, drawing, max(width, 1), max(height, 1))

    def _draw_icon(
        self, icon: LoadedIcon, x: float, y: float, scale: float, set_name: str
    ) -> None:
        """Draw an icon with its lower-left corner at (x, y), scaled by ``scale``."""
        # Defining a form mid-page is safe: ReportLab sets the page's drawing
        # aside and restores it (stream and canvas state) at endForm().
        form_name = self._svg_form(icon.key, icon.drawing, set_name)
        self.canvas.saveState()
        self.canvas.translate(x, y)
        self.canvas.scale(scale, scale)
        if form_name is None:
            self._draw_svg_at_origin(icon.drawing, self._content_box(icon.drawing, set_name))
        else:
            self.canvas.doForm(form_name)
        self.canvas.restoreState()
```

(`_content_box`, `_draw_svg_at_origin`, `_svg_form`, the cache helpers, `_set_symbol_file`, `_mana_symbol_file`, `_get_mana_symbol_file` and the symbology helpers stay unchanged.)

- [ ] **Step 3: Run the golden test and the new test**

Run: `uv run pytest tests/unit/test_classic_golden.py tests/unit/test_pdf_generator.py::test_user_layout_is_drawn_instead_of_classic -v`
Expected: PASS. If the golden test fails, the message names `template/item`; print both records (`uv run pytest … -x -vv`) and fix `classic.py` (geometry) or `planner.py` (rules) — do **not** regenerate the golden.

- [ ] **Step 4: Remove `letter_baseline_y` and port the tests that used removed internals**

- `backend/src/services/helpers.py`: delete `letter_baseline_y`. `backend/tests/unit/test_helpers.py`: delete its import and the test class whose docstring is `"""Tests for letter_baseline_y() top-alignment helper."""`.
- `backend/tests/unit/test_pdf_generator.py`:
  - Replace the helper `_record_symbol_calls` with:

    ```python
    def _record_symbol_calls(self, generator: PDFGenerator) -> list[dict]:
        """Capture each icon the generator loads: its file and its tint."""
        calls: list[dict] = []

        def load(local_file, rarity, set_name):
            calls.append({"file": local_file, "rarity": rarity})
            return LoadedIcon(f"{local_file}#{rarity}", None, 10.0, 10.0)

        generator._load_icon = load  # type: ignore[method-assign]
        generator._draw_icon = lambda *args, **kwargs: None  # type: ignore[method-assign]
        return calls
    ```

    and add `from src.services.pdf_generator import LoadedIcon` to the imports. In every test that used it, delete the `patch.object(PDFGenerator, "_draw_svg_symbol")` context entries.
  - `test_divider_type_draws_mana_symbol_on_the_left` and `test_types_view_draws_mana_symbol_on_the_left` asserted `left_x`. Replace the `left_x` assertions with assertions on drawn text: the text's x must be at least `label_left + 25 + 5` (mana symbol width + gap), using the recorded `text_calls`; keep the file-order assertions but compare sets: `assert {c["file"] for c in symbol_calls} == {"mana.svg", "set.svg"}` (stacking order loads the set symbol first now).
  - `test_type_keeps_the_second_line_on_a_rarity_label`: compare `sorted((c["file"], c["rarity"]) for c in symbol_calls) == [("mana.svg", None), ("set.svg", "rare")]`.
  - `test_types_view_text_uses_the_freed_right_edge`: replace the `fit_text_to_width` patch with planning a long type name and asserting the drawn line ends within `label_width - label_margin_x` of the label's left edge but extends past the sets-view symbol area:

    ```python
    def test_types_view_text_uses_the_freed_right_edge(self):
        """With no corner symbol, types-view text may run to the right margin."""
        long_type = "Legendary Enchantment Artifact Creature Planeswalker"
        generator = PDFGenerator(
            [{"color": "White", "type": long_type, "name": long_type}], view_mode="types"
        )
        calls = self._record_draw_strings(generator)
        with patch.object(PDFGenerator, "_get_mana_symbol_file", return_value=None):
            generator.generate()
        template = generator.template
        label_left = template["left_margin"]
        title_x, _, title = calls[0]
        width = pdfmetrics.stringWidth(title, "EBGaramondBold", 11)
        right_margin = label_left + template["label_width"] - template["label_margin_x"]
        assert title_x + width <= right_margin + 1e-6
        assert title_x + width > right_margin - 30 - 5 - 11  # past the sets-view symbol area
    ```

    and add `from reportlab.pdfbase import pdfmetrics` to the imports.
  - `test_mana_symbol_dropped_on_too_narrow_label`: replace the `_draw_svg_symbol` side-effect patch with `symbol_calls = self._record_symbol_calls(generator)` before generating and assert `[c["file"] for c in symbol_calls] == ["set.svg"]`.
  - `test_letter_dropped_on_too_narrow_label`: rename to `test_letter_on_a_very_narrow_label_renders` and update the docstring to `"""A pathologically narrow custom label still renders (Classic keeps the letter)."""`; the assertion (valid PDF) stays.
- `backend/tests/unit/test_crop_marks.py::test_label_content_stays_inside_the_cut_lines`: replace the last two lines (the `_calculate_symbol_position` check) with:

    ```python
    from src.label_layouts.planner import IconOp, plan_label

    [icon] = [
        op
        for op in plan_label(generator.label_layout, template["label_width"], template["label_height"], {}, {"set_symbol": (30.0, 30.0)})
        if isinstance(op, IconOp)
    ]
    assert icon.y >= -1e-6
    assert icon.y + icon.h <= template["label_height"] + 1e-6
    ```

    (move the import to the top of the file).
- `backend/tests/unit/test_pdf_symbol_caching.py::test_svg_is_parsed_once_and_again_after_the_file_changes`: replace each `generator._draw_svg_symbol(str(icon), 0, 0, 20, "Set")` with `generator._load_icon(str(icon), None, "Set")`.
- `backend/tests/unit/test_pdf_symbol_scaling.py`: replace `_capture_symbol_scale` with

    ```python
    def _capture_symbol_scale(generator, monkeypatch, svg_path, target_height) -> float:
        """The scale the planner gives the symbol in a box target_height tall and
        effective_width wide, as the generator would draw it."""
        from src.label_layouts.model import IconBlock
        from src.label_layouts.planner import Rect, _place_icon

        icon = generator._load_icon(svg_path, None, "TestSet")
        assert icon is not None
        block = IconBlock(type="icon", id="i", x=0, y=0, w=1, h=1, source="set_symbol")
        placed = _place_icon(block, Rect(0, 0, EFFECTIVE_WIDTH, target_height), (icon.width, icon.height))
        return placed.scale
    ```

    with module constant `EFFECTIVE_WIDTH = 30.0`, and replace every `generator.effective_symbol_width` with `EFFECTIVE_WIDTH`. The assertions stay.
- `backend/tests/unit/test_frontend_contract.py::test_frontend_min_label_height_matches_the_label_layout`: change only the docstring's first sentence to `"""MIN_LABEL_HEIGHT_PT is Classic's content plus equal space above and below."""` and its body text to describe Classic (`classic.py`) instead of "The PDF generator"; the computation stays (Classic keeps those constants).

- [ ] **Step 5: Run the whole suite, lint and types**

Run: `uv run pytest -q && uv run ruff check && uv run ruff format --check . && uv run pyright`
Expected: all PASS, no lint or type errors. Fix anything that fails before committing.

- [ ] **Step 6: Commit**

```bash
git add src/services/pdf_generator.py src/services/helpers.py tests/
git commit -m "feat(backend): draw every label from its layout (Classic by default)"
```

---

### Task 9: `label_layout` in `/generate-pdf`

**Files:**
- Modify: `backend/src/api/form_parsing.py`, `backend/src/api/routes.py`
- Test: `backend/tests/integration/test_pdf_generation.py`

**Interfaces:**
- Consumes: `parse_label_layout`, `LabelLayoutError` (Task 4); `PDFGenerator(…, label_layout=…)` (Task 8).
- Produces: `form_parsing.parse_label_layout_field(raw: str | None) -> LabelLayout | None` (raises `HTTPException(400)`); the endpoint's `label_layout: str | None = Form(None)`.

- [ ] **Step 1: Write the failing endpoint tests**

Append to `backend/tests/integration/test_pdf_generation.py`:

```python
_LAYOUT = (
    '{"version":1,"id":"mine","name":"Mine","blocks":[{"id":"c","type":"text","x":0,"y":0,'
    '"w":1,"h":0.5,"text":"{code}","font":"InterRegular","size":12}]}'
)


class TestGeneratePdfLabelLayout:
    @pytest.fixture(autouse=True)
    def _sets(self, sample_set_data):
        with patch("src.api.routes.scryfall_client.fetch_sets", return_value=sample_set_data):
            yield

    @patch("src.api.routes.PDFGenerator")
    def test_layout_is_passed_to_the_generator(self, mock_pdf_gen, client):
        mock_pdf_gen.return_value.generate.return_value = BytesIO(b"%PDF-1.4")
        response = client.post(
            "/generate-pdf", data={"set_ids": ["test-set-1"], "label_layout": _LAYOUT}
        )
        assert response.status_code == 200
        layout = mock_pdf_gen.call_args.kwargs["label_layout"]
        assert layout.id == "mine" and layout.blocks[0].font == "InterRegular"

    @patch("src.api.routes.PDFGenerator")
    def test_no_layout_means_classic(self, mock_pdf_gen, client):
        mock_pdf_gen.return_value.generate.return_value = BytesIO(b"%PDF-1.4")
        response = client.post("/generate-pdf", data={"set_ids": ["test-set-1"]})
        assert response.status_code == 200
        assert mock_pdf_gen.call_args.kwargs["label_layout"] is None

    def test_real_pdf_with_a_layout(self, client):
        with patch("src.services.pdf_generator.get_symbol_file", return_value=None):
            response = client.post(
                "/generate-pdf", data={"set_ids": ["test-set-1"], "label_layout": _LAYOUT}
            )
        assert response.status_code == 200
        assert response.content.startswith(b"%PDF")

    @pytest.mark.parametrize(
        "raw, fragment",
        [
            ("{", "Invalid label layout"),
            (_LAYOUT.replace('"InterRegular"', '"Nope"'), "Unknown font Nope"),
            (_LAYOUT.replace("{code}", "{nope}"), "Unknown field {nope}"),
        ],
    )
    def test_bad_layout_is_a_400(self, client, raw, fragment):
        response = client.post(
            "/generate-pdf", data={"set_ids": ["test-set-1"], "label_layout": raw}
        )
        assert response.status_code == 400
        assert fragment in response.text
```

Run: `uv run pytest tests/integration/test_pdf_generation.py::TestGeneratePdfLabelLayout -q`
Expected: FAIL (`KeyError: 'label_layout'` / 200 instead of 400).

- [ ] **Step 2: Implement the form field**

Append to `backend/src/api/form_parsing.py`:

```python
def parse_label_layout_field(raw: str | None) -> "LabelLayout | None":
    """Parse the optional ``label_layout`` JSON; None means Classic.

    Raises:
        HTTPException(400): with the first problem, e.g. "Invalid label layout
            at blocks.2.text.size: Input should be less than or equal to 72".
    """
    if not raw:
        return None
    try:
        return parse_label_layout(raw)
    except LabelLayoutError as error:
        raise HTTPException(status_code=400, detail=str(error)) from None
```

with `from src.label_layouts.model import LabelLayout, LabelLayoutError, parse_label_layout` in the imports (then drop the quotes around the return annotation).

In `backend/src/api/routes.py`: add `label_layout: str | None = Form(None),` after `crop_marks` in the `generate_pdf` signature; document it in the docstring (`label_layout: JSON label layout (blocks to draw on each label); omitted prints Classic`); parse it next to the custom template, before any Scryfall work:

```python
        parsed_layout = parse_label_layout_field(label_layout)
```

import `parse_label_layout_field` alongside the other `form_parsing` imports, and pass `label_layout=parsed_layout` to `PDFGenerator(...)` inside `render()`. Add `label layout: {parsed_layout.id if parsed_layout else 'classic'}` to the existing `logger.info` line.

- [ ] **Step 3: Run the endpoint tests and the suite**

Run: `uv run pytest tests/integration/test_pdf_generation.py -q && uv run pytest -q`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/api/form_parsing.py src/api/routes.py tests/integration/test_pdf_generation.py
git commit -m "feat(backend): accept a label layout in /generate-pdf"
```

---

### Task 10: Parity fixtures, docs, full check

**Files:**
- Create: `backend/src/label_layouts/export.py`
- Create: `backend/tests/unit/test_label_export.py`
- Create (generated): `backend/tests/fixtures/label_layouts/font-metrics.json`, `classic-layouts.json`, `planner-cases.json`
- Modify: `backend/Makefile` (target `layout-fixtures`), `backend/CLAUDE.md`

**Interfaces:**
- Consumes: everything above.
- Produces: `export.font_metrics_table() -> dict`, `export.classic_layouts() -> dict`, `export.planner_cases() -> list[dict]`, `export.write(directory: Path) -> None`; CLI `uv run python -m src.label_layouts.export <dir>`. File formats (consumed by the frontend PRs):
  - `font-metrics.json`: `{fontId: {"label", "file", "ascent", "descent", "capHeight", "defaultWidth", "widths": {"<codepoint>": advance}}}` (advances in 1/1000 em; ascent/descent/capHeight as fractions).
  - `classic-layouts.json`: `{templateId: <layout JSON, camelCase>}` for every `LABEL_TEMPLATES` entry plus `custom-narrow` and `custom-tall` from the golden test (the templates are included as `{"templates": {...}, "layouts": {...}}`).
  - `planner-cases.json`: `[{"name", "layout", "width", "height", "values", "iconSizes", "ops": [...]}]`, `ops` as `{"kind": "text", "blockId", "font", "size", "text", "x", "baseline"}` / `{"kind": "icon", "blockId", "source", "x", "y", "w", "h", "scale"}`, numbers rounded to 4 decimals.

- [ ] **Step 1: Write the failing freshness test**

`backend/tests/unit/test_label_export.py`:

```python
"""The committed parity fixtures are what the backend generates now.

The frontend's tests read them to prove its planner, Classic builder and text
measurement match the backend's. Regenerate with `make layout-fixtures`.
"""

import json
from pathlib import Path

import pytest

from src.label_layouts import export

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "label_layouts"


@pytest.mark.unit
@pytest.mark.parametrize(
    "name, build",
    [
        ("font-metrics.json", export.font_metrics_table),
        ("classic-layouts.json", export.classic_layouts),
        ("planner-cases.json", export.planner_cases),
    ],
)
def test_fixture_is_up_to_date(name, build):
    committed = json.loads((FIXTURES / name).read_text())
    assert committed == json.loads(json.dumps(build())), f"Run `make layout-fixtures`: {name} is stale"


@pytest.mark.unit
def test_metrics_cover_latin_and_punctuation():
    table = export.font_metrics_table()
    inter = table["InterRegular"]["widths"]
    for char in "Aé—…™":
        assert str(ord(char)) in inter, char
```

Run: `uv run pytest tests/unit/test_label_export.py -q`
Expected: FAIL — `ImportError` (no `export`).

- [ ] **Step 2: Implement the exporter**

`backend/src/label_layouts/export.py`:

```python
"""Write the fixtures the frontend uses to match the backend exactly.

    uv run python -m src.label_layouts.export tests/fixtures/label_layouts
"""

import json
import os
import sys
from pathlib import Path

from reportlab.pdfbase import pdfmetrics

from src.config import LABEL_TEMPLATES
from src.label_layouts.classic import classic_layout
from src.label_layouts.fonts import FONTS
from src.label_layouts.model import LabelLayout
from src.label_layouts.planner import IconOp, TextOp, plan_label

# Basic Latin, Latin-1, Latin Extended-A, general punctuation, trade mark.
_CODEPOINTS = [*range(0x20, 0x7F), *range(0xA0, 0x180), *range(0x2010, 0x2028), 0x2122]

_BASE = dict(LABEL_TEMPLATES["avery5160"])
EXTRA_TEMPLATES: dict[str, dict[str, float]] = {
    "custom-narrow": {**_BASE, "label_width": 50, "label_height": 40, "label_margin_x": 5, "label_margin_y": 5},
    "custom-tall": {**_BASE, "label_width": 250, "label_height": 150, "label_margin_x": 7.2, "label_margin_y": 7.2},
}


def _round(value: float) -> float:
    return round(value, 4)


def font_metrics_table() -> dict:
    table: dict[str, dict] = {}
    for face in FONTS.values():
        font_face = pdfmetrics.getFont(face.id).face  # type: ignore[attr-defined]
        widths = {
            str(codepoint): _round(font_face.charWidths[codepoint])
            for codepoint in _CODEPOINTS
            if codepoint in font_face.charWidths
        }
        table[face.id] = {
            "label": face.label,
            "file": os.path.basename(face.path),
            "ascent": _round(font_face.ascent / 1000),
            "descent": _round(font_face.descent / 1000),
            "capHeight": _round(font_face.capHeight / 1000),
            "defaultWidth": _round(font_face.defaultWidth),
            "widths": widths,
        }
    return table


def _templates() -> dict[str, dict[str, float]]:
    return {**LABEL_TEMPLATES, **EXTRA_TEMPLATES}


def classic_layouts() -> dict:
    templates = _templates()
    return {
        "templates": templates,
        "layouts": {
            template_id: classic_layout(template).model_dump(mode="json")
            for template_id, template in templates.items()
        },
    }


_ITEMS: dict[str, dict[str, str]] = {
    "plain": {"short_name": "Duskmourn", "name": "Duskmourn", "code": "DSK", "released": "2024-09-27"},
    "long": {
        "short_name": "The Extremely Long Fictional S...",
        "name": "The Extremely Long Fictional Set Name Of Testing",
        "code": "XLN",
        "released": "2017-09-29",
    },
    "rarity": {"short_name": "Duskmourn", "code": "DSK", "released": "2024-09-27", "rarity": "Rare", "rarity_code": "R"},
    "letter-divider": {
        "short_name": "Wilds of Eldraine",
        "code": "WOE",
        "released": "2023-09-08",
        "letter": "W",
        "divider_color": "Blue",
        "divider_type": "Instant",
    },
    "types": {"card_type": "Creature", "color": "White"},
}
_ICONS = {"set_symbol": (10.0, 10.0), "mana_symbol": (10.0, 10.0)}

# Layouts that exercise every overflow mode, alignment and avoid.
_FEATURE_LAYOUT = LabelLayout.model_validate(
    {
        "version": 1,
        "id": "features",
        "name": "Features",
        "gap": 4,
        "blocks": [
            {"id": "wrap", "type": "text", "x": 0, "y": 0.5, "w": 0.6, "h": 0.5, "text": "{name}", "font": "EBGaramondRegular", "size": 9, "overflow": "wrap", "lineHeight": 1.1},
            {"id": "shrink", "type": "text", "x": 0, "y": 0, "w": 0.7, "h": 0.3, "text": "{name}", "font": "CinzelBold", "size": 14, "minSize": 6, "overflow": "shrink", "uppercase": True},
            {"id": "fit", "type": "text", "x": 0.7, "y": 0.4, "w": 0.3, "h": 0.6, "text": "{rarity_code}", "font": "OswaldRegular", "size": 10, "overflow": "fit", "align": "center", "valign": "middle"},
            {"id": "date", "type": "text", "x": 0.3, "y": 0.3, "w": 0.7, "h": 0.2, "text": "{released:dd.MM.yyyy} {code}", "font": "JetBrainsMonoRegular", "size": 7, "align": "right", "valign": "bottom"},
            {"id": "icon", "type": "icon", "x": 0.85, "y": 0, "w": 0.15, "h": 0.4, "source": "set_symbol", "align": "center", "valign": "middle"},
        ],
    }
)


def _op_json(op: TextOp | IconOp) -> dict:
    if isinstance(op, TextOp):
        return {"kind": "text", "blockId": op.block_id, "font": op.font, "size": _round(op.size), "text": op.text, "x": _round(op.x), "baseline": _round(op.baseline)}
    return {"kind": "icon", "blockId": op.block_id, "source": op.source, "x": _round(op.x), "y": _round(op.y), "w": _round(op.w), "h": _round(op.h), "scale": _round(op.scale)}


def planner_cases() -> list[dict]:
    cases: list[dict] = []
    for template_id, template in _templates().items():
        width, height = template["label_width"], template["label_height"]
        layouts = [("classic", classic_layout(template)), ("features", _FEATURE_LAYOUT)]
        for layout_name, layout in layouts:
            for item_name, values in _ITEMS.items():
                icons = {k: v for k, v in _ICONS.items() if item_name != "types" or k == "mana_symbol"}
                ops = plan_label(layout, width, height, values, icons)
                cases.append(
                    {
                        "name": f"{template_id}/{layout_name}/{item_name}",
                        "layout": layout.model_dump(mode="json"),
                        "width": width,
                        "height": height,
                        "values": values,
                        "iconSizes": {k: list(v) for k, v in icons.items()},
                        "ops": [_op_json(op) for op in ops],
                    }
                )
    return cases


def write(directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for name, data in (
        ("font-metrics.json", font_metrics_table()),
        ("classic-layouts.json", classic_layouts()),
        ("planner-cases.json", planner_cases()),
    ):
        (directory / name).write_text(json.dumps(data, indent=1, sort_keys=True) + "\n")


if __name__ == "__main__":
    write(Path(sys.argv[1]))
```

Format it with `uv run ruff format src/label_layouts/export.py` (the dict literals above are long on purpose; ruff wraps them).

Add to `backend/Makefile` (and to its `.PHONY` line):

```make
layout-fixtures: ## Regenerate the label-layout parity fixtures the frontend tests read
	uv run python -m src.label_layouts.export tests/fixtures/label_layouts
```

- [ ] **Step 3: Generate and test**

Run: `make layout-fixtures && uv run pytest tests/unit/test_label_export.py -q`
Expected: three JSON files written; PASS.

- [ ] **Step 4: Update `backend/CLAUDE.md`**

In *Architecture*, after the `src/services/` mention, add: `` `src/label_layouts/` (label layouts: fonts, model, fields, text fitting, planner, Classic builder, fixture export) ``. In *Domain Details*, replace the line `- PDF uses EB Garamond Bold (set name) and Source Sans Pro Regular (set code/date) fonts from \`fonts/\`` with:

```markdown
- Labels are drawn from a block layout (`src/label_layouts/`). `/generate-pdf` takes an optional `label_layout` JSON; without one the backend builds Classic for the template (`classic_layout`), which reproduces the original hard-coded label (guarded by `tests/unit/test_classic_golden.py` — never regenerate its golden to make a change pass). Fonts are the ten faces in `fonts/` registered by `label_layouts/fonts.py` (new faces come from `scripts/fetch_fonts.py`)
- The frontend matches the backend's text measuring, planner and Classic through fixtures in `tests/fixtures/label_layouts/`; after changing any of those, run `make layout-fixtures` and commit the result
```

- [ ] **Step 5: Full check**

Run: `make check && make test`
Expected: lint, format, types, pip-audit, bandit pass; all tests pass with coverage ≥ 80 %. (`make check` runs pyright over all of `backend/`, `scripts/` included — the `reportMissingImports=false` comment in `fetch_fonts.py` is what keeps its `fontTools` imports from failing it; bandit scans only `src/`.)

- [ ] **Step 6: Commit**

```bash
git add src/label_layouts/export.py tests/unit/test_label_export.py tests/fixtures/label_layouts/ Makefile CLAUDE.md
git commit -m "feat(backend): export label layout parity fixtures for the frontend"
```

- [ ] **Step 7: Open the PR**

Push the branch and open a PR titled `feat(backend): draw labels from block layouts`, body summarising: Classic per template (golden-tested on every template), optional `label_layout` field, 8 new fonts, parity fixtures for the frontend PRs; link the spec. End the body with the session's PR attribution lines. Wait for green CI, then hand back to the user (merge only on their say-so).

---

## Self-Review Notes

- Spec coverage (PR 1 scope): fonts (Task 2), model + limits (Task 4), fields + formats (Task 3), fitting incl. `...` and all four overflow modes (Task 5), `showWhen` / empty-token rule / `avoid` / alignment / icon fit (Task 6), Classic per template + known narrow-letter difference (Tasks 1, 7, 8), 400 on bad layout (Task 9), parity fixtures + docs (Task 10). Frontend items (editor, storage, `LabelRender`, contract test for the frontend copies) are PR 2/3 plans.
- Ruff's selected rules are E, F, I, N, W, UP (E501 at 100 columns): long string literals in tests are split into implicit concatenations; everything else is left to `ruff format`.
