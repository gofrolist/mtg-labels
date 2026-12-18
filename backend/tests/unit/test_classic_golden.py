"""Classic layout prints what was recorded: every template, every label kind.

``legacy-golden.json`` was first recorded from the hard-coded renderer before
label layouts existed, and re-recorded when Classic's look changed on purpose
(symbols spanning both text lines, the divider letter against the set symbol
and 36 pt on every label).
Regenerate only on purpose, for a change to how Classic should print:
``GOLDEN_REGENERATE=1 uv run pytest tests/unit/test_classic_golden.py``.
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
# Shaped like mana_multicolor_PW.svg: taller than wide, so it draws narrower
# than the width the text keeps clear of it.
TALL_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 54 100">'
    '<rect width="54" height="100"/></svg>'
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
    "types-white": {
        "color": "White",
        "type": "Creature",
        "name": "Creature",
        "id": "White:Creature",
    },
    "types-long": {
        "color": "Colorless",
        "type": "Legendary Enchantment Artifact Creature",
        "name": "Legendary Enchantment Artifact Creature",
        "id": "Colorless:Legendary",
    },
}
# Labels whose mana symbol is TALL_SVG (Multicolor's shape).
TALL_MANA_SET_ITEMS: dict[str, dict] = {
    "type-multicolor": {**SET, "divider_color": "Multicolor", "divider_type": "Planeswalker"},
    "type-multicolor-letter": {
        **SET,
        "divider_color": "Multicolor",
        "divider_type": "Planeswalker",
        "letter": "P",
    },
    "type-multicolor-long": {
        **SET_ITEMS["long-name"],
        "divider_color": "Multicolor",
        "divider_type": "Legendary Creature",
    },
}
TALL_MANA_TYPE_ITEMS: dict[str, dict] = {
    "types-multicolor": {
        "color": "Multicolor",
        "type": "Planeswalker",
        "name": "Planeswalker",
        "id": "Multicolor:Planeswalker",
    },
    "types-multicolor-long": {
        "color": "Multicolor",
        "type": "Legendary Enchantment Artifact Creature",
        "name": "Legendary Enchantment Artifact Creature",
        "id": "Multicolor:Legendary",
    },
}


@pytest.fixture
def icon_files(tmp_path):
    square = tmp_path / "square.svg"
    square.write_text(SQUARE_SVG)
    wide = tmp_path / "wide.svg"
    wide.write_text(WIDE_SVG)
    mana = tmp_path / "mana.svg"
    mana.write_text(SQUARE_SVG)
    tall = tmp_path / "tall.svg"
    tall.write_text(TALL_SVG)
    return {"square": str(square), "wide": str(wide), "mana": str(mana), "tall": str(tall)}


def _record(
    template_id: str, view_mode: str, items: list[dict], icon_files, mana: str = "mana"
) -> list[list[dict]]:
    generator = PDFGenerator(items, view_mode=view_mode, template_config=TEMPLATES[template_id])

    def set_icon(item: dict) -> str:
        return icon_files["wide"] if item.get("id") == "s-wide" else icon_files["square"]

    names = {path: name for name, path in icon_files.items()}
    with (
        patch("src.services.pdf_generator.get_symbol_file", side_effect=set_icon),
        patch.object(PDFGenerator, "_get_mana_symbol_file", return_value=icon_files[mana]),
    ):
        return record_labels(generator, names)


def _capture(icon_files) -> dict[str, dict[str, list[dict]]]:
    captured: dict[str, dict[str, list[dict]]] = {}
    for template_id in TEMPLATES:
        sets = _record(template_id, "sets", list(SET_ITEMS.values()), icon_files)
        types = _record(template_id, "types", list(TYPE_ITEMS.values()), icon_files)
        tall_sets = _record(
            template_id, "sets", list(TALL_MANA_SET_ITEMS.values()), icon_files, "tall"
        )
        tall_types = _record(
            template_id, "types", list(TALL_MANA_TYPE_ITEMS.values()), icon_files, "tall"
        )
        names = [*SET_ITEMS, *TYPE_ITEMS, *TALL_MANA_SET_ITEMS, *TALL_MANA_TYPE_ITEMS]
        labels = [*sets, *types, *tall_sets, *tall_types]
        per_item = dict(zip(names, labels, strict=True))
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
