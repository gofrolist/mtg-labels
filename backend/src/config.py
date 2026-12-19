"""Centralized configuration management for MTG Label Generator.

This module provides configuration management with environment variable support,
logging setup, and application settings.
"""

import logging
import os
from pathlib import Path

# Determine backend directory (where this config file is located)
# config.py is in backend/src/, so backend root is 2 levels up
_BACKEND_ROOT = Path(__file__).parent.parent.resolve()
_PROJECT_ROOT = _BACKEND_ROOT.parent.resolve()

# --- CORS Configuration ---
# Default CORS origins for development and production
# Includes localhost for development and Vercel frontend URL for production
# Override with CORS_ORIGINS environment variable if needed
_DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173,"
    "http://localhost:3000,"
    "http://localhost:8080,"
    "https://mtg-labels.vercel.app"
)
CORS_ORIGINS_STR = os.getenv("CORS_ORIGINS", _DEFAULT_CORS_ORIGINS)
CORS_ORIGINS = [origin.strip() for origin in CORS_ORIGINS_STR.split(",") if origin.strip()]

# --- Frontend Redirect Configuration ---
# URL to redirect root path (/) to when frontend is hosted separately (e.g., on Vercel)
# Set this to your Vercel deployment URL in production
VERCEL_FRONTEND_URL = os.getenv("VERCEL_FRONTEND_URL", "https://mtg-labels.vercel.app")

# --- Error Reporting ---
# Sentry project DSN (a Fly secret in production). Unset: errors are only logged.
SENTRY_DSN = os.getenv("SENTRY_DSN", "")
# Fly sets FLY_APP_NAME on its machines.
SENTRY_ENVIRONMENT = os.getenv(
    "SENTRY_ENVIRONMENT", "production" if os.getenv("FLY_APP_NAME") else "development"
)

