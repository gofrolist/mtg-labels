"""Unit tests for crop marks (cut guides for hand-cut sticker paper)."""

from typing import Any
from unittest.mock import patch

import pytest
from reportlab.pdfbase import pdfmetrics

from src.config import (
    CROP_MARK_CROSS_ARM,
    CROP_MARK_LENGTH,
    CROP_MARK_OFFSET,
    LABEL_TEMPLATES,
)
from src.label_layouts.planner import IconOp, plan_label
from src.services.pdf_generator import PDFGenerator, crop_mark_crosses, crop_mark_segments

pytestmark = pytest.mark.unit


def _template(**overrides: float) -> dict[str, float]:
    return {**LABEL_TEMPLATES["avery5160"], **overrides}


def _grid_box(template: dict[str, float]) -> tuple[float, float, float, float]:
    cols, rows = template["labels_per_row"], template["label_rows"]
    left = template["left_margin"]
    right = left + cols * template["label_width"] + (cols - 1) * template["horizontal_gap"]
    top = template["page_height"] - template["top_margin"]
    bottom = top - rows * template["label_height"] - (rows - 1) * template["vertical_gap"]
    return left, right, bottom, top


class TestCropMarkSegments:
    def test_one_tick_per_cut_line_end(self):
        # Avery 5160: 3 columns with gaps (6 vertical cut lines), 10 touching
        # rows (11 horizontal cut lines: shared edges are one cut).
        segments = crop_mark_segments(_template())

        vertical = [s for s in segments if s[0] == s[2]]
        horizontal = [s for s in segments if s[1] == s[3]]
        assert len(vertical) == 6 * 2
        assert len(horizontal) == 11 * 2
        assert sorted({s[0] for s in vertical}) == [13.5, 202.5, 211.5, 400.5, 409.5, 598.5]

    def test_ticks_stay_outside_the_label_grid(self):
        template = _template()
        left, right, bottom, top = _grid_box(template)

        for x1, y1, x2, y2 in crop_mark_segments(template):
            if x1 == x2:  # vertical tick, above or below the grid
                assert min(y1, y2) >= top + CROP_MARK_OFFSET or max(y1, y2) <= (
                    bottom - CROP_MARK_OFFSET
                )
            else:  # horizontal tick, left or right of the grid
                assert min(x1, x2) >= right + CROP_MARK_OFFSET or max(x1, x2) <= (
                    left - CROP_MARK_OFFSET
                )

    def test_ticks_stay_on_the_page(self):
        template = _template()
        for x1, y1, x2, y2 in crop_mark_segments(template):
            for x in (x1, x2):
                assert 0 <= x <= template["page_width"]
            for y in (y1, y2):
                assert 0 <= y <= template["page_height"]

    def test_tick_is_shortened_to_fit_a_narrow_margin(self):
        # 13.5pt left margin: the tick starts 3pt off the grid and stops at the edge.
        segments = crop_mark_segments(_template())
        left_ticks = [s for s in segments if s[1] == s[3] and s[0] < 13.5]
        assert left_ticks
        for x1, _, x2, _ in left_ticks:
            assert x1 - x2 == pytest.approx(13.5 - CROP_MARK_OFFSET)

    def test_wide_margin_gets_full_length_ticks(self):
        segments = crop_mark_segments(_template())
        top_ticks = [s for s in segments if s[0] == s[2] and s[1] > 700]
        assert top_ticks
        for _, y1, _, y2 in top_ticks:
            assert y2 - y1 == pytest.approx(CROP_MARK_LENGTH)

    def test_margin_too_narrow_gets_no_ticks(self):
        # A grid starting 2pt from the left edge leaves no room on that side.
        segments = crop_mark_segments(_template(left_margin=2))
        assert not [s for s in segments if s[1] == s[3] and s[0] < 2]
        # The other sides are still marked.
        assert [s for s in segments if s[0] == s[2]]

    def test_full_bleed_grid_gets_no_ticks(self):
        template = _template(
            labels_per_row=1,
            label_rows=1,
            label_width=612,
            label_height=792,
            left_margin=0,
            top_margin=0,
        )
        assert crop_mark_segments(template) == []


