"""
Pytest configuration and shared fixtures for MTG Label Generator tests.
"""

import ipaddress
import socket
from unittest.mock import Mock

import pytest

from src.cache.cache_manager import get_cache_manager


class NetworkBlockedError(RuntimeError):
    """A test tried to reach a host other than this machine."""


def _is_local(address: object) -> bool:
    if not isinstance(address, tuple):  # AF_UNIX path
        return True
    host = address[0]
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


@pytest.fixture(autouse=True)
def _block_network(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch):
    """Fail any test that opens a connection off this machine.

    Tests must not depend on Scryfall being up (or on the network at all):
    mock the client instead. A test that really needs the internet is marked
    ``@pytest.mark.network`` and is deselected by default (see pyproject.toml).
    """
    if request.node.get_closest_marker("network"):
        return
    real_connect = socket.socket.connect
    real_connect_ex = socket.socket.connect_ex

    def guard(address: object) -> None:
        if not _is_local(address):
            raise NetworkBlockedError(f"test tried to connect to {address!r}")

    def connect(self: socket.socket, address: object) -> None:
        guard(address)
        return real_connect(self, address)  # type: ignore[arg-type]

    def connect_ex(self: socket.socket, address: object) -> int:
        guard(address)
        return real_connect_ex(self, address)  # type: ignore[arg-type]

    real_getaddrinfo = socket.getaddrinfo

    def getaddrinfo(host: object, *args: object, **kwargs: object):  # type: ignore[no-untyped-def]
        # Fail at the DNS lookup too, so an offline run fails fast.
        if isinstance(host, (str, bytes)):
            name = host.decode() if isinstance(host, bytes) else host
            if not _is_local((name, 0)):
                raise NetworkBlockedError(f"test tried to resolve {name!r}")
        return real_getaddrinfo(host, *args, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setattr(socket.socket, "connect", connect)
    monkeypatch.setattr(socket.socket, "connect_ex", connect_ex)
    monkeypatch.setattr(socket, "getaddrinfo", getaddrinfo)


@pytest.fixture(autouse=True)
def _no_startup_icon_preload(monkeypatch: pytest.MonkeyPatch):
    """The app's lifespan starts a background icon refresh against Scryfall.
    Stub it for every test: it would race the test and reach the network."""
    monkeypatch.setattr("src.api.routes.run_icon_refresh", lambda client: None)


@pytest.fixture(autouse=True)
def _forget_cold_fetch_failures():
    """A failed first fetch fails fast for a while on the shared cache manager;
    don't let one test's mocked outage fail the next test's fetch."""
    get_cache_manager()._cold_failures.clear()
    yield
    get_cache_manager()._cold_failures.clear()


@pytest.fixture
def mock_scryfall_response() -> dict:
    """Mock Scryfall API response for sets."""
    return {
        "data": [
            {
                "id": "test-set-1",
                "name": "Test Set 1",
                "code": "TS1",
                "set_type": "expansion",
                "card_count": 100,
                "released_at": "2023-01-01",
                "icon_svg_uri": "https://example.com/symbol.svg",
                "scryfall_uri": "https://api.scryfall.com/sets/test-set-1",
            },
            {
                "id": "test-set-2",
                "name": "Test Set 2",
                "code": "TS2",
                "set_type": "core",
                "card_count": 200,
                "released_at": "2023-06-01",
                "icon_svg_uri": "https://example.com/symbol2.svg",
                "scryfall_uri": "https://api.scryfall.com/sets/test-set-2",
            },
        ]
    }


@pytest.fixture
def sample_set_data() -> list[dict]:
    """Sample set data for testing."""
    return [
        {
            "id": "test-set-1",
            "name": "Test Set 1",
            "code": "TS1",
            "set_type": "expansion",
            "card_count": 100,
            "released_at": "2023-01-01",
            "icon_svg_uri": "https://example.com/symbol.svg",
        },
        {
            "id": "test-set-2",
            "name": "Test Set 2",
            "code": "TS2",
            "set_type": "core",
            "card_count": 200,
            "released_at": "2023-06-01",
            "icon_svg_uri": "https://example.com/symbol2.svg",
        },
    ]


@pytest.fixture
def mock_requests_session():
    """Mock requests session for API testing."""
    session = Mock()
    session.get = Mock()
    session.post = Mock()
    return session


@pytest.fixture
def temp_image_dir(tmp_path):
    """Temporary directory for test images."""
    image_dir = tmp_path / "static" / "images"
    image_dir.mkdir(parents=True, exist_ok=True)
    return image_dir


@pytest.fixture
def mock_svg_file(tmp_path):
    """Create a mock SVG file for testing."""
    svg_file = tmp_path / "test_symbol.svg"
    svg_content = """<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <circle cx="50" cy="50" r="40" fill="blue"/>
</svg>"""
    svg_file.write_text(svg_content)
    return svg_file
