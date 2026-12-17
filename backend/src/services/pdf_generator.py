"""PDF generation service for MTG Label Generator."""

import copy
import io
import math
import os
import threading
import time
from collections import Counter, OrderedDict, defaultdict
from datetime import datetime
from typing import Any

from reportlab.graphics import renderPDF
from reportlab.graphics.shapes import Group
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from svglib.svglib import svg2rlg

from src.cache.cache_manager import get_cache_manager
from src.config import (
    CROP_MARK_CROSS_ARM,
    CROP_MARK_CROSS_LINE_WIDTH,
    CROP_MARK_LENGTH,
    CROP_MARK_LINE_WIDTH,
    CROP_MARK_MIN_LENGTH,
    CROP_MARK_OFFSET,
    CURRENT_LABEL_TEMPLATE,
    FONT_EB_GARAMOND_BOLD,
    FONT_SIZE_ROW1,
    FONT_SIZE_ROW2,
    FONT_SOURCE_SANS_PRO_REGULAR,
    LABEL_TEMPLATES,
    RARITIES,
    SET_SYMBOL_MAX_WIDTH,
    SVG_DRAWING_CACHE_MAX_SIZE,
    logger,
)
from src.services.helpers import (
    abbreviate_set_name,
    download_and_cache_symbol,
    fit_text_to_width,
    get_svg_intrinsic_dimensions,
    get_symbol_file,
    letter_baseline_y,
    letter_font_size,
)
from src.services.scryfall_client import ScryfallClient, get_scryfall_client

# LRU cache of parsed SVG drawings, so an icon is parsed once, not once per PDF.
# Keyed by (path, mtime): an icon refresh rewrites {id}.svg in place, and the
# new file must not be served from the old drawing. Sized to hold a whole
# maximum-size PDF (about 15 KB per drawing). PDFs render on worker threads,
# so every access holds the lock (an OrderedDict reordered from two threads at
# once can corrupt). The drawings themselves are only read while rendering
# (transforms go to the canvas), so sharing them is safe.
_SvgCacheKey = tuple[str, int]
_svg_drawing_cache: OrderedDict[_SvgCacheKey, Any] = OrderedDict()
_svg_drawing_cache_lock = threading.Lock()
_cache_max_size = SVG_DRAWING_CACHE_MAX_SIZE


def _svg_cache_key(file_path: str) -> _SvgCacheKey | None:
    try:
        return (file_path, os.stat(file_path).st_mtime_ns)
    except OSError:
        return None


def _icon_key(local_file: str, rarity: str | None) -> str:
    """Names one look of an icon: its file, plus the rarity it is tinted for."""
    return f"{local_file}#{rarity}" if rarity else local_file


def _tinted(node: Any, color: Any) -> Any:
    """A copy of ``node`` with every fill and stroke in ``color``.

    Set icons are one solid color, so recoloring every painted shape tints the
    symbol the way a card shows its rarity. ReportLab's ``copy()`` is shallow
    (a group's copy shares its children), and the parsed drawing is shared
    through the SVG cache, so the tree is rebuilt rather than recolored in place.
    """
    if isinstance(node, Group):
        group = node.copy()
        group.contents = [_tinted(child, color) for child in node.contents]
        return group
    # copy.copy, not shape.copy(): Line (an SVG <line>) has no copy() and raises
    # NotImplementedError. Only the colors are reassigned, so shallow is enough.
    shape = copy.copy(node)
    if getattr(shape, "fillColor", None) is not None:
        shape.fillColor = color
    if getattr(shape, "strokeColor", None) is not None:
        shape.strokeColor = color
    return shape


# Register fonts (should be done once at module import)
try:
    pdfmetrics.registerFont(TTFont("EBGaramondBold", FONT_EB_GARAMOND_BOLD))
except Exception:
    logger.warning(f"Could not register font {FONT_EB_GARAMOND_BOLD}")

try:
    pdfmetrics.registerFont(TTFont("SourceSansProRegular", FONT_SOURCE_SANS_PRO_REGULAR))
except Exception:
    logger.warning(f"Could not register font {FONT_SOURCE_SANS_PRO_REGULAR}")


# Scryfall symbol code of each color's mana symbol (multicolor uses {PW}).
MANA_SYMBOL_CODES = {
    "White": "{W}",
    "Blue": "{U}",
    "Black": "{B}",
    "Red": "{R}",
    "Green": "{G}",
    "Multicolor": "{PW}",
    "Colorless": "{C}",
}


