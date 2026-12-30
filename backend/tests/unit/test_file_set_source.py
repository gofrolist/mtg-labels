"""Sets from the data folder a game ships with."""

import json
from unittest.mock import patch

import pytest

from src.cache.cache_manager import CacheManager
from src.games import get_game
from src.services.file_set_source import FileSetSource

pytestmark = pytest.mark.unit

_SET = {
    "id": "xy1",
    "name": "A Set",
    "code": "XYA",
    "release_date": "2014-02-05",
    "series": "XY",
    "card_count": 146,
    "symbol": "symbols/xy1.svg",
}


_SVG = '<!-- a comment --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>'


def _write_symbols(folder) -> None:
    for name in ("symbols/xy1", "symbols/a", "rarities/common"):
        path = folder / f"{name}.svg"
        path.parent.mkdir(exist_ok=True)
        path.write_text(_SVG)


def _source(tmp_path, *sets: dict) -> FileSetSource:
    (tmp_path / "sets.json").write_text(json.dumps(sets))
    _write_symbols(tmp_path)
    return FileSetSource(tmp_path)


def test_maps_a_set_to_the_shape_the_app_uses(tmp_path):
    assert _source(tmp_path, _SET).fetch_sets() == [
        {
            "id": "xy1",
            "name": "A Set",
            "code": "XYA",
            "set_type": "XY",
            "card_count": 146,
            "released_at": "2014-02-05",
            "icon_svg_uri": None,
            "scryfall_uri": None,
        }
    ]


def test_a_set_without_a_code_uses_its_id(tmp_path):
    assert _source(tmp_path, _SET | {"code": None}).fetch_sets()[0]["code"] == "XY1"


def test_lists_the_newest_set_first(tmp_path):
    older = _SET | {"id": "a", "release_date": "1999-01-09"}
    source = _source(tmp_path, older, _SET)
    assert [s["id"] for s in source.fetch_sets()] == ["xy1", "a"]


def test_every_set_is_printed_and_the_list_stays_the_same_object(tmp_path):
    source = _source(tmp_path, _SET)
    sets = source.fetch_sets()
    assert source.fetch_sets() is sets
    assert source.filter_non_digital(sets) is sets


@pytest.mark.parametrize("content", [None, "not json", "{}", "[]", "[1]", '[{"id": "a"}]'])
def test_unusable_data_stops_startup(tmp_path, content):
    _write_symbols(tmp_path)
    if content is not None:
        (tmp_path / "sets.json").write_text(content)
    with pytest.raises(RuntimeError, match="sets"):
        FileSetSource(tmp_path)


@pytest.mark.parametrize("field", ["name", "series", "card_count"])
def test_a_set_the_api_would_reject_stops_startup(tmp_path, field):
    with pytest.raises(RuntimeError, match="Can't read the sets"):
        _source(tmp_path, _SET | {field: None})


@pytest.mark.parametrize("folder", ["symbols", "rarities"])
def test_a_folder_without_symbols_stops_startup(tmp_path, folder):
    _source(tmp_path, _SET)
    for path in (tmp_path / folder).iterdir():
        path.unlink()
    with pytest.raises(RuntimeError, match="no symbols"):
        FileSetSource(tmp_path)


@pytest.mark.parametrize("content", ["", "not svg", "<html/>"])
def test_a_broken_symbol_stops_startup(tmp_path, content):
    _source(tmp_path, _SET)
    (tmp_path / "symbols" / "xy1.svg").write_text(content)
    with pytest.raises(RuntimeError, match="xy1.svg"):
        FileSetSource(tmp_path)


def test_warns_about_a_set_without_a_symbol(tmp_path):
    with patch("src.services.file_set_source.logger") as logger:
        _source(tmp_path, _SET | {"id": "new"})
    assert "for: new" in logger.warning.call_args_list[0].args[0]


def test_shipped_symbols_are_served_as_they_are_and_never_deleted(tmp_path, monkeypatch):
    monkeypatch.setattr("src.cache.cache_manager.GAME", get_game("pokemon"))
    _write_symbols(tmp_path)
    cache = CacheManager(symbol_cache_dir=tmp_path / "symbols")
    path = tmp_path / "symbols" / "xy1.svg"  # starts with a comment
    assert cache.get_symbol("xy1") == str(path)
    path.write_text("")
    cache.get_symbol("xy1")
    assert path.exists()
