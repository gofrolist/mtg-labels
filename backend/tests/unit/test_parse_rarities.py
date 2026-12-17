"""Unit tests for parse_rarities in the PDF generation route."""

import pytest
from fastapi import HTTPException

from src.api.form_parsing import parse_rarities


class TestParseRarities:
    """Tests for parse_rarities()."""

    def test_none_returns_empty(self):
        assert parse_rarities(None) == []

    def test_empty_string_returns_empty(self):
        assert parse_rarities("") == []

    def test_parses_rarities(self):
        assert parse_rarities("common,rare") == ["common", "rare"]

    def test_returns_print_order_whatever_the_request_order(self):
        assert parse_rarities("mythic,common,rare,uncommon") == [
            "common",
            "uncommon",
            "rare",
            "mythic",
        ]

    def test_dedupes_ignores_case_and_whitespace(self):
        assert parse_rarities(" Rare ,RARE,, mythic") == ["rare", "mythic"]

    def test_rejects_unknown_rarity(self):
        with pytest.raises(HTTPException) as exc:
            parse_rarities("common,special")
        assert exc.value.status_code == 400
        assert "special" in exc.value.detail

    def test_rejects_over_long_value(self):
        with pytest.raises(HTTPException) as exc:
            parse_rarities("common," * 40)
        assert exc.value.status_code == 400
