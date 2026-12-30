"""Sets read from a file shipped with the app, for a game with no live source.

The data folder (``GAME_DATA_DIR``) holds ``sets.json``, ``symbols/{set id}.svg``
and ``rarities/{rarity key}.svg``. It is read once, at startup: new sets arrive
with a new deployment.
"""

import json
from pathlib import Path

from src.config import logger


def _to_set(entry: dict) -> dict:
    """A ``sets.json`` entry in the shape of a Scryfall set, which the app is built on."""
    return {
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


class FileSetSource:
    """The sets of ``data_dir/sets.json``, newest first, as Scryfall lists them."""

    def __init__(self, data_dir: Path) -> None:
        """Read the sets.

        Raises:
            RuntimeError: if the file is missing or isn't a list of sets, which
                stops startup rather than serving a site without sets.
        """
        path = data_dir / "sets.json"
        try:
            sets = [_to_set(entry) for entry in json.loads(path.read_text(encoding="utf-8"))]
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as e:
            raise RuntimeError(f"Can't read the sets from {path}: {e!r}") from e
        if not sets:
            raise RuntimeError(f"There are no sets in {path}")
        self._sets = sorted(sets, key=lambda s: (s["released_at"], s["id"]), reverse=True)
        logger.info(f"Read {len(self._sets)} sets from {path}")

    def fetch_sets(self) -> list[dict]:
        return self._sets

    def filter_non_digital(self, sets: list[dict]) -> list[dict]:
        """All of them: the file lists printed sets only."""
        return sets
