"""Turn a layout into draw operations for one label.

Pure: no canvas. Coordinates are label-local points, origin top-left, y down;
a text operation's ``baseline`` is the y of its baseline.
"""

import re
from collections.abc import Mapping
from dataclasses import dataclass
from functools import lru_cache

from src.label_layouts.fields import TEXT_FIELDS, Token, parse_template, resolve_template
from src.label_layouts.fonts import capitals_tail, font_metrics, string_width
from src.label_layouts.model import (
    MAX_RESOLVED_TEXT_LENGTH,
    IconBlock,
    LabelLayout,
    TextBlock,
)
from src.label_layouts.text_fit import fit_height, fit_text


@dataclass(frozen=True)
class Rect:
    x: float
    y: float
    w: float
    h: float

    @property
    def right(self) -> float:
        return self.x + self.w

    @property
    def bottom(self) -> float:
        return self.y + self.h


@dataclass(frozen=True)
class TextOp:
    block_id: str
    font: str
    size: float
    text: str
    x: float
    baseline: float


@dataclass(frozen=True)
class IconOp:
    block_id: str
    source: str
    x: float
    y: float
    w: float
    h: float
    scale: float


Op = TextOp | IconOp


# A box cut down to this many points or less holds nothing printable.
_MIN_BOX = 1e-6

# Characters other than capitals that reach below the baseline.
_LOW = re.compile(r"[a-z,;()[\]{}|_@$]")


def _pinned(
    start: float, size: float, pin: str, grow: float, near: float, far: float
) -> tuple[float, float]:
    """(start, size) on an axis ``grow`` points longer than the one it was drawn on.

    ``near`` and ``far`` are how much wider the margins at its start and end are.
    """
    if pin in ("right", "bottom"):
        return start + grow - far, size
    if pin in ("center", "middle"):
        return start + grow / 2, size
    if pin == "stretch":
        return start + near, size + grow - near - far
    return start + near, size


def _pinned_y(
    block: TextBlock | IconBlock, layout: LabelLayout, height: float, margin_y: float
) -> tuple[float, float]:
    """The block's (y, height) on a label ``height`` tall, before it is cut to it."""
    # A template's margin_y is only the space above its content, not below it.
    grow, near = height - layout.height, margin_y - layout.margin_y
    return _pinned(block.y, block.h, block.pin_y, grow, near, 0.0)


def resolve_box(
    block: TextBlock | IconBlock,
    layout: LabelLayout,
    width: float,
    height: float,
    margins: tuple[float, float] | None = None,
) -> Rect | None:
    """The block's box on a ``width`` × ``height`` label, cut to it; None when nothing is left.

    Each axis follows the block's pin: it keeps its distance from the left (top)
    edge, the right (bottom) edge, both ("stretch", so its size changes with the
    label's) or stays centred on where it was. Its size is otherwise kept.
    ``margins`` are the template's inner (x, y) margins: where they differ from
    those the layout was drawn with, the distance changes by as much. Without
    them, the layout's own are kept.
    """
    margin_x, margin_y = margins or (layout.margin_x, layout.margin_y)
    wider = margin_x - layout.margin_x
    x, w = _pinned(block.x, block.w, block.pin_x, width - layout.width, wider, wider)
    y, h = _pinned_y(block, layout, height, margin_y)
    left, right = max(x, 0.0), min(x + w, width)
    top, bottom = max(y, 0.0), min(y + h, height)
    if right - left <= _MIN_BOX or bottom - top <= _MIN_BOX:
        return None
    return Rect(left, top, right - left, bottom - top)


def _align_span(
    block: TextBlock,
    box: Rect,
    layout: LabelLayout,
    height: float,
    margins: tuple[float, float] | None,
) -> tuple[float, float]:
    """The (y, height) the block's text is aligned in on a label ``height`` tall.

    Its box before it was cut to the label, so that a cut doesn't move the text.
    Text sized to its box's height ("fit", "wrap") is aligned in the cut box.
    """
    if block.overflow in ("fit", "wrap"):
        return box.y, box.h
    return _pinned_y(block, layout, height, margins[1] if margins else layout.margin_y)


