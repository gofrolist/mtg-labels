"""Blocking work in a route must not stall the server's other requests.

PDF rendering and Scryfall fetches are synchronous. If they run on the event
loop, one slow PDF freezes every other request on the instance (on a 1-CPU VM:
the whole app, health checks included). These tests hold one request inside
its blocking work and check a second request still completes meanwhile.
"""

import asyncio
import io
import threading
import time
from collections.abc import Awaitable, Callable
from unittest.mock import patch

import httpx
import pytest

from src.api.routes import create_app

# How long the blocked request holds its worker. If it holds the event loop
# instead, the second request can't finish before this elapses.
HOLD_SECONDS = 2.0


def _blocking(release: threading.Event, started: threading.Event, result: object) -> Callable:
    def run(*_args: object, **_kwargs: object) -> object:
        started.set()
        release.wait(HOLD_SECONDS)
        return result

    return run


async def _second_request_finishes_while_first_blocks(
    first: Callable[[httpx.AsyncClient], Awaitable[httpx.Response]],
    started: threading.Event,
    release: threading.Event,
) -> float:
    """Return seconds from launching the first request to the second one finishing.

    Timed from the launch, not from ``started``: if the first request blocks the
    event loop, nothing here (the polling included) runs until it lets go, so
    only a clock started before it can see the stall.
    """
    app = create_app()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        t0 = time.monotonic()
        first_task = asyncio.ensure_future(first(client))
        # Let the first request reach its blocking call.
        for _ in range(200):
            if started.is_set():
                break
            await asyncio.sleep(0.01)
        assert started.is_set(), "first request never reached its blocking work"

        response = await client.get("/api/card-types")
        elapsed = time.monotonic() - t0
        assert response.status_code == 200

        release.set()
        await first_task
    return elapsed


@pytest.mark.integration
@pytest.mark.asyncio
async def test_pdf_generation_does_not_block_other_requests():
    started, release = threading.Event(), threading.Event()
    with (
        patch(
            "src.api.routes.PDFGenerator.generate",
            new=_blocking(release, started, io.BytesIO(b"%PDF-1.4")),
        ),
        patch(
            "src.api.routes.scryfall_client.get_card_types_by_color",
            return_value={"White": ["Creature"]},
        ),
    ):
        elapsed = await _second_request_finishes_while_first_blocks(
            lambda c: c.post(
                "/generate-pdf",
                data={"view_mode": "types", "card_type_ids": ["White:Creature"]},
            ),
            started,
            release,
        )
    assert elapsed < HOLD_SECONDS / 2


@pytest.mark.integration
@pytest.mark.asyncio
async def test_scryfall_fetch_does_not_block_other_requests():
    started, release = threading.Event(), threading.Event()
    with (
        patch(
            "src.api.routes.scryfall_client.fetch_sets",
            new=_blocking(release, started, []),
        ),
        patch(
            "src.api.routes.scryfall_client.get_card_types_by_color",
            return_value={"White": ["Creature"]},
        ),
    ):
        elapsed = await _second_request_finishes_while_first_blocks(
            lambda c: c.get("/api/sets"), started, release
        )
    assert elapsed < HOLD_SECONDS / 2


@pytest.mark.integration
@pytest.mark.asyncio
async def test_pdf_request_gets_503_when_all_render_slots_are_busy():
    started, release = threading.Event(), threading.Event()
    form = {"view_mode": "types", "card_type_ids": ["White:Creature"]}
    with (
        patch("src.api.routes.PDF_MAX_CONCURRENT", 1),
        patch("src.api.routes.PDF_QUEUE_TIMEOUT_SECONDS", 0.1),
        patch(
            "src.api.routes.PDFGenerator.generate",
            new=_blocking(release, started, io.BytesIO(b"%PDF-1.4")),
        ),
    ):
        app = create_app()
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            first_task = asyncio.ensure_future(client.post("/generate-pdf", data=form))
            for _ in range(200):
                if started.is_set():
                    break
                await asyncio.sleep(0.01)
            assert started.is_set()

            busy = await client.post("/generate-pdf", data=form)

            release.set()
            first = await first_task

    assert first.status_code == 200
    assert busy.status_code == 503
    assert busy.headers["Retry-After"] == "10"
    assert "busy" in busy.json()["error"]["detail"]


@pytest.mark.integration
@pytest.mark.asyncio
async def test_requests_queued_for_a_render_slot_hold_no_worker_thread():
    """PDFs waiting for a slot must not starve the other (threadpool) routes.

    With a 3-thread pool, one render in progress and four more PDFs queued, a
    queue that waits on worker threads would leave none for /api/card-types
    until the render finished.
    """
    import anyio.to_thread

    started, release = threading.Event(), threading.Event()
    form = {"view_mode": "types", "card_type_ids": ["White:Creature"]}
    limiter = anyio.to_thread.current_default_thread_limiter()
    original_tokens = limiter.total_tokens
    limiter.total_tokens = 3
    try:
        with (
            patch("src.api.routes.PDF_MAX_CONCURRENT", 1),
            patch("src.api.routes.PDF_QUEUE_TIMEOUT_SECONDS", 10),
            patch(
                "src.api.routes.PDFGenerator.generate",
                new=_blocking(release, started, io.BytesIO(b"%PDF-1.4")),
            ),
            patch(
                "src.api.routes.scryfall_client.get_card_types_by_color",
                return_value={"White": ["Creature"]},
            ),
        ):
            app = create_app()
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                t0 = time.monotonic()
                pdfs = [
                    asyncio.ensure_future(client.post("/generate-pdf", data=form)) for _ in range(5)
                ]
                for _ in range(200):
                    if started.is_set():
                        break
                    await asyncio.sleep(0.01)
                assert started.is_set()
                await asyncio.sleep(0.2)  # let the other four queue up

                response = await client.get("/api/card-types")
                elapsed = time.monotonic() - t0
                release.set()
                results = await asyncio.gather(*pdfs)
    finally:
        limiter.total_tokens = original_tokens

    assert response.status_code == 200
    assert elapsed < HOLD_SECONDS, f"/api/card-types waited {elapsed:.2f}s behind queued PDFs"
    assert [r.status_code for r in results] == [200] * 5
