"""Where the sets come from, for the game this deployment serves."""

from typing import Protocol

from src.services.scryfall_client import get_scryfall_client


class SetSource(Protocol):
    def fetch_sets(self) -> list[dict]:
        """All sets, as the same list object until they change."""
        ...

    def filter_non_digital(self, sets: list[dict]) -> list[dict]:
        """The sets that exist as printed cards."""
        ...


def get_set_source() -> SetSource:
    """The process-wide set source. Scryfall, as MTG is the only game so far."""
    return get_scryfall_client()
