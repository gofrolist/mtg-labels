"""Sets from the data folder a game ships with."""

import json

import pytest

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


def _source(tmp_path, *sets: dict) -> FileSetSource:
    (tmp_path / "sets.json").write_text(json.dumps(sets))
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
    if content is not None:
        (tmp_path / "sets.json").write_text(content)
    with pytest.raises(RuntimeError, match="sets"):
        FileSetSource(tmp_path)