# Registered fonts live in ReportLab's process-global registry, so every
# PDFGenerator shares one TTFont and one TTFontFace. That face carries a single
# byte cursor which its parser seeks while subsetting glyphs, and subsetting
# happens at save() time — so two canvases saving at once interleave their
# seeks and read each other's garbage, surfacing as IndexError/KeyError deep in
# reportlab.pdfbase.ttfonts. It is rare but real: it has failed both the
# concurrency tests and, in the same way, the live PDF endpoint under load.
# Serializing just the save keeps the expensive part — drawing — parallel.
_font_subset_lock = threading.Lock()


Segment = tuple[float, float, float, float]


def _cut_lines(template: dict[str, float]) -> tuple[list[float], list[float]]:
    """The x of every vertical cut and the y of every horizontal one, ascending.

    A cut is a distinct label edge: edges shared by touching labels are one cut.
    Empty for a template with no labels.
    """
    cols = int(template["labels_per_row"])
    rows = int(template["label_rows"])
    width = template["label_width"]
    height = template["label_height"]
    if cols < 1 or rows < 1:
        return [], []

    # Rounded so the right edge of one label and the left edge of the next one
    # (no gap) count once despite floating-point noise.
    column_step = width + template["horizontal_gap"]
    row_step = height + template["vertical_gap"]
    grid_top = template["page_height"] - template["top_margin"]
    xs = sorted(
        {
            round(template["left_margin"] + c * column_step + e, 3)
            for c in range(cols)
            for e in (0, width)
        }
    )
    ys = sorted({round(grid_top - r * row_step - e, 3) for r in range(rows) for e in (0, height)})
    return xs, ys


def crop_mark_segments(template: dict[str, float]) -> list[Segment]:
    """Crop-mark ticks for one page of ``template``, as (x1, y1, x2, y2) lines.

    Each cut line gets a tick in the page margin at both of its ends, outside
    the label grid, to lay a ruler across. A margin too narrow to fit a tick
    gets none on that side. The ticks are the same on every page: the whole grid
    is marked, whatever labels the page ends up printing.
    """
    xs, ys = _cut_lines(template)
    if not xs:
        return []
    page_width = template["page_width"]
    page_height = template["page_height"]

    def tick_length(room: float) -> float | None:
        length = min(CROP_MARK_LENGTH, room - CROP_MARK_OFFSET)
        return length if length >= CROP_MARK_MIN_LENGTH else None

    segments: list[Segment] = []
    left, right, bottom, top = xs[0], xs[-1], ys[0], ys[-1]
    if (length := tick_length(page_height - top)) is not None:
        start = top + CROP_MARK_OFFSET
        segments += [(x, start, x, start + length) for x in xs]
    if (length := tick_length(bottom)) is not None:
        start = bottom - CROP_MARK_OFFSET
        segments += [(x, start, x, start - length) for x in xs]
    if (length := tick_length(left)) is not None:
        start = left - CROP_MARK_OFFSET
        segments += [(start, y, start - length, y) for y in ys]
    if (length := tick_length(page_width - right)) is not None:
        start = right + CROP_MARK_OFFSET
        segments += [(start, y, start + length, y) for y in ys]
    return segments


def crop_mark_crosses(template: dict[str, float]) -> list[Segment]:
    """A "+" on every crossing of two cut lines, so on every label corner.

    Each cross is a horizontal and a vertical line through the corner,
    CROP_MARK_CROSS_ARM long each way, so its arms run along the cut lines.
    """
    xs, ys = _cut_lines(template)
    arm = CROP_MARK_CROSS_ARM
    segments: list[Segment] = []
    for x in xs:
        for y in ys:
            segments += [(x - arm, y, x + arm, y), (x, y - arm, x, y + arm)]
    return segments


