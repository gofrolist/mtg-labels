"""``/healthz``: the liveness endpoint used by Fly's check and Docker HEALTHCHECK."""

from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from src.api.rate_limit import RateLimiter
from src.api.routes import create_app


@pytest.mark.integration
@pytest.mark.parametrize("user_agent", ["", "Mozilla/5.0 (Macintosh)", "Consul Health Check"])
def test_healthz_returns_ok_for_any_user_agent(user_agent: str):
    client = TestClient(create_app())
    response = client.get("/healthz", headers={"User-Agent": user_agent}, follow_redirects=False)
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response.headers["Cache-Control"] == "no-store"


@pytest.mark.integration
def test_healthz_makes_no_outbound_calls():
    client = TestClient(create_app())
    with patch("src.api.routes.scryfall_client.fetch_sets") as fetch_sets:
        assert client.get("/healthz").status_code == 200
    fetch_sets.assert_not_called()


@pytest.mark.integration
def test_healthz_is_not_rate_limited():
    tight = RateLimiter(max_requests=1, window_seconds=60)
    client = TestClient(create_app(api_limiter=tight, pdf_limiter=tight))
    statuses = {client.get("/healthz").status_code for _ in range(5)}
    assert statuses == {200}
