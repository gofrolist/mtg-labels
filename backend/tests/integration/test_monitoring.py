"""Error reporting: what reaches Sentry, what must not, and how repeats are dropped."""

import json
import logging
import sys

import pytest
import sentry_sdk
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sentry_sdk.transport import Transport

from src.api import routes
from src.api.routes import create_app
from src.config import logger
from src.monitoring import RepeatFilter, init_sentry

DSN = "https://public@sentry.invalid/1"
CLIENT_IP = "203.0.113.77"

pytestmark = pytest.mark.integration


class RecordingTransport(Transport):
    """Keeps the envelopes instead of sending them."""

    def __init__(self) -> None:
        super().__init__()
        self.envelopes: list = []

    def capture_envelope(self, envelope) -> None:
        self.envelopes.append(envelope)

    @property
    def events(self) -> list[dict]:
        return [event for e in self.envelopes if (event := e.get_event()) is not None]


@pytest.fixture
def transport():
    recorder = RecordingTransport()
    assert init_sentry(DSN, transport=recorder)
    yield recorder
    sentry_sdk.get_client().close()
    sentry_sdk.get_global_scope().set_client(None)


def _post_pdf(client: TestClient):
    return client.post(
        "/generate-pdf",
        data={"set_ids": "secret-set-id", "view_mode": "sets"},
        headers={"Fly-Client-IP": CLIENT_IP, "X-Forwarded-For": CLIENT_IP, "User-Agent": "UA/1"},
    )


def test_off_without_a_dsn():
    assert init_sentry("") is False
    assert not sentry_sdk.get_client().is_active()


def test_unhandled_error_is_reported_once_without_personal_data(transport, monkeypatch):
    def broken(*args, **kwargs):
        raise ValueError("boom")

    monkeypatch.setattr(routes, "build_label_items", broken)

    assert _post_pdf(TestClient(create_app())).status_code == 500

    [event] = transport.events
    assert event["exception"]["values"][-1]["type"] == "ValueError"
    assert event["request"]["url"].endswith("/generate-pdf")
    assert event["request"]["headers"]["user-agent"] == "UA/1"
    sent = json.dumps(event, default=str)
    assert CLIENT_IP not in sent
    assert "secret-set-id" not in sent
    # Errors only: no transactions, sessions or logs.
    assert len(transport.envelopes) == 1


def test_server_errors_are_reported_and_client_errors_are_not(transport, monkeypatch):
    client = TestClient(create_app())
    assert client.post("/generate-pdf", data={"view_mode": "nope"}).status_code == 400
    assert transport.events == []

    def scryfall_down(*args, **kwargs):
        raise HTTPException(status_code=502, detail="Error fetching sets from Scryfall.")

    monkeypatch.setattr(routes, "build_label_items", scryfall_down)
    assert _post_pdf(client).status_code == 502
    [event] = transport.events
    assert "HTTP 502" in event["logentry"]["message"]


def test_a_repeating_error_is_reported_once(transport):
    for number in range(50):
        logger.error(f"Error downloading symbol {number}")
    logger.error("Another place")
    assert len(transport.events) == 2


class TestRepeatFilter:
    @staticmethod
    def _hint(line: int) -> dict:
        return {
            "log_record": logging.LogRecord("app", logging.ERROR, "a.py", line, "m", None, None)
        }

    def test_reports_again_after_the_interval_with_the_number_dropped(self, monkeypatch):
        now = [1000.0]
        monkeypatch.setattr("src.monitoring.time.monotonic", lambda: now[0])
        keep = RepeatFilter(interval=60)

        assert keep({}, self._hint(1)) == {}
        assert keep({}, self._hint(1)) is None
        assert keep({}, self._hint(1)) is None
        assert keep({}, self._hint(2)) == {}
        now[0] += 60
        assert keep({}, self._hint(1)) == {"extra": {"repeats_not_reported": 2}}

    def test_tells_exceptions_apart_by_where_they_were_raised(self):
        def hint(error: type[Exception]) -> dict:
            try:
                raise error
            except error:
                # Logged by one shared handler, as unhandled errors are.
                return {"exc_info": sys.exc_info(), **self._hint(1)}

        keep = RepeatFilter()
        assert keep({}, hint(ValueError)) is not None
        assert keep({}, hint(KeyError)) is not None
        assert keep({}, hint(ValueError)) is None

    def test_passes_events_with_no_known_place(self):
        keep = RepeatFilter()
        assert keep({"message": "x"}, {}) is not None
        assert keep({"message": "x"}, {}) is not None
