"""Symbols are resolved and parsed once, not once per label or per PDF."""

import os
from unittest.mock import patch

import pytest
from pypdf import PdfReader
from pypdf.generic import ContentStream, DictionaryObject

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
            generator._load_icon(str(icon), None, "Set")
        assert parse.call_count == 1

        # An icon refresh rewrites the file in place: the old drawing must go.
        icon.write_text(SVG.format(w=5))
        stat = icon.stat()
        os.utime(icon, ns=(stat.st_atime_ns, stat.st_mtime_ns + 1_000_000_000))
        generator._load_icon(str(icon), None, "Set")
        assert parse.call_count == 2


# --- A repeated icon is written into the PDF once (a form XObject) -------------


def _sets(ids: list[str]) -> list[dict]:
    return [{"id": i, "name": "Set", "code": "SET", "released_at": "2021-04-23"} for i in ids]


def _icon_forms(pdf) -> int:
    """Form XObjects across the PDF's pages, counted once each."""
    seen = set()
    for page in PdfReader(pdf).pages:
        resources = page["/Resources"].get_object()
        assert isinstance(resources, DictionaryObject)
        xobjects = resources.get("/XObject", {})
        for ref in xobjects.values():
            if ref.get_object().get("/Subtype") == "/Form":
                seen.add(ref.idnum)
    return len(seen)


def _form_uses(pdf) -> int:
    """How many times the pages paint a form (the ``Do`` operator)."""
    pdf.seek(0)
    return sum(
        1
        for page in PdfReader(pdf).pages
        for _, operator in ContentStream(page.get_contents(), page.pdf).operations
        if operator == b"Do"
    )


def _render(items: list[dict], icon_for, view_mode: str = "sets"):
    with patch("src.services.pdf_generator.get_symbol_file", side_effect=icon_for):
        return PDFGenerator(items, view_mode=view_mode).generate()


@pytest.fixture
def icons(tmp_path):
    def make(name: str) -> str:
        path = tmp_path / f"{name}.svg"
        path.write_text(SVG.format(w=10))
        return str(path)

    return make


@pytest.mark.unit
def test_icon_of_a_set_on_many_labels_is_one_form(icons):
    icon = icons("a")
    pdf = _render(_sets(["a"] * 40), lambda _: icon)  # two pages
    assert _icon_forms(pdf) == 1
    # The repeat is known from the request, so even the first label uses the form.
    assert _form_uses(pdf) == 40


@pytest.mark.unit
def test_icons_used_once_stay_inline(icons):
    files = {i: icons(i) for i in "abc"}
    pdf = _render(_sets(list("abc")), lambda s: files[s["id"]])
    assert _icon_forms(pdf) == 0


@pytest.mark.unit
def test_icon_shared_by_different_sets_becomes_a_form_on_second_use(icons):
    # Not predictable from the request (different set ids), so the first label
    # draws it inline and the rest use the form made on the second.
    shared = icons("shared")
    pdf = _render(_sets(["x", "y", "z"]), lambda _: shared)
    assert _icon_forms(pdf) == 1
    assert _form_uses(pdf) == 2


@pytest.mark.unit
def test_types_view_writes_each_mana_symbol_once(icons):
    mana = {color: icons(color) for color in ("White", "Blue")}
    items = [
        {"id": f"{color}:T{i}", "type": f"T{i}", "color": color}
        for color in mana
        for i in range(20)
    ]
    with patch.object(PDFGenerator, "_get_mana_symbol_file", lambda self, c: mana[c]):
        pdf = _render(items, lambda _: None, view_mode="types")
    assert _icon_forms(pdf) == 2
    assert _form_uses(pdf) == 40


# --- Rarity tints the set icon --------------------------------------------------


def _fill_colors(pdf) -> set[tuple[float, ...]]:
    """Every RGB fill color set on the pages or in their forms (the ``rg`` operator)."""
    pdf.seek(0)
    reader = PdfReader(pdf)
    streams = []
    for page in reader.pages:
        streams.append(ContentStream(page.get_contents(), reader))
        resources = page["/Resources"].get_object()
        assert isinstance(resources, DictionaryObject)
        for ref in resources.get("/XObject", {}).values():
            streams.append(ContentStream(ref.get_object(), reader))
    return {
        tuple(round(float(value), 3) for value in operands)
        for stream in streams
        for operands, operator in stream.operations
        if operator == b"rg"
    }


def _rgb(hex_color: str) -> tuple[float, ...]:
    return tuple(round(int(hex_color[i : i + 2], 16) / 255, 3) for i in (1, 3, 5))


@pytest.mark.unit
def test_rarity_tints_the_set_icon(icons):
    from src.config import RARITIES

    icon = icons("a")
    items = [{**_sets(["a"])[0], "rarity": rarity} for rarity in RARITIES]
    pdf = _render(items, lambda _: icon)
    colors = _fill_colors(pdf)
    for rarity in RARITIES.values():
        assert rarity.symbol_color and _rgb(rarity.symbol_color) in colors


@pytest.mark.unit
def test_tinting_leaves_the_cached_drawing_black(icons, empty_svg_cache):
    """The parsed drawing is shared across PDFs, so a tint must not leak into it."""
    icon = icons("a")
    _render([{**_sets(["a"])[0], "rarity": "mythic"}], lambda _: icon)
    plain = _render(_sets(["a"]), lambda _: icon)
    assert _rgb("#BF4427") not in _fill_colors(plain)


@pytest.mark.unit
def test_each_rarity_of_a_set_is_its_own_form(icons):
    """A set's icon in two tints is two forms, each written once for its labels."""
    icon = icons("a")
    items = [
        {**_sets(["a"])[0], "rarity": rarity, "letter": letter}
        for rarity in ("rare", "mythic")
        for letter in "ABC"
    ]
    pdf = _render(items, lambda _: icon)
    assert _icon_forms(pdf) == 2
    assert _form_uses(pdf) == 6


@pytest.mark.unit
def test_rarity_tints_an_icon_drawn_with_lines(tmp_path):
    """svglib makes an SVG <line> a ReportLab Line, which has no copy() of its own."""
    path = tmp_path / "lines.svg"
    path.write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">'
        '<rect width="10" height="5"/><line x1="0" y1="8" x2="10" y2="8" stroke="black"/></svg>'
    )
    pdf = _render([{**_sets(["a"])[0], "rarity": "rare"}], lambda _: str(path))
    assert _rgb("#A58E4A") in _fill_colors(pdf)


@pytest.mark.unit
def test_a_rarity_without_a_color_leaves_the_icon_as_it_is(icons, monkeypatch):
    """Its labels also share one icon, whatever their rarity."""
    from src.games import Rarity

    rarities = {"common": Rarity("Common", "C"), "rare": Rarity("Rare", "R")}
    monkeypatch.setattr("src.services.pdf_generator.RARITIES", rarities)
    monkeypatch.setattr("src.label_layouts.fields.RARITIES", rarities)
    icon = icons("a")
    base = _sets(["a"])[0]
    split = _render([{**base, "rarity": r} for r in rarities], lambda _: icon)
    assert _fill_colors(split) == _fill_colors(_render([base, base], lambda _: icon))
    assert _icon_forms(split) == 1
