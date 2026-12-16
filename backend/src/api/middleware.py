"""HTTP middleware: body-size cap, rate limiting, security headers, CORS, GZip,
and turning unhandled exceptions into a 500.

``install_middleware`` adds them all; their order matters and is explained
there. ``error_body`` is the JSON error envelope every API error uses.
"""

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.gzip import GZipMiddleware
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from src.api.rate_limit import RateLimiter, get_client_ip, rate_limit_key
from src.config import CORS_ORIGINS, DEBUG, RATE_LIMIT_WINDOW_SECONDS, logger


def error_body(status_code: int, error_type: str, detail: str, path: str) -> dict:
    """Build the structured error envelope used across the API."""
    return {
        "error": {
            "type": error_type,
            "status_code": status_code,
            "detail": detail,
            "path": path,
        }
    }


def internal_error_response(request: Request, exc: Exception) -> JSONResponse:
    """Log an unhandled exception and build the generic 500 envelope for it."""
    logger.exception(
        f"{request.method} {request.url.path}: unhandled {type(exc).__name__}: {exc}",
    )
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content=error_body(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "InternalServerError",
            "An unexpected error occurred",
            request.url.path,
        ),
    )


class UnhandledErrorMiddleware:
    """Turn an exception no handler caught into the JSON 500 envelope.

    Starlette runs an ``Exception`` handler in its outermost
    ``ServerErrorMiddleware``, outside every middleware added here, so that
    response gets no CORS headers (the browser reports a CORS error and the
    frontend can't read the body) and no security headers. This middleware
    sits inside them instead. If the response had already started, the
    exception is re-raised: a second response can't be sent.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        response_started = False

        async def send_wrapper(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        except Exception as exc:
            if response_started:
                raise
            response = internal_error_response(Request(scope), exc)
            await response(scope, receive, send)


class BodySizeLimitMiddleware:
    """ASGI middleware that rejects request bodies larger than ``max_bytes``.

    Enforcement is twofold:

    1. A fast ``Content-Length`` pre-check rejects a *declared* oversized body
       (413) before any of it is read, and rejects a malformed/negative
       ``Content-Length`` (400 — fail closed rather than letting it through).
    2. An authoritative running byte count over the streamed body catches
       chunked / ``Content-Length``-less requests that would otherwise bypass
       the header check.

    Bodies on this API are tiny (<= ``max_bytes``), so buffering the whole body
    to count it before handing it to the route is acceptable.

    Why not ``FastAPI(max_body_size=...)``: checked with FastAPI 0.166, its
    Content-Length rejection runs outside CORS and the security headers and
    answers in plain text, so the browser sees a CORS error instead of the 413;
    it also lets a negative Content-Length through.
    """

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        # 1. Declared-length fast path (and fail-closed on malformed values).
        declared: int | None = None
        for name, value in scope.get("headers", []):
            if name == b"content-length":
                try:
                    declared = int(value)
                except ValueError:
                    await self._reject(scope, send, 400, "Invalid Content-Length header.")
                    return
                if declared < 0:
                    await self._reject(scope, send, 400, "Invalid Content-Length header.")
                    return
                break
        if declared is not None and declared > self.max_bytes:
            await self._reject(scope, send, 413, "Request body too large.")
            return

        # 2. Authoritative streamed byte count (catches chunked / lying CL).
        body = bytearray()
        more_body = True
        while more_body:
            message = await receive()
            message_type = message["type"]
            if message_type == "http.disconnect":
                # Surface the disconnect to the inner app and stop. Bind the
                # message as a default arg so the closure captures it by value,
                # not by (later-rebindable) reference to the loop variable.
                async def _disconnected(msg: Message = message) -> Message:
                    return msg

                await self.app(scope, _disconnected, send)
                return
            if message_type != "http.request":
                # The ASGI HTTP spec only delivers http.request / http.disconnect
                # on the receive channel. Stop reading on anything else rather
                # than `continue` (which would not advance more_body and could
                # spin forever if the channel went quiet).
                break
            body.extend(message.get("body", b""))
            if len(body) > self.max_bytes:
                await self._reject(scope, send, 413, "Request body too large.")
                return
            more_body = message.get("more_body", False)

        # Replay the buffered body to the inner app exactly once, then delegate
        # to the real receive channel. The delegation matters: after the body,
        # downstream code (e.g. StreamingResponse) calls receive() to watch for
        # client disconnect — it must get the genuine http.disconnect, not a
        # second http.request (which raises "Unexpected message received").
        buffered = bytes(body)
        replayed = False

        async def replay() -> Message:
            nonlocal replayed
            if not replayed:
                replayed = True
                return {"type": "http.request", "body": buffered, "more_body": False}
            return await receive()

        await self.app(scope, replay, send)

    async def _reject(self, scope: Scope, send: Send, status_code: int, detail: str) -> None:
        error_type = "PayloadTooLarge" if status_code == 413 else "BadRequest"
        # This middleware sits just inside CORS, so CORS headers are still added
        # to the rejection, but it is outside the security-header middleware —
        # apply the hardening headers here so 413/400 responses are protected.
        headers = security_headers()
        # We reject before draining the (possibly still-streaming) request body.
        # Ask the server to close the connection so leftover body bytes cannot
        # corrupt the next request on a keep-alive connection.
        headers["Connection"] = "close"
        response = JSONResponse(
            status_code=status_code,
            content=error_body(status_code, error_type, detail, scope.get("path", "")),
            headers=headers,
        )
        await response(scope, _empty_receive, send)


async def _empty_receive() -> Message:
    """A no-op receive for sending a response without consuming a request body."""
    return {"type": "http.request", "body": b"", "more_body": False}


def security_headers() -> dict[str, str]:
    """Return the hardening response headers applied to every response.

    HSTS is only emitted outside DEBUG (production is always served over TLS).
    """
    headers = {
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        # Limit powerful browser features for any HTML/error responses served here.
        "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
        # Isolate this origin from cross-origin window references.
        "Cross-Origin-Opener-Policy": "same-origin",
        # This API never returns active HTML content; lock it down so any error
        # page or unexpected HTML cannot execute scripts or be framed.
        "Content-Security-Policy": (
            "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
        ),
    }
    if not DEBUG:
        # Force HTTPS for a year (Fly serves with force_https).
        headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return headers


def install_middleware(
    app: FastAPI,
    *,
    pdf_limiter: RateLimiter,
    api_limiter: RateLimiter,
    max_body_bytes: int,
) -> None:
    """Add the app's middleware stack, in the one order that works (see below)."""
    # Middleware below is registered innermost-first. Starlette wraps each newly
    # added middleware AROUND the previously added ones, so the LAST one
    # registered is the OUTERMOST at runtime. Effective request order:
    #   CORS -> body-size cap -> security headers -> rate limit -> GZip
    #   -> unhandled-error 500 -> route
    #
    # The body-size cap is a pure-ASGI middleware that consumes and re-emits the
    # request body. It must sit OUTSIDE the BaseHTTPMiddleware layers (security
    # headers, rate limit): nesting a body-reading ASGI middleware *inside* a
    # BaseHTTPMiddleware deadlocks Starlette on streaming responses. CORS is
    # itself a pure-ASGI middleware (not BaseHTTPMiddleware), so it can safely
    # wrap the body-size cap — and being outermost means CORS headers are added
    # to the body-size cap's own 413/400 responses too. The body-size cap
    # applies the hardening headers to those responses directly (see _reject);
    # the security-header middleware wraps the rate limiter so 429s carry them.

    # Innermost: an exception no handler caught becomes the JSON 500 here, so
    # every layer above (security headers, CORS) still applies to it.
    app.add_middleware(UnhandledErrorMiddleware)

    # GZip compression for large responses such as /api/sets. /api/set-icons
    # sends its own pre-compressed body, which this middleware passes through.
    app.add_middleware(GZipMiddleware, minimum_size=1000)

    # Per-IP rate limiting on the expensive PDF endpoint and the public /api
    # surface. ``/``, ``/static/*`` and docs paths are intentionally exempt:
    # the root path serves health checks, and static SVGs are bulk-fetched by
    # browsers (one request per set icon).
    @app.middleware("http")
    async def rate_limit_middleware(request: Request, call_next):  # type: ignore[no-untyped-def]
        path = request.url.path
        if path == "/generate-pdf":
            limiter: RateLimiter | None = pdf_limiter
        elif path.startswith("/api/"):
            limiter = api_limiter
        else:
            limiter = None
        if limiter is not None:
            if not limiter.hit(rate_limit_key(get_client_ip(request))):
                return JSONResponse(
                    status_code=429,
                    content=error_body(
                        429,
                        "RateLimited",
                        "Too many requests. Please slow down and retry shortly.",
                        request.url.path,
                    ),
                    headers={"Retry-After": str(RATE_LIMIT_WINDOW_SECONDS)},
                )
        return await call_next(request)

    # Security response headers
    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):  # type: ignore[no-untyped-def]
        response = await call_next(request)
        for header, value in security_headers().items():
            response.headers[header] = value
        return response

    # Reject oversized request bodies (413), enforced by a streamed byte count so
    # chunked / Content-Length-less requests cannot bypass the cap. Registered
    # before CORS so it wraps the BaseHTTPMiddleware layers (avoiding the
    # Starlette streaming deadlock) but is itself wrapped by CORS (so its
    # rejections still get CORS headers).
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=max_body_bytes)

    # Configure CORS.
    # Only the explicit CORS_ORIGINS list; there is deliberately no wildcard
    # regex. This API is stateless and uses no cookies, Authorization headers,
    # or any other credentials, so credentials are disabled.
    # Registered LAST so CORS is the OUTERMOST middleware.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=CORS_ORIGINS,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
    )