# --- Abbreviation Mapping ---
ABBREVIATION_MAP = {
    "Adventures in the Forgotten Realms Minigames": "Forgotten Realms Minigames",
    "Adventures in the Forgotten Realms": "Forgotten Realms",
    "Angels: They're Just Like Us but Cooler and with Wings": "Angels: They're Just Like Us",
    "Archenemy: Nicol Bolas Schemes": "Archenemy: Bolas Schemes",
    "Commander Anthology Volume II": "Commander Anthology II",
    "Commander Legends: Battle for Baldur's Gate": "CMDR Legends: Baldur's Gate",
    "Crimson Vow Commander": "CMDR Crimson Vow",
    "Dominaria United Commander": "CMDR Dominaria United",
    "Duel Decks Anthology: Divine vs. Demonic": "DDA: Divine vs. Demonic",
    "Duel Decks Anthology: Elves vs. Goblins": "DDA: Elves vs. Goblins",
    "Duel Decks Anthology: Garruk vs. Liliana": "DDA: Garruk vs. Liliana",
    "Duel Decks Anthology: Jace vs. Chandra": "DDA: Jace vs. Chandra",
    "Duel Decks: Ajani vs. Nicol Bolas": "DD: Ajani vs. Nicol Bolas",
    "Duel Decks: Blessed vs. Cursed": "DD: Blessed vs. Cursed",
    "Duel Decks: Divine vs. Demonic": "DD: Divine vs. Demonic",
    "Duel Decks: Elspeth vs. Kiora": "DD: Elspeth vs. Kiora",
    "Duel Decks: Elspeth vs. Tezzeret": "DD: Elspeth vs. Tezzeret",
    "Duel Decks: Elves vs. Goblins": "DD: Elves vs. Goblins",
    "Duel Decks: Elves vs. Inventors": "DD: Elves vs. Inventors",
    "Duel Decks: Garruk vs. Liliana": "DD: Garruk vs. Liliana",
    "Duel Decks: Heroes vs. Monsters": "DD: Heroes vs. Monsters",
    "Duel Decks: Jace vs. Chandra": "DD: Jace vs. Chandra",
    "Duel Decks: Knights vs. Dragons": "DD: Knights vs. Dragons",
    "Duel Decks: Merfolk vs. Goblins": "DD: Merfolk vs. Goblins",
    "Duel Decks: Nissa vs. Ob Nixilis": "DD: Nissa vs. Ob Nixilis",
    "Duel Decks: Phyrexia vs. the Coalition": "DD: Phyrexia vs. Coalition",
    "Duel Decks: Speed vs. Cunning": "DD: Speed vs. Cunning",
    "Duel Decks: Zendikar vs. Eldrazi": "DD: Zendikar vs. Eldrazi",
    "Forgotten Realms Commander": "CMDR Forgotten Realms",
    "Fourth Edition Foreign Black Border": "Fourth Edition FBB",
    "Global Series Jiang Yanggu & Mu Yanling": "Jiang Yanggu & Mu Yanling",
    "Innistrad: Crimson Vow Minigames": "Crimson Vow Minigames",
    "Introductory Two-Player Set": "Intro Two-Player Set",
    "Kaldheim Commander": "CMDR Kaldheim",
    "March of the Machine Commander": "CMDR March of the Machine",
    "March of the Machine: The Aftermath": "March of the Machine: Aftermath",
    "Midnight Hunt Commander": "CMDR Midnight Hunt",
    "Mystery Booster Playtest Cards 2019": "MB Playtest Cards 2019",
    "Mystery Booster Playtest Cards 2021": "MB Playtest Cards 2021",
    "Mystery Booster Playtest Cards": "Mystery Booster Playtest",
    "Mystery Booster Retail Edition Foils": "Mystery Booster Retail Foils",
    "Neon Dynasty Commander": "CMDR Neon Dynasty",
    "New Capenna Commander": "CMDR New Capenna",
    "Phyrexia: All Will Be One Commander": "CMDR Phyrexia: One",
    "Planechase Anthology Planes": "Planechase Anth. Planes",
    "Premium Deck Series: Fire and Lightning": "PD: Fire & Lightning",
    "Premium Deck Series: Graveborn": "Premium Deck Graveborn",
    "Premium Deck Series: Slivers": "Premium Deck Slivers",
    "Starter Commander Decks": "CMDR Starter Decks",
    "Strixhaven: School of Mages Minigames": "Strixhaven Minigames",
    "Tales of Middle-earth Commander": "CMDR The Lord of the Rings",
    "The Brothers' War Commander": "CMDR The Brothers' War",
    "The Brothers' War Retro Artifacts": "The Brothers' War Retro",
    "The Lord of the Rings: Tales of Middle-earth": "The Lord of the Rings",
    "The Lost Caverns of Ixalan Commander": "CMDR Lost Caverns of Ixalan",
    "Warhammer 40,000 Commander": "CMDR Warhammer 40K",
    "Wilds of Eldraine Commander": "CMDR Wilds of Eldraine",
    "World Championship Decks 1997": "World Championship 1997",
    "World Championship Decks 1998": "World Championship 1998",
    "World Championship Decks 1999": "World Championship 1999",
    "World Championship Decks 2000": "World Championship 2000",
    "World Championship Decks 2001": "World Championship 2001",
    "World Championship Decks 2002": "World Championship 2002",
    "World Championship Decks 2003": "World Championship 2003",
    "World Championship Decks 2004": "World Championship 2004",
    "Zendikar Rising Commander": "CMDR Zendikar Rising",
    "Murders at Karlov Manor Commander": "CMDR Murders at Karlov Manor",
    "Outlaws of Thunder Junction Commander": "CMDR Outlaws of Thunder Junction",
    "Modern Horizons 3 Commander": "CMDR Modern Horizons 3",
    "Bloomburrow Commander": "CMDR Bloomburrow",
    "Duskmourn: House of Horror Commander": "CMDR Duskmourn: House of Horror",
    "Aetherdrift Commander": "CMDR Aetherdrift",
    "Tarkir: Dragonstorm Commander": "CMDR Tarkir: Dragonstorm",
    "Final Fantasy Commander": "CMDR Final Fantasy",
    "Edge of Eternities Commander": "CMDR Edge of Eternities",
}
MAX_SET_NAME_LENGTH = int(os.getenv("MAX_SET_NAME_LENGTH", "32"))

