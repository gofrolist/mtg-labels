"""Scryfall API client for fetching and processing MTG set data."""

import threading
import time
from collections.abc import Callable

import requests
from fastapi import HTTPException, status
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from src.cache.cache_manager import get_cache_manager
from src.config import (
    SCRYFALL_API_HEADERS,
    SCRYFALL_API_RATE_LIMIT_DELAY,
    SCRYFALL_API_RETRY_ATTEMPTS,
    SCRYFALL_API_ROOT,
    SCRYFALL_API_TIMEOUTS,
    logger,
)


class ScryfallClient:
    """
    Client to fetch and process Scryfall set data.

    One keep-alive session with retries and timeouts. Every response is cached
    by the shared cache manager (stale-while-revalidate), and requests are
    spaced by ``SCRYFALL_API_RATE_LIMIT_DELAY`` as Scryfall asks. Use
    :func:`get_scryfall_client` so the whole process shares that spacing.
    """

    def __init__(self) -> None:
        self.session = requests.Session()
        retry_strategy = Retry(
            total=SCRYFALL_API_RETRY_ATTEMPTS,
            backoff_factor=0.3,
            status_forcelist=[429, 500, 502, 503, 504],
            allowed_methods=["GET"],
        )
        self.session.mount("https://", HTTPAdapter(pool_maxsize=20, max_retries=retry_strategy))
        # Scryfall requires a User-Agent and an Accept header.
        self.session.headers.update(SCRYFALL_API_HEADERS)

        self._last_request_time: float | None = None
        # Requests arrive on several worker threads; serialize the spacing so
        # concurrent callers queue up instead of all sleeping the same gap.
        self._rate_limit_lock = threading.Lock()

        self.cache_manager = get_cache_manager()

    def _get_cached_json[T](
        self, cache_key: str, path: str, what: str, parse: Callable[[dict], T]
    ) -> T:
        """GET ``path`` from the Scryfall API, parsed by ``parse``, through the cache.

        Any failure (network, a non-200 status, a body ``parse`` rejects with an
        HTTPException, or anything unexpected) is raised as a 502 HTTPException.

        Args:
            cache_key: Cache key for the parsed result.
            path: API path, e.g. ``/sets``.
            what: What is being fetched, for log lines and the error detail.
            parse: Turns the JSON body into the cached value.
        """
        error_detail = f"Error fetching {what} from Scryfall."

        def fetch_from_api() -> T:
            self._apply_rate_limit()
            try:
                response = self.session.get(
                    f"{SCRYFALL_API_ROOT}{path}", timeout=SCRYFALL_API_TIMEOUTS
                )
            except requests.RequestException as e:
                logger.error(f"Network error while fetching {what}: {e}")
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY, detail=error_detail
                ) from e
            if response.status_code != 200:
                logger.error(f"Failed to fetch {what}, status code: {response.status_code}")
                raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=error_detail)
            return parse(response.json())

        try:
            return self.cache_manager.get_or_fetch(cache_key, fetch_from_api)
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Unexpected error fetching {what}: {e}")
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=error_detail) from e

    def fetch_sets(self) -> list[dict]:
        """All sets (Scryfall's ``/sets``), cached.

        Raises:
            HTTPException: 502 if Scryfall can't be reached or answers with an error.
        """

        def parse(data: dict) -> list[dict]:
            sets = data.get("data", [])
            logger.info(f"Fetched {len(sets)} sets")
            return sets

        return self._get_cached_json("sets", "/sets", "sets", parse)

    @staticmethod
    def filter_non_digital(sets: list[dict]) -> list[dict]:
        """Return only non-digital sets (digital=True excluded).

        Sets missing the `digital` field are treated as non-digital
        (default False).
        """
        return [s for s in sets if not s.get("digital", False)]

    def get_card_types_by_color(self) -> dict[str, list[str]]:
        """
        Get card types organized by color for label generation.

        Returns a structure where each color has a list of card types
        that can be used for labels. Each type is a selectable item.

        Returns:
            Dictionary: {color: [type1, type2, ...]}
        """
        # Card types to exclude (special/niche types not commonly used for organization)
        excluded_types = {
            "Conspiracy",
            "Dungeon",
            "Emblem",
            "Hero",
            "Phenomenon",
            "Plane",
            "Scheme",
            "Vanguard",
        }

        # Fetch card types catalog
        try:
            card_types_catalog = self.fetch_card_types_catalog()
        except Exception as e:
            logger.warning(f"Failed to fetch card types catalog, using fallback: {e}")
            # Fallback to common types
            card_types_catalog = [
                "Creature",
                "Instant",
                "Sorcery",
                "Enchantment",
                "Artifact",
                "Planeswalker",
                "Land",
                "Battle",
            ]

        # Filter out excluded types
        filtered_types = [t for t in card_types_catalog if t not in excluded_types]

        # Organize types by color
        # Each color gets all types (since any type can appear in any color)
        color_order = ["White", "Blue", "Black", "Red", "Green", "Multicolor", "Colorless"]

        # Prioritize common types, then use catalog order
        common_types = [
            "Creature",
            "Instant",
            "Sorcery",
            "Enchantment",
            "Artifact",
            "Planeswalker",
            "Land",
        ]
        type_order = common_types + [t for t in filtered_types if t not in common_types]

        # Create structure: each color gets all types
        result: dict[str, list[str]] = {}
        for color in color_order:
            result[color] = type_order.copy()

        logger.info(
            f"Organized {len(type_order)} card types across {len(color_order)} colors "
            f"(excluded {len(excluded_types)} types)"
        )
        return result

    def fetch_card_types_catalog(self) -> list[str]:
        """Scryfall's card types catalog (``/catalog/card-types``), cached.

        Raises:
            HTTPException: 502 if Scryfall can't be reached, answers with an
                error, or the body isn't a catalog.
        """

        def parse(data: dict) -> list[str]:
            if data.get("object") != "catalog" or "data" not in data:
                logger.error("Unexpected response format from card types catalog")
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Unexpected response format from Scryfall catalog.",
                )
            card_types = data["data"]
            logger.info(f"Fetched {len(card_types)} card types from catalog")
            return card_types

        return self._get_cached_json(
            "card_types_catalog", "/catalog/card-types", "card types catalog", parse
        )

    def fetch_symbology(self) -> dict[str, str]:
        """A ``{symbol: svg_uri}`` map from Scryfall's ``/symbology``, cached.

        Only Scryfall-hosted SVG URIs are kept.

        Raises:
            HTTPException: 502 if Scryfall can't be reached or answers with an error.
        """

        def parse(data: dict) -> dict[str, str]:
            symbols: dict[str, str] = {}
            for symbol_obj in data.get("data", []):
                if symbol_obj.get("object") != "card_symbol":
                    continue
                symbol_text = symbol_obj.get("symbol", "")
                svg_uri = symbol_obj.get("svg_uri")
                # svg_uri is nullable; only keep Scryfall-hosted SVGs.
                if symbol_text and svg_uri and svg_uri.startswith("https://svgs.scryfall.io/"):
                    symbols[symbol_text] = svg_uri
            logger.info(f"Fetched {len(symbols)} card symbols from symbology")
            return symbols

        return self._get_cached_json("symbology", "/symbology", "symbology", parse)

    def _apply_rate_limit(self) -> None:
        """
        Apply rate limiting delay between requests.

        Scryfall API guidelines recommend 50-100ms delay between requests
        (approximately 10 requests per second).
        """
        with self._rate_limit_lock:
            if self._last_request_time is not None:
                elapsed = time.time() - self._last_request_time
                if elapsed < SCRYFALL_API_RATE_LIMIT_DELAY:
                    sleep_time = SCRYFALL_API_RATE_LIMIT_DELAY - elapsed
                    time.sleep(sleep_time)

            self._last_request_time = time.time()


_client: ScryfallClient | None = None
_client_lock = threading.Lock()


def get_scryfall_client() -> ScryfallClient:
    """The process-wide client: one session and one request spacing for everyone."""
    global _client
    with _client_lock:
        if _client is None:
            _client = ScryfallClient()
        return _client
