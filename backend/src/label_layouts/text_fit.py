"""Fit a text block's candidates (its text, then its fallbacks) into a span.

Widths are ReportLab advance widths (see fonts.string_width), so the frontend,
measuring with the exported width table, makes the same choices.

Each candidate is measured once: a width is ``0.001 × size × advance sum``
(exactly ReportLab's arithmetic), so trying another size is a multiplication,
and truncation reads prefix sums of the per-character advances. Fitting is
linear in the candidates' length, whatever the overflow mode.

Every advance is an integer or a multiple of 1/256 (fonts have 1000 or 2048
units per em; test_label_fonts checks it), so any sum of a label's advances is
exact in a double: the order the advances are added in never changes a width,
and these widths equal ``string_width``'s to the last bit.
"""

import math
import re
from dataclasses import dataclass
from itertools import accumulate

from src.label_layouts.fonts import char_advances, font_metrics

ELLIPSIS = "..."
_WORD = re.compile(r"\S+")
SIZE_STEP = 0.5
MAX_FIT_SIZE = 72.0
_EPS = 1e-6


@dataclass(frozen=True)
class FittedText:
    """The lines a block prints (none: it prints nothing), their size and widths (points)."""

    lines: tuple[str, ...]
    size: float
    widths: tuple[float, ...] = ()


def _width(advance: float, size: float) -> float:
    """Points from an advance sum, with ReportLab's operations in ReportLab's order."""
    return 0.001 * size * advance


@dataclass(frozen=True)
class _Measured:
    """A string and its per-character advances (1/1000 em)."""

    text: str
    advances: list[float]

    @property
    def total(self) -> float:
        return sum(self.advances)


class _Font:
    """Measures strings in one font; remembers the ellipsis' dot."""

    def __init__(self, font: str) -> None:
        self.font = font
        self._dot: float | None = None

    def measure(self, text: str) -> _Measured:
        return _Measured(text, char_advances(text, self.font))

    @property
    def dot(self) -> float:
        if self._dot is None:
            self._dot = char_advances(".", self.font)[0]
        return self._dot

    @property
    def space(self) -> float:
        return char_advances(" ", self.font)[0]  # once per wrap


def _truncate(
    text: _Measured, font: _Font, size: float, max_width: float, force: bool = False
) -> tuple[str, float]:
    """``text`` cut to ``max_width`` with ``...`` appended, and its width.

    The longest prefix ``text[:k]`` with ``width(text[:k] + "...") <= max_width``
    gets the ellipsis; ``...`` alone when there is none, even if that is wider
    than ``max_width``. Unless ``force``, a text that fits is returned whole.
    """
    count = len(text.text)
    if not force:
        whole = _width(text.total, size)
        if count == 0 or whole <= max_width:
            return text.text, whole
    prefix = list(accumulate(text.advances, initial=0.0))
    dot = font.dot
    # helpers.fit_text_to_width drops a character before measuring; the forced
    # cut (a wrapped line that loses the lines after it) measures the whole line first.
    for k in range(count if force else count - 1, -1, -1):
        width = _width(prefix[k] + 3 * dot, size)
        if k == 0 or width <= max_width:
            return text.text[:k] + ELLIPSIS, width
    raise AssertionError("unreachable")  # pragma: no cover


def truncate(text: str, font: str, size: float, max_width: float) -> str:
    """``text`` cut to ``max_width`` with ``...`` appended (helpers.fit_text_to_width's rule)."""
    measurer = _Font(font)
    return _truncate(measurer.measure(text), measurer, size, max_width)[0]