class TestCropMarkCrosses:
    def test_a_cross_on_every_cut_line_crossing(self):
        # Avery 5160: 6 vertical cuts x 11 horizontal cuts, two strokes each.
        crosses = crop_mark_crosses(_template())
        assert len(crosses) == 6 * 11 * 2

    def test_cross_is_centred_on_the_label_corner(self):
        template = _template()
        corner_x = template["left_margin"]
        corner_y = template["page_height"] - template["top_margin"]
        arm = CROP_MARK_CROSS_ARM

        crosses = crop_mark_crosses(template)

        assert (corner_x - arm, corner_y, corner_x + arm, corner_y) in crosses
        assert (corner_x, corner_y - arm, corner_x, corner_y + arm) in crosses

    def test_arms_lie_on_cut_lines(self):
        template = _template()
        segments = crop_mark_segments(template)
        cut_xs = {s[0] for s in segments if s[0] == s[2]}
        cut_ys = {s[1] for s in segments if s[1] == s[3]}

        for x1, y1, x2, y2 in crop_mark_crosses(template):
            if x1 == x2:
                assert x1 in cut_xs
            else:
                assert y1 == y2 and y1 in cut_ys

    def test_crosses_need_no_margin(self):
        # A grid flush with the page edges gets no margin ticks, but still crosses.
        template = _template(labels_per_row=1, label_rows=1, label_width=612, label_height=792)
        template.update(left_margin=0, top_margin=0)
        assert crop_mark_segments(template) == []
        assert len(crop_mark_crosses(template)) == 2 * 2 * 2

    def test_no_labels_no_crosses(self):
        assert crop_mark_crosses(_template(labels_per_row=0)) == []


class TestPdfGeneratorCropMarks:
    @staticmethod
    def _sets(count: int) -> list[dict]:
        return [
            {"id": f"s{i}", "name": f"Set {i}", "code": f"S{i}", "released_at": "2020-01-01"}
            for i in range(count)
        ]

    def test_marks_are_drawn_once_per_page(self):
        # 31 labels on a 30-label template: two pages.
        generator = PDFGenerator(self._sets(31), crop_marks=True)

        with (
            patch("src.services.pdf_generator.get_symbol_file", return_value=None),
            patch.object(generator.canvas, "lines", wraps=generator.canvas.lines) as lines,
        ):
            pdf = generator.generate().read()

        assert pdf.startswith(b"%PDF")
        # Margin ticks and corner crosses, on each of the two pages.
        drawn = [call.args[0] for call in lines.call_args_list]
        ticks = crop_mark_segments(generator.template)
        crosses = crop_mark_crosses(generator.template)
        assert drawn == [ticks, crosses, ticks, crosses]

    def test_marks_are_off_by_default(self):
        generator = PDFGenerator(self._sets(1))

        with (
            patch("src.services.pdf_generator.get_symbol_file", return_value=None),
            patch.object(generator.canvas, "lines") as lines,
        ):
            generator.generate()

        lines.assert_not_called()

    def test_marks_follow_a_custom_template(self):
        custom = _template(labels_per_row=2, label_rows=2, label_width=200, horizontal_gap=20)
        generator = PDFGenerator(self._sets(1), template_config=custom, crop_marks=True)

        assert generator._crop_mark_segments == crop_mark_segments(custom)
        assert generator._crop_mark_crosses == crop_mark_crosses(custom)


# A custom template as the frontend sends it (default 0.1" inner margins).
_CUSTOM = {**LABEL_TEMPLATES["avery5160"], "label_margin_y": 7.2, "top_margin": 36}


@pytest.mark.parametrize(
    "template", [*LABEL_TEMPLATES.values(), _CUSTOM], ids=[*LABEL_TEMPLATES, "custom"]
)
def test_label_content_stays_inside_the_cut_lines(template):
    """The text and symbol print inside the label the crop marks outline.

    They used to hang from the label's top edge by their baseline, so the set
    name and symbol rose above it and a cut along the marks went through them.
    """
    item = {"id": "s", "name": "Set", "code": "S", "released_at": "2020-01-01", "letter": "A"}
    generator = PDFGenerator([item], template_config=template)
    label_top = template["page_height"] - template["top_margin"]
    label_bottom = label_top - template["label_height"]

    canvas = generator.canvas
    font: dict[str, Any] = {}
    drawn: list[tuple[float, float]] = []  # (baseline, cap height) of each line

    def set_font(name: str, size: float) -> None:
        font.update(name=name, size=size)

    def draw_string(_x: float, y: float, _text: str) -> None:
        face = pdfmetrics.getFont(font["name"]).face  # type: ignore[attr-defined]
        drawn.append((y, face.capHeight / 1000 * font["size"]))

    with (
        patch("src.services.pdf_generator.get_symbol_file", return_value=None),
        patch.object(canvas, "setFont", side_effect=set_font),
        patch.object(canvas, "drawString", side_effect=draw_string),
    ):
        generator.generate()

    assert len(drawn) == 3  # set name, code and date, divider letter
    for baseline, cap_height in drawn:
        assert baseline + cap_height <= label_top
        assert baseline >= label_bottom

    [icon] = [
        op
        for op in plan_label(
            generator.label_layout,
            template["label_width"],
            template["label_height"],
            {},
            {"set_symbol": (30.0, 30.0)},
        )
        if isinstance(op, IconOp)
    ]
    assert icon.y >= -1e-6
    assert icon.y + icon.h <= template["label_height"] + 1e-6
