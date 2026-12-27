# pyright: reportMissingImports=false
# (fontTools is not a project dependency; the script runs with `uv run --with`.)
"""Convert backend/fonts/*.ttf to WOFF2 for the frontend's label previews.

WOFF2 is the same font in a compressed wrapper: no glyph or metric changes, so
the preview still matches the PDF. ``sources.json`` records the hash of the TTF
each file was made from; a frontend test compares it with backend/fonts/.

Also writes a small subset of EB Garamond Bold for the app's own headings.

Run from frontend/:  bun run layout:sync
"""

import hashlib
import json
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
SOURCE_DIR = ROOT / "backend" / "fonts"
TARGET_DIR = ROOT / "frontend" / "src" / "assets" / "fonts"

HEADING_SOURCE = SOURCE_DIR / "EBGaramond-Bold.ttf"
HEADING_TARGET = ROOT / "frontend" / "src" / "assets" / "EBGaramond-Heading.woff2"
# Basic Latin and the punctuation the app's headings may use.
HEADING_CHARACTERS = [*range(0x20, 0x7F), 0xA0, *map(ord, "×–—‘’“”…")]


def write_heading_font() -> None:
    font = TTFont(HEADING_SOURCE, recalcTimestamp=False)
    subsetter = subset.Subsetter()
    subsetter.populate(unicodes=HEADING_CHARACTERS)
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(HEADING_TARGET)
    print(f"{HEADING_TARGET.name}: {HEADING_TARGET.stat().st_size} bytes")


def main() -> None:
    TARGET_DIR.mkdir(parents=True, exist_ok=True)
    sources = sorted(SOURCE_DIR.glob("*.ttf"))
    for source in sources:
        # recalcTimestamp would stamp today's date, so a re-run would change the file.
        font = TTFont(source, recalcTimestamp=False)
        font.flavor = "woff2"
        target = TARGET_DIR / f"{source.stem}.woff2"
        font.save(target)
        print(f"{target.name}: {source.stat().st_size} -> {target.stat().st_size} bytes")
    hashes = {source.name: hashlib.sha256(source.read_bytes()).hexdigest() for source in sources}
    (TARGET_DIR / "sources.json").write_text(json.dumps(hashes, indent=2) + "\n")
    write_heading_font()


if __name__ == "__main__":
    main()