# --- Font Sizes for PDF Generation ---
# For full set name (EB Garamond Bold)
FONT_SIZE_ROW1 = int(os.getenv("FONT_SIZE_ROW1", "11"))
# For set code and release date (Source Sans Pro Regular)
FONT_SIZE_ROW2 = int(os.getenv("FONT_SIZE_ROW2", "10"))

# --- Font Files ---
# Fonts are in backend/fonts/
_DEFAULT_FONT_EB_GARAMOND_BOLD = str(_BACKEND_ROOT / "fonts" / "EBGaramond-Bold.ttf")
_DEFAULT_FONT_SOURCE_SANS_PRO_REGULAR = str(_BACKEND_ROOT / "fonts" / "SourceSansPro-Regular.ttf")
FONT_EB_GARAMOND_BOLD = os.getenv("FONT_EB_GARAMOND_BOLD", _DEFAULT_FONT_EB_GARAMOND_BOLD)
FONT_SOURCE_SANS_PRO_REGULAR = os.getenv(
    "FONT_SOURCE_SANS_PRO_REGULAR", _DEFAULT_FONT_SOURCE_SANS_PRO_REGULAR
)

# --- Label Templates Configuration ---
# All dimensions are in points (1 inch = 72 points)
# The grid (top_margin, label size, gaps) is where the sheet's labels are; crop
# marks are drawn on it. label_margin_y is how far below a label's top edge its
# content (the set name's line and the symbols) starts, and positions the
# content within the label. Presets used to push top_margin down instead, while
# the content hung above the label's edge; their label_margin_y now carries
# that offset, so each preset prints its content exactly where it did.
LABEL_TEMPLATES: dict[str, dict[str, float]] = {
    "avery5160": {
        "page_width": 612,  # 8.5 inches
        "page_height": 792,  # 11 inches
        "labels_per_row": 3,
        "label_rows": 10,
        "label_width": 189,  # 2.625 inches (approx)
        "label_height": 72,  # 1 inch (approx)
        "label_margin_x": 0.1 * 72,  # 0.1 inch
        "label_margin_y": 8,  # label top to content top
        "left_margin": 13.5,  # Avery-suggested left margin
        "top_margin": 36,  # labels centred on the page
        "horizontal_gap": 9,  # gap between columns
        "vertical_gap": 0,  # gap between rows (if any)
    },
    "avery64x30-r": {
        "page_width": 595.2,  # A4 width
        "page_height": 841.8,  # A4 height
        "labels_per_row": 3,
        "label_rows": 9,  # 3 columns x 9 rows = 27 labels
        "label_width": 181.417,  # 64mm = 181.417 points
        "label_height": 85.039,  # 30mm = 85.039 points
        "label_margin_x": 0.1 * 72,  # 0.1 inch internal margin
        "label_margin_y": 3.845,  # label top to content top
        "left_margin": 20.551,  # 7.25mm = 20.551 points (Avery spec)
        "top_margin": 38.224,  # labels centred on the page
        "horizontal_gap": 7.087,  # 2.5mm = 7.087 points (gap between columns)
        "vertical_gap": 0,  # 0mm - labels touch vertically (Avery spec)
    },
    "averyl7160": {
        "page_width": 595.2,  # A4 width
        "page_height": 841.8,  # A4 height
        "labels_per_row": 3,
        "label_rows": 7,  # 3 columns x 7 rows = 21 labels
        "label_width": 180.0,  # 63.5mm = 180.0 points
        "label_height": 108.75,  # 38.1mm = 108.7 points
        "label_margin_x": 0.1 * 72,  # 0.1 inch internal margin
        "label_margin_y": 7.925,  # label top to content top
        "left_margin": 20.551,  # 7.25mm = 20.551 points (Avery L7160 spec)
        "top_margin": 40.275,  # labels centred on the page
        "horizontal_gap": 7.087,  # 2.5mm = 7.087 points (Avery L7160 spec)
        "vertical_gap": 0,  # 1mm - labels touch vertically (Avery L7160 spec)
    },
    "averyl7157": {
        "page_width": 595.2,  # A4 width
        "page_height": 841.8,  # A4 height
        "labels_per_row": 3,
        "label_rows": 11,  # 3 columns x 11 rows = 33 labels
        "label_width": 181.417,  # 64mm = 181.417 points
        "label_height": 69.75,  # 24.3mm = 68.787 points
        "label_margin_x": 0.1 * 72,  # 0.1 inch internal margin
        "label_margin_y": 6.425,  # label top to content top
        "left_margin": 20.551,  # 7.25mm = 20.551 points (Avery spec)
        "top_margin": 37.275,  # labels centred on the page
        "horizontal_gap": 7.087,  # 2.5mm = 7.087 points (gap between columns)
        "vertical_gap": 0,  # 0mm - labels touch vertically (Avery spec)
    },
    "averyj8158": {
        "page_width": 595.2,  # A4 width
        "page_height": 841.8,  # A4 height
        "labels_per_row": 3,
        "label_rows": 10,  # 3 columns x 10 rows = 30 labels
        "label_width": 181.417,  # 64mm = 181.417 points
        "label_height": 76.5,  # 26.99mm (the sheet spec says 26.7mm = 75.59 points)
        "label_margin_x": 0.1 * 72,  # 0.1 inch internal margin
        "label_margin_y": 5.3,  # label top to content top
        "left_margin": 20.551,  # 7.25mm = 20.551 points (Avery spec)
        "top_margin": 38.4,  # labels centred on the page
        "horizontal_gap": 7.087,  # 2.5mm = 7.087 points (gap between columns)
        "vertical_gap": 0,  # 0mm - labels touch vertically (Avery spec)
    },
    "avery94208": {
        "page_width": 612,  # 8.5 inches
        "page_height": 792,  # 11 inches
        "labels_per_row": 4,  # 4 columns
        "label_rows": 15,  # 4 columns x 15 rows = 60 labels
        "label_width": 126,  # 1-3/4" = 126 points
        "label_height": 48,  # 2/3" = 48 points
        "label_margin_x": 0.08 * 72,  # 0.08 inch internal margin (reduced for narrow labels)
        "label_margin_y": 6.2,  # label top to content top
        "left_margin": 21.6,  # 0.3" = 21.6 points (Avery spec)
        "top_margin": 36,  # labels centred on the page
        "horizontal_gap": 21.6,  # (612 - 2*21.6 - 4*126) / 3
        "vertical_gap": 0,  # rows touch: 15 x 48 points
    },
}

