import os

import pytest
from reportlab.pdfbase import pdfmetrics

from src.label_layouts.fonts import FONTS, char_advances, font_metrics, string_width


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


@pytest.mark.unit
@pytest.mark.parametrize("font_id", list(FONTS))
def test_advances_add_up_exactly(font_id):
    """text_fit relies on it: sums of advances are exact, in any order."""
    from reportlab.pdfbase import pdfmetrics

    face = pdfmetrics.getFont(font_id).face  # type: ignore[attr-defined]
    for advance in [*face.charWidths.values(), face.defaultWidth]:
        assert (advance * 256).is_integer() and 0 <= advance < 2**14


@pytest.mark.unit
def test_char_advances_sum_to_the_string_width():
    text = "Æther Revolt – ™ Łódź"
    for font_id in FONTS:
        assert 0.001 * 10 * sum(char_advances(text, font_id)) == string_width(text, font_id, 10)
