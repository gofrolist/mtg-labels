"""FastAPI app factory and route handlers for MTG Label Generator.

Middleware lives in ``middleware``, form parsing in ``form_parsing``, and the
request-to-labels step in ``pdf_request``.
"""

import threading
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

import anyio
from fastapi import FastAPI, Form, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse, Response
from starlette.concurrency import run_in_threadpool

from src.api.dependencies import setup_error_handlers
from src.api.form_parsing import (
    parse_custom_template,
    parse_divider_types,
    parse_label_layout_field,
    parse_letters,
    parse_rarities,
    parse_set_names,
    validate_id_list,
)
from src.api.middleware import install_middleware
from src.api.pdf_request import build_label_items
from src.api.rate_limit import RateLimiter
from src.cache.cache_manager import get_cache_manager
from src.config import (
    APP_NAME,
    CURRENT_LABEL_TEMPLATE,
    DEBUG,
    GAME,
    LABEL_TEMPLATES,
    MAX_INPUT_ITEMS,
    MAX_REQUEST_BODY_BYTES,
    PDF_MAX_CONCURRENT,
    PDF_QUEUE_TIMEOUT_SECONDS,
    RATE_LIMIT_API_MAX_REQUESTS,
    RATE_LIMIT_MAX_KEYS,
    RATE_LIMIT_PDF_MAX_REQUESTS,
    RATE_LIMIT_WINDOW_SECONDS,
    VERCEL_FRONTEND_URL,
    logger,
)
from src.models.set_data import MTGSetResponse
from src.mtg_labels import __version__
from src.services.icon_preload import run_icon_refresh
from src.services.json_payload import JsonPayload, SetsPayloadCache
from src.services.pdf_generator import PDFGenerator
from src.services.scryfall_client import get_scryfall_client
from src.services.set_icons import SetIconsCache
from src.services.set_source import get_set_source

# Where the sets come from, and the Scryfall client for the card types
set_source = get_set_source()
scryfall_client = get_scryfall_client()

# Browser caching for the read-only Scryfall-derived endpoints. Set data changes
# a few times a month, so an hour fresh plus a day of background revalidation
# lets repeat visits render the set list without waiting on the network.
API_CACHE_CONTROL = "public, max-age=3600, stale-while-revalidate=86400"

# Serialized /api/set-icons payload, rebuilt only when sets or icons change.
set_icons_cache = SetIconsCache()
sets_payload_cache = SetsPayloadCache()


def _etag_matches(if_none_match: str | None, etag: str) -> bool:
    """Weak comparison of an ``If-None-Match`` header against ``etag``."""
    if not if_none_match:
        return False

    def opaque(tag: str) -> str:
        return tag.strip().removeprefix("W/")

    target = opaque(etag)
    return any(t.strip() == "*" or opaque(t) == target for t in if_none_match.split(","))


def _json_payload_response(request: Request, payload: JsonPayload) -> Response:
    """Send a pre-serialized body: 304 on a matching ETag, gzip when accepted."""
    headers = {
        "Cache-Control": API_CACHE_CONTROL,
        "ETag": payload.etag,
        "Vary": "Accept-Encoding",
    }
    if _etag_matches(request.headers.get("if-none-match"), payload.etag):
        return Response(status_code=304, headers=headers)

    # Pre-compressed once per build. GZipMiddleware passes a response through
    # untouched when it already carries Content-Encoding.
    if "gzip" in request.headers.get("accept-encoding", ""):
        headers["Content-Encoding"] = "gzip"
        body = payload.gzip_body
    else:
        body = payload.body
    return Response(content=body, media_type="application/json", headers=headers)


def _preload_icon_cache() -> None:
    """Fill the icon cache in the background on startup; log, never raise.

    See ``src.services.icon_preload`` for what gets fetched.
    """
    try:
        run_icon_refresh(set_source)
    except Exception as e:
        logger.error(f"Icon cache preload failed: {e}")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
    """Application lifespan: start background icon cache preload on startup."""
    thread = threading.Thread(target=_preload_icon_cache, daemon=True)
    thread.start()
    logger.info("Started background icon cache preload")
    yield