class PDFGenerator:
    """
    Generates a PDF file with labels for selected sets.

    Uses the current label template configuration to layout labels
    on pages with proper spacing and formatting.

    Optimized for memory efficiency and performance with:
    - Lazy loading of SVG symbols
    - Resource cleanup after generation
    - Performance monitoring
    """

    def __init__(
        self,
        selected_sets: list[dict],
        template_name: str | None = None,
        view_mode: str = "sets",
        template_config: dict[str, float] | None = None,
        crop_marks: bool = False,
    ) -> None:
        """
        Initialize PDFGenerator with selected sets or card types.

        Args:
            selected_sets: List of set/card type dictionaries to generate labels for
            template_name: Name of label template to use (defaults to CURRENT_LABEL_TEMPLATE)
            view_mode: View mode - "sets" or "types" (default: "sets")
            template_config: Optional custom template dimensions dict (all values in points).
                When provided, used directly instead of looking up from LABEL_TEMPLATES.
            crop_marks: Print cut guides in the page margins (see crop_mark_segments),
                for plain sticker paper cut by hand rather than pre-cut label sheets.
        """
        self.selected_sets = selected_sets
        self.view_mode = view_mode
        if template_config is not None:
            self.template = template_config
        else:
            template_key = template_name or CURRENT_LABEL_TEMPLATE
            if template_key not in LABEL_TEMPLATES:
                logger.warning(
                    f"Invalid template '{template_key}', using default '{CURRENT_LABEL_TEMPLATE}'"
                )
                template_key = CURRENT_LABEL_TEMPLATE
            self.template = LABEL_TEMPLATES[template_key]
        self.buffer = io.BytesIO()
        self.canvas = canvas.Canvas(
            self.buffer, pagesize=(self.template["page_width"], self.template["page_height"])
        )
        self.current_label = 0
        self._crop_mark_segments = crop_mark_segments(self.template) if crop_marks else []
        self._crop_mark_crosses = crop_mark_crosses(self.template) if crop_marks else []
        # Set id -> icon file, resolved once per PDF however many labels a set gets.
        self._set_symbol_files: dict[str, str | None] = {}
        self.text_block_height = FONT_SIZE_ROW1 + FONT_SIZE_ROW2 + 4
        # Width kept free for the set symbol, and the gap around symbols and the
        # divider letter. Narrow labels (< 60pt) get a smaller symbol (40% of the
        # width) and a tighter gap, so the text still has room.
        if self.template["label_width"] >= 60:
            self.effective_symbol_width = SET_SYMBOL_MAX_WIDTH
            self.padding = 5.0
        else:
            self.effective_symbol_width = min(
                SET_SYMBOL_MAX_WIDTH, self.template["label_width"] * 0.4
            )
            self.padding = 3.0
        # Cap height of the divider letter's font as a fraction of its size
        # (ReportLab reports capHeight in 1/1000 em).
        font_face = pdfmetrics.getFont("EBGaramondBold").face  # type: ignore[attr-defined]
        self._letter_cap_height_ratio = font_face.capHeight / 1000.0

        # Symbology cache for mana symbols (lazily populated from Scryfall API)
        self._symbology_cache: dict[str, str] | None = None
        # Color -> mana symbol file, resolved once per PDF (not once per label).
        self._mana_symbol_files: dict[str, str | None] = {}
        # A repeated icon is written once per PDF as a form XObject that each of
        # its labels references; an icon used once stays inline. (One stream per
        # form made 500 distinct icons ~40% bigger than inline in the page
        # stream, which deflate compresses as a whole.) Repeats are known from the
        # request: a set fills many labels in the matrix view, and a color's mana
        # symbol is on every label of that color. Icon keys (see _icon_key) of
        # those go in _svg_repeated as they're resolved; any other icon gets its
        # form on its second use. A set's icon tinted for each rarity is a
        # different icon, so a set's labels are counted per rarity.
        self._set_label_counts: defaultdict[str, Counter[str | None]] = defaultdict(Counter)
        for item in selected_sets:
            self._set_label_counts[item.get("id") or ""][item.get("rarity")] += 1
        self._color_label_counts = Counter(
            item.get("color" if view_mode == "types" else "divider_color") or ""
            for item in selected_sets
        )
        self._svg_repeated: set[str] = set()
        self._svg_drawn_once: set[str] = set()
        self._svg_forms: dict[str, str] = {}
        # Icon key -> the icon's drawing tinted for its rarity, built once per PDF.
        self._tinted_drawings: dict[str, Any] = {}

        # Performance metrics
        self.start_time: float | None = None
        self.end_time: float | None = None
        self.labels_processed = 0

    def generate(self) -> io.BytesIO:
        """
        Generate PDF with labels for all selected sets.

        Returns:
            BytesIO buffer containing PDF data
        """
        self.start_time = time.time()

        labels_per_page = self.template["labels_per_row"] * self.template["label_rows"]

        for set_data in self.selected_sets:
            if self.current_label == labels_per_page:
                logger.debug(f"Starting new page after {self.current_label} labels")
                self.canvas.showPage()
                self.current_label = 0

            if self.current_label == 0:
                self._draw_crop_marks()
            self._draw_label(set_data)
            self.current_label += 1
            self.labels_processed += 1

        # Font subsetting runs here, on shared global state (see the lock).
        with _font_subset_lock:
            self.canvas.save()
        self.buffer.seek(0)

        self.end_time = time.time()
        duration = self.end_time - self.start_time
        logger.info(
            f"PDF generation complete: {self.labels_processed} labels in {duration:.2f}s "
            f"({self.labels_processed / duration:.1f} labels/sec)"
        )

        return self.buffer

    def _draw_crop_marks(self) -> None:
        """Draw the page's crop marks (nothing when they weren't asked for)."""
        if not (self._crop_mark_segments or self._crop_mark_crosses):
            return
        self.canvas.saveState()
        self.canvas.setStrokeColorRGB(0, 0, 0)
        if self._crop_mark_segments:
            self.canvas.setLineWidth(CROP_MARK_LINE_WIDTH)
            self.canvas.lines(self._crop_mark_segments)
        if self._crop_mark_crosses:
            self.canvas.setLineWidth(CROP_MARK_CROSS_LINE_WIDTH)
            self.canvas.lines(self._crop_mark_crosses)
        self.canvas.restoreState()

    def _draw_label(self, set_data: dict) -> None:
        """
        Draw a single label for a set or card type.

        Args:
            set_data: Dictionary containing set or card type data
        """
        # Handle placeholder labels (empty slots to shift starting position)
        if set_data.get("__placeholder__"):
            logger.debug(f"Placeholder label at index {self.current_label}, leaving blank")
            return

        label_index = self.current_label
        row = label_index // self.template["labels_per_row"]
        col = label_index % self.template["labels_per_row"]

        # Calculate label position using template margins and gaps
        label_x = self.template["left_margin"] + col * (
            self.template["label_width"] + self.template["horizontal_gap"]
        )
        # Position from top: top of label = page_height - top_margin - row * (label_height + gap)
        # Then label_y (bottom) = top - label_height
        label_top = (
            self.template["page_height"]
            - self.template["top_margin"]
            - row * (self.template["label_height"] + self.template["vertical_gap"])
        )
        label_y = label_top - self.template["label_height"]

        # The content hangs label_margin_y below the label's top edge: the top
        # of the first text line (one font size above its baseline) and the top
        # of the symbols. Anchoring the baseline there instead put the text and
        # symbols above the label's edge.
        text_x = label_x + self.template["label_margin_x"]
        text_y = label_top - self.template["label_margin_y"] - FONT_SIZE_ROW1

        padding = self.padding

        # Resolve the label's text and symbols before laying them out. The set
        # symbol (sets view) keeps the top-right corner; a color's mana symbol
        # always sits on the left edge, ahead of the text.
        letter = set_data.get("letter") if self.view_mode == "sets" else None
        divider_color = set_data.get("divider_color") if self.view_mode == "sets" else None
        divider_type = set_data.get("divider_type") if self.view_mode == "sets" else None
        rarity = set_data.get("rarity") if self.view_mode == "sets" else None
        if rarity not in RARITIES:
            rarity = None

        # Shorter second lines to fall back on, in order, when line2_text won't fit.
        line2_fallbacks: list[str] = []
        if self.view_mode == "types":
            card_type = set_data.get("type", set_data.get("name", ""))
            color = set_data.get("color", "")
            line1_text = card_type
            line2_text = color or ""
            corner_symbol_file = None
            symbol_label = f"{color} {card_type}"
            mana_color = color
            corner_rarity = None
        else:
            full_set_name = set_data.get("name", "")
            line1_text = abbreviate_set_name(full_set_name)
            if divider_type:
                # A type divider names the section within the set, so it takes
                # the second line instead of the set code and release date.
                line2_text = f"{divider_color} - {divider_type}" if divider_color else divider_type
            elif rarity:
                # A rarity divider names the rarity in place of the release
                # date; with a type on the line the tinted symbol says it alone.
                line2_text = f"{set_data.get('code', '').upper()} - {RARITIES[rarity][0]}"
            else:
                set_code = set_data.get("code", "").upper()
                release_date_str = ""
                released_at = set_data.get("released_at")
                if released_at:
                    try:
                        released = datetime.strptime(released_at, "%Y-%m-%d")
                    except ValueError:
                        release_date_str = released_at
                    else:
                        release_date_str = released.strftime("%B %Y")
                        # Narrow labels can't fit "September 2024": shorten the
                        # month, then drop it, so the year stays on the label
                        # instead of being truncated.
                        line2_fallbacks = [
                            f"{set_code} - {released.strftime('%b %Y')}",
                            f"{set_code} - {released.year}",
                        ]
                line2_text = f"{set_code} - {release_date_str}"
            corner_symbol_file = self._set_symbol_file(set_data)
            symbol_label = full_set_name
            mana_color = divider_color
            corner_rarity = rarity

        symbol_area_start = (
            label_x
            + self.template["label_width"]
            - self.template["label_margin_x"]
            - self.effective_symbol_width
            - padding
        )

        # Right edge of the span still free for text. The sets view keeps the
        # corner reserved whether or not the set has an icon, so a missing icon
        # never changes where the text is truncated.
        free_edge = (
            label_x + self.template["label_width"] - self.template["label_margin_x"]
            if self.view_mode == "types"
            else symbol_area_start
        )

        # Mana symbol on the left edge; the text starts after it. Mana symbols
        # are square, so they render at the text block's height — reserving that
        # keeps the gap tight instead of padding out to the max symbol width.
        mana_symbol_file = self._mana_symbol_file(mana_color) if mana_color else None
        mana_left_x = text_x
        if mana_symbol_file:
            mana_width = min(self.effective_symbol_width, self.text_block_height)
            # On a pathologically narrow (custom) label there may be no room left
            # for text beside a symbol; drop it rather than overlap the text or
            # run off the label edge.
            if text_x + mana_width + padding < free_edge:
                text_x += mana_width + padding
            else:
                mana_symbol_file = None

        letter_x = 0.0
        letter_size = 0.0
        if letter:
            letter_size = letter_font_size(self.template["label_height"])
            letter_width = self.canvas.stringWidth(letter, "EBGaramondBold", letter_size)
            letter_x = free_edge - padding - letter_width
            if letter_x - padding > text_x:
                free_edge = letter_x - padding
            else:
                letter = None

        max_text_width = free_edge - text_x

        # Ensure max_text_width is positive
        if max_text_width <= 0:
            logger.warning(
                f"Label too narrow for text: max_width={max_text_width}, "
                f"label_width={self.template['label_width']}"
            )
            symbol_area = self.text_block_height + 10
            max_text_width = max(10, self.template["label_width"] - symbol_area - 20)

        # Fit text to available width
        fitted_name = fit_text_to_width(
            line1_text, "EBGaramondBold", FONT_SIZE_ROW1, max_text_width, self.canvas
        )
        for fallback in line2_fallbacks:
            if (
                self.canvas.stringWidth(line2_text, "SourceSansProRegular", FONT_SIZE_ROW2)
                <= max_text_width
            ):
                break
            line2_text = fallback
        fitted_line2 = fit_text_to_width(
            line2_text, "SourceSansProRegular", FONT_SIZE_ROW2, max_text_width, self.canvas
        )

        # Draw text
        self._draw_label_text(text_x, text_y, fitted_name, fitted_line2)

        # Draw the color's mana symbol on the left edge, ahead of the text.
        if mana_symbol_file:
            self._draw_symbol(mana_symbol_file, label_x, label_y, symbol_label, left_x=mana_left_x)

        # Draw the set symbol in the top-right corner.
        if corner_symbol_file:
            self._draw_symbol(
                corner_symbol_file, label_x, label_y, symbol_label, rarity=corner_rarity
            )

        # Draw the alphabet divider letter, top-aligned with the set name, left
        # of the symbol.
        if letter:
            baseline_y = letter_baseline_y(
                label_top,
                self.template["label_margin_y"],
                FONT_SIZE_ROW1,
                letter_size,
                self._letter_cap_height_ratio,
            )
            self.canvas.setFont("EBGaramondBold", letter_size)
            self.canvas.setFillColorRGB(0, 0, 0)
            self.canvas.drawString(letter_x, baseline_y, letter)

    def _draw_label_text(self, text_x: float, text_y: float, line1: str, line2: str) -> None:
        """Draw the two text lines on a label.

        Args:
            text_x: X position for text
            text_y: Y position for first line
            line1: First line text (set name or card type)
            line2: Second line text (set code/date or color)
        """
        self.canvas.setFont("EBGaramondBold", FONT_SIZE_ROW1)
        self.canvas.setFillColorRGB(0, 0, 0)
        self.canvas.drawString(text_x, text_y, line1)

        if line2:
            second_text_y = text_y - FONT_SIZE_ROW1 - 4
            self.canvas.setFont("SourceSansProRegular", FONT_SIZE_ROW2)
            self.canvas.drawString(text_x, second_text_y, line2)

    def _calculate_symbol_position(
        self,
        label_x: float,
        label_y: float,
        symbol_width: float,
        symbol_height: float,
        left_x: float | None = None,
    ) -> tuple[float, float]:
        """Calculate a symbol's position, top-aligned with the label text.

        Args:
            label_x: X position of label
            label_y: Y position of label (bottom)
            symbol_width: Width of symbol after scaling
            symbol_height: Height of symbol after scaling
            left_x: X position of the symbol's left edge. Omit to right-align
                the symbol in the label's top-right corner.

        Returns:
            Tuple of (symbol_x, symbol_y) coordinates
        """
        label_top = label_y + self.template["label_height"]
        text_top_y = label_top - self.template["label_margin_y"]
        symbol_y = text_top_y - symbol_height
        if left_x is not None:
            return left_x, symbol_y
        symbol_x = (
            label_x + self.template["label_width"] - self.template["label_margin_x"] - symbol_width
        )
        return symbol_x, symbol_y

    def _get_mana_symbol_file(self, color: str) -> str | None:
        """
        Get mana symbol file path for a color.

        Uses Scryfall's symbology API to get the correct SVG URI.

        Args:
            color: Color name (White, Blue, Black, Red, Green, Multicolor, Colorless)

        Returns:
            Path to mana symbol SVG file, or None if unavailable
        """
        symbol_code = MANA_SYMBOL_CODES.get(color)
        if not symbol_code:
            return None

        # Use cache key based on color name and symbol code to ensure correct symbol
        symbol_id = f"mana_{color.lower()}_{symbol_code.replace('{', '').replace('}', '')}"

        # Get symbol URI from Scryfall symbology API, then download/cache it.
        symbol_url = self._get_mana_symbol_uri_from_api(symbol_code, color)
        if symbol_url:
            path = download_and_cache_symbol(symbol_id, symbol_url, f"color '{color}'")
            if path:
                return path

        # Live fetch failed (symbology API down, or the SVG download failed).
        # Fall back to a previously cached copy rather than dropping the symbol
        # from the label — version-agnostic, since mana symbols rarely change.
        cached = get_cache_manager().get_symbol(symbol_id)
        if cached:
            logger.warning(f"Live mana symbol fetch failed for {color}; using cached copy")
            return cached

        logger.warning(f"Could not resolve mana symbol for {color} ({symbol_code})")
        return None

    def _set_symbol_file(self, set_data: dict) -> str | None:
        """The set's icon file, looked up once per PDF (a set can fill many labels)."""
        key = set_data.get("id") or ""
        if key not in self._set_symbol_files:
            symbol_file = get_symbol_file(set_data)
            self._set_symbol_files[key] = symbol_file
            if symbol_file:
                for rarity, count in self._set_label_counts[key].items():
                    if count > 1:
                        self._svg_repeated.add(_icon_key(symbol_file, rarity))
        return self._set_symbol_files[key]

    def _mana_symbol_file(self, color: str) -> str | None:
        """The color's mana symbol file, looked up once per PDF.

        A types PDF has a label per type, and each lookup can mean a symbology
        fetch and an SVG download if the file is missing, so a 490-label PDF
        must not do it 490 times.
        """
        if color not in self._mana_symbol_files:
            symbol_file = self._get_mana_symbol_file(color)
            self._mana_symbol_files[color] = symbol_file
            if symbol_file and self._color_label_counts[color] > 1:
                self._svg_repeated.add(symbol_file)
        return self._mana_symbol_files[color]

    def _get_scryfall_client(self) -> ScryfallClient:
        """The process-wide Scryfall client used for the symbology fetch."""
        return get_scryfall_client()

    def _get_mana_symbol_uri_from_api(self, symbol_code: str, color: str) -> str | None:
        """
        Get mana symbol SVG URI from Scryfall symbology API.

        Uses the official Scryfall symbology API as documented at:
        https://scryfall.com/docs/api/card-symbols

        Args:
            symbol_code: Symbol code (e.g., "{W}", "{U}", "{B}")
            color: Color name for logging

        Returns:
            SVG URI string or None if not found
        """
        # Fetch symbology once per generator; memoize {} on failure so the other
        # colors skip the API (and its timeout) and go straight to the fallback.
        if self._symbology_cache is None:
            try:
                self._symbology_cache = self._get_scryfall_client().fetch_symbology()
            except Exception as e:
                logger.error(f"Error fetching symbology API: {e}")
                self._symbology_cache = {}

        # Look up the symbol
        if self._symbology_cache and symbol_code in self._symbology_cache:
            return self._symbology_cache[symbol_code]

        logger.warning(f"Symbol code '{symbol_code}' for {color} not found in symbology cache")
        return None

    def _draw_symbol(
        self,
        local_file: str,
        label_x: float,
        label_y: float,
        set_name: str,
        left_x: float | None = None,
        rarity: str | None = None,
    ) -> None:
        """
        Draw a symbol on a label.

        Args:
            local_file: Path to symbol file
            label_x: X position of label
            label_y: Y position of label
            set_name: Name of set for logging
            left_x: X position of the symbol's left edge. Omit to place the
                symbol in the label's top-right corner.
            rarity: A ``RARITIES`` key to tint the symbol in that rarity's
                color, or None to draw it as it is.
        """
        self._draw_svg_symbol(
            local_file, label_x, label_y, self.text_block_height, set_name, left_x, rarity
        )

    def _draw_svg_symbol(
        self,
        local_file: str,
        label_x: float,
        label_y: float,
        target_height: float,
        set_name: str,
        left_x: float | None = None,
        rarity: str | None = None,
    ) -> None:
        """
        Draw SVG symbol on label with lazy loading and caching.

        Args:
            local_file: Path to SVG file
            label_x: X position of label
            label_y: Y position of label
            target_height: Target height for symbol
            set_name: Name of set for logging
            left_x: X position of the symbol's left edge (None = top-right corner)
            rarity: A ``RARITIES`` key to tint the symbol for, or None
        """
        # Use cached drawing if available (lazy loading optimization)
        cache_key = _svg_cache_key(local_file)
        drawing = self._get_cached_svg_drawing(cache_key) if cache_key else None
        if drawing is None:
            try:
                drawing = svg2rlg(local_file)
                if drawing is not None and cache_key:
                    self._cache_svg_drawing(cache_key, drawing)
            except Exception as e:
                logger.error(f"Error converting SVG to drawing for set '{set_name}': {e}")
                return

        if drawing is None:
            return

        icon_key = _icon_key(local_file, rarity)
        if rarity:
            tinted = self._tinted_drawings.get(icon_key)
            if tinted is None:
                tinted = _tinted(drawing, HexColor(RARITIES[rarity][1]))
                self._tinted_drawings[icon_key] = tinted
            drawing = tinted

        # Size the symbol in the drawing's OWN coordinate space — that is what
        # renderPDF.draw() renders in. The file viewBox is the wrong reference
        # whenever svglib's drawing coordinates differ from it: svglib 2.0
        # rescales coordinates (px -> pt), and any SVG whose width/height attrs
        # differ from its viewBox already decouples the two. Scaling by the
        # viewBox there mis-sizes the symbol (~25% too small on svglib >= 2).
        intrinsic_width = drawing.width
        intrinsic_height = drawing.height
        if intrinsic_width <= 0 or intrinsic_height <= 0:
            # Fallbacks for drawings that don't report a usable size: the tight
            # content bounds, then the file viewBox.
            try:
                bounds = drawing.getBounds()
                intrinsic_width = bounds[2] - bounds[0]
                intrinsic_height = bounds[3] - bounds[1]
            except Exception as e:
                logger.error(f"Error getting bounds from drawing for set '{set_name}': {e}")
                intrinsic_width = intrinsic_height = 0
            if intrinsic_width <= 0 or intrinsic_height <= 0:
                dimensions = get_svg_intrinsic_dimensions(local_file)
                if dimensions:
                    intrinsic_width, intrinsic_height = dimensions

        if intrinsic_width <= 0:
            intrinsic_width = 1
        if intrinsic_height <= 0:
            intrinsic_height = 1

        # Calculate scale
        scale_from_height = target_height / intrinsic_height
        scale_from_width = self.effective_symbol_width / intrinsic_width
        scale_factor = min(scale_from_height, scale_from_width)
        scaled_symbol_height = intrinsic_height * scale_factor
        scaled_width = intrinsic_width * scale_factor

        symbol_x, symbol_y = self._calculate_symbol_position(
            label_x, label_y, scaled_width, scaled_symbol_height, left_x
        )

        # Defining a form mid-page is safe: ReportLab sets the page's drawing
        # aside and restores it (stream and canvas state) at endForm().
        form_name = self._svg_form(icon_key, drawing, set_name)

        logger.debug(f"Drawing SVG symbol at ({symbol_x}, {symbol_y})")
        self.canvas.saveState()
        self.canvas.translate(symbol_x, symbol_y)
        self.canvas.scale(scale_factor, scale_factor)
        if form_name is None:
            self._draw_svg_at_origin(drawing, self._content_box(drawing, set_name))
        else:
            self.canvas.doForm(form_name)
        self.canvas.restoreState()

    @staticmethod
    def _content_box(drawing: Any, set_name: str) -> tuple[float, float, float, float] | None:
        """The drawing's content bounds as (x, y, width, height), or None if unavailable."""
        try:
            x0, y0, x1, y1 = drawing.getBounds()
        except Exception as e:
            logger.error(f"Error translating drawing for set '{set_name}': {e}")
            return None
        return x0, y0, x1 - x0, y1 - y0

    def _draw_svg_at_origin(
        self, drawing: Any, box: tuple[float, float, float, float] | None
    ) -> None:
        """Draw ``drawing`` at its own scale with its content's lower-left at the origin."""
        if box is not None:
            self.canvas.translate(-box[0], -box[1])
        renderPDF.draw(drawing, self.canvas, 0, 0)

    def _svg_form(self, icon_key: str, drawing: Any, set_name: str) -> str | None:
        """The form XObject for a repeated icon, or None to draw this one inline.

        The form is written into the PDF on first use of an icon known to repeat,
        else on its second use. It holds the drawing as ``_draw_svg_at_origin``
        draws it, so placing it is translate + scale + ``Do``. ``icon_key`` (see
        _icon_key) tells a set's tinted icons apart from each other.
        """
        form_name = self._svg_forms.get(icon_key)
        if form_name is not None:
            return form_name
        if icon_key not in self._svg_repeated and icon_key not in self._svg_drawn_once:
            self._svg_drawn_once.add(icon_key)
            return None

        box = self._content_box(drawing, set_name)
        width, height = (box[2], box[3]) if box else (drawing.width, drawing.height)
        # A form's BBox clips what it draws; the default (the page) is too small
        # for a drawing in px units. Size it from the content, with a margin all
        # round for stroke widths, which getBounds() leaves out.
        pad = math.ceil(max(width, height, 1))
        form_name = f"icon{len(self._svg_forms)}"
        self.canvas.beginForm(form_name, -pad, -pad, width + pad, height + pad)
        self._draw_svg_at_origin(drawing, box)
        self.canvas.endForm()
        self._svg_forms[icon_key] = form_name
        return form_name

    def _get_cached_svg_drawing(self, key: _SvgCacheKey):
        """The cached drawing for ``key`` (path, mtime), or None; marks it recently used."""
        with _svg_drawing_cache_lock:
            if key in _svg_drawing_cache:
                _svg_drawing_cache.move_to_end(key)
                return _svg_drawing_cache[key]
            return None

    def _cache_svg_drawing(self, key: _SvgCacheKey, drawing: Any) -> None:
        """Cache a parsed drawing, evicting the least recently used one when full."""
        with _svg_drawing_cache_lock:
            if key in _svg_drawing_cache:
                # Another thread parsed it first; keep one copy.
                _svg_drawing_cache.move_to_end(key)
                return
            if len(_svg_drawing_cache) >= _cache_max_size:
                _svg_drawing_cache.popitem(last=False)
            _svg_drawing_cache[key] = drawing
