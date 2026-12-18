import itertools

import pytest

from src.config import LABEL_TEMPLATES
from src.label_layouts.classic import classic_layout
from src.label_layouts.fonts import font_metrics
from src.label_layouts.model import IconBlock, LabelLayout, TextBlock
from src.label_layouts.planner import TextOp, plan_label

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


def test_subtitle_baseline_matches_the_legacy_position():
    template = LABEL_TEMPLATES["avery5160"]
    layout = classic_layout(template)
    subtitle = next(b for b in layout.blocks if b.id == "subtitle")
    assert isinstance(subtitle, TextBlock)
    ascent = font_metrics("SourceSansProRegular").ascent
    baseline = subtitle.y * template["label_height"] + ascent * subtitle.size
    assert baseline == pytest.approx(template["label_margin_y"] + 11 + 11 + 4)


def test_any_positive_template_gets_a_valid_layout():
    base = LABEL_TEMPLATES["avery5160"]
    sweep = itertools.product(
        (1, 20, 45, 60, 189, 2000),
        (1, 7.2, 10, 20, 48, 2000),
        (0.01, 5, 7.2, 100, 2000),
        (0.01, 5, 7.19, 7.2, 9.99, 100, 2000),
    )
    for width, height, margin_x, margin_y in sweep:
        template = {
            **base,
            "label_width": float(width),
            "label_height": float(height),
            "label_margin_x": float(margin_x),
            "label_margin_y": float(margin_y),
        }
        layout = classic_layout(template)
        assert layout.blocks, template
        assert LabelLayout.model_validate(layout.model_dump(mode="json")) == layout, template


def _block(layout: LabelLayout, block_id: str):
    return next(block for block in layout.blocks if block.id == block_id)


def test_symbols_span_both_text_lines_centred():
    template = LABEL_TEMPLATES["avery5160"]
    height = template["label_height"]
    layout = classic_layout(template)
    title, subtitle = _block(layout, "title"), _block(layout, "subtitle")
    for block_id in ("set-symbol", "mana-symbol"):
        symbol = _block(layout, block_id)
        assert (symbol.align, symbol.valign) == ("center", "middle")
        assert symbol.y * height == pytest.approx(title.y * height)
        assert (symbol.y + symbol.h) * height == pytest.approx((subtitle.y + subtitle.h) * height)


def test_mana_symbol_box_is_a_square_as_tall_as_the_symbol_row():
    # Text starts that width + gap right of the margin whatever the symbol's shape.
    template = LABEL_TEMPLATES["avery5160"]
    mana = _block(classic_layout(template), "mana-symbol")
    width, height = template["label_width"], template["label_height"]
    assert mana.w * width == pytest.approx(mana.h * height)


def _letter_label(template: dict, icons: dict) -> list:
    values = {"short_name": "Duskmourn", "code": "DSK", "letter": "W", "divider_color": "Blue"}
    values["divider_type"] = "Instant"
    return plan_label(
        classic_layout(template), template["label_width"], template["label_height"], values, icons
    )


def test_letter_is_left_out_where_the_legacy_renderer_dropped_it():
    narrow = {
        **LABEL_TEMPLATES["avery5160"],
        "label_width": 50.0,
        "label_height": 40.0,
        "label_margin_x": 5.0,
        "label_margin_y": 5.0,
    }
    ops = _letter_label(narrow, {"set_symbol": (10.0, 10.0)})
    assert not [op for op in ops if op.block_id.startswith("letter")]
    texts = [op.text for op in ops if isinstance(op, TextOp)]
    assert "..." not in texts


@pytest.mark.parametrize("icons", [{}, {"mana_symbol": (10.0, 10.0)}])
def test_one_letter_block_prints_with_or_without_a_mana_symbol(icons):
    ops = _letter_label(LABEL_TEMPLATES["avery5160"], icons)
    assert [(op.block_id, op.text) for op in ops if op.block_id == "letter"] == [("letter", "W")]


def test_letter_is_right_aligned_a_gap_before_the_set_symbol():
    template = LABEL_TEMPLATES["avery5160"]
    layout = classic_layout(template)
    letter, symbol = _block(layout, "letter"), _block(layout, "set-symbol")
    assert letter.align == "right"
    assert (symbol.x - letter.x - letter.w) * template["label_width"] == pytest.approx(layout.gap)
