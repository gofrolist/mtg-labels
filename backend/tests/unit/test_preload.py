"""Unit tests for icon cache preload functionality."""

from unittest.mock import Mock, patch

import pytest

from src.cache.cache_manager import CacheManager
from src.services.helpers import SymbolFetch
from src.services.icon_preload import main, preload_icon_cache


def _client(sets: list[dict]) -> Mock:
    client = Mock()
    client.fetch_sets.return_value = sets
    client.filter_non_digital.return_value = sets
    return client


@pytest.fixture
def filtered_sets():
    return [
        {"id": "set-a", "name": "Set A", "icon_svg_uri": "https://svgs.scryfall.io/a.svg"},
        {"id": "set-b", "name": "Set B", "icon_svg_uri": "https://svgs.scryfall.io/b.svg"},
        {"id": "set-c", "name": "Set C", "icon_svg_uri": "https://svgs.scryfall.io/c.svg"},
    ]


@pytest.mark.unit
class TestPreloadIconCache:
    """Tests for preload_icon_cache."""

    def test_skips_cached_downloads_uncached(self, filtered_sets, tmp_path):
        """Preload skips already-cached icons and fetches uncached ones."""
        cm = CacheManager(symbol_cache_dir=tmp_path)
        # Pre-cache set-a: file + manifest entry (its URL has no version, so "").
        cm.save_symbol("set-a", b'<svg xmlns="http://www.w3.org/2000/svg"><circle/></svg>', "")

        with patch("src.services.icon_preload.fetch_symbol") as mock_fetch:
            mock_fetch.return_value = SymbolFetch("/tmp/x.svg", "downloaded")
            counts = preload_icon_cache(_client(filtered_sets), cm)

        assert counts == {"cached": 1, "revalidated": 0, "downloaded": 2, "failed": 0}

        # set-a was cached, so only set-b and set-c should be fetched
        assert mock_fetch.call_count == 2
        mock_fetch.assert_any_call("set-b", "https://svgs.scryfall.io/b.svg", "set 'Set B'")
        mock_fetch.assert_any_call("set-c", "https://svgs.scryfall.io/c.svg", "set 'Set C'")

    def _run_preload(self, filtered_sets, tmp_path, outcome):
        """Run the preload with every fetch reporting ``outcome``; return the log."""
        cm = CacheManager(symbol_cache_dir=tmp_path)

        with (
            patch("src.services.icon_preload.fetch_symbol") as mock_fetch,
            patch("src.services.icon_preload.logger") as mock_logger,
        ):
            mock_fetch.return_value = SymbolFetch("/tmp/x.svg", outcome)
            preload_icon_cache(_client(filtered_sets), cm)

        assert mock_fetch.call_count == 3
        mock_logger.error.assert_not_called()
        return mock_logger.info.call_args[0][0]

    def test_counts_revalidations_separately_from_downloads(self, filtered_sets, tmp_path):
        """A revalidated icon is reported as revalidated, not as a download."""
        summary = self._run_preload(filtered_sets, tmp_path, "revalidated")

        assert "3 revalidated" in summary
        assert "0 downloaded" in summary
        assert "0 already cached" in summary
        assert "0 failed" in summary

    def test_counts_downloads(self, filtered_sets, tmp_path):
        """A downloaded icon is reported as a download."""
        summary = self._run_preload(filtered_sets, tmp_path, "downloaded")

        assert "3 downloaded" in summary
        assert "0 revalidated" in summary

    def test_does_not_raise_on_an_unknown_outcome(self, filtered_sets, tmp_path):
        """An outcome absent from the counters is tallied, not a KeyError."""
        # The counters are pre-seeded with the known outcomes, so only an
        # outcome outside that set exercises the `counts.get(outcome, 0)` path.
        summary = self._run_preload(filtered_sets, tmp_path, "skipped-for-some-new-reason")

        # The unknown outcome is counted under its own key, leaving the
        # reported categories at zero rather than inflating one of them.
        assert "0 downloaded" in summary
        assert "0 revalidated" in summary
        assert "0 failed" in summary

    def test_raises_when_the_set_list_fails(self, tmp_path):
        """The CLI needs the failure: it must exit non-zero, not report 0 changes."""
        client = Mock()
        client.fetch_sets.side_effect = Exception("Network error")
        with pytest.raises(Exception, match="Network error"):
            preload_icon_cache(client, CacheManager(symbol_cache_dir=tmp_path))

    def test_startup_preload_handles_errors_gracefully(self):
        """The app's startup preload logs a failure instead of raising."""
        with patch(
            "src.api.routes.run_icon_refresh", side_effect=Exception("Network error")
        ) as refresh:
            from src.api.routes import _preload_icon_cache

            # Should not raise
            _preload_icon_cache()
        refresh.assert_called_once()


@pytest.mark.unit
def test_cli_prints_counts_and_exits_zero(capsys):
    counts = {"cached": 5, "revalidated": 1, "downloaded": 2, "failed": 0}
    with patch("src.services.icon_preload.preload_icon_cache", return_value=counts):
        assert main() == 0
    assert capsys.readouterr().out.strip() == (
        "Icon cache refresh: 2 downloaded, 1 revalidated, 5 already cached, 0 failed"
    )


@pytest.mark.unit
def test_cli_exits_nonzero_when_the_refresh_fails(capsys):
    with patch("src.services.icon_preload.preload_icon_cache", side_effect=RuntimeError("down")):
        assert main() == 1
    assert "down" in capsys.readouterr().err
