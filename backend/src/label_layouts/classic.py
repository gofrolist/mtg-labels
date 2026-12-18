"""Classic: the default label, as a layout built for one template.

Built from the template's own size and inner margins, so it prints alike on
every template (recorded by test_classic_golden.py). It started as the label
the hard-coded renderer printed; since then its symbols span both text lines
and its divider letter sits against the set symbol. Its pins keep a copy of it
close to Classic on other templates: the rows stay at the top and stretch
across, the set symbol stays in the top-right corner.
"""

from collections.abc import Mapping
from typing import Literal

from src.config import (
    FONT_SIZE_ROW1,
    FONT_SIZE_ROW2,
    LETTER_FONT_SCALE,
    LETTER_MAX_FONT_SIZE,
    SET_SYMBOL_MAX_WIDTH,
)
from src.label_layouts.fonts import FontMetrics, font_metrics
from src.label_layouts.model import Condition, IconBlock, LabelLayout, TextBlock

CLASSIC_ID = "classic"
TITLE_FONT = "EBGaramondBold"
SUBTITLE_FONT = "SourceSansProRegular"
LINE_GAP = 4.0
NARROW_LABEL_WIDTH = 60.0
_MIN_FRACTION = 0.01


def letter_font_size(label_height: float) -> float:
    """Font size (points) for the alphabet divider letter on a label.

    Scales with the label height so the letter stays large on tall labels and
    shrinks on short ones, capped at ``LETTER_MAX_FONT_SIZE``.

    Args:
        label_height: Label height in points.

    Returns:
        Font size in points.
    """
    return min(label_height * LETTER_FONT_SCALE, LETTER_MAX_FONT_SIZE)


def classic_layout(template: Mapping[str, float]) -> LabelLayout:
    width = template["label_width"]
    height = template["label_height"]
    margin_x = template["label_margin_x"]
    margin_y = template["label_margin_y"]
    blocks = _classic_blocks(width, height, margin_x, margin_y)
    if not blocks:
        # Margins ate the label: the legacy renderer still printed, so print
        # edge to edge instead of failing on an empty layout.
        margin_x = margin_y = 0.0
        blocks = _classic_blocks(width, height, margin_x, margin_y)
    narrow = width < NARROW_LABEL_WIDTH
    return LabelLayout(
        version=2,
        id=CLASSIC_ID,
        name="Classic",
        width=width,
        height=height,
        margin_x=template["label_margin_x"],
        margin_y=template["label_margin_y"],
        gap=3.0 if narrow else 5.0,
        blocks=blocks,
    )


def _classic_blocks(
    width: float, height: float, margin_x: float, margin_y: float
) -> list[TextBlock | IconBlock]:

    narrow = width < NARROW_LABEL_WIDTH
    symbol_w = min(SET_SYMBOL_MAX_WIDTH, width * 0.4) if narrow else SET_SYMBOL_MAX_WIDTH
    gap = 3.0 if narrow else 5.0
    symbol_area_start = width - margin_x - symbol_w - gap
    right_margin = width - margin_x

    title = font_metrics(TITLE_FONT)
    subtitle = font_metrics(SUBTITLE_FONT)
    baseline1 = margin_y + FONT_SIZE_ROW1
    baseline2 = baseline1 + FONT_SIZE_ROW1 + LINE_GAP
    # Symbols span the two text lines: from the title's box top to the
    # subtitle's box bottom, centred in that row.
    symbol_top = baseline1 - title.ascent * FONT_SIZE_ROW1
    symbol_bottom = baseline2 - subtitle.descent * FONT_SIZE_ROW2
    symbol_h = symbol_bottom - symbol_top

    def span_x(x0: float, x1: float) -> tuple[float, float]:
        """(x, w) in points, kept on the label and at least a sliver wide."""
        x0 = min(max(x0, 0.0), width * (1 - _MIN_FRACTION))
        x1 = min(max(x1, x0 + _MIN_FRACTION * width), width)
        return x0, x1 - x0

    def span_y(top: float, bottom: float, anchor: Literal["top", "bottom"]):
        """(y, h, valign) in points, or None when the span is below the label.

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
        if y1 - y0 < _MIN_FRACTION * height:
            return None  # a sliver can't hold printable text or an icon
        return y0, y1 - y0, anchor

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
        vertical = span_y(
            baseline - metrics.ascent * size, baseline - metrics.descent * size, "top"
        )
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
            pin_x="stretch",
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
        icon_w: float,
        pin_x: Literal["left", "right"],
        show_when: tuple[Condition, ...] = (),
    ) -> IconBlock | None:
        vertical = span_y(symbol_top, symbol_bottom, "top")
        if vertical is None:
            return None
        y, h, _ = vertical
        x, w = span_x(x0, x0 + icon_w)
        return IconBlock(
            type="icon",
            id=block_id,
            source=source,
            x=x,
            y=y,
            w=w,
            h=h,
            pin_x=pin_x,
            align="center",
            valign="middle",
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
        icon("set-symbol", "set_symbol", right_margin - symbol_w, symbol_w, "right"),
    ]

    # The mana symbol pushes the text right by the width it reserves and the
    # gap, whatever its shape: text keeps clear of an icon's whole box, and the
    # box is the reserved width (a square as tall as the symbol row).
    # Where that leaves no room for text, the legacy renderer left the symbol
    # out. Types-tab labels have more room (no set symbol), so a label can have
    # room for it there only.
    mana_w = min(symbol_w, symbol_h)
    mana_room = margin_x + mana_w + gap
    mana_on_sets = mana_room < symbol_area_start
    if mana_on_sets:
        blocks.append(icon("mana-symbol", "mana_symbol", margin_x, mana_w, "left"))
    elif mana_room < right_margin:
        types_only = (Condition(field="card_type", present=True),)
        blocks.append(icon("mana-symbol", "mana_symbol", margin_x, mana_w, "left", types_only))

    # Divider letter (sets view only): right-aligned a gap before the set
    # symbol, its capitals centred on the symbol row. Its box starts a gap after
    # the text start, past the mana symbol wherever one can print on set labels,
    # so one block serves labels with and without it; overflow "hide" drops the
    # letter where that room is too narrow for it. The box is centred on the
    # letter and no taller than the symbol row (the letter's own line is taller:
    # it would reach the label's edges), so a shorter label needn't cut it.
    letter_size = max(4.0, letter_font_size(height))
    letter_baseline = (symbol_top + symbol_bottom) / 2 + title.cap_height * letter_size / 2
    letter_middle = letter_baseline - (title.ascent + title.descent) * letter_size / 2
    letter_half = min(symbol_h / 2, letter_middle, height - letter_middle)
    x0 = (mana_room if mana_on_sets else margin_x) + gap
    if letter_half * 2 >= _MIN_FRACTION * height and x0 < symbol_area_start:
        blocks.append(
            TextBlock(
                type="text",
                id="letter",
                x=x0,
                y=letter_middle - letter_half,
                w=symbol_area_start - x0,
                h=letter_half * 2,
                # From past the mana symbol to before the set symbol.
                pin_x="stretch",
                align="right",
                valign="middle",
                text="{letter}",
                font=TITLE_FONT,
                size=letter_size,
                min_size=4.0,
                overflow="hide",
                avoid=False,
            )
        )

    return [block for block in blocks if block is not None]
