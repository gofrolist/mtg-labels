"""Fonts a label layout can use: each id names one TTF face, registered once."""

from dataclasses import dataclass
from itertools import repeat
from pathlib import Path

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

from src.config import FONT_EB_GARAMOND_BOLD, FONT_SOURCE_SANS_PRO_REGULAR, logger

_FONTS_DIR = Path(__file__).resolve().parents[2] / "fonts"


@dataclass(frozen=True)
class FontFace:
    id: str
    label: str
    path: str


FONTS: dict[str, FontFace] = {
    face.id: face
    for face in (
        FontFace("EBGaramondBold", "EB Garamond Bold", FONT_EB_GARAMOND_BOLD),
        FontFace("EBGaramondRegular", "EB Garamond", str(_FONTS_DIR / "EBGaramond-Regular.ttf")),
        FontFace(
            "EBGaramondItalic", "EB Garamond Italic", str(_FONTS_DIR / "EBGaramond-Italic.ttf")
        ),
        FontFace("SourceSansProRegular", "Source Sans Pro", FONT_SOURCE_SANS_PRO_REGULAR),
        FontFace("SourceSans3Bold", "Source Sans 3 Bold", str(_FONTS_DIR / "SourceSans3-Bold.ttf")),
        FontFace("CinzelBold", "Cinzel Bold", str(_FONTS_DIR / "Cinzel-Bold.ttf")),
        FontFace("OswaldRegular", "Oswald", str(_FONTS_DIR / "Oswald-Regular.ttf")),
        FontFace(
            "LibreBaskervilleRegular",
            "Libre Baskerville",
            str(_FONTS_DIR / "LibreBaskerville-Regular.ttf"),
        ),
        FontFace("InterRegular", "Inter", str(_FONTS_DIR / "Inter-Regular.ttf")),
        FontFace(
            "JetBrainsMonoRegular", "JetBrains Mono", str(_FONTS_DIR / "JetBrainsMono-Regular.ttf")
        ),
    )
}


def register_fonts() -> None:
    """Register every face with ReportLab (idempotent)."""
    registered = set(pdfmetrics.getRegisteredFontNames())
    for face in FONTS.values():
        if face.id in registered:
            continue
        try:
            pdfmetrics.registerFont(TTFont(face.id, face.path))
        except Exception:
            logger.warning(f"Could not register font {face.path}")


register_fonts()


@dataclass(frozen=True)
class FontMetrics:
    """Vertical metrics as fractions of the font size (descent is negative)."""

    ascent: float
    descent: float
    cap_height: float


def font_metrics(font_id: str) -> FontMetrics:
    face = pdfmetrics.getFont(font_id).face  # type: ignore[attr-defined]
    return FontMetrics(face.ascent / 1000, face.descent / 1000, face.capHeight / 1000)


def string_width(text: str, font_id: str, size: float) -> float:
    """Advance width of ``text`` in points: ReportLab's sum of glyph widths, no kerning."""
    return pdfmetrics.stringWidth(text, font_id, size)


def char_advances(text: str, font_id: str) -> list[float]:
    """Each character's advance width in 1/1000 em, the terms ReportLab's stringWidth sums.

    ``0.001 * size * sum(char_advances(text, font_id))`` is ``string_width(text,
    font_id, size)`` to the last bit: the same terms, added in the same order.
    """
    face = pdfmetrics.getFont(font_id).face  # type: ignore[attr-defined]
    return list(map(face.charWidths.get, map(ord, text), repeat(face.defaultWidth)))
