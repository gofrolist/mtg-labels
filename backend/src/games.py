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
    pdf_file_name: str
    rarities: dict[str, Rarity]
    """By key, in the order they print."""
    has_card_types: bool
    """Whether cards are sorted by color and type: the types view and type dividers."""
    has_rarity_symbols: bool
    """Whether a rarity label prints the rarity's own symbol."""
    ships_data: bool
    """Whether sets and symbols are files in ``GAME_DATA_DIR`` rather than Scryfall's."""


_MTG = Game(
    id="mtg",
    app_name="MTG Label Generator",
    frontend_url="https://mtg-labels.vercel.app",
    pdf_file_name="mtg_labels.pdf",
    # The colors Keyrune, the set-symbol font, uses for the symbol on a card.
    rarities={
        "common": Rarity("Common", "C", "#1A1718"),
        "uncommon": Rarity("Uncommon", "U", "#707883"),
        "rare": Rarity("Rare", "R", "#A58E4A"),
        "mythic": Rarity("Mythic", "M", "#BF4427"),
    },
    has_card_types=True,
    has_rarity_symbols=False,
    ships_data=False,
)

_POKEMON = Game(
    id="pokemon",
    app_name="Pokémon Label Generator",
    frontend_url="https://poke-labels.vercel.app",
    pdf_file_name="poke_labels.pdf",
    # Those printed since Scarlet & Violet, and two for older sets: Holo Rare and
    # Secret Rare. A card's rarity is a symbol of its own, not a color of the set's.
    rarities={
        "common": Rarity("Common", "C"),
        "uncommon": Rarity("Uncommon", "U"),
        "rare": Rarity("Rare", "R"),
        "holo-rare": Rarity("Holo Rare", "H"),
        "double-rare": Rarity("Double Rare", "RR"),
        "ace-spec-rare": Rarity("ACE SPEC Rare", "ACE"),
        "ultra-rare": Rarity("Ultra Rare", "UR"),
        "shiny-rare": Rarity("Shiny Rare", "SHR"),
        "shiny-ultra-rare": Rarity("Shiny Ultra Rare", "SHU"),
        "mega-attack-rare": Rarity("Mega Attack Rare", "MAR"),
        "illustration-rare": Rarity("Illustration Rare", "IR"),
        "special-illustration-rare": Rarity("Special Illustration Rare", "SIR"),
        "hyper-rare": Rarity("Hyper Rare", "HR"),
        "black-white-rare": Rarity("Black White Rare", "BWR"),
        "mega-hyper-rare": Rarity("Mega Hyper Rare", "MHR"),
        "secret-rare": Rarity("Secret Rare", "SCR"),
    },
    has_card_types=False,
    has_rarity_symbols=True,
    ships_data=True,
)

GAMES: dict[str, Game] = {game.id: game for game in (_MTG, _POKEMON)}


def get_game(game_id: str) -> Game:
    """The profile of a game.

    Raises:
        ValueError: if there is no such game.
    """
    game = GAMES.get(game_id)
    if game is None:
        raise ValueError(f"Unknown GAME '{game_id}'. Use one of: {', '.join(GAMES)}")
    return game
