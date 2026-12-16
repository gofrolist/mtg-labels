"""/api/sets is serialized once per set-list refresh and sent with an ETag."""

import gzip
import json
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from src.api.routes import create_app
from src.services.json_payload import SetsPayloadCache

SETS = [
    {"id": "a", "name": "Alpha", "code": "lea", "set_type": "core", "card_count": 295},
    {"id": "d", "name": "Digital", "code": "dig", "set_type": "alchemy", "digital": True},
    {"id": "b", "name": "Æther Revolt", "code": "aer", "set_type": "expansion", "extra": 1},
]


@pytest.fixture
def client():
    with patch("src.api.routes._preload_icon_cache"), TestClient(create_app()) as test_client:
        yield test_client


@pytest.mark.unit
class TestSetsPayloadCache:
    def test_serializes_non_digital_sets_through_the_response_model(self):
        body = json.loads(SetsPayloadCache().get(SETS).body)
        assert [s["id"] for s in body] == ["a", "b"]
        assert body[1]["name"] == "Æther Revolt"
        assert "extra" not in body[1]  # unknown Scryfall fields are dropped
        assert body[0]["released_at"] is None  # defaults are filled in

    def test_reuses_the_payload_while_the_set_list_is_the_same_object(self):
        cache = SetsPayloadCache()
        assert cache.get(SETS) is cache.get(SETS)

    def test_rebuilds_for_a_refreshed_set_list(self):
        cache = SetsPayloadCache()
        first = cache.get(SETS)
        refreshed = [*SETS, {"id": "c", "name": "C", "code": "c", "set_type": "core"}]
        second = cache.get(refreshed)
        assert second is not first
        assert second.etag != first.etag
        assert [s["id"] for s in json.loads(second.body)] == ["a", "b", "c"]


@pytest.mark.unit
class TestSetsEndpointCaching:
    def test_sends_an_etag_and_answers_a_matching_revalidation_with_304(self, client):
        with patch("src.api.routes.scryfall_client.fetch_sets", return_value=SETS):
            first = client.get("/api/sets")
            again = client.get("/api/sets", headers={"If-None-Match": first.headers["etag"]})

        assert first.status_code == 200
        assert first.headers["etag"].startswith('W/"')
        assert "public" in first.headers["cache-control"]
        assert again.status_code == 304
        assert again.content == b""
        assert again.headers["etag"] == first.headers["etag"]

    def test_gzipped_when_accepted_and_plain_otherwise(self, client):
        with patch("src.api.routes.scryfall_client.fetch_sets", return_value=SETS):
            zipped = client.get("/api/sets", headers={"Accept-Encoding": "gzip"})
            plain = client.get("/api/sets", headers={"Accept-Encoding": "identity"})

        assert zipped.headers["content-encoding"] == "gzip"
        assert "content-encoding" not in plain.headers
        # TestClient decodes gzip transparently, so both bodies read the same.
        assert zipped.json() == plain.json() == json.loads(SetsPayloadCache().get(SETS).body)
        assert gzip.decompress(SetsPayloadCache().get(SETS).gzip_body) == plain.content