# --- Maximum Symbol Width ---
# Maximum width (in points) allowed for a set symbol on a label.
SET_SYMBOL_MAX_WIDTH = float(os.getenv("SET_SYMBOL_MAX_WIDTH", "30"))

# --- Crop Marks ---
# Ticks printed in the page margins, in line with every label edge, for sheets
# cut by hand (plain sticker paper). They start CROP_MARK_OFFSET points clear of
# the label grid, so a slightly crooked cut doesn't leave ink on a label, and run
# CROP_MARK_LENGTH points outwards, shortened to fit a narrow margin. A margin too
# narrow for CROP_MARK_MIN_LENGTH gets no ticks on that side.
CROP_MARK_OFFSET = 3.0  # ~1 mm
CROP_MARK_LENGTH = 14.0  # ~5 mm
CROP_MARK_MIN_LENGTH = 4.0
CROP_MARK_LINE_WIDTH = 0.5
# A "+" on every label corner as well, so each label can be cut on its own (craft
# knife, trimmer) and the grid is marked even where the printer can't reach the
# margin. Its arms lie on the cut lines, so a clean cut removes them; they are
# short and thinner than the margin ticks so that a slightly off cut leaves
# little ink on the label's edge.
CROP_MARK_CROSS_ARM = 6.0  # ~2 mm each way from the corner
CROP_MARK_CROSS_LINE_WIDTH = 0.3

