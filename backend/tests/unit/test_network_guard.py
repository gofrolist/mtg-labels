"""The autouse guard in conftest keeps the suite offline."""

import socket

import pytest
import requests

from tests.conftest import NetworkBlockedError


@pytest.mark.unit
def test_connecting_off_this_machine_fails():
    with pytest.raises(NetworkBlockedError):
        socket.create_connection(("192.0.2.1", 443), timeout=1)


@pytest.mark.unit
def test_resolving_a_public_host_fails():
    with pytest.raises(NetworkBlockedError):
        socket.getaddrinfo("api.scryfall.com", 443)


@pytest.mark.unit
def test_requests_to_scryfall_fail_fast():
    with pytest.raises((NetworkBlockedError, requests.RequestException)):
        requests.get("https://api.scryfall.com/sets", timeout=5)


@pytest.mark.unit
def test_loopback_is_allowed():
    server = socket.socket()
    server.bind(("127.0.0.1", 0))
    server.listen()
    try:
        socket.create_connection(server.getsockname(), timeout=1).close()
    finally:
        server.close()
