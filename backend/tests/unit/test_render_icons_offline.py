"""Set icons in the PDF render path never wait on the network for a file on disk."""

import threading
from unittest.mock import Mock, patch

import pytest

from src.cache.cache_manager import CacheManager
from src.services import icon_preload
from src.services.helpers import get_symbol_file
from src.services.pdf_generator import PDFGenerator

SVG = b'<svg xmlns="http://www.w3.org/2000/svg"><circle/></svg>'
SET = {"id": "s", "name": "Set", "icon_svg_uri": "https://svgs.scryfall.io/sets/s.svg?200"}


@pytest.fixture
def cache(tmp_path, monkeypatch):
    manager = CacheManager(symbol_cache_dir=tmp_path)
    monkeypatch.setattr("src.services.helpers.get_cache_manager", lambda: manager)
    monkeypatch.setattr("src.services.helpers.SCRYFALL_API_RATE_LIMIT_DELAY", 0)
    return manager


class TestGetSymbolFile:
    def test_current_icon_needs_no_network(self, cache):
        path = cache.save_symbol("s", SVG, "200")
        with patch("src.services.helpers._icon_http.get") as get:
            assert get_symbol_file(SET) == path
        get.assert_not_called()

    def test_older_icon_is_used_at_once_and_a_refresh_requested(self, cache):
        path = cache.save_symbol("s", SVG, "100")
        with (
            patch("src.services.helpers._icon_http.get") as get,
            patch("src.services.icon_preload.request_icon_refresh") as refresh,
        ):
            assert get_symbol_file(SET) == path
        get.assert_not_called()
        refresh.assert_called_once()

    def test_a_new_set_with_nothing_on_disk_is_downloaded(self, cache):
        ok = Mock(status_code=200, content=SVG, headers={})
        with patch("src.services.helpers._icon_http.get", return_value=ok) as get:
            path = get_symbol_file(SET)
        assert path is not None
        get.assert_called_once()


class TestRequestIconRefresh:
    @pytest.fixture(autouse=True)
    def fresh_state(self, monkeypatch):
        monkeypatch.setattr(icon_preload, "_last_requested", float("-inf"))
        monkeypatch.setattr(icon_preload, "_run_lock", threading.Lock())

    def test_starts_one_refresh_then_waits_out_the_interval(self, monkeypatch):
        monkeypatch.setattr(icon_preload, "ICON_REFRESH_MIN_INTERVAL_SECONDS", 600)
        done = threading.Event()
        with patch.object(icon_preload, "_background_refresh", side_effect=done.set) as run:
            assert icon_preload.request_icon_refresh() is True
            assert done.wait(5)
            assert icon_preload.request_icon_refresh() is False
        assert run.call_count == 1

    def test_never_starts_while_a_refresh_is_running(self, monkeypatch):
        monkeypatch.setattr(icon_preload, "ICON_REFRESH_MIN_INTERVAL_SECONDS", 0)
        icon_preload._run_lock.acquire()
        try:
            with patch.object(icon_preload, "_background_refresh") as run:
                assert icon_preload.request_icon_refresh() is False
            run.assert_not_called()
        finally:
            icon_preload._run_lock.release()

    def test_run_icon_refresh_skips_when_one_is_running(self):
        icon_preload._run_lock.acquire()
        try:
            with patch.object(icon_preload, "preload_icon_cache") as preload:
                assert icon_preload.run_icon_refresh(Mock()) is None
            preload.assert_not_called()
        finally:
            icon_preload._run_lock.release()

    def test_a_failing_background_refresh_is_logged_not_raised(self):
        with (
            patch.object(icon_preload, "preload_icon_cache", side_effect=RuntimeError("down")),
            patch.object(icon_preload, "ScryfallClient"),
            patch.object(icon_preload, "logger") as log,
        ):
            icon_preload._background_refresh()
        log.warning.assert_called_once()


def test_pdf_looks_each_set_icon_up_once(tmp_path):
    """A set expanded into many divider labels resolves its icon once per PDF."""
    labels = [{**SET, "letter": letter} for letter in "ABCDEFGHIJ"]
    with patch("src.services.pdf_generator.get_symbol_file", return_value=None) as lookup:
        PDFGenerator(labels, view_mode="sets").generate()
    assert lookup.call_count == 1
