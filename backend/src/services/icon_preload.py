"""Fill the on-disk set icon cache from Scryfall.

Used two ways:

- On app startup, in a background thread (``src.api.routes.lifespan``), so a
  fresh instance downloads icons that weren't committed yet.
- As a CLI, ``python -m src.services.icon_preload``, run weekly by the
  ``refresh-set-icons`` workflow. Files written at runtime on Fly are lost on
  the next deploy, so the workflow commits the refreshed cache instead.

An icon whose version query merely rolled is revalidated (304) rather than
re-downloaded; see ``fetch_symbol``.
"""

import sys
import threading
import time

from src.cache.cache_manager import CacheManager, get_cache_manager
from src.config import ICON_REFRESH_MIN_INTERVAL_SECONDS, logger
from src.services.helpers import fetch_symbol
from src.services.scryfall_client import ScryfallClient, get_scryfall_client


def preload_icon_cache(
    scryfall_client: ScryfallClient, cache_manager: CacheManager | None = None
) -> dict[str, int]:
    """Fetch every non-digital set's icon that isn't cached at its current version.

    Returns:
        Counts per outcome: ``cached``, ``revalidated``, ``downloaded`` and
        ``failed`` (plus any other outcome ``fetch_symbol`` reports).

    Raises:
        Whatever ``fetch_sets`` raises when the set list can't be loaded.
    """
    cache_manager = cache_manager or get_cache_manager()
    sets = scryfall_client.filter_non_digital(scryfall_client.fetch_sets())

    counts = {"cached": 0, "revalidated": 0, "downloaded": 0, "failed": 0}
    # Coalesce the many per-fetch manifest writes into a single flush.
    with cache_manager.batch_symbol_writes():
        for s in sets:
            set_id = s.get("id")
            symbol_url = s.get("icon_svg_uri")
            if not set_id or not symbol_url:
                continue

            if cache_manager.get_symbol(set_id, cache_manager.symbol_version(symbol_url)):
                counts["cached"] += 1
                continue

            outcome = fetch_symbol(set_id, symbol_url, f"set '{s.get('name')}'").outcome
            counts[outcome] = counts.get(outcome, 0) + 1

    logger.info(f"Icon cache preload complete: {summarize(counts)}")
    return counts


_run_lock = threading.Lock()  # held while a refresh runs in this process
_request_lock = threading.Lock()
_last_requested = float("-inf")


def run_icon_refresh(scryfall_client: ScryfallClient) -> dict[str, int] | None:
    """Run :func:`preload_icon_cache` unless a refresh is already running.

    Returns:
        The counts, or None when another refresh was already running.
    """
    if not _run_lock.acquire(blocking=False):
        return None
    try:
        return preload_icon_cache(scryfall_client)
    finally:
        _run_lock.release()


def request_icon_refresh() -> bool:
    """Refresh the icon cache in a background thread, if one isn't due already.

    Called from PDF rendering when it had to use an older icon. Starts at most
    one refresh per ``ICON_REFRESH_MIN_INTERVAL_SECONDS`` and never two at once,
    so a burst of PDFs (or a Scryfall outage) can't fan out into refreshes.

    Returns:
        Whether a refresh was started.
    """
    global _last_requested
    with _request_lock:
        now = time.monotonic()
        if _run_lock.locked() or now - _last_requested < ICON_REFRESH_MIN_INTERVAL_SECONDS:
            return False
        _last_requested = now
    threading.Thread(target=_background_refresh, name="icon-refresh", daemon=True).start()
    return True


def _background_refresh() -> None:
    try:
        counts = run_icon_refresh(get_scryfall_client())
    except Exception as e:
        logger.warning(f"Background icon refresh failed: {e}")
        return
    if counts is not None:
        logger.info(f"Background icon refresh: {summarize(counts)}")


def summarize(counts: dict[str, int]) -> str:
    return (
        f"{counts['downloaded']} downloaded, {counts['revalidated']} revalidated, "
        f"{counts['cached']} already cached, {counts['failed']} failed"
    )


def main() -> int:
    """CLI entry point: refresh the cache, print the counts, exit 1 on failure."""
    try:
        counts = preload_icon_cache(get_scryfall_client())
    except Exception as e:
        print(f"Icon cache refresh failed: {e}", file=sys.stderr)
        return 1
    print(f"Icon cache refresh: {summarize(counts)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
