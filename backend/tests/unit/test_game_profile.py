"""The game a deployment serves: its profile, its settings and where its sets come from."""

import json
import os
import subprocess
import sys
from unittest.mock import patch

import pytest

from src.games import Rarity, get_game
from src.label_layouts.fields import label_fields
from src.services.helpers import get_symbol_file
from src.services.scryfall_client import get_scryfall_client
from src.services.set_source import get_set_source

pytestmark = pytest.mark.unit

_SETTINGS = ("GAME", "APP_NAME", "VERCEL_FRONTEND_URL", "CORS_ORIGINS")


def _load_config(**env: str) -> subprocess.CompletedProcess[str]:
    """Import src.config in a new process, with only these settings set."""
    code = (
        "import json, src.config as c;"
        "print(json.dumps([c.GAME.id, c.APP_NAME, c.VERCEL_FRONTEND_URL, c.CORS_ORIGINS]))"
    )
    clean = {k: v for k, v in os.environ.items() if k not in _SETTINGS}
    return subprocess.run(  # noqa: S603
        [sys.executable, "-c", code], env=clean | env, capture_output=True, text=True, check=False
    )


def test_mtg_is_the_default_game():
    game, app_name, frontend_url, cors = json.loads(_load_config().stdout.splitlines()[-1])
    assert (game, app_name) == ("mtg", "MTG Label Generator")
    assert frontend_url == "https://mtg-labels.vercel.app"
    assert cors == [
        "http://localhost:5173",
        "http://localhost:3000",
        "http://localhost:8080",
        "https://mtg-labels.vercel.app",
    ]


def test_settings_override_the_profile():
    result = _load_config(
        APP_NAME="Test", VERCEL_FRONTEND_URL="https://a.example", CORS_ORIGINS="https://b.example"
    )
    assert json.loads(result.stdout.splitlines()[-1]) == [
        "mtg",
        "Test",
        "https://a.example",
        ["https://b.example"],
    ]


def test_an_unknown_game_stops_startup():
    result = _load_config(GAME="chess")
    assert result.returncode != 0
    assert "Unknown GAME 'chess'. Use one of: mtg, pokemon" in result.stderr


def test_mtg_sets_come_from_the_shared_scryfall_client():
    assert get_set_source() is get_scryfall_client()


def test_mtg_rarity_codes():
    assert [r.code for r in get_game("mtg").rarities.values()] == ["C", "U", "R", "M"]


def test_a_label_shows_the_rarity_code_not_its_first_letter(monkeypatch):
    rarities = {"ultra": Rarity("Ultra Rare", "UR")}
    monkeypatch.setattr("src.label_layouts.fields.RARITIES", rarities)
    fields = label_fields({"name": "A", "rarity": "ultra"}, "sets")
    assert (fields["rarity"], fields["rarity_code"]) == ("Ultra Rare", "UR")


class TestSymbolWithoutUrl:
    """A game can ship its symbols as files, with no URL to download them from."""

    def test_uses_the_file_on_disk(self):
        with patch("src.services.helpers.get_cache_manager") as cache:
            cache.return_value.get_symbol.return_value = "/icons/a.svg"
            assert get_symbol_file({"id": "a", "name": "A"}) == "/icons/a.svg"

    def test_downloads_nothing_when_there_is_no_file(self):
        with (
            patch("src.services.helpers.get_cache_manager") as cache,
            patch("src.services.helpers.download_and_cache_symbol") as download,
        ):
            cache.return_value.get_symbol.return_value = None
            assert get_symbol_file({"id": "a", "name": "A"}) is None
        download.assert_not_called()
