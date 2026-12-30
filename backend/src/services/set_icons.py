"""Build and cache the ``/api/set-icons`` payload.

Many sets share one symbol (every Commander, promo and token set reuses its
parent's icon), so ~1000 sets map to only ~340 distinct SVGs. The payload
stores each distinct SVG once and maps set ids to it by index:

    {"icons": ["<svg ...>", ...], "sets": {"<set_id>": 0, ...}}

That format is served at ``/api/set-icons?v=2``. The bare URL keeps the older
flat ``{"<set_id>": "<svg ...>"}`` format for browser tabs still running a
frontend bundle from before the change; it can go once those are gone.

A game whose rarities have their own symbols (``GAME.has_rarity_symbols``) adds
them to ``?v=2`` as ``"rarities": {"<rarity key>": "<svg ...>"}``.

Building it means reading every cached file, serializing ~700 KB of JSON and
gzipping it, which is too much work to repeat per request on a small VM. The
result is kept in memory with its gzip encoding and ETag, and rebuilt only when
the set list or the symbol cache changes.
"""

import threading
from dataclasses import dataclass
from pathlib import Path

from src.cache.cache_manager import CacheManager
from src.config import GAME, GAME_DATA_DIR, RARITIES, logger
from src.services.json_payload import JsonPayload, serialize_payload


@dataclass(frozen=True)
class SetIconsPayloads:
    """Both formats of the response, built from one read of the icon files."""

    deduped: JsonPayload
    """``?v=2``: each distinct SVG once, sets map to an index."""
    legacy: JsonPayload
    """Bare URL: flat set id → SVG map, for bundles from before ``?v=2``."""


@dataclass(frozen=True)
class _Entry:
    cache_manager: CacheManager
    generation: int
    set_ids: tuple[str, ...]
    payloads: SetIconsPayloads


def _rarity_symbols() -> dict[str, str]:
    """The rarities' own symbols, which a game ships beside its sets."""
    folder = GAME_DATA_DIR / "rarities"
    files = {key: folder / f"{key}.svg" for key in RARITIES}
    return {key: path.read_text(encoding="utf-8") for key, path in files.items() if path.is_file()}


def build_set_icons_payloads(cache_manager: CacheManager, sets: list[dict]) -> SetIconsPayloads:
    """Serialize the cached icons of ``sets`` in both response formats.

    Sets whose icon isn't cached are left out; the client falls back to the
    Scryfall URL for those.
    """
    icons: list[str] = []
    index_by_svg: dict[str, int] = {}
    set_index: dict[str, int] = {}
    flat: dict[str, str] = {}

    for s in sets:
        set_id = s.get("id")
        if not set_id:
            continue
        # Display endpoint: serve whatever icon is cached rather than dropping
        # it during a version-bump window. Freshness is the background
        # preload's job (it re-downloads on a version change).
        cached_path = cache_manager.get_symbol(set_id)
        if not cached_path:
            continue
        try:
            svg = Path(cached_path).read_text(encoding="utf-8")
        except Exception as e:
            logger.warning(f"Failed to read cached symbol for {set_id}: {e}")
            continue

        index = index_by_svg.get(svg)
        if index is None:
            index = len(icons)
            index_by_svg[svg] = index
            icons.append(svg)
        set_index[set_id] = index
        flat[set_id] = svg

    deduped: dict = {"icons": icons, "sets": set_index}
    if GAME.has_rarity_symbols:
        deduped["rarities"] = _rarity_symbols()
    return SetIconsPayloads(
        deduped=serialize_payload(deduped),
        legacy=serialize_payload(flat),
    )


class SetIconsCache:
    """Holds the last built payloads; rebuilds when their inputs change.

    The key is the cache manager, its symbol generation (bumped on every symbol
    write or removal) and the ordered set ids. The generation is read *before*
    building, so a file that changes mid-build leaves the entry stale and the
    next request rebuilds it.
    """

    def __init__(self) -> None:
        self._entry: _Entry | None = None
        self._lock = threading.Lock()

    def get(self, cache_manager: CacheManager, sets: list[dict]) -> SetIconsPayloads:
        set_ids = tuple(str(s.get("id") or "") for s in sets)
        entry = self._entry
        if entry is not None and self._is_current(entry, cache_manager, set_ids):
            return entry.payloads

        # One build at a time: concurrent first requests wait for it instead of
        # each reading ~1000 files.
        with self._lock:
            entry = self._entry
            if entry is not None and self._is_current(entry, cache_manager, set_ids):
                return entry.payloads
            generation = cache_manager.symbol_generation
            payloads = build_set_icons_payloads(cache_manager, sets)
            self._entry = _Entry(cache_manager, generation, set_ids, payloads)
            return payloads

    @staticmethod
    def _is_current(entry: _Entry, cache_manager: CacheManager, set_ids: tuple[str, ...]) -> bool:
        return (
            entry.cache_manager is cache_manager
            and entry.generation == cache_manager.symbol_generation
            and entry.set_ids == set_ids
        )
