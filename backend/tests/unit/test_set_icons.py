"""Unit tests for /api/set-icons endpoint."""

import gzip
import json
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from src.api.routes import create_app
from src.cache.cache_manager import CacheManager
from src.services.set_icons import SetIconsCache


@pytest.fixture
def app():
    """Create a test app without triggering startup preload."""
    with patch("src.api.routes._preload_icon_cache"):
        return create_app()


@pytest.fixture
def client(app):
    return TestClient(app)


@pytest.fixture
def cache_with_symbols(tmp_path):
    """Create a cache manager with some pre-cached symbols."""
    cm = CacheManager(symbol_cache_dir=tmp_path)

    # Cache two sets: file + manifest entry (their URLs have no version, so "").
    cm.save_symbol("set-a", b'<svg xmlns="http://www.w3.org/2000/svg"><circle/></svg>', "")
    cm.save_symbol("set-b", b'<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>', "")
    return cm


@pytest.fixture
def filtered_sets():
    return [
        {"id": "set-a", "name": "Set A", "icon_svg_uri": "https://svgs.scryfall.io/a.svg"},
        {"id": "set-b", "name": "Set B", "icon_svg_uri": "https://svgs.scryfall.io/b.svg"},
        {"id": "set-c", "name": "Set C", "icon_svg_uri": "https://svgs.scryfall.io/c.svg"},
    ]


CIRCLE = b'<svg xmlns="http://www.w3.org/2000/svg"><circle/></svg>'


@pytest.fixture
def get_icons(client):
    """GET /api/set-icons against the given cache and sets."""

    def _get(cache, sets, headers=None, url="/api/set-icons?v=2"):
        with (
            patch("src.api.routes.scryfall_client") as mock_client,
            patch("src.api.routes.get_cache_manager", return_value=cache),
        ):
            mock_client.fetch_sets.return_value = sets
            mock_client.filter_non_digital.return_value = sets
            return client.get(url, headers=headers or {})

    return _get


def resolve(data: dict) -> dict[str, str]:
    """Expand the deduplicated payload back into set_id -> svg."""
    return {set_id: data["icons"][i] for set_id, i in data["sets"].items()}


@pytest.mark.unit
class TestSetIconsEndpoint:
    """Tests for GET /api/set-icons."""

    def test_returns_cached_icons(self, get_icons, cache_with_symbols, filtered_sets):
        """Endpoint returns SVG content for cached icons, omits uncached."""
        response = get_icons(cache_with_symbols, filtered_sets)

        assert response.status_code == 200
        icons = resolve(response.json())

        # set-a and set-b are cached, set-c is not
        assert set(icons) == {"set-a", "set-b"}
        assert "<circle/>" in icons["set-a"]
        assert "<rect/>" in icons["set-b"]

    def test_shared_icons_are_sent_once(self, get_icons, tmp_path):
        """Sets with byte-identical icons point at a single entry."""
        cm = CacheManager(symbol_cache_dir=tmp_path)
        for set_id in ("parent", "commander", "promo"):
            cm.save_symbol(set_id, CIRCLE, "")
        sets = [{"id": i} for i in ("parent", "commander", "promo")]

        data = get_icons(cm, sets).json()

        assert len(data["icons"]) == 1
        assert data["sets"] == {"parent": 0, "commander": 0, "promo": 0}

    def test_has_cache_control_headers(self, get_icons, cache_with_symbols, filtered_sets):
        """Endpoint sets proper Cache-Control headers."""
        response = get_icons(cache_with_symbols, filtered_sets)

        assert "max-age=3600" in response.headers["cache-control"]
        assert "stale-while-revalidate=86400" in response.headers["cache-control"]
        assert "accept-encoding" in response.headers["vary"].lower()

    def test_empty_when_no_cache(self, get_icons, tmp_path, filtered_sets):
        """Endpoint returns no icons when nothing is cached."""
        empty_cache = CacheManager(symbol_cache_dir=tmp_path)

        response = get_icons(empty_cache, filtered_sets)

        assert response.status_code == 200
        assert response.json() == {"icons": [], "sets": {}}

    def test_gzipped_when_accepted(self, get_icons, cache_with_symbols, filtered_sets):
        """The pre-compressed body is sent as-is, not compressed a second time."""
        response = get_icons(cache_with_symbols, filtered_sets, headers={"Accept-Encoding": "gzip"})

        assert response.headers["content-encoding"] == "gzip"
        # TestClient (httpx) decodes gzip once: valid JSON means single encoding.
        assert "set-a" in response.json()["sets"]

    def test_identity_when_gzip_not_accepted(self, get_icons, cache_with_symbols, filtered_sets):
        response = get_icons(
            cache_with_symbols, filtered_sets, headers={"Accept-Encoding": "identity"}
        )

        assert "content-encoding" not in response.headers
        assert "set-a" in json.loads(response.content)["sets"]

    def test_not_modified_when_etag_matches(self, get_icons, cache_with_symbols, filtered_sets):
        etag = get_icons(cache_with_symbols, filtered_sets).headers["etag"]

        response = get_icons(cache_with_symbols, filtered_sets, headers={"If-None-Match": etag})

        assert response.status_code == 304
        assert response.content == b""
        assert response.headers["etag"] == etag
        assert "max-age=3600" in response.headers["cache-control"]

    def test_etag_changes_when_an_icon_changes(self, get_icons, cache_with_symbols, filtered_sets):
        etag = get_icons(cache_with_symbols, filtered_sets).headers["etag"]
        cache_with_symbols.save_symbol("set-c", CIRCLE, "")

        response = get_icons(cache_with_symbols, filtered_sets, headers={"If-None-Match": etag})

        assert response.status_code == 200
        assert response.headers["etag"] != etag
        assert "set-c" in response.json()["sets"]


