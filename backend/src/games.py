"""The card games this app can make labels for. A deployment serves one (``GAME``).

A profile holds what differs between games; everything else is shared. It
imports nothing from ``src.config``, which reads its defaults from here.
"""

from dataclasses import dataclass
from typing import NamedTuple


class Rarity(NamedTuple):
    """A rarity the matrix can split a set into."""

    name: str
    code: str
    """Printed as ``{rarity_code}``."""
    symbol_color: str | None = None
    """Hex color the set symbol is tinted, or None to leave it as it is."""


@dataclass(frozen=True)
class Game:
    id: str
    app_name: str
    frontend_url: str
    rarities: dict[str, Rarity]
    """By key, in the order they print."""


_MTG = Game(
    id="mtg",
    app_name="MTG Label Generator",
    frontend_url="https://mtg-labels.vercel.app",
    # The colors Keyrune, the set-symbol font, uses for the symbol on a card.
    rarities={
        "common": Rarity("Common", "C", "#1A1718"),
        "uncommon": Rarity("Uncommon", "U", "#707883"),
        "rare": Rarity("Rare", "R", "#A58E4A"),
        "mythic": Rarity("Mythic", "M", "#BF4427"),
    },
)

GAMES: dict[str, Game] = {game.id: game for game in (_MTG,)}


def get_game(game_id: str) -> Game:
    """The profile of a game.

    Raises:
        ValueError: if there is no such game.
    """
    game = GAMES.get(game_id)
    if game is None:
        raise ValueError(f"Unknown GAME '{game_id}'. Use one of: {', '.join(GAMES)}")
    return game
