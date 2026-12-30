"""Sets read from a file shipped with the app, for a game with no live source.

The data folder (``GAME_DATA_DIR``) holds ``sets.json``, ``symbols/{set id}.svg``
and ``rarities/{rarity key}.svg``. It is read once, at startup: new sets arrive
with a new deployment.
"""

import json
from pathlib import Path

import defusedxml.ElementTree as DefusedET

from src.config import RARITIES, logger
from src.models.set_data import MTGSetResponse


def _to_set(entry: dict) -> dict:
    """A ``sets.json`` entry in the shape of a Scryfall set, which the app is built on."""
    s = {
        "id": entry["id"],
        "name": entry["name"],
        "code": entry["code"] or entry["id"].upper(),
        "set_type": entry["series"],
        "card_count": entry["card_count"],
        "released_at": entry["release_date"],
        # The symbol is a file, and /api/set-icons serves it.
        "icon_svg_uri": None,
        "scryfall_uri": None,
    }
    MTGSetResponse.model_validate(s)  # as /api/sets will, but at startup
    return s


def _check_symbols(folder: Path, names: list[str]) -> None:
    """Raise if there are no symbols or one isn't an SVG; warn about each missing one."""
    files = {path.stem: path for path in folder.glob("*.svg")}
    if not files:
        raise RuntimeError(f"There are no symbols in {folder}")
    for path in files.values():
        try:
            root = DefusedET.parse(path).getroot()
        except (OSError, ValueError, DefusedET.ParseError) as e:
            raise RuntimeError(f"Can't read the symbol {path}: {e!r}") from e
        if root is None or root.tag.rpartition("}")[2] != "svg":
            raise RuntimeError(f"The symbol {path} isn't an SVG")
    missing = [name for name in names if name not in files]
    if missing:
        logger.warning(f"No symbol in {folder} for: {', '.join(missing)}")


class FileSetSource:
    """The sets of ``data_dir/sets.json``, newest first, as Scryfall lists them."""

    def __init__(self, data_dir: Path) -> None:
        """Read the sets and check the symbols.

        Raises:
            RuntimeError: if the sets or the symbols can't be used, which stops
                startup (and so a deploy) rather than serving a broken site.
        """
        path = data_dir / "sets.json"
        try:
            sets = [_to_set(entry) for entry in json.loads(path.read_text(encoding="utf-8"))]
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as e:
            raise RuntimeError(f"Can't read the sets from {path}: {e!r}") from e
        if not sets:
            raise RuntimeError(f"There are no sets in {path}")
        _check_symbols(data_dir / "symbols", [s["id"] for s in sets])
        _check_symbols(data_dir / "rarities", list(RARITIES))
        self._sets = sorted(sets, key=lambda s: (s["released_at"], s["id"]), reverse=True)
        logger.info(f"Read {len(self._sets)} sets from {path}")

    def fetch_sets(self) -> list[dict]:
        return self._sets

    def filter_non_digital(self, sets: list[dict]) -> list[dict]:
        """All of them: the file lists printed sets only."""
        return sets
