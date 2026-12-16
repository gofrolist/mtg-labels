"""Pre-serialized JSON responses for endpoints whose body rarely changes.

Serializing (and gzipping) a large, slow-changing body on every request is
wasted work on a small VM, and without an ETag a browser re-downloads all of it
whenever its cached copy expires. A ``JsonPayload`` is built once per change of
its inputs and carries both encodings and a validator.
"""

import gzip
import hashlib
import json
import threading
from dataclasses import dataclass

from src.models.set_data import MTGSetResponse
from src.services.scryfall_client import ScryfallClient


@dataclass(frozen=True)
class JsonPayload:
    """A serialized JSON response body, ready to send."""

    body: bytes
    gzip_body: bytes
    etag: str


def serialize_payload(data: object) -> JsonPayload:
    body = json.dumps(data, separators=(",", ":")).encode()
    # Weak: the same ETag covers the identity and gzip encodings of this body.
    etag = f'W/"{hashlib.sha256(body).hexdigest()[:32]}"'
    # mtime=0 keeps the gzip bytes deterministic for identical content.
    return JsonPayload(body=body, gzip_body=gzip.compress(body, mtime=0), etag=etag)


class SetsPayloadCache:
    """The ``/api/sets`` body, rebuilt only when the cached set list changes.

    ``ScryfallClient.fetch_sets`` hands back the same list object for as long as
    the cache keeps it (and a new one after each refresh), so identity is the
    change check. The list is held here, so its id can't be reused meanwhile.
    """

    def __init__(self) -> None:
        self._source: list[dict] | None = None
        self._payload: JsonPayload | None = None
        self._lock = threading.Lock()

    def get(self, all_sets: list[dict]) -> JsonPayload:
        with self._lock:
            if self._payload is None or self._source is not all_sets:
                filtered = ScryfallClient.filter_non_digital(all_sets)
                data = [MTGSetResponse(**s).model_dump(mode="json") for s in filtered]
                self._payload = serialize_payload(data)
                self._source = all_sets
            return self._payload
