"""``CacheManager.get_or_fetch``: stale-while-revalidate and single-flight.

Once a key has been fetched, a request never waits on (or fails because of)
the upstream again: an expired entry is served stale while one background
refresh runs, and a failed refresh keeps the stale value and backs off.
"""

import threading
import time
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from src.cache.cache_manager import CacheManager
from src.services.scryfall_client import ScryfallClient


@pytest.fixture
def cm(tmp_path) -> CacheManager:
    return CacheManager(ttl=3600, symbol_cache_dir=tmp_path)


def _wait_for_refresh(cm: CacheManager, key: str) -> None:
    thread = cm._refresh_threads.get(key)
    if thread is not None:
        thread.join(timeout=5)
        assert not thread.is_alive()


@pytest.mark.unit
class TestStaleWhileRevalidate:
    def test_cold_miss_fetches_synchronously(self, cm: CacheManager):
        assert cm.get_or_fetch("k", lambda: "v1") == "v1"
        assert cm.get("k") == "v1"

    def test_cold_miss_failure_raises(self, cm: CacheManager):
        def boom() -> str:
            raise RuntimeError("upstream down")

        with pytest.raises(RuntimeError):
            cm.get_or_fetch("k", boom)

    def test_cold_miss_failure_fails_fast_for_a_while(self, cm: CacheManager):
        calls = 0

        def boom() -> str:
            nonlocal calls
            calls += 1
            raise RuntimeError("upstream down")

        for _ in range(3):
            with pytest.raises(RuntimeError, match="upstream down"):
                cm.get_or_fetch("k", boom)
        assert calls == 1  # the later callers didn't hit the upstream again

    def test_cold_miss_failure_is_retried_after_the_window(self, cm: CacheManager):
        def boom() -> str:
            raise RuntimeError("upstream down")

        with patch("src.cache.cache_manager.COLD_FETCH_FAILURE_SECONDS", 0):
            with pytest.raises(RuntimeError):
                cm.get_or_fetch("k", boom)
            assert cm.get_or_fetch("k", lambda: "v1") == "v1"
        assert "k" not in cm._cold_failures

    def test_callers_queued_behind_a_failing_cold_fetch_fail_without_refetching(
        self, cm: CacheManager
    ):
        started = threading.Event()
        release = threading.Event()
        calls = 0

        def slow_failure() -> str:
            nonlocal calls
            calls += 1
            started.set()
            release.wait(5)
            raise RuntimeError("upstream down")

        errors: list[BaseException] = []

        def caller() -> None:
            try:
                cm.get_or_fetch("k", slow_failure)
            except RuntimeError as e:
                errors.append(e)

        first = threading.Thread(target=caller)
        first.start()
        assert started.wait(5)
        waiters = [threading.Thread(target=caller) for _ in range(4)]
        for t in waiters:
            t.start()
        time.sleep(0.1)  # let them queue on the key lock
        release.set()
        for t in [first, *waiters]:
            t.join(timeout=5)

        assert calls == 1
        assert len(errors) == 5

    def test_failure_window_is_per_key(self, cm: CacheManager):
        def boom() -> str:
            raise RuntimeError("upstream down")

        with pytest.raises(RuntimeError):
            cm.get_or_fetch("a", boom)
        assert cm.get_or_fetch("b", lambda: "vb") == "vb"

    def test_expired_entry_is_served_stale_and_refreshed_in_background(self, cm: CacheManager):
        cm.get_or_fetch("k", lambda: "v1")
        cm.invalidate("k")  # the fresh copy expires

        release = threading.Event()

        def slow_fetch() -> str:
            release.wait(5)
            return "v2"

        t0 = time.monotonic()
        assert cm.get_or_fetch("k", slow_fetch) == "v1"  # stale, without waiting
        assert time.monotonic() - t0 < 1

        release.set()
        _wait_for_refresh(cm, "k")
        assert cm.get_or_fetch("k", lambda: "unused") == "v2"

    def test_failed_refresh_keeps_serving_stale_and_backs_off(self, cm: CacheManager):
        cm.get_or_fetch("k", lambda: "v1")
        cm.invalidate("k")
        calls = 0

        def failing() -> str:
            nonlocal calls
            calls += 1
            raise RuntimeError("upstream down")

        assert cm.get_or_fetch("k", failing) == "v1"
        _wait_for_refresh(cm, "k")
        # Within the backoff window: still stale, and no new attempt.
        assert cm.get_or_fetch("k", failing) == "v1"
        _wait_for_refresh(cm, "k")
        assert calls == 1

    def test_refresh_retries_after_backoff(self, cm: CacheManager):
        cm.get_or_fetch("k", lambda: "v1")
        cm.invalidate("k")

        def failing() -> str:
            raise RuntimeError("upstream down")

        with patch("src.cache.cache_manager.STALE_REFRESH_RETRY_SECONDS", 0):
            cm.get_or_fetch("k", failing)
            _wait_for_refresh(cm, "k")
            assert cm.get_or_fetch("k", lambda: "v2") == "v1"
            _wait_for_refresh(cm, "k")
        assert cm.get("k") == "v2"

    def test_only_one_background_refresh_at_a_time(self, cm: CacheManager):
        cm.get_or_fetch("k", lambda: "v1")
        cm.invalidate("k")
        release = threading.Event()
        calls = 0

        def slow_fetch() -> str:
            nonlocal calls
            calls += 1
            release.wait(5)
            return "v2"

        for _ in range(5):
            assert cm.get_or_fetch("k", slow_fetch) == "v1"
        release.set()
        _wait_for_refresh(cm, "k")
        assert calls == 1

    def test_concurrent_cold_misses_share_one_fetch(self, cm: CacheManager):
        calls = 0
        start = threading.Barrier(5)

        def slow_fetch() -> str:
            nonlocal calls
            calls += 1
            time.sleep(0.2)
            return "v1"

        results: list[str] = []

        def worker() -> None:
            start.wait()
            results.append(cm.get_or_fetch("k", slow_fetch))

        threads = [threading.Thread(target=worker) for _ in range(5)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=5)
        assert results == ["v1"] * 5
        assert calls == 1

    def test_clear_drops_stale_values(self, cm: CacheManager):
        cm.get_or_fetch("k", lambda: "v1")
        cm.clear()

        def boom() -> str:
            raise RuntimeError("upstream down")

        with pytest.raises(RuntimeError):
            cm.get_or_fetch("k", boom)


@pytest.mark.unit
def test_fetch_sets_serves_stale_sets_while_scryfall_is_down(tmp_path):
    """The user-facing case: Scryfall fails after the 24h entry expired."""
    client = ScryfallClient()
    client.cache_manager = CacheManager(symbol_cache_dir=tmp_path)
    sets = [{"id": "s1", "name": "Set 1"}]
    client.cache_manager.set("sets", sets)
    client.cache_manager._last_good["sets"] = sets
    client.cache_manager.invalidate("sets")

    with patch.object(
        client.session, "get", side_effect=HTTPException(status_code=500, detail="down")
    ):
        assert client.fetch_sets() == sets
        _wait_for_refresh(client.cache_manager, "sets")
