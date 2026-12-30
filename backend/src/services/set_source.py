"""Where the sets come from, for the game this deployment serves."""

from functools import cache
from typing import Protocol

from src.config import GAME, GAME_DATA_DIR
from src.services.file_set_source import FileSetSource
from src.services.scryfall_client import get_scryfall_client


class SetSource(Protocol):
    def fetch_sets(self) -> list[dict]:
        """All sets, as the same list object until they change."""
        ...

    def filter_non_digital(self, sets: list[dict]) -> list[dict]:
        """The sets that exist as printed cards."""
        ...


@cache
def get_set_source() -> SetSource:
    """The process-wide set source: the game's data folder, or Scryfall."""
    return FileSetSource(GAME_DATA_DIR) if GAME.ships_data else get_scryfall_client()