# --- Alphabet Divider Letter ---
# Big letter drawn on alphabet divider labels (points). The same on every label,
# like the text rows and the symbol it stands beside.
LETTER_FONT_SIZE = 36.0

# --- Rarity Dividers ---
# Rarities the matrix can split a set into, in the order they print, with the
# name the label shows and the color its set symbol is tinted (the colors
# Keyrune, the set-symbol font, uses for the symbol on a card).
RARITIES: dict[str, tuple[str, str]] = {
    "common": ("Common", "#1A1718"),
    "uncommon": ("Uncommon", "#707883"),
    "rare": ("Rare", "#A58E4A"),
    "mythic": ("Mythic", "#BF4427"),
}

# --- Current Template Selection ---
# The template used when a request names none (or an unknown one): a LABEL_TEMPLATES key.
CURRENT_LABEL_TEMPLATE = os.getenv("CURRENT_LABEL_TEMPLATE", "avery5160")

# --- Application Settings ---
APP_NAME = os.getenv("APP_NAME", "MTG Label Generator")
DEBUG = os.getenv("DEBUG", "false").lower() == "true"
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()

# --- API Hardening / Abuse Limits ---
# Per-IP rate limits (in-memory, per app instance). PDF generation is the most
# expensive endpoint (Scryfall I/O + svglib + ReportLab) so it is tighter.
RATE_LIMIT_PDF_MAX_REQUESTS = int(os.getenv("RATE_LIMIT_PDF_MAX_REQUESTS", "10"))
RATE_LIMIT_API_MAX_REQUESTS = int(os.getenv("RATE_LIMIT_API_MAX_REQUESTS", "60"))
RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("RATE_LIMIT_WINDOW_SECONDS", "60"))
RATE_LIMIT_MAX_KEYS = int(os.getenv("RATE_LIMIT_MAX_KEYS", "100000"))
# Maximum accepted request body in bytes (128 KB). /generate-pdf only carries a
# small JSON template plus short ID lists, so this is generous headroom.
MAX_REQUEST_BODY_BYTES = int(os.getenv("MAX_REQUEST_BODY_BYTES", str(128 * 1024)))
# Input list and per-item bounds for /generate-pdf.
MAX_INPUT_ITEMS = int(os.getenv("MAX_INPUT_ITEMS", "500"))
# Scryfall IDs are 36-char UUIDs; "Color:Type" IDs are short. 64 is the ceiling.
MAX_ITEM_LENGTH = int(os.getenv("MAX_ITEM_LENGTH", "64"))
# Custom-template dimension ceilings (resource-exhaustion guard). 5000pt ~= 69in.
MAX_TEMPLATE_DIMENSION = float(os.getenv("MAX_TEMPLATE_DIMENSION", "5000"))
MAX_LABELS_PER_AXIS = float(os.getenv("MAX_LABELS_PER_AXIS", "100"))
# PDFs rendered at once per instance (CPU- and memory-bound on a 1-CPU, 256 MB
# VM), and how long a request waits for a free slot before getting a 503.
PDF_MAX_CONCURRENT = int(os.getenv("PDF_MAX_CONCURRENT", "2"))
PDF_QUEUE_TIMEOUT_SECONDS = float(os.getenv("PDF_QUEUE_TIMEOUT_SECONDS", "30"))

