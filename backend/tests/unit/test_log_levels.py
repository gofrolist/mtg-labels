"""Log levels and contents for request errors and PDF requests.

Client errors (4xx) are the caller's mistake, not the server's: they log at
WARNING so ERROR stays meaningful for alerting. PDF requests log counts, not
the (up to 500) submitted IDs.
"""

import io
import logging
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from src.api.routes import create_app


def _records(caplog: pytest.LogCaptureFixture, needle: str) -> list[logging.LogRecord]:
    return [r for r in caplog.records if needle in r.getMessage()]


@pytest.mark.unit
def test_client_error_logs_at_warning(caplog: pytest.LogCaptureFixture):
    client = TestClient(create_app())
    with caplog.at_level(logging.INFO, logger="mtg_labels"):
        response = client.post("/generate-pdf", data={"view_mode": "bogus"})
    assert response.status_code == 400
    [record] = _records(caplog, "HTTP 400")
    assert record.levelno == logging.WARNING


@pytest.mark.unit
def test_server_error_logs_at_error(caplog: pytest.LogCaptureFixture):
    client = TestClient(create_app())
    with (
        patch(
            "src.api.routes.scryfall_client.fetch_sets",
            side_effect=HTTPException(status_code=502, detail="Scryfall down"),
        ),
        caplog.at_level(logging.INFO, logger="mtg_labels"),
    ):
        response = client.get("/api/sets")
    assert response.status_code == 502
    [record] = _records(caplog, "HTTP 502")
    assert record.levelno == logging.ERROR


@pytest.mark.unit
def test_pdf_request_logs_counts_not_ids(caplog: pytest.LogCaptureFixture):
    set_ids = [f"set-{i:03d}" for i in range(50)]
    sets = [{"id": s, "name": s, "code": s[:3], "digital": False} for s in set_ids]
    client = TestClient(create_app())
    with (
        patch("src.api.routes.scryfall_client.fetch_sets", return_value=sets),
        patch("src.api.routes.PDFGenerator.generate", return_value=io.BytesIO(b"%PDF")),
        caplog.at_level(logging.INFO, logger="mtg_labels"),
    ):
        response = client.post("/generate-pdf", data={"view_mode": "sets", "set_ids": set_ids})
    assert response.status_code == 200
    [record] = _records(caplog, "Generating PDF")
    message = record.getMessage()
    assert "50 set IDs" in message
    assert "set-007" not in message