def _wrap(
    text: str, font: _Font, size: float, max_width: float, max_lines: int | None = None
) -> list[_Measured]:
    """Greedy word wrap; a word wider than ``max_width`` gets a line of its own.

    Words are ``text.split()``'s (runs of non-space characters); the text is
    measured once. Stops after ``max_lines`` lines.
    """
    lines: list[_Measured] = []
    advances = font.measure(text).advances
    space = font.space
    line_words: list[str] = []
    line_advances: list[float] = []
    line_total: float = 0
    for match in _WORD.finditer(text):
        word = match.group()
        word_advances = advances[match.start() : match.end()]
        if line_words:
            trial = sum(word_advances, line_total + space)  # "<line> <word>"
            if _width(trial, size) > max_width + _EPS:
                lines.append(_Measured(" ".join(line_words), line_advances))
                if len(lines) == max_lines:
                    return lines
                line_words, line_advances = [word], word_advances
                line_total = sum(word_advances)
            else:
                line_words.append(word)
                line_advances.append(space)
                line_advances.extend(word_advances)
                line_total = trial
        else:
            line_words, line_advances = [word], word_advances
            line_total = sum(word_advances)
    if line_words:
        lines.append(_Measured(" ".join(line_words), line_advances))
    return lines or [_Measured("", [])]


def wrap_lines(text: str, font: str, size: float, max_width: float) -> list[str]:
    """Greedy word wrap; a word wider than ``max_width`` gets a line of its own."""
    return [line.text for line in _wrap(text, _Font(font), size, max_width)]


def _sizes_down(start: float, stop: float) -> list[float]:
    """``start``, ``start - 0.5``, … while above ``stop``, then ``stop``."""
    sizes: list[float] = []
    size = start
    while size > stop + _EPS:
        sizes.append(size)
        size -= SIZE_STEP
    sizes.append(stop)
    return sizes


def fit_height(size: float, min_size: float, ink: float, room: float) -> float | None:
    """The largest size from ``size`` down whose ink (``ink`` per point) is no taller than ``room``.

    None when even ``min_size`` is too tall.
    """
    for current in _sizes_down(size, min_size):
        if current * ink <= room + _EPS:
            return current
    return None


def _line_height(font: str, size: float) -> float:
    metrics = font_metrics(font)
    return (metrics.ascent - metrics.descent) * size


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
    measurer = _Font(font)
    if overflow == "wrap":
        return _fit_wrap(candidates, measurer, size, line_height, width, height)

    if overflow in ("truncate", "hide"):
        sizes = [size]
    elif overflow == "shrink":
        sizes = _sizes_down(size, min_size)
    else:  # fit
        tallest = min(MAX_FIT_SIZE, height / (_line_height(font, 1.0)))
        start = max(min_size, math.floor(tallest / SIZE_STEP + _EPS) * SIZE_STEP)
        sizes = _sizes_down(start, min_size)

    measured = [measurer.measure(candidate) for candidate in candidates]
    totals = [candidate.total for candidate in measured]
    limit = width + _EPS
    for current in sizes:
        for candidate, total in zip(candidates, totals, strict=True):
            candidate_width = 0.001 * current * total  # _width, inlined: this loop is hot
            if candidate_width <= limit:
                return FittedText((candidate,), current, (candidate_width,))
    last = sizes[-1]
    if overflow == "hide":
        return FittedText((), last)
    text, text_width = _truncate(measured[-1], measurer, last, width)
    return FittedText((text,), last, (text_width,))


def _fit_wrap(
    candidates: list[str], font: _Font, size: float, line_height: float, width: float, height: float
) -> FittedText:
    step = size * line_height
    first = _line_height(font.font, size)

    def block_height(count: int) -> float:
        return (count - 1) * step + first

    # The most lines the box holds. A text with two more lines than that can't
    # fit, so wrapping stops there: what's left is never printed.
    room = max(1, math.floor((height - first) / step + _EPS) + 1) if height >= first else 1
    lines: list[_Measured] = []
    for candidate in candidates:
        lines = _wrap(candidate, font, size, width, max_lines=room + 2)
        if block_height(len(lines)) > height + _EPS:
            continue
        widths = [_width(line.total, size) for line in lines]
        if all(line_width <= width + _EPS for line_width in widths):
            return FittedText(tuple(line.text for line in lines), size, tuple(widths))

    # ``lines`` holds the last candidate's lines.
    kept = [_truncate(line, font, size, width) for line in lines[:room]]
    if len(lines) > room:
        kept[-1] = _truncate(lines[room - 1], font, size, width, force=True)
    return FittedText(tuple(text for text, _ in kept), size, tuple(w for _, w in kept))