def create_app(
    *,
    pdf_limiter: RateLimiter | None = None,
    api_limiter: RateLimiter | None = None,
    max_body_bytes: int | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application.

    Args:
        pdf_limiter: Rate limiter applied to ``/generate-pdf``. If omitted, a
            fresh limiter scoped to this app instance is created — this keeps
            tests that spin up multiple apps independent of each other.
        api_limiter: Rate limiter applied to ``/api/*`` GET endpoints. Same
            defaulting/override pattern as ``pdf_limiter``.
        max_body_bytes: Maximum allowed request body size (bytes). Larger
            requests return 413 (enforced by streamed byte count, so chunked
            bodies cannot bypass it). ``None`` uses ``MAX_REQUEST_BODY_BYTES``.

    Returns:
        Configured FastAPI application instance
    """
    # Limiters default per-instance, not module-global, so each create_app()
    # call (notably in tests) gets a fresh bucket.
    if pdf_limiter is None:
        pdf_limiter = RateLimiter(
            max_requests=RATE_LIMIT_PDF_MAX_REQUESTS,
            window_seconds=RATE_LIMIT_WINDOW_SECONDS,
            max_keys=RATE_LIMIT_MAX_KEYS,
        )
    if api_limiter is None:
        api_limiter = RateLimiter(
            max_requests=RATE_LIMIT_API_MAX_REQUESTS,
            window_seconds=RATE_LIMIT_WINDOW_SECONDS,
            max_keys=RATE_LIMIT_MAX_KEYS,
        )
    body_cap = max_body_bytes if max_body_bytes is not None else MAX_REQUEST_BODY_BYTES

    # Rendering is CPU- and memory-heavy and the VM is small, so only a few PDFs
    # render at once; the rest wait for a slot and get a 503 if none frees up in
    # time. They wait on the event loop, not on a worker thread: a queue of
    # waiting PDFs would otherwise use up the threadpool the other routes need.
    pdf_slots = anyio.CapacityLimiter(PDF_MAX_CONCURRENT)

    app = FastAPI(
        title=APP_NAME,
        debug=DEBUG,
        version=__version__,
        lifespan=lifespan,
        # Disable interactive docs and schema exposure in production.
        # The frontend uses a committed openapi.json (Orval), so the live
        # schema endpoint is unnecessary in prod and only widens attack surface.
        docs_url="/docs" if DEBUG else None,
        redoc_url="/redoc" if DEBUG else None,
        openapi_url="/openapi.json" if DEBUG else None,
    )

    # Setup error handlers
    setup_error_handlers(app)

    install_middleware(
        app, pdf_limiter=pdf_limiter, api_limiter=api_limiter, max_body_bytes=body_cap
    )

    # Register routes.
    #
    # Routes that do blocking work (Scryfall over `requests`, file reads, PDF
    # rendering) are plain `def`: FastAPI runs those on its worker threads. As
    # `async def` the same work would run on the event loop and stall every
    # other request on the instance until it finished.

    @app.get("/healthz", include_in_schema=False)
    async def healthz() -> JSONResponse:
        """Liveness probe for Fly's health check and the Docker HEALTHCHECK.

        Answers from the process alone (no Scryfall call, no disk read), so a
        Scryfall outage can't mark the instance unhealthy and get it restarted.
        Not rate limited: only ``/api/*`` and ``/generate-pdf`` are.
        """
        return JSONResponse({"status": "ok"}, headers={"Cache-Control": "no-store"})

    @app.get("/", include_in_schema=False)
    async def root_redirect(request: Request):
        """
        Redirect root path to Vercel frontend.
        This allows the old domain to redirect to the new Vercel deployment
        while keeping the API at /api endpoints.

        Health checks and monitoring services are not redirected to prevent loops.
        """
        # Check if this is a health check or monitoring request
        user_agent = request.headers.get("user-agent", "").lower()
        referer = request.headers.get("referer", "")

        # Health checks often have no user-agent or empty user-agent
        has_no_user_agent = not user_agent or user_agent.strip() == ""

        # Common health check patterns
        health_check_patterns = [
            "health",
            "monitor",
            "ping",
            "uptime",
            "status",
            "fly.io",
            "flyio",
            "elb",  # AWS ELB
            "elastichost",  # ElasticHosts
        ]

        # Check if user-agent indicates a health check
        is_health_check = has_no_user_agent or any(
            pattern in user_agent for pattern in health_check_patterns
        )

        # Check if referer is the Vercel URL (prevent redirect loops)
        is_from_vercel = VERCEL_FRONTEND_URL in referer

        # Don't redirect health checks or requests already from Vercel
        if is_health_check or is_from_vercel:
            return Response(
                content="OK",
                status_code=200,
                headers={"Content-Type": "text/plain"},
            )

        # Redirect browser requests to Vercel frontend
        return RedirectResponse(url=VERCEL_FRONTEND_URL, status_code=301)

    # response_model documents the shape in the OpenAPI spec (the generated
    # client reads it); the body itself is pre-serialized.
    @app.get("/api/sets", response_model=list[MTGSetResponse], operation_id="getSets")
    def api_sets(request: Request) -> Response:
        """
        API endpoint to get filtered sets.

        Returns:
            List of filtered set dictionaries
        """
        # Serialized once per set-list refresh, not per request; sent with an
        # ETag and gzipped when the client accepts it.
        payload = sets_payload_cache.get(set_source.fetch_sets())
        # An HTTPException from fetch_sets builds a fresh response in the error
        # handler, so failures never carry the cache headers.
        return _json_payload_response(request, payload)

    @app.get("/api/card-types", operation_id="getCardTypes")
    def api_card_types(response: Response) -> dict[str, list[str]]:
        """
        API endpoint to get card types organized by color.

        Returns:
            Dictionary mapping color names to lists of card types
        """
        types = scryfall_client.get_card_types_by_color() if GAME.has_card_types else {}
        response.headers["Cache-Control"] = API_CACHE_CONTROL
        return types

    @app.get("/api/set-icons", operation_id="getSetIcons")
    def api_set_icons(request: Request, v: int = 1) -> Response:
        """
        API endpoint to get all cached set icon SVGs in a single response.

        With ``v=2``, each distinct SVG appears once in ``icons`` and ``sets``
        maps a set id to its index there. Without it, the response is the older
        flat map, kept for frontend bundles from before ``v=2`` existed. Sets
        whose icon isn't cached yet are omitted.

        Args:
            v: Response format version: 2 for the deduplicated format

        Returns:
            JSON ``{"icons": [svg, ...], "sets": {set_id: index}}`` (``v=2``) or
            ``{set_id: svg}``, gzipped when the client accepts it, with an ETag
        """
        all_sets = set_source.fetch_sets()
        filtered = set_source.filter_non_digital(all_sets)
        payloads = set_icons_cache.get(get_cache_manager(), filtered)
        payload = payloads.deduped if v >= 2 else payloads.legacy

        return _json_payload_response(request, payload)

    @app.post("/generate-pdf", include_in_schema=False)
    async def generate_pdf(
        set_ids: list[str] | None = Form(None),
        card_type_ids: list[str] | None = Form(None),
        template: str | None = Form(None),
        custom_template: str | None = Form(None),
        placeholders: int = Form(0),
        view_mode: str = Form("sets"),
        letters: str | None = Form(None),
        divider_types: str | None = Form(None),
        rarities: str | None = Form(None),
        crop_marks: bool = Form(False),
        label_layout: str | None = Form(None),
        set_names: str | None = Form(None),
    ) -> Response:
        """
        Generate PDF with labels for selected sets or card types.

        Args:
            set_ids: List of set IDs to include in PDF (for sets view)
            card_type_ids: List of card type IDs (format: "color:type") to include
                in PDF (for types view)
            template: Label template name (e.g., "avery5160", "avery64x30-r")
            placeholders: Number of empty labels at start
            view_mode: View mode - "sets" or "types" (default: "sets")
            letters: Comma-separated alphabet divider letters (sets view only)
            divider_types: Comma-separated "Color:Type" divider entries, each
                printed as its own label per set (sets view only)
            rarities: Comma-separated rarities (common, uncommon, rare,
                mythic), each printed as its own label per set (sets view only)
            crop_marks: Print cut guides in the page margins, for plain sticker
                paper cut by hand
            label_layout: JSON label layout (blocks to draw on each label);
                omitted prints Classic
            set_names: JSON object of set ID to the name to print instead of
                Scryfall's (sets view only)

        Returns:
            The PDF as an attachment

        Raises:
            HTTPException: If no valid sets/card types are selected or invalid template
        """
        # Validate view_mode
        if view_mode not in ("sets", "types"):
            raise HTTPException(
                status_code=400, detail="Invalid view_mode. Must be 'sets' or 'types'."
            )

        if not GAME.has_card_types and (view_mode == "types" or divider_types):
            raise HTTPException(status_code=400, detail="This game has no card types.")

        # Bound input list sizes and per-item lengths to prevent abuse.
        validate_id_list(set_ids, "Set ID", "set IDs")
        validate_id_list(card_type_ids, "Card type ID", "card type IDs")

        # Require a non-empty selection for the active view mode.
        if view_mode == "types" and not card_type_ids:
            logger.warning("PDF generation attempted with no card types selected")
            raise HTTPException(
                status_code=400,
                detail="Please select at least one card type before generating the PDF.",
            )
        if view_mode == "sets" and not set_ids:
            logger.warning("PDF generation attempted with no sets selected")
            raise HTTPException(
                status_code=400,
                detail="Please select at least one set before generating the PDF.",
            )

        # Parse and validate the custom template (raises 400 on any problem).
        custom_template_config = parse_custom_template(custom_template) if custom_template else None
        parsed_layout = parse_label_layout_field(label_layout)

        # Validate and set template
        label_template = template or CURRENT_LABEL_TEMPLATE
        if label_template not in LABEL_TEMPLATES:
            logger.warning(
                f"Invalid template '{label_template}', using default '{CURRENT_LABEL_TEMPLATE}'"
            )
            label_template = CURRENT_LABEL_TEMPLATE

        # Counts, not the IDs themselves: a request can carry up to
        # MAX_INPUT_ITEMS of them, which floods the log for no diagnostic gain.
        logger.info(
            f"Generating PDF for view_mode: {view_mode}, "
            f"{len(set_ids or [])} set IDs, {len(card_type_ids or [])} card type IDs, "
            f"template: {label_template}, placeholders: {placeholders}, crop marks: {crop_marks}, "
            # Never the layout's own id: it is user text (newlines and all).
            f"label layout: {'custom' if parsed_layout else 'classic'}"
        )

        # Calculate how many placeholders (empty labels) to insert at the start.
        # We clamp this to at most labels_per_page - 1 so the user can shift
        # labels within the first page of the sheet. The absolute cap also
        # prevents a large custom grid from turning an unbounded `placeholders`
        # value into a huge label list (resource-exhaustion / DoS guard).
        labels_config = custom_template_config or LABEL_TEMPLATES[label_template]
        labels_per_page = int(labels_config["labels_per_row"] * labels_config["label_rows"])
        max_placeholders = max(labels_per_page - 1, 0)
        placeholder_count = min(max(0, placeholders or 0), max_placeholders)

        # Parse the divider axes (each raises 400 on a malformed token).
        parsed_letters = parse_letters(letters)
        parsed_divider_types = parse_divider_types(divider_types)
        parsed_rarities = parse_rarities(rarities)
        parsed_set_names = parse_set_names(set_names)

        # Bound the set x rarity x letter x type cross-product to the same ceiling that
        # limits a plain label request, so divider expansion cannot amplify a
        # small request into a huge PDF (resource-exhaustion guard).
        divider_factor = (
            max(len(parsed_letters), 1)
            * max(len(parsed_divider_types), 1)
            * max(len(parsed_rarities), 1)
        )
        if divider_factor > 1 and set_ids and len(set_ids) * divider_factor > MAX_INPUT_ITEMS:
            raise HTTPException(
                status_code=400,
                detail=f"Too many label items. Maximum is {MAX_INPUT_ITEMS}.",
            )

        # Blocking work (the Scryfall set list, PDF rendering) runs on worker
        # threads; the validation above is cheap and stays on the event loop.
        selected_items_data = await run_in_threadpool(
            build_label_items,
            set_source,
            view_mode,
            set_ids,
            card_type_ids,
            placeholder_count,
            parsed_letters,
            parsed_divider_types,
            parsed_rarities,
            parsed_set_names,
        )
        if not selected_items_data:
            item_type = "card types" if view_mode == "types" else "sets"
            logger.warning(f"No valid {item_type} selected")
            raise HTTPException(status_code=400, detail=f"No valid {item_type} selected.")

        try:
            with anyio.fail_after(PDF_QUEUE_TIMEOUT_SECONDS):
                await pdf_slots.acquire()
        except TimeoutError:
            logger.warning("PDF generation rejected: all render slots busy")
            raise HTTPException(
                status_code=503,
                detail="The server is busy generating other PDFs. Please retry shortly.",
                headers={"Retry-After": "10"},
            ) from None

        def render() -> bytes:
            pdf_generator = PDFGenerator(
                selected_items_data,
                template_name=label_template,
                view_mode=view_mode,
                template_config=custom_template_config,
                crop_marks=crop_marks,
                label_layout=parsed_layout,
            )
            return pdf_generator.generate().getvalue()

        try:
            pdf_bytes = await run_in_threadpool(render)
        finally:
            pdf_slots.release()
        # The PDF is already in memory: send it in one piece, with a
        # Content-Length, rather than streaming the buffer line by line.
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment;filename={GAME.pdf_file_name}"},
        )

    return app
