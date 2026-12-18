from typing import Any

import pytest
from reportlab.pdfbase import pdfmetrics

from src.label_layouts.fonts import FONTS, capitals_tail, font_metrics, string_width
from src.label_layouts.model import LabelLayout
from src.label_layouts.planner import IconOp, Rect, TextOp, plan_label, resolve_box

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


def _layout(*blocks: dict, gap: float = 5) -> LabelLayout:
    """A layout drawn on the W × H label; blocks give their geometry as fractions of it."""
    scaled = [
        {
            **block,
            "x": block["x"] * W,
            "y": block["y"] * H,
            "w": block["w"] * W,
            "h": block["h"] * H,
        }
        for block in blocks
    ]
    return LabelLayout.model_validate(
        {
            "version": 2,
            "id": "l",
            "name": "n",
            "width": W,
            "height": H,
            "marginX": 8,
            "marginY": 6,
            "gap": gap,
            "blocks": scaled,
        }
    )


def _plan(*blocks, values=None, icons=None, gap=5) -> list[Any]:
    return plan_label(_layout(*blocks, gap=gap), W, H, values or {"code": "DSK"}, icons or {})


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


def test_text_keeps_clear_of_an_icons_whole_box():
    # A tall icon (10 x 40) in a 20 x 25 box draws 6.25 wide; the text still
    # starts after the box's 20 and the gap, as it would beside a square icon.
    ops = _plan(_text(), _icon(), icons={"mana_symbol": (10, 40)}, gap=5)
    [icon] = [op for op in ops if isinstance(op, IconOp)]
    assert icon.w == pytest.approx(6.25)
    text = next(op for op in ops if isinstance(op, TextOp))
    assert text.x == pytest.approx(20 + 5)


def test_text_keeps_clear_of_an_icons_whole_box_height():
    # The icon draws 20 x 5 at the top of a 20 x 25 box; text 15 pt down
    # misses the drawing but not the box.
    ops = _plan(_text(y=0.15, h=0.2), _icon(), icons={"mana_symbol": (40, 10)}, gap=5)
    assert next(op for op in ops if isinstance(op, TextOp)).x == pytest.approx(25)


def test_text_with_no_free_room_prints_nothing():
    # The icon's box, plus the gap, covers the text's whole box.
    ops = _plan(_text(w=0.2), _icon(w=0.2), icons={"mana_symbol": (10, 10)})
    assert [op.block_id for op in ops] == ["i"]


def test_hide_prints_nothing_when_the_text_doesnt_fit():
    narrow = string_width("DSK", FONT, 10)
    assert _plan(_text(w=(narrow - 0.5) / W, overflow="hide")) == []
    [op] = _plan(_text(w=narrow / W, overflow="hide"))
    assert op.text == "DSK"


def test_resolved_text_is_cut_to_200_characters():
    [op] = _plan(
        _text(text="{name}" * 30, overflow="truncate", w=1.0, size=4),
        values={"name": "abcdefghij"},
    )
    # 300 characters resolved, 200 kept; at 4 pt they don't fit 200 pt, so
    # the cut text is truncated further.
    assert op.text.endswith("...")
    assert len(op.text) < 200
    [wide] = plan_label(
        _layout(_text(text="{name}" * 30, pinX="stretch")),
        100_000,
        100,
        {"name": "abcdefghij"},
        {},
    )
    assert isinstance(wide, TextOp) and wide.text == "abcdefghij" * 20


def _worst_layout(overflow: str) -> LabelLayout:
    """40 blocks of a 198-character template that resolves long, with 5 fallbacks each."""
    template = "{name}" * 33
    modes = ["shrink", "fit", "truncate", "wrap", overflow]
    blocks = [
        _text(
            id=f"b{index}",
            h=1.0,
            text=template,
            fallbacks=[template] * 5,
            font="InterRegular",
            size=72,
            minSize=4,
            overflow=modes[index % len(modes)],
            avoid=False,  # every block fits its text: none is crowded out
        )
        for index in range(40)
    ]
    return _layout(*blocks)


def test_resolved_text_is_cut_again_after_upper_casing():
    # "ß" upper-cases to "SS": 150 characters become 300, cut to 200.
    layout = _layout(_text(text="{name}", uppercase=True, pinX="stretch"))
    [op] = plan_label(layout, 100_000, 100, {"name": "ß" * 150}, {})
    assert isinstance(op, TextOp) and op.text == "S" * 200


@pytest.mark.parametrize("overflow", ["shrink", "fit", "truncate", "wrap", "hide"])
def test_fitting_measures_each_character_a_bounded_number_of_times(overflow):
    """The worst valid layout costs work linear in its resolved text, not quadratic.

    Every way of measuring text (ReportLab's stringWidth included) looks each
    character's advance up in the face's charWidths, so counting the lookups
    counts the characters measured, however the measuring is done.
    """
    measured = 0

    class CountingWidths(dict):
        def get(self, key, default=None):
            nonlocal measured
            measured += 1
            return super().get(key, default)

    face = pdfmetrics.getFont("InterRegular").face  # type: ignore[attr-defined]
    layout = _worst_layout(overflow)
    long_name = "The Extremely Long Fictional Set Name Of Testing Plus More Words"
    with pytest.MonkeyPatch.context() as patcher:
        patcher.setattr(face, "charWidths", CountingWidths(face.charWidths))
        plan_label(layout, W, H, {"name": long_name}, {})
    resolved = 40 * 6 * 200  # every candidate, cut to 200 characters
    # Each candidate is measured about once, plus a dot and a space per block.
    assert measured <= 2 * resolved