def plan_label(
    layout: LabelLayout,
    width: float,
    height: float,
    values: Mapping[str, str],
    icon_sizes: Mapping[str, tuple[float, float]],
    margins: tuple[float, float] | None = None,
) -> list[Op]:
    """Draw operations for one label, bottom of the stack first.

    ``margins`` are the template's inner (x, y) margins (see ``resolve_box``).
    """
    planned: dict[int, list[Op]] = {}
    drawn_above: list[Rect] = []
    # Top of the stack first: what a block takes up (an icon's box, a text's
    # drawn lines) must be known before the text below it flows around it.
    for index in reversed(range(len(layout.blocks))):
        block = layout.blocks[index]
        if not _shown(block, values, icon_sizes):
            continue
        box = resolve_box(block, layout, width, height, margins)
        if box is None:
            continue
        if isinstance(block, IconBlock):
            size = icon_sizes.get(block.source)
            if size is None:
                continue
            ops: list[Op] = [_place_icon(block, box, size)]
            # Text keeps clear of a printed icon's whole box, not just of what
            # the drawing fills, so the box's width is the room it reserves
            # whatever the icon's shape (a tall mana symbol included).
            rects = [box]
        else:
            obstacles = drawn_above if block.avoid else []
            align_in = _align_span(block, box, layout, height, margins)
            ops, rects = _place_text(block, box, align_in, height, values, obstacles, layout.gap)
            if not ops:
                continue
        planned[index] = ops
        drawn_above.extend(rects)
    return [op for index in sorted(planned) for op in planned[index]]


def _shown(
    block: TextBlock | IconBlock,
    values: Mapping[str, str],
    icon_sizes: Mapping[str, tuple[float, float]],
) -> bool:
    for condition in block.show_when:
        if condition.field in TEXT_FIELDS:
            present = bool(values.get(condition.field))
        else:
            present = condition.field in icon_sizes
        if present != condition.present:
            return False
    return True


def _aligned(start: float, span: float, size: float, how: str) -> float:
    if how in ("left", "top"):
        return start
    if how in ("center", "middle"):
        return start + (span - size) / 2
    return start + span - size


def _place_icon(block: IconBlock, box: Rect, size: tuple[float, float]) -> IconOp:
    intrinsic_w, intrinsic_h = size
    scale = min(box.w / intrinsic_w, box.h / intrinsic_h)
    w, h = intrinsic_w * scale, intrinsic_h * scale
    x = _aligned(box.x, box.w, w, block.align)
    y = _aligned(box.y, box.h, h, block.valign)
    return IconOp(block.id, block.source, x, y, w, h, scale)


def _free_span(box: Rect, obstacles: list[Rect], gap: float) -> tuple[float, float] | None:
    """The widest piece of the box's width left free by the blocks above it.

    None when nothing is left: the text then prints nothing.
    """
    pieces = [(box.x, box.right)]
    for obstacle in obstacles:
        if obstacle.bottom <= box.y or obstacle.y >= box.bottom:
            continue
        low, high = obstacle.x - gap, obstacle.right + gap
        remaining: list[tuple[float, float]] = []
        for start, end in pieces:
            if high <= start or low >= end:
                remaining.append((start, end))
                continue
            if low > start:
                remaining.append((start, low))
            if high < end:
                remaining.append((high, end))
        pieces = remaining
    if not pieces:
        return None
    return max(pieces, key=lambda piece: (piece[1] - piece[0], -piece[0]))


@lru_cache(maxsize=4096)
def _parsed(template: str) -> list[str | Token]:
    """``parse_template``, once per template rather than once per label (don't mutate)."""
    return parse_template(template)


