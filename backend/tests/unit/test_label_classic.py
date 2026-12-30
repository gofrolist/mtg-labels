import itertools
from string import ascii_uppercase

import pytest

from src.config import LABEL_TEMPLATES
from src.games import get_game
from src.label_layouts.classic import classic_layout
from src.label_layouts.fonts import capitals_tail, font_metrics, string_width
from src.label_layouts.model import IconBlock, LabelLayout, TextBlock
from src.label_layouts.planner import IconOp, TextOp, plan_label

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
    baseline = title.y + ascent * title.size
    assert baseline == pytest.approx(template["label_margin_y"] + 11)


def test_narrow_label_uses_a_smaller_symbol_and_gap():
    narrow = {**LABEL_TEMPLATES["avery5160"], "label_width": 50.0, "label_height": 40.0}
    layout = classic_layout(narrow)
    symbol = next(b for b in layout.blocks if b.id == "set-symbol")
    assert isinstance(symbol, IconBlock)
    assert symbol.w == pytest.approx(20)  # 40 % of 50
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
    baseline = subtitle.y + ascent * subtitle.size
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
    layout = classic_layout(LABEL_TEMPLATES["avery5160"])
    title, subtitle = _block(layout, "title"), _block(layout, "subtitle")
    for block_id in ("set-symbol", "mana-symbol"):
        symbol = _block(layout, block_id)
        assert (symbol.align, symbol.valign) == ("center", "middle")
        assert symbol.y == pytest.approx(title.y)
        assert symbol.y + symbol.h == pytest.approx(subtitle.y + subtitle.h)


def test_mana_symbol_box_is_a_square_as_tall_as_the_symbol_row():
    # Text starts that width + gap right of the margin whatever the symbol's shape.
    mana = _block(classic_layout(LABEL_TEMPLATES["avery5160"]), "mana-symbol")
    assert mana.w == pytest.approx(mana.h)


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


def test_letter_is_centred_in_a_box_a_gap_before_the_set_symbol():
    layout = classic_layout(LABEL_TEMPLATES["avery5160"])
    letter, symbol = _block(layout, "letter"), _block(layout, "set-symbol")
    assert letter.align == "center"
    assert symbol.x - letter.x - letter.w == pytest.approx(layout.gap)


def test_is_drawn_on_the_templates_label():
    template = LABEL_TEMPLATES["averyl7160"]
    layout = classic_layout(template)
    assert (layout.width, layout.height) == (template["label_width"], template["label_height"])


@pytest.mark.parametrize("target", LABEL_TEMPLATES)
@pytest.mark.parametrize("source", LABEL_TEMPLATES)
def test_a_copy_prints_on_another_template_as_classic_does(source, target):
    """Its blocks follow the label's size by their pins, and the template's margins."""
    template = LABEL_TEMPLATES[target]
    size = template["label_width"], template["label_height"]
    margins = template["label_margin_x"], template["label_margin_y"]
    values = {
        "short_name": "Duskmourn",
        "code": "DSK",
        "released": "2024-09-27",
        "letter": "W",
    }
    icons = {"set_symbol": (10.0, 10.0)}
    for mana in ({}, {"mana_symbol": (10.0, 10.0)}):
        copy = plan_label(
            classic_layout(LABEL_TEMPLATES[source]), *size, values, icons | mana, margins
        )
        classic = plan_label(classic_layout(template), *size, values, icons | mana, margins)
        assert len(copy) == len(classic)
        for mine, theirs in zip(copy, classic, strict=True):
            assert type(mine) is type(theirs) and mine.block_id == theirs.block_id
            if isinstance(mine, TextOp) and isinstance(theirs, TextOp):
                assert (mine.text, mine.size) == (theirs.text, theirs.size)
                assert (mine.x, mine.baseline) == pytest.approx((theirs.x, theirs.baseline))
            elif isinstance(mine, IconOp) and isinstance(theirs, IconOp):
                assert (mine.x, mine.y, mine.w) == pytest.approx((theirs.x, theirs.y, theirs.w))