# --- Scryfall API Settings ---
SCRYFALL_API_ROOT = os.getenv("SCRYFALL_API_ROOT", "https://api.scryfall.com")
# (connect, read) timeouts in seconds. A request that finds nothing cached waits
# on this fetch, so keep the worst case (attempts x timeout) well under a minute.
SCRYFALL_API_CONNECT_TIMEOUT = float(os.getenv("SCRYFALL_API_CONNECT_TIMEOUT", "5"))
SCRYFALL_API_TIMEOUT = float(os.getenv("SCRYFALL_API_TIMEOUT", "15"))
SCRYFALL_API_TIMEOUTS = (SCRYFALL_API_CONNECT_TIMEOUT, SCRYFALL_API_TIMEOUT)
SCRYFALL_API_RETRY_ATTEMPTS = int(os.getenv("SCRYFALL_API_RETRY_ATTEMPTS", "1"))
# Rate limiting: Scryfall recommends 50-100ms delay between requests (10 req/sec average)
SCRYFALL_API_RATE_LIMIT_DELAY = float(
    os.getenv("SCRYFALL_API_RATE_LIMIT_DELAY", "0.075")
)  # 75ms default
# Scryfall requires User-Agent and Accept headers on api.scryfall.com requests
# (missing them returns HTTP 400).
SCRYFALL_API_HEADERS = {
    "User-Agent": "MTG-Label-Generator/1.0",
    "Accept": "application/json",
}

# --- Cache Settings ---
# Scryfall recommends caching data for at least 24 hours
CACHE_TTL_SECONDS = int(os.getenv("CACHE_TTL_SECONDS", "86400"))  # 24 hours default (was 1 hour)
CACHE_MAX_SIZE = int(os.getenv("CACHE_MAX_SIZE", "100"))
# After a background refresh of an expired entry fails (Scryfall down), the
# stale value keeps being served and the next refresh waits this long.
STALE_REFRESH_RETRY_SECONDS = float(os.getenv("STALE_REFRESH_RETRY_SECONDS", "60"))
# When a key's first fetch fails (nothing stale to serve, e.g. Scryfall down
# right after a restart), requests for it fail fast with that error this long
# instead of each one queueing behind its own retry of the upstream.
COLD_FETCH_FAILURE_SECONDS = float(os.getenv("COLD_FETCH_FAILURE_SECONDS", "30"))
# A PDF that finds a set icon only at an older version prints that copy and asks
# for a background icon refresh; refreshes start at most this often.
ICON_REFRESH_MIN_INTERVAL_SECONDS = float(os.getenv("ICON_REFRESH_MIN_INTERVAL_SECONDS", "600"))
# Symbol cache is in backend/static/images/
_DEFAULT_SYMBOL_CACHE_DIR = _BACKEND_ROOT / "static" / "images"
SYMBOL_CACHE_DIR = Path(os.getenv("SYMBOL_CACHE_DIR", str(_DEFAULT_SYMBOL_CACHE_DIR)))
# Parsed SVG drawings kept in memory (about 15 KB each). Holds every icon of a
# maximum-size PDF (MAX_INPUT_ITEMS labels), so a big PDF parses each icon once.
SVG_DRAWING_CACHE_MAX_SIZE = int(os.getenv("SVG_DRAWING_CACHE_MAX_SIZE", "512"))


# --- Logging Configuration ---
def setup_logging(log_level: str | None = None) -> logging.Logger:
    """Configure and return the application logger.

    Args:
        log_level: Optional log level override. If not provided, uses LOG_LEVEL from config.

    Returns:
        Configured logger instance.
    """
    level = log_level or LOG_LEVEL
    numeric_level = getattr(logging, level, logging.INFO)

    # Create logger
    logger = logging.getLogger("mtg_labels")
    logger.setLevel(numeric_level)

    # Remove existing handlers to avoid duplicates
    logger.handlers.clear()

    # Create console handler
    handler = logging.StreamHandler()
    handler.setLevel(numeric_level)

    # Create formatter
    formatter = logging.Formatter(
        "%(asctime)s - %(name)s - %(levelname)s - %(message)s", datefmt="%Y-%m-%d %H:%M:%S"
    )
    handler.setFormatter(formatter)

    # Add handler to logger
    logger.addHandler(handler)

    return logger


# Initialize logger
logger = setup_logging()
