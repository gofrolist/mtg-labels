"""Unit tests for parse_set_names in the PDF generation route."""

import json

import pytest
from fastapi import HTTPException

from src.api.form_parsing import parse_set_names
from src.config import MAX_INPUT_ITEMS, MAX_ITEM_LENGTH, MAX_SET_NAME_INPUT_LENGTH


@pytest.mark.unit
class TestParseSetNames:
    @pytest.mark.parametrize("raw", [None, "", "{}"])
    def test_nothing_sent(self, raw):
        assert parse_set_names(raw) == {}

    def test_reads_names_by_set_id(self):
        assert parse_set_names('{"s1": "CMDR Star Trek", "s2": "Énorme"}') == {
            "s1": "CMDR Star Trek",
            "s2": "Énorme",
        }

    def test_removes_control_characters_and_lone_surrogates(self):
        assert parse_set_names(r'{"s1": " A\u0000B\n\ud800 "}') == {"s1": "AB"}

    def test_accepts_the_longest_name(self):
        name = "é" * MAX_SET_NAME_INPUT_LENGTH
        assert parse_set_names(json.dumps({"s1": name})) == {"s1": name}

    @pytest.mark.parametrize(
        "raw",
        [
            "not json",
            "[" * 100_000,
            '["s1"]',
            '{"s1": 5}',
            '{"s1": null}',
            '{"s1": "  "}',
            json.dumps({"s1": "a" * (MAX_SET_NAME_INPUT_LENGTH + 1)}),
            json.dumps({"i" * (MAX_ITEM_LENGTH + 1): "a"}),
            json.dumps({str(i): "a" for i in range(MAX_INPUT_ITEMS + 1)}),
        ],
        ids=["syntax", "nesting", "list", "number", "null", "blank", "long", "id", "count"],
    )
    def test_rejects(self, raw):
        with pytest.raises(HTTPException) as error:
            parse_set_names(raw)
        assert error.value.status_code == 400
