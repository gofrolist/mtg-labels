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
    """A layout on a 1 × 1 pt label, so the blocks' points read as fractions of it."""
    return json.dumps(
        {
            "version": 2,
            "id": "l1",
            "name": "Mine",
            "width": 1,
            "height": 1,
            "marginX": 0,
            "marginY": 0,
            "blocks": list(blocks) or [_text()],
            **overrides,
        }
    )


def test_parses_camel_case_with_defaults():
    layout = parse_label_layout(
        _layout(
            _text(minSize=6, lineHeight=1.5, showWhen=[{"field": "rarity", "present": True}]),
            {
                "id": "i1",
                "type": "icon",
                "x": 0.8,
                "y": 0,
                "w": 0.2,
                "h": 0.4,
                "source": "set_symbol",
            },
        )
    )
    text, icon = layout.blocks
    assert isinstance(text, TextBlock) and isinstance(icon, IconBlock)
    assert (text.min_size, text.line_height) == (6, 1.5)
    assert text.show_when[0].field == "rarity"
    assert (text.align, text.valign, text.overflow, text.avoid) == ("left", "top", "shrink", True)
    assert (text.pin_x, text.pin_y) == ("left", "top")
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
        (_layout(version=1), "version"),
        (_layout(blocks=[]), "blocks"),
        (_layout(width=0), "width"),
        (_layout(height=5001), "height"),
        (_layout(marginX=-1), "marginX"),
        (_layout(marginY=None), "marginY"),
        (json.dumps({"version": 2, "id": "l", "name": "n", "blocks": [_text()]}), "width"),
        (_layout(_text(pinX="top")), "pinX"),
        (_layout(_text(pinY="right")), "pinY"),
        (_layout(_text(x=-0.1)), "x"),
        (_layout(*[_text(id=f"t{i}") for i in range(41)]), "blocks"),
        (_layout(_text(), _text()), "Block ids must be unique"),
        (_layout(_text(x=0.8, w=0.5)), "Block t1 runs off the label"),
        (_layout(_text(y=1.0)), "runs off the label"),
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
        (_layout(_text(overflow="squeeze")), "overflow"),
    ],
)
def test_rejects(raw, fragment):
    with pytest.raises(LabelLayoutError, match="Invalid label layout|too large") as error:
        parse_label_layout(raw)
    assert fragment in str(error.value)


@pytest.mark.parametrize(
    "block",
    [
        _text(font="F" * 30_000),
        _text(showWhen=[{"field": "f" * 30_000, "present": True}]),
    ],
)
def test_a_long_unknown_name_is_not_echoed_back(block):
    with pytest.raises(LabelLayoutError) as error:
        parse_label_layout(_layout(block))
    message = str(error.value)
    assert "at most 64 characters" in message
    assert len(message) < 200


@pytest.mark.parametrize(
    "block",
    [
        _text(**{"evil\nFAKE LOG LINE " + "A" * 30_000: 1}),
        _text(type="x\nFAKE LOG LINE " + "B" * 30_000),
        _text(font="x\nFAKE LOG LINE"),
    ],
)
def test_user_text_in_an_error_is_short_and_on_one_line(block):
    with pytest.raises(LabelLayoutError) as error:
        parse_label_layout(_layout(block))
    message = str(error.value)
    assert "\n" not in message
    assert len(message) < 200


def test_hide_is_an_overflow_mode():
    [block] = LabelLayout.model_validate_json(_layout(_text(overflow="hide"))).blocks
    assert isinstance(block, TextBlock) and block.overflow == "hide"