@pytest.mark.parametrize(
    "pin_x, pin_y, box",
    [
        # Drawn at x 20-60, y 10-30 on 200 x 100; planned on 260 x 80 (60 wider, 20 shorter).
        ("left", "top", (20, 10, 40, 20)),
        ("right", "bottom", (80, -10, 40, 20)),
        ("center", "middle", (50, 0, 40, 20)),
        ("stretch", "stretch", (20, 10, 100, 0)),
    ],
)
def test_pins_place_a_block_on_a_label_of_another_size(pin_x, pin_y, box):
    layout = _layout(_icon(x=0.1, y=0.1, w=0.2, h=0.2, pinX=pin_x, pinY=pin_y))
    x, y, w, h = box
    expected = resolve_box(layout.blocks[0], layout, 260, 80)
    if h <= 0:
        assert expected is None  # stretched to nothing
        return
    # The box is cut to the label: bottom-pinned, it now starts 10 pt above it.
    top, bottom = max(y, 0), min(y + h, 80)
    assert expected == Rect(x, top, w, bottom - top)


def test_a_block_pinned_off_the_label_does_not_print():
    layout = _layout(_icon(x=0.8, y=0, w=0.2, h=0.25, pinX="left"))
    assert plan_label(layout, 100, H, {}, {"mana_symbol": (10, 10)}) == []
    [op] = plan_label(layout, W, H, {}, {"mana_symbol": (10, 10)})
    assert isinstance(op, IconOp)


@pytest.mark.parametrize(
    "overrides",
    [
        {"y": 0, "h": 0.6, "valign": "bottom"},
        {"y": 0, "h": 0.6, "valign": "middle"},
        {"y": 0.4, "h": 0.6, "valign": "top", "pinY": "bottom"},
    ],
)
def test_cutting_a_box_to_the_label_does_not_move_its_text(overrides):
    layout = _layout(_text(**overrides))
    [full] = plan_label(layout, W, H, {"code": "DSK"}, {})
    [cut] = plan_label(layout, W, 50, {"code": "DSK"}, {})
    assert isinstance(full, TextOp) and isinstance(cut, TextOp)
    moved = 50 - H if overrides.get("pinY") == "bottom" else 0
    assert cut.baseline == pytest.approx(full.baseline + moved)


def test_text_sized_to_its_box_is_aligned_in_the_cut_box():
    layout = _layout(_text(y=0, h=1, valign="middle", overflow="fit", size=72, minSize=4))
    [op] = plan_label(layout, W, 30, {"code": "DSK"}, {})
    assert isinstance(op, TextOp)
    metrics = font_metrics(FONT)
    middle = op.baseline - (metrics.ascent + metrics.descent) * op.size / 2
    assert middle == pytest.approx(15)


@pytest.mark.parametrize(
    ("pin_x", "pin_y", "box"),
    [
        # Drawn at x 20-60, y 10-30 with margins 8 and 6; planned with margins 11 and 10.
        ("left", "top", (23, 14, 40, 20)),
        ("right", "bottom", (17, 10, 40, 20)),  # the y margin is only above the content
        ("center", "middle", (20, 10, 40, 20)),
        ("stretch", "stretch", (23, 14, 34, 16)),
    ],
)
def test_blocks_follow_the_templates_margins(pin_x, pin_y, box):
    layout = _layout(_icon(x=0.1, y=0.1, w=0.2, h=0.2, pinX=pin_x, pinY=pin_y))
    resolved = resolve_box(layout.blocks[0], layout, W, H, (11, 10))
    assert resolved is not None
    assert (resolved.x, resolved.y, resolved.w, resolved.h) == pytest.approx(box)


@pytest.mark.parametrize("font", list(FONTS))
@pytest.mark.parametrize("letter", "JQ")
def test_shrink_keeps_a_capitals_tail_on_the_label(font: str, letter: str):
    metrics = font_metrics(font)
    tail = capitals_tail(letter, font)
    size = 36.0
    # Its baseline is 1 pt above the bottom edge, so a tail hangs past it.
    top = H - 1 - metrics.ascent * size
    box = {"y": top / H, "h": (H - top) / H, "text": "{letter}", "font": font, "size": size}
    layout = _layout(_text(overflow="shrink", minSize=4, **box))
    [op] = plan_label(layout, W, H, {"letter": letter}, {})
    assert isinstance(op, TextOp)
    assert op.baseline + tail * op.size <= H + 1e-6
    assert op.baseline - metrics.cap_height * op.size >= top - 1e-6
    if tail == 0:
        assert (op.size, op.baseline) == (size, pytest.approx(H - 1))
    # Other overflow modes, and letters without a tail, keep their size and place.
    for overflow, other in (("hide", letter), ("shrink", "A")):
        [op] = plan_label(_layout(_text(overflow=overflow, **box)), W, H, {"letter": other}, {})
        assert isinstance(op, TextOp)
        assert (op.size, op.baseline) == (size, pytest.approx(H - 1))
