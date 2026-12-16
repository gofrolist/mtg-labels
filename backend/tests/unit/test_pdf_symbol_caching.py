"""Symbols are resolved and parsed once, not once per label or per PDF."""

import os
from unittest.mock import patch

import pytest

from src.services import pdf_generator
from src.services.pdf_generator import PDFGenerator

SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">'
    '<rect width="{w}" height="10"/></svg>'
)


def _type_dividers(colors: list[str]) -> list[dict]:
    return [
        {
            "id": f"s{i}",
            "name": "Set",
            "code": "SET",
            "released_at": "2021-04-23",
            "divider_color": color,
            "divider_type": f"Type{i}",
        }
        for i, color in enumerate(colors)
    ]


@pytest.mark.unit
def test_mana_symbol_is_resolved_once_per_color_per_pdf():
    generator = PDFGenerator(_type_dividers(["White"] * 12 + ["Blue"] * 8))
    with (
        patch("src.services.pdf_generator.get_symbol_file", return_value=None),
        patch.object(PDFGenerator, "_get_mana_symbol_file", return_value=None) as lookup,
    ):
        generator.generate()
    assert sorted(call.args[0] for call in lookup.call_args_list) == ["Blue", "White"]


@pytest.mark.unit
def test_scryfall_client_is_shared_across_pdfs():
    first = PDFGenerator([])._get_scryfall_client()
    assert PDFGenerator([])._get_scryfall_client() is first


@pytest.fixture
def empty_svg_cache():
    with pdf_generator._svg_drawing_cache_lock:
        saved = pdf_generator._svg_drawing_cache.copy()
        pdf_generator._svg_drawing_cache.clear()
    yield
    with pdf_generator._svg_drawing_cache_lock:
        pdf_generator._svg_drawing_cache.clear()
        pdf_generator._svg_drawing_cache.update(saved)


@pytest.mark.unit
@pytest.mark.usefixtures("empty_svg_cache")
def test_svg_is_parsed_once_and_again_after_the_file_changes(tmp_path):
    icon = tmp_path / "icon.svg"
    icon.write_text(SVG.format(w=10))
    generator = PDFGenerator([])
    real_parse = pdf_generator.svg2rlg

    with patch("src.services.pdf_generator.svg2rlg", side_effect=real_parse) as parse:
        for _ in range(3):
            generator._draw_svg_symbol(str(icon), 0, 0, 20, "Set")
        assert parse.call_count == 1

        # An icon refresh rewrites the file in place: the old drawing must go.
        icon.write_text(SVG.format(w=5))
        stat = icon.stat()
        os.utime(icon, ns=(stat.st_atime_ns, stat.st_mtime_ns + 1_000_000_000))
        generator._draw_svg_symbol(str(icon), 0, 0, 20, "Set")
        assert parse.call_count == 2
