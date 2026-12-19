"""Error reporting to Sentry, on only when ``SENTRY_DSN`` is set.

Every log record at ERROR or above becomes a Sentry event; that level is kept
for failures on our side (see ``http_exception_handler``). Nothing else is
sent: no traces, sessions or logs. An event carries its stack trace, the lines
logged before it, the URL and the user agent, but not the client's IP address,
other headers, the form data or local variables, which can hold them.
"""

import logging
import threading
import time
from typing import Any

import sentry_sdk
from sentry_sdk.integrations.fastapi import FastApiIntegration
from sentry_sdk.integrations.logging import LoggingIntegration, ignore_logger
from sentry_sdk.integrations.starlette import StarletteIntegration

from src.config import SENTRY_DSN, SENTRY_ENVIRONMENT, logger
from src.mtg_labels import __version__

# One failure can repeat hundreds of times (a Scryfall outage fails every icon
# download), which would use up Sentry's monthly quota. Each place that fails is
# reported once per this many seconds.
REPEAT_INTERVAL_SECONDS = 15 * 60


class RepeatFilter:
    """A ``before_send`` hook that drops repeats of an error reported recently.

    Errors are told apart by where they happen: the line that raised the
    exception, or the line that logged a message. The next event let through
    says how many were dropped.
    """

    def __init__(self, interval: float = REPEAT_INTERVAL_SECONDS) -> None:
        self._interval = interval
        self._lock = threading.Lock()
        # Place -> when it was last reported, and how many were dropped since.
        # Bounded by the number of lines in the code that can fail.
        self._seen: dict[tuple, tuple[float, int]] = {}

    def __call__(self, event: Any, hint: dict[str, Any]) -> Any:
        place = self._place(hint)
        if place is None:
            return event
        now = time.monotonic()
        with self._lock:
            reported_at, dropped = self._seen.get(place, (None, 0))
            if reported_at is not None and now - reported_at < self._interval:
                self._seen[place] = (reported_at, dropped + 1)
                return None
            self._seen[place] = (now, 0)
        if dropped:
            event.setdefault("extra", {})["repeats_not_reported"] = dropped
        return event

    @staticmethod
    def _place(hint: dict[str, Any]) -> tuple | None:
        exc_type, _, traceback = hint.get("exc_info") or (None, None, None)
        if exc_type is not None and traceback is not None:
            while traceback.tb_next is not None:
                traceback = traceback.tb_next
            return (exc_type, traceback.tb_frame.f_code.co_filename, traceback.tb_lineno)
        record = hint.get("log_record")
        return (record.pathname, record.lineno) if record is not None else None


def init_sentry(dsn: str | None = SENTRY_DSN, **options: Any) -> bool:
    """Start reporting errors if a DSN is set. Call before creating the app.

    Args:
        dsn: The Sentry project's DSN; without one nothing is started.
        **options: Extra ``sentry_sdk.init`` options (tests pass a transport).

    Returns:
        Whether reporting was started.
    """
    if not dsn:
        return False
    # Its lines hold client addresses, and would be attached to events.
    ignore_logger("uvicorn.access")
    # HTTPExceptions and unhandled exceptions are both logged at ERROR by our own
    # handlers. Reported from there only, not by these integrations as well.
    no_status_codes: set[int] = set()
    sentry_sdk.init(
        dsn=dsn,
        environment=SENTRY_ENVIRONMENT,
        release=f"mtg-labels-backend@{__version__}",
        integrations=[
            LoggingIntegration(level=None, event_level=logging.ERROR),
            StarletteIntegration(failed_request_status_codes=no_status_codes),
            FastApiIntegration(failed_request_status_codes=no_status_codes),
        ],
        auto_enabling_integrations=False,
        auto_session_tracking=False,
        # Otherwise every request to Scryfall carries Sentry's tracing headers.
        trace_propagation_targets=[],
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_headers": {"request": {"mode": "allowlist", "terms": ["user-agent"]}},
            "http_bodies": [],
            "stack_frame_variables": False,
        },
        before_send=RepeatFilter(),
        **options,
    )
    logger.info(f"Reporting errors to Sentry (environment: {SENTRY_ENVIRONMENT})")
    return True