def _place_text(
    block: TextBlock,
    box: Rect,
    align_in: tuple[float, float],
    height: float,
    values: Mapping[str, str],
    obstacles: list[Rect],
    gap: float,
) -> tuple[list[Op], list[Rect]]:
    """The text's draw operations and the rectangles its lines take up.

    ``align_in`` is the (y, height) it is aligned in vertically (``_align_span``),
    ``height`` the label's.
    """
    values = dict(values)
    main = resolve_template(_parsed(block.text), values, MAX_RESOLVED_TEXT_LENGTH)
    if main is None:
        return [], []
    candidates = [main]
    for fallback in block.fallbacks:
        resolved = resolve_template(_parsed(fallback), values, MAX_RESOLVED_TEXT_LENGTH)
        if resolved is not None:
            candidates.append(resolved)
    if block.uppercase:
        # Upper-casing can lengthen a string ("ß" -> "SS"), so cut again after it.
        candidates = [candidate.upper()[:MAX_RESOLVED_TEXT_LENGTH] for candidate in candidates]

    span = _free_span(box, obstacles, gap)
    if span is None:
        return [], []
    left, right = span
    fitted = fit_text(
        candidates,
        block.font,
        block.size,
        block.min_size,
        block.overflow,
        block.line_height,
        right - left,
        box.h,
    )
    if block.overflow == "shrink":
        raised = _raise_tail(block, box, align_in, height, fitted.lines[0], fitted.size)
        if raised is not None:
            size, baseline = raised
            line = fitted.lines[0]
            line_w = string_width(line, block.font, size)
            return _text_line(block, line, size, line_w, baseline, left, right)
    metrics = font_metrics(block.font)
    size = fitted.size
    step = size * block.line_height
    line_box = (metrics.ascent - metrics.descent) * size
    block_h = (len(fitted.lines) - 1) * step + line_box
    top = _aligned(*align_in, block_h, block.valign)

    ops: list[Op] = []
    rects: list[Rect] = []
    for number, (line, line_w) in enumerate(zip(fitted.lines, fitted.widths, strict=True)):
        if not line:
            continue
        baseline = top + number * step + metrics.ascent * size
        line_ops, line_rects = _text_line(block, line, size, line_w, baseline, left, right)
        ops += line_ops
        rects += line_rects
    return ops, rects


def _text_line(
    block: TextBlock,
    line: str,
    size: float,
    line_w: float,
    baseline: float,
    left: float,
    right: float,
) -> tuple[list[Op], list[Rect]]:
    """One line's draw operation and the rectangle it takes up."""
    metrics = font_metrics(block.font)
    x = _aligned(left, right - left, line_w, block.align)
    line_box = (metrics.ascent - metrics.descent) * size
    op = TextOp(block.id, block.font, size, line, x, baseline)
    return [op], [Rect(x, baseline - metrics.ascent * size, line_w, line_box)]


def _raise_tail(
    block: TextBlock,
    box: Rect,
    align_in: tuple[float, float],
    height: float,
    line: str,
    size: float,
) -> tuple[float, float] | None:
    """(size, baseline) that keep the tail of a J or Q on the label; None to leave the line be.

    Only for capitals that fit the label but for that tail. The line moves up, as
    far as its box's top, and shrinks by what that leaves too tall.
    """
    tail = 0.0 if _LOW.search(line) else capitals_tail(line, block.font)
    if tail == 0.0:
        return None
    metrics = font_metrics(block.font)

    def baseline_at(at: float) -> float:
        line_box = (metrics.ascent - metrics.descent) * at
        return _aligned(*align_in, line_box, block.valign) + metrics.ascent * at

    baseline = baseline_at(size)
    if baseline > height or baseline + tail * size <= height:
        return None
    fitting = fit_height(size, block.min_size, metrics.cap_height + tail, height - box.y)
    if fitting is None:
        return None
    return fitting, min(baseline_at(fitting), height - tail * fitting)
