"""PDF generation service for MTG Label Generator."""

import io
import math
import os
import threading
import time
from collections import Counter, OrderedDict
from datetime import datetime
from pathlib import Path
from typing import Any

from pypdf import PdfReader, PdfWriter
from reportlab.graphics import renderPDF
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from svglib.svglib import svg2rlg

from src.cache.cache_manager import get_cache_manager
from src.config import (
    CURRENT_LABEL_TEMPLATE,
    FONT_EB_GARAMOND_BOLD,
    FONT_SIZE_ROW1,
    FONT_SIZE_ROW2,
    FONT_SOURCE_SANS_PRO_REGULAR,
    LABEL_TEMPLATES,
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
from src.services.scryfall_client import ScryfallClient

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

# One Scryfall client (and HTTP session) for every types-view PDF's symbology
# lookup; the symbology itself is cached by the shared cache manager.
_scryfall_client: ScryfallClient | None = None
_scryfall_client_lock = threading.Lock()


def _svg_cache_key(file_path: str) -> _SvgCacheKey | None:
    try:
        return (file_path, os.stat(file_path).st_mtime_ns)
    except OSError:
        return None


# Register fonts (should be done once at module import)
try:
    pdfmetrics.registerFont(TTFont("EBGaramondBold", FONT_EB_GARAMOND_BOLD))
except Exception:
    logger.warning(f"Could not register font {FONT_EB_GARAMOND_BOLD}")

try:
    pdfmetrics.registerFont(TTFont("SourceSansProRegular", FONT_SOURCE_SANS_PRO_REGULAR))
except Exception:
    logger.warning(f"Could not register font {FONT_SOURCE_SANS_PRO_REGULAR}")


# Registered fonts live in ReportLab's process-global registry, so every
# PDFGenerator shares one TTFont and one TTFontFace. That face carries a single
# byte cursor which its parser seeks while subsetting glyphs, and subsetting
# happens at save() time — so two canvases saving at once interleave their
# seeks and read each other's garbage, surfacing as IndexError/KeyError deep in
# reportlab.pdfbase.ttfonts. It is rare but real: it has failed both the
# concurrency tests and, in the same way, the live PDF endpoint under load.
# Serializing just the save keeps the expensive part — drawing — parallel.
_font_subset_lock = threading.Lock()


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
        template_path: str | None = None,
        view_mode: str = "sets",
        template_config: dict[str, float] | None = None,
    ) -> None:
        """
        Initialize PDFGenerator with selected sets or card types.

        Args:
            selected_sets: List of set/card type dictionaries to generate labels for
            template_name: Name of label template to use (defaults to CURRENT_LABEL_TEMPLATE)
            template_path: Optional path to template PDF file for debugging overlay
            view_mode: View mode - "sets" or "types" (default: "sets")
            template_config: Optional custom template dimensions dict (all values in points).
                When provided, used directly instead of looking up from LABEL_TEMPLATES.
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
        self.template_path = template_path
        self.buffer = io.BytesIO()
        self.canvas = canvas.Canvas(
            self.buffer, pagesize=(self.template["page_width"], self.template["page_height"])
        )
        self.current_label = 0
        # Set id -> icon file, resolved once per PDF however many labels a set gets.
        self._set_symbol_files: dict[str, str | None] = {}
        self.text_block_height = FONT_SIZE_ROW1 + FONT_SIZE_ROW2 + 4
        self.SYMBOL_AREA_WIDTH = self.text_block_height + 10
        # Initialize effective symbol width (will be recalculated in _draw_label for narrow labels)
        self.effective_symbol_width = SET_SYMBOL_MAX_WIDTH

        # Symbology cache for mana symbols (lazily populated from Scryfall API)
        self._symbology_cache: dict[str, str] | None = None
        # Scryfall client for the symbology fetch (lazily created; only the
        # "types" view needs it), reused across colors within one generation.
        # Color -> mana symbol file, resolved once per PDF (not once per label).
        self._mana_symbol_files: dict[str, str | None] = {}
        # A repeated icon is written once per PDF as a form XObject that each of
        # its labels references; an icon used once stays inline. (One stream per
        # form made 500 distinct icons ~40% bigger than inline in the page
        # stream, which deflate compresses as a whole.) Repeats are known from the
        # request: a set fills many labels in the matrix view, and a color's mana
        # symbol is on every label of that color. Files of those keys go in
        # _svg_repeated as they're resolved; any other icon gets its form on its
        # second use.
        self._set_label_counts = Counter(item.get("id") or "" for item in selected_sets)
        self._color_label_counts = Counter(
            item.get("color" if view_mode == "types" else "divider_color") or ""
            for item in selected_sets
        )
        self._svg_repeated: set[str] = set()
        self._svg_drawn_once: set[str] = set()
        self._svg_forms: dict[str, str] = {}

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

        if self.template_path:
            return self._merge_with_template()

        return self.buffer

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

        # Debug logging for first row to diagnose positioning issues
        if row == 0:
            logger.debug(
                f"Row 0 positioning: label_index={label_index}, "
                f"label_top={label_top:.2f}, label_y={label_y:.2f}, "
                f"top_margin={self.template['top_margin']:.2f}, "
                f"page_height={self.template['page_height']:.2f}, "
                f"distance_from_top={self.template['page_height'] - label_top:.2f}"
            )

        # Align text to the very top of the label
        # Use label_top directly to ensure text is inside the label, not on the border
        text_x = label_x + self.template["label_margin_x"]
        text_y = label_top - self.template["label_margin_y"]

        # Calculate available width for text (label width minus margins and symbol space)
        # Symbol is positioned at top-right, so reserve space for max symbol width plus padding
        # For narrow labels (< 60pt), use a smaller symbol to fit text
        if self.template["label_width"] >= 60:
            self.effective_symbol_width = SET_SYMBOL_MAX_WIDTH
            padding = 5
        else:
            # Narrow labels - use smaller symbol (40% of width)
            self.effective_symbol_width = min(
                SET_SYMBOL_MAX_WIDTH, self.template["label_width"] * 0.4
            )
            padding = 3

        # Resolve the label's text and symbols before laying them out. The set
        # symbol (sets view) keeps the top-right corner; a color's mana symbol
        # always sits on the left edge, ahead of the text.
        letter = set_data.get("letter") if self.view_mode == "sets" else None
        divider_color = set_data.get("divider_color") if self.view_mode == "sets" else None
        divider_type = set_data.get("divider_type") if self.view_mode == "sets" else None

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
        else:
            full_set_name = set_data.get("name", "")
            line1_text = abbreviate_set_name(full_set_name)
            if divider_type:
                # A type divider names the section within the set, so it takes
                # the second line instead of the set code and release date.
                line2_text = f"{divider_color} - {divider_type}" if divider_color else divider_type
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
                f"label_width={self.template['label_width']}, "
                f"symbol_area={self.SYMBOL_AREA_WIDTH}"
            )
            max_text_width = max(10, self.template["label_width"] - self.SYMBOL_AREA_WIDTH - 20)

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
            self._draw_symbol(corner_symbol_file, label_x, label_y, symbol_label)

        # Draw the alphabet divider letter, top-aligned with the set name, left
        # of the symbol. capHeight is reported in 1/1000 em units by ReportLab.
        if letter:
            font_face = pdfmetrics.getFont("EBGaramondBold").face  # type: ignore[attr-defined]
            cap_height_ratio = font_face.capHeight / 1000.0
            baseline_y = letter_baseline_y(
                label_top,
                self.template["label_margin_y"],
                FONT_SIZE_ROW1,
                letter_size,
                cap_height_ratio,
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
        text_y_pos = label_top - self.template["label_margin_y"]
        text_top_y = text_y_pos + FONT_SIZE_ROW1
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
        # Map color names to Scryfall mana symbol codes
        # These are the symbol codes used in mana costs
        color_to_symbol = {
            "White": "{W}",
            "Blue": "{U}",
            "Black": "{B}",
            "Red": "{R}",
            "Green": "{G}",
            "Multicolor": "{PW}",  # Use PW symbol for multicolor
            "Colorless": "{C}",
        }

        symbol_code = color_to_symbol.get(color)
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
            if symbol_file and self._set_label_counts[key] > 1:
                self._svg_repeated.add(symbol_file)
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
        global _scryfall_client
        with _scryfall_client_lock:
            if _scryfall_client is None:
                _scryfall_client = ScryfallClient()
            return _scryfall_client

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

        # Special handling for multicolor - use PW symbol
        if color == "Multicolor":
            # Try PW symbol (as requested)
            if self._symbology_cache and "{PW}" in self._symbology_cache:
                logger.debug("Using {PW} symbol for multicolor")
                return self._symbology_cache["{PW}"]
            # If PW symbol is not available, log warning and return None
            logger.warning("PW symbol not found in symbology cache for multicolor")

        logger.warning(f"Symbol code '{symbol_code}' not found in symbology cache")
        return None

    def _draw_symbol(
        self,
        local_file: str,
        label_x: float,
        label_y: float,
        set_name: str,
        left_x: float | None = None,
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
        """
        target_symbol_height = self.text_block_height

        if local_file.lower().endswith(".svg"):
            self._draw_svg_symbol(
                local_file, label_x, label_y, target_symbol_height, set_name, left_x
            )
        else:
            self._draw_raster_symbol(local_file, label_x, label_y, target_symbol_height, left_x)

    def _draw_svg_symbol(
        self,
        local_file: str,
        label_x: float,
        label_y: float,
        target_height: float,
        set_name: str,
        left_x: float | None = None,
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
        form_name = self._svg_form(local_file, drawing, set_name)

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

    def _svg_form(self, local_file: str, drawing: Any, set_name: str) -> str | None:
        """The form XObject for a repeated icon, or None to draw this one inline.

        The form is written into the PDF on first use of an icon known to repeat,
        else on its second use. It holds the drawing as ``_draw_svg_at_origin``
        draws it, so placing it is translate + scale + ``Do``.
        """
        form_name = self._svg_forms.get(local_file)
        if form_name is not None:
            return form_name
        if local_file not in self._svg_repeated and local_file not in self._svg_drawn_once:
            self._svg_drawn_once.add(local_file)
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
        self._svg_forms[local_file] = form_name
        return form_name

    def _draw_raster_symbol(
        self,
        local_file: str,
        label_x: float,
        label_y: float,
        target_height: float,
        left_x: float | None = None,
    ) -> None:
        """
        Draw raster image symbol on label.

        Args:
            local_file: Path to image file
            label_x: X position of label
            label_y: Y position of label
            target_height: Target height for symbol
            left_x: X position of the symbol's left edge (None = top-right corner)
        """
        try:
            image_reader = ImageReader(local_file)
            symbol_width = min(target_height, self.effective_symbol_width)
            symbol_height = symbol_width

            symbol_x, symbol_y = self._calculate_symbol_position(
                label_x, label_y, symbol_width, symbol_height, left_x
            )

            logger.debug(
                f"Drawing raster symbol at ({symbol_x}, {symbol_y}) "
                f"with size {symbol_width}x{symbol_height}"
            )

            self.canvas.drawImage(
                image_reader,
                symbol_x,
                symbol_y,
                width=symbol_width,
                height=symbol_height,
                preserveAspectRatio=True,
                mask="auto",
            )
            # ImageReader handles cleanup automatically
        except Exception as e:
            logger.error(f"Error drawing raster symbol: {e}")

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

    def _merge_with_template(self) -> io.BytesIO:
        """
        Merge generated labels PDF with template PDF for debugging.

        The template PDF is used as the background, and labels are overlaid on top.

        Returns:
            BytesIO buffer containing merged PDF data
        """
        if self.template_path is None:
            self.buffer.seek(0)
            return self.buffer

        try:
            template_file = Path(self.template_path)
            if not template_file.exists():
                logger.warning(
                    f"Template PDF not found: {self.template_path}, "
                    "returning labels without template"
                )
                self.buffer.seek(0)
                return self.buffer

            logger.info(f"Merging labels with template PDF: {self.template_path}")

            # Read the template PDF
            template_reader = PdfReader(str(template_file))
            labels_reader = PdfReader(self.buffer)

            # Verify page dimensions match
            if len(template_reader.pages) > 0 and len(labels_reader.pages) > 0:
                template_page = template_reader.pages[0]
                labels_page = labels_reader.pages[0]
                template_mediabox = template_page.mediabox
                labels_mediabox = labels_page.mediabox

                template_width = float(template_mediabox.width)
                template_height = float(template_mediabox.height)
                labels_width = float(labels_mediabox.width)
                labels_height = float(labels_mediabox.height)

                logger.debug(
                    f"Template dimensions: {template_width}x{template_height}, "
                    f"Labels dimensions: {labels_width}x{labels_height}"
                )

                # Warn if dimensions don't match
                width_diff = abs(template_width - labels_width)
                height_diff = abs(template_height - labels_height)
                if width_diff > 1 or height_diff > 1:
                    logger.warning(
                        f"Page dimensions mismatch: template ({template_width}x{template_height}) "
                        f"vs labels ({labels_width}x{labels_height}). "
                        "Labels may not align correctly."
                    )

            # Create output PDF writer
            output_writer = PdfWriter()

            # Get number of pages needed
            labels_per_page = self.template["labels_per_row"] * self.template["label_rows"]
            total_pages_needed = (len(self.selected_sets) + labels_per_page - 1) // labels_per_page

            # Merge each page
            for page_num in range(int(total_pages_needed)):
                # Get corresponding labels page first
                if page_num >= len(labels_reader.pages):
                    # No more label pages, just use template
                    if page_num < len(template_reader.pages):
                        template_page = template_reader.pages[page_num]
                    elif len(template_reader.pages) > 0:
                        # Clone the last template page for reuse
                        temp_writer = PdfWriter()
                        temp_writer.add_page(template_reader.pages[-1])
                        temp_buffer = io.BytesIO()
                        temp_writer.write(temp_buffer)
                        temp_buffer.seek(0)
                        temp_reader = PdfReader(temp_buffer)
                        template_page = temp_reader.pages[0]
                    else:
                        logger.warning("Template PDF has no pages, skipping merge")
                        self.buffer.seek(0)
                        return self.buffer
                    output_writer.add_page(template_page)
                    continue

                labels_page = labels_reader.pages[page_num]

                # Use template page if available, otherwise create blank page
                if page_num < len(template_reader.pages):
                    source_template_page = template_reader.pages[page_num]
                else:
                    # If template has fewer pages, use the last template page
                    if len(template_reader.pages) > 0:
                        source_template_page = template_reader.pages[-1]
                    else:
                        logger.warning("Template PDF has no pages, skipping merge")
                        self.buffer.seek(0)
                        return self.buffer

                # Create a copy of the template page to avoid modifying the original
                # This is critical when reusing the same template page for multiple pages
                # We clone by writing to a temp buffer and reading back
                temp_writer = PdfWriter()
                temp_writer.add_page(source_template_page)
                temp_buffer = io.BytesIO()
                temp_writer.write(temp_buffer)
                temp_buffer.seek(0)
                temp_reader = PdfReader(temp_buffer)
                template_page = temp_reader.pages[0]

                # Merge: template as background, labels on top
                # Use expand=False to prevent scaling issues
                template_page.merge_page(labels_page, expand=False)
                output_writer.add_page(template_page)

            # Write merged PDF to buffer
            merged_buffer = io.BytesIO()
            output_writer.write(merged_buffer)
            merged_buffer.seek(0)

            logger.info(f"Successfully merged {total_pages_needed} pages with template")
            return merged_buffer

        except Exception as e:
            logger.error(f"Error merging with template: {e}", exc_info=True)
            # Return labels without template on error
            self.buffer.seek(0)
            return self.buffer