def test_the_letters_box_is_level_with_the_symbols():
    for template in LABEL_TEMPLATES.values():
        layout = classic_layout(template)
        letter, symbol = _block(layout, "letter"), _block(layout, "set-symbol")
        assert (letter.y, letter.h) == pytest.approx((symbol.y, symbol.h))


def test_the_letters_box_holds_every_letter():
    for template in LABEL_TEMPLATES.values():
        letter = _block(classic_layout(template), "letter")
        assert isinstance(letter, TextBlock)
        widest = max(string_width(c, letter.font, letter.size) for c in ascii_uppercase)
        assert widest <= letter.w == pytest.approx(36.8)


def test_a_copys_letter_stays_level_with_the_symbol_on_a_short_label():
    layout = classic_layout(LABEL_TEMPLATES["avery5160"])
    values = {"short_name": "Duskmourn", "code": "DSK", "letter": "A"}
    icons = {"set_symbol": (10.0, 10.0)}

    def letter_below_symbol(height: float) -> float:
        ops = {op.block_id: op for op in plan_label(layout, 189, height, values, icons)}
        letter, symbol = ops["letter"], ops["set-symbol"]
        assert isinstance(letter, TextOp) and isinstance(symbol, IconOp)
        return letter.baseline - symbol.y

    assert letter_below_symbol(36.5) == pytest.approx(letter_below_symbol(72), abs=0.01)


def test_every_letter_stays_on_a_label_of_the_minimum_height():
    """12.6 mm, Classic's minimum on a custom template: the tails of J and Q need more at 36 pt."""
    height = 12.6 * 72 / 25.4
    template = {**LABEL_TEMPLATES["avery5160"], "label_height": height, "label_margin_y": 7.2}
    layout = classic_layout(template)
    sizes = {}
    for letter in ascii_uppercase:
        ops = plan_label(layout, template["label_width"], height, {"letter": letter}, {})
        [op] = [op for op in ops if op.block_id == "letter"]
        assert isinstance(op, TextOp)
        assert op.baseline + capitals_tail(letter, op.font) * op.size <= height + 1e-6
        sizes[letter] = op.size
    assert {letter for letter, size in sizes.items() if size < 36} == {"J", "Q"}
    assert min(sizes.values()) >= 30


@pytest.mark.parametrize("letter", ["", "A", "W"])
@pytest.mark.parametrize("code", ["OBF", "PR-SV", "TK5A"])
@pytest.mark.parametrize("template_id", list(LABEL_TEMPLATES))
def test_a_rarity_symbol_never_crowds_out_the_rarity(template_id, code, letter):
    template = LABEL_TEMPLATES[template_id]
    layout = classic_layout(template, rarity_symbols=True)
    for rarity in get_game("pokemon").rarities.values():
        ops = plan_label(
            layout,
            template["label_width"],
            template["label_height"],
            {
                "short_name": "Obsidian Flames",
                "code": code,
                "rarity": rarity.name,
                "rarity_code": rarity.code,
                "letter": letter,
            },
            {"set_symbol": (200, 100), "rarity_symbol": (100, 100)},
        )
        texts = {op.block_id: op.text for op in ops if isinstance(op, TextOp)}
        assert texts["subtitle-rarity"].endswith((rarity.name, rarity.code)), texts
        assert len(texts["title"]) > len("O...")
        assert texts.get("letter", "") == letter


def test_a_narrow_label_prints_a_letter_instead_of_the_rarity_symbol():
    def symbol(template_id: str) -> IconBlock:
        layout = classic_layout(LABEL_TEMPLATES[template_id], rarity_symbols=True)
        block = next(b for b in layout.blocks if b.id == "rarity-symbol")
        assert isinstance(block, IconBlock)
        return block

    assert [(c.field, c.present) for c in symbol("avery94208").show_when] == [("letter", False)]
    assert symbol("avery5160").show_when == []
