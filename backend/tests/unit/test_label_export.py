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
        ("label-fields.json", export.label_field_data),
        ("layout-schema.json", export.layout_schema),
    ],
)
def test_fixture_is_up_to_date(name, build):
    committed = json.loads((FIXTURES / name).read_text())
    assert committed == json.loads(json.dumps(build())), (
        f"Run `make layout-fixtures`: {name} is stale"
    )


@pytest.mark.unit
def test_metrics_cover_latin_and_punctuation():
    table = export.font_metrics_table()
    inter = table["InterRegular"]["widths"]
    for char in "Aé—…™":
        assert str(ord(char)) in inter, char


@pytest.mark.unit
def test_exported_advances_are_exact():
    """The frontend sums these like text_fit does, so they must be the font's own values."""
    from reportlab.pdfbase import pdfmetrics

    for font_id, metrics in export.font_metrics_table().items():
        face = pdfmetrics.getFont(font_id).face  # type: ignore[attr-defined]
        assert metrics["defaultWidth"] == face.defaultWidth, font_id
        for codepoint, width in metrics["widths"].items():
            assert width == face.charWidths[int(codepoint)], (font_id, codepoint)


@pytest.mark.unit
def test_label_field_data_lists_fields_and_limits():
    data = export.label_field_data()
    assert data["abbreviations"]["Adventures in the Forgotten Realms"] == "Forgotten Realms"
    assert data["maxSetNameLength"] == 32
    assert "short_name" in data["textFields"] and "set_symbol" not in data["textFields"]
    assert data["iconFields"] == ["mana_symbol", "set_symbol"]
    assert data["limits"]["maxLayoutJsonLength"] == 64_000
