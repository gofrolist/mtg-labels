from typing import Any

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
    return {
        "id": id,
        "type": "icon",
        "x": 0,
        "y": 0,
        "w": 0.1,
        "h": 0.25,
        "source": "mana_symbol",
        **overrides,
    }


def _plan(*blocks, values=None, icons=None, gap=5) -> list[Any]:
    layout = LabelLayout.model_validate(
        {"version": 1, "id": "l", "name": "n", "gap": gap, "blocks": list(blocks)}
    )
    return plan_label(layout, W, H, values or {"code": "DSK"}, icons or {})


def test_text_top_left():
    [op] = _plan(_text())
    metrics = font_metrics(FONT)
    assert op == TextOp("t", FONT, 10, "DSK", 0.0, pytest.approx(metrics.ascent * 10))  # pyright: ignore[reportArgumentType]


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
    shown = _text(
        showWhen=[{"field": "code", "present": True}, {"field": "rarity", "present": False}]
    )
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
    [op] = _plan(
        _icon(x=0.5, w=0.2, h=0.5, align="right", valign="middle"), icons={"mana_symbol": (20, 10)}
    )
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
    # A letter at 30–40 % of the width splits the span; the right piece is wider,
    # so the text starts just right of the letter.
    letter = _text(id="letter", x=0.3, w=0.1, text="{letter}", align="right")
    ops = _plan(_text(), letter, values={"code": "DSK", "letter": "Q"})
    [line] = [op for op in ops if op.block_id == "t"]
    [q] = [op for op in ops if op.block_id == "letter"]
    assert q.x + string_width("Q", FONT, 10) == pytest.approx(80)
    assert line.x == pytest.approx(80 + 5)


def test_wrap_lines_share_alignment():
    ops = _plan(
        _text(text="{code} {code}", overflow="wrap", w=0.15, h=0.9, lineHeight=1.5),
        values={"code": "AAAA"},
    )
    assert [op.text for op in ops] == ["AAAA", "AAAA"]
    assert ops[1].baseline - ops[0].baseline == pytest.approx(15)


def test_operations_come_in_stacking_order():
    ops = _plan(_text(), _icon(), icons={"mana_symbol": (10, 10)})
    assert [op.block_id for op in ops] == ["t", "i"]
