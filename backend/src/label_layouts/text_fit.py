"""Fit a text block's candidates (its text, then its fallbacks) into a span.

Widths are ReportLab advance widths (see fonts.string_width), so the frontend,
measuring with the exported width table, makes the same choices.
"""

import math
from dataclasses import dataclass

from src.label_layouts.fonts import font_metrics, string_width

ELLIPSIS = "..."
SIZE_STEP = 0.5
MAX_FIT_SIZE = 72.0
_EPS = 1e-6


@dataclass(frozen=True)
class FittedText:
    lines: tuple[str, ...]
    size: float


def truncate(text: str, font: str, size: float, max_width: float) -> str:
    """``text`` cut to ``max_width`` with ``...`` appended (helpers.fit_text_to_width's rule)."""
    if string_width(text, font, size) <= max_width:
        return text
    current = text
    while current and string_width(current + ELLIPSIS, font, size) > max_width:
        current = current[:-1]
    return current + ELLIPSIS


def _force_ellipsis(text: str, font: str, size: float, max_width: float) -> str:
    current = text
    while current and string_width(current + ELLIPSIS, font, size) > max_width:
        current = current[:-1]
    return current + ELLIPSIS


def wrap_lines(text: str, font: str, size: float, max_width: float) -> list[str]:
    """Greedy word wrap; a word wider than ``max_width`` gets a line of its own."""
    lines: list[str] = []
    current = ""
    for word in text.split():
        trial = f"{current} {word}" if current else word
        if current and string_width(trial, font, size) > max_width + _EPS:
            lines.append(current)
            current = word
        else:
            current = trial
    if current:
        lines.append(current)
    return lines or [""]


def _sizes_down(start: float, stop: float) -> list[float]:
    """``start``, ``start - 0.5``, … while above ``stop``, then ``stop``."""
    sizes: list[float] = []
    size = start
    while size > stop + _EPS:
        sizes.append(size)
        size -= SIZE_STEP
    sizes.append(stop)
    return sizes


def _line_height(font: str, size: float) -> float:
    metrics = font_metrics(font)
    return (metrics.ascent - metrics.descent) * size


def _fits(text: str, font: str, size: float, width: float) -> bool:
    return string_width(text, font, size) <= width + _EPS


def fit_text(
    candidates: list[str],
    font: str,
    size: float,
    min_size: float,
    overflow: str,
    line_height: float,
    width: float,
    height: float,
) -> FittedText:
    """Choose the candidate, size and lines a text block prints."""
    if overflow == "wrap":
        return _fit_wrap(candidates, font, size, line_height, width, height)

    if overflow == "truncate":
        sizes = [size]
    elif overflow == "shrink":
        sizes = _sizes_down(size, min_size)
    else:  # fit
        tallest = min(MAX_FIT_SIZE, height / (_line_height(font, 1.0)))
        start = max(min_size, math.floor(tallest / SIZE_STEP + _EPS) * SIZE_STEP)
        sizes = _sizes_down(start, min_size)

    for current in sizes:
        for candidate in candidates:
            if _fits(candidate, font, current, width):
                return FittedText((candidate,), current)
    last = sizes[-1]
    return FittedText((truncate(candidates[-1], font, last, width),), last)


def _fit_wrap(
    candidates: list[str], font: str, size: float, line_height: float, width: float, height: float
) -> FittedText:
    step = size * line_height
    first = _line_height(font, size)

    def block_height(count: int) -> float:
        return (count - 1) * step + first

    for candidate in candidates:
        lines = wrap_lines(candidate, font, size, width)
        if block_height(len(lines)) <= height + _EPS and all(
            _fits(line, font, size, width) for line in lines
        ):
            return FittedText(tuple(lines), size)

    lines = wrap_lines(candidates[-1], font, size, width)
    room = max(1, math.floor((height - first) / step + _EPS) + 1) if height >= first else 1
    kept = [truncate(line, font, size, width) for line in lines[:room]]
    if len(lines) > room:
        kept[-1] = _force_ellipsis(lines[room - 1], font, size, width)
    return FittedText(tuple(kept), size)