@pytest.mark.unit
class TestSetIconsLegacyFormat:
    """The bare URL keeps the flat format for bundles from before ``?v=2``."""

    def test_bare_url_returns_flat_map(self, get_icons, cache_with_symbols, filtered_sets):
        response = get_icons(cache_with_symbols, filtered_sets, url="/api/set-icons")

        assert response.status_code == 200
        data = response.json()
        assert set(data) == {"set-a", "set-b"}
        assert "<circle/>" in data["set-a"]
        assert "<rect/>" in data["set-b"]

    def test_v1_returns_flat_map(self, get_icons, cache_with_symbols, filtered_sets):
        response = get_icons(cache_with_symbols, filtered_sets, url="/api/set-icons?v=1")

        assert set(response.json()) == {"set-a", "set-b"}

    def test_formats_have_distinct_etags(self, get_icons, cache_with_symbols, filtered_sets):
        legacy = get_icons(cache_with_symbols, filtered_sets, url="/api/set-icons")
        deduped = get_icons(cache_with_symbols, filtered_sets)

        assert legacy.headers["etag"] != deduped.headers["etag"]
        # One format's ETag must not revalidate the other's cached body.
        response = get_icons(
            cache_with_symbols, filtered_sets, headers={"If-None-Match": legacy.headers["etag"]}
        )
        assert response.status_code == 200

    def test_invalid_version_is_rejected(self, get_icons, cache_with_symbols, filtered_sets):
        response = get_icons(cache_with_symbols, filtered_sets, url="/api/set-icons?v=two")

        assert response.status_code == 422


@pytest.mark.unit
class TestSetIconsCache:
    """The payload is built once and rebuilt only when its inputs change."""

    def test_reuses_payload_while_nothing_changes(self, cache_with_symbols, filtered_sets):
        cache = SetIconsCache()
        first = cache.get(cache_with_symbols, filtered_sets)

        with patch("src.services.set_icons.build_set_icons_payloads") as build:
            again = cache.get(cache_with_symbols, filtered_sets)

        build.assert_not_called()
        assert again is first

    def test_rebuilds_after_symbol_saved(self, cache_with_symbols, filtered_sets):
        cache = SetIconsCache()
        first = cache.get(cache_with_symbols, filtered_sets)

        cache_with_symbols.save_symbol("set-c", CIRCLE, "")

        assert cache.get(cache_with_symbols, filtered_sets) is not first

    def test_rebuilds_after_a_corrupt_symbol_is_dropped(self, cache_with_symbols, filtered_sets):
        cache = SetIconsCache()
        cache.get(cache_with_symbols, filtered_sets)

        # A lookup that finds an emptied file deletes it, which counts as a change.
        (cache_with_symbols.symbol_cache_dir / "set-a.svg").write_bytes(b"")
        assert cache_with_symbols.get_symbol("set-a") is None

        data = json.loads(cache.get(cache_with_symbols, filtered_sets).deduped.body)
        assert "set-a" not in data["sets"]

    def test_rebuilds_when_set_list_changes(self, cache_with_symbols, filtered_sets):
        cache = SetIconsCache()
        cache.get(cache_with_symbols, filtered_sets)

        data = json.loads(cache.get(cache_with_symbols, filtered_sets[:1]).deduped.body)

        assert set(data["sets"]) == {"set-a"}

    def test_rebuilds_for_another_cache_manager(self, cache_with_symbols, filtered_sets, tmp_path):
        cache = SetIconsCache()
        cache.get(cache_with_symbols, filtered_sets)
        other = CacheManager(symbol_cache_dir=tmp_path / "other")

        data = json.loads(cache.get(other, filtered_sets).deduped.body)

        assert data == {"icons": [], "sets": {}}

    def test_gzip_body_matches_body(self, cache_with_symbols, filtered_sets):
        payloads = SetIconsCache().get(cache_with_symbols, filtered_sets)

        for payload in (payloads.deduped, payloads.legacy):
            assert gzip.decompress(payload.gzip_body) == payload.body
