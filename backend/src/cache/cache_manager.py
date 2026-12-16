"""Cache manager for MTG Label Generator.

Provides multi-layer caching:
- In-memory cache for set data (TTL-based, stale-while-revalidate)
- File-based cache for SVG symbols
- Cache hit rate monitoring
"""

import json
import os
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from cachetools import TTLCache

from src.config import (
    CACHE_MAX_SIZE,
    CACHE_TTL_SECONDS,
    COLD_FETCH_FAILURE_SECONDS,
    STALE_REFRESH_RETRY_SECONDS,
    SYMBOL_CACHE_DIR,
    logger,
)


class CacheManager:
    """
    Multi-layer cache manager for MTG Label Generator.

    Provides:
    - In-memory TTL cache for set data
    - File-based cache for SVG symbols
    - Cache hit rate monitoring
    - Cache invalidation on errors
    """

    def __init__(
        self,
        ttl: int = CACHE_TTL_SECONDS,
        max_size: int = CACHE_MAX_SIZE,
        symbol_cache_dir: Path | None = None,
    ) -> None:
        """
        Initialize CacheManager.

        Args:
            ttl: Time-to-live for cache entries in seconds
            max_size: Maximum number of cache entries
            symbol_cache_dir: Directory for symbol file cache
        """
        self.ttl = ttl
        self.max_size = max_size
        self.symbol_cache_dir = Path(symbol_cache_dir) if symbol_cache_dir else SYMBOL_CACHE_DIR

        # In-memory cache using TTLCache
        self._memory_cache: TTLCache[str, Any] = TTLCache[str, Any](maxsize=max_size, ttl=ttl)
        # cachetools caches aren't thread-safe, and request worker threads and
        # the icon-preload thread all use this one, so every access holds this.
        self._memory_lock = threading.Lock()

        # Stale-while-revalidate state for get_or_fetch (see there). The last
        # value fetched per key outlives the TTL; per-key locks make one thread
        # do each fetch; a failed background refresh waits until _retry_at.
        self._last_good: dict[str, Any] = {}
        self._key_locks: dict[str, threading.Lock] = {}
        self._refresh_threads: dict[str, threading.Thread] = {}
        self._retry_at: dict[str, float] = {}
        # A failed first fetch (nothing to serve stale) is remembered for
        # COLD_FETCH_FAILURE_SECONDS: {key: (until, error)}. Callers in that
        # window get the error at once instead of each retrying the upstream.
        self._cold_failures: dict[str, tuple[float, BaseException]] = {}
        self._swr_lock = threading.Lock()

        # Lazily-loaded symbol version manifest ({symbol_id: version}). Shared
        # between the background icon-preload thread and request threads, so all
        # access is guarded by a reentrant lock. Batching (see
        # `batch_symbol_writes`) is per-thread so the preload deferring its own
        # writes never withholds an unrelated request thread's write.
        self._symbol_versions: dict[str, dict[str, str]] | None = None
        self._symbol_lock = threading.RLock()
        self._batch = threading.local()

        # Bumped whenever a symbol file is written or removed, so callers that
        # derive data from the whole symbol cache (the /api/set-icons payload)
        # can cache it and rebuild only when the files actually changed.
        self._symbol_generation = 0

        # Cache statistics
        self._hits = 0
        self._misses = 0
        self._errors = 0

        # Ensure symbol cache directory exists
        self.symbol_cache_dir.mkdir(parents=True, exist_ok=True)

        logger.info(f"CacheManager initialized: TTL={ttl}s, max_size={max_size}")

    def get(self, key: str) -> Any | None:
        """
        Get value from cache.

        Args:
            key: Cache key

        Returns:
            Cached value or None if not found/expired
        """
        try:
            with self._memory_lock:
                value = self._memory_cache.get(key)
            if value is not None:
                self._hits += 1
                logger.debug(f"Cache hit for key: {key}")
                return value
            else:
                self._misses += 1
                logger.debug(f"Cache miss for key: {key}")
                return None
        except Exception as e:
            self._errors += 1
            logger.error(f"Error getting cache key {key}: {e}")
            return None

    def set(self, key: str, value: Any) -> None:
        """
        Set value in cache.

        Args:
            key: Cache key
            value: Value to cache
        """
        try:
            with self._memory_lock:
                self._memory_cache[key] = value
            logger.debug(f"Cached value for key: {key}")
        except Exception as e:
            self._errors += 1
            logger.error(f"Error setting cache key {key}: {e}")

    def invalidate(self, key: str) -> None:
        """
        Invalidate a specific cache key.

        Args:
            key: Cache key to invalidate
        """
        try:
            with self._memory_lock:
                removed = self._memory_cache.pop(key, None) is not None
            if removed:
                logger.debug(f"Invalidated cache key: {key}")
        except Exception as e:
            logger.error(f"Error invalidating cache key {key}: {e}")

    def invalidate_on_error(self, key: str) -> None:
        """
        Invalidate cache entry on error (for stale data detection).

        Args:
            key: Cache key to invalidate
        """
        self.invalidate(key)
        self._errors += 1
        logger.warning(f"Cache invalidated due to error for key: {key}")

    def clear(self) -> None:
        """Clear all cache entries."""
        with self._memory_lock:
            self._memory_cache.clear()
        with self._swr_lock:
            self._last_good.clear()
            self._retry_at.clear()
            self._cold_failures.clear()
        self._hits = 0
        self._misses = 0
        self._errors = 0
        logger.info("Cache cleared")

    def get_or_fetch(self, key: str, fetch_func: Callable[[], Any]) -> Any:
        """
        Get value from cache, fetching it if needed (stale-while-revalidate).

        - Fresh entry: returned.
        - Expired entry with an earlier value: that stale value is returned
          right away and one background thread refreshes it. If the refresh
          fails, the stale value keeps being served and the next attempt waits
          ``STALE_REFRESH_RETRY_SECONDS``. So once a key has been fetched, a
          request never waits on, or fails because of, the upstream again.
        - Never fetched: fetched synchronously; concurrent callers share the
          one fetch. A failure raises, and for ``COLD_FETCH_FAILURE_SECONDS``
          afterwards every caller gets that error at once, so an outage right
          after a restart doesn't queue each request behind its own fetch.

        Args:
            key: Cache key
            fetch_func: Function to fetch value if not cached

        Returns:
            Cached or fetched value
        """
        value = self.get(key)
        if value is not None:
            return value

        with self._swr_lock:
            stale = self._last_good.get(key)
        if stale is not None:
            self._start_refresh(key, fetch_func)
            return stale

        self._raise_recent_cold_failure(key)
        with self._key_lock(key):
            # Another caller may have fetched it, or failed to, while this one waited.
            with self._memory_lock:
                value = self._memory_cache.get(key)
            if value is not None:
                return value
            self._raise_recent_cold_failure(key)
            try:
                return self._fetch_and_store(key, fetch_func)
            except Exception as e:
                with self._swr_lock:
                    self._cold_failures[key] = (
                        time.monotonic() + COLD_FETCH_FAILURE_SECONDS,
                        e,
                    )
                logger.error(
                    f"Error fetching value for key {key} "
                    f"(failing fast for {COLD_FETCH_FAILURE_SECONDS}s): {e}"
                )
                raise

    def _raise_recent_cold_failure(self, key: str) -> None:
        """Re-raise the error of a first fetch of ``key`` that failed moments ago."""
        with self._swr_lock:
            failure = self._cold_failures.get(key)
            if failure is None:
                return
            until, error = failure
            if time.monotonic() >= until:
                del self._cold_failures[key]
                return
        # Drop the earlier traceback so it doesn't grow with every re-raise.
        raise error.with_traceback(None)

    def _key_lock(self, key: str) -> threading.Lock:
        with self._swr_lock:
            return self._key_locks.setdefault(key, threading.Lock())

    def _fetch_and_store(self, key: str, fetch_func: Callable[[], Any]) -> Any:
        value = fetch_func()
        self.set(key, value)
        with self._swr_lock:
            self._last_good[key] = value
            self._retry_at.pop(key, None)
            self._cold_failures.pop(key, None)
        return value

    def _start_refresh(self, key: str, fetch_func: Callable[[], Any]) -> None:
        """Refresh ``key`` on a background thread unless one is running or backing off."""
        with self._swr_lock:
            running = self._refresh_threads.get(key)
            if running is not None and running.is_alive():
                return
            if time.monotonic() < self._retry_at.get(key, 0.0):
                return
            thread = threading.Thread(
                target=self._refresh, args=(key, fetch_func), name=f"refresh-{key}", daemon=True
            )
            self._refresh_threads[key] = thread
        thread.start()

    def _refresh(self, key: str, fetch_func: Callable[[], Any]) -> None:
        try:
            with self._key_lock(key):
                self._fetch_and_store(key, fetch_func)
            logger.info(f"Refreshed cache key: {key}")
        except Exception as e:
            with self._swr_lock:
                self._retry_at[key] = time.monotonic() + STALE_REFRESH_RETRY_SECONDS
            self._errors += 1
            logger.warning(
                f"Refreshing cache key {key} failed, serving the stale value "
                f"(next attempt in {STALE_REFRESH_RETRY_SECONDS}s): {e}"
            )

    # Symbol cache methods

    @staticmethod
    def _sanitize_symbol_id(set_id: str) -> str:
        """Sanitize set_id to prevent path traversal.

        Only allows alphanumeric characters, hyphens, and underscores.
        """
        return "".join(c for c in set_id if c.isalnum() or c in "-_")

    @staticmethod
    def symbol_version(symbol_url: str | None) -> str:
        """Extract the icon version from a Scryfall symbol URL.

        Scryfall's icon URLs carry a version query string (e.g.
        ``.../msh.svg?1783915200``) that changes whenever the artwork is
        updated. That version is stored in the manifest alongside the cached
        file so a bumped icon is re-downloaded instead of serving a stale file
        forever (the bug where preview-era placeholder icons never refreshed).

        Returns an empty string when the URL is missing or has no version query.
        """
        if symbol_url:
            return urlparse(symbol_url).query
        return ""

    def _versions_path(self) -> Path:
        """Path to the JSON manifest mapping symbol id -> cached version."""
        return self.symbol_cache_dir / "versions.json"

    @staticmethod
    def _normalize_entry(value: object) -> dict[str, str]:
        """Coerce a manifest value into the ``{version, etag, last_modified}`` shape.

        Entries were originally a bare version string. Those are still read as a
        version with no HTTP validators — such an icon simply cannot be
        revalidated cheaply until its next fetch records an ETag.
        """
        if isinstance(value, str):
            return {"version": value}
        if isinstance(value, dict):
            entry: dict[str, str] = {}
            # An empty version is meaningful, not missing: a symbol URL with no
            # query string has version "" (every mana symbol). Dropping it would
            # stop the entry round-tripping, so the icon would miss on every
            # boot and be revalidated over the network for nothing.
            version = value.get("version")
            if isinstance(version, str):
                entry["version"] = version
            # An empty validator, by contrast, cannot go in a conditional
            # request — keeping it would only bloat the manifest.
            for key in ("etag", "last_modified"):
                field = value.get(key)
                if isinstance(field, str) and field:
                    entry[key] = field
            return entry
        return {}

    def _load_symbol_versions(self) -> dict[str, dict[str, str]]:
        """Load (and memoize) the symbol manifest.

        Keeping filenames stable (``{id}.svg``) while recording the version in a
        sidecar manifest lets a committed warm cache stay valid across restarts
        — only genuinely bumped icons re-download, rather than the whole set
        being re-fetched on every boot.

        Each entry also carries the ETag / Last-Modified served with the file,
        so a version bump can be settled with a conditional request instead of a
        download (see :meth:`symbol_validators`).

        Callers must hold ``self._symbol_lock`` before mutating the returned
        dict.
        """
        with self._symbol_lock:
            if self._symbol_versions is None:
                path = self._versions_path()
                try:
                    if path.exists():
                        data = json.loads(path.read_text(encoding="utf-8"))
                        # Guard against a corrupt/unexpected manifest shape.
                        self._symbol_versions = (
                            {str(k): self._normalize_entry(v) for k, v in data.items()}
                            if isinstance(data, dict)
                            else {}
                        )
                    else:
                        self._symbol_versions = {}
                except (json.JSONDecodeError, OSError) as e:
                    logger.warning(f"Failed to read symbol version manifest: {e}")
                    self._symbol_versions = {}
            return self._symbol_versions

    def _save_symbol_versions(self) -> None:
        """Persist the symbol version manifest, or defer if batching.

        During a batch (see :meth:`batch_symbol_writes`) the write is coalesced
        into a single flush at the end, avoiding a full rewrite per download.
        Batching is per-thread, so only the batching thread's writes defer.
        """
        with self._symbol_lock:
            if self._symbol_versions is None:
                return
            if getattr(self._batch, "depth", 0) > 0:
                self._batch.dirty = True
                return
            self._write_symbol_versions_locked()

    def _write_symbol_versions_locked(self) -> None:
        """Atomically write the manifest. Caller must hold ``_symbol_lock``."""
        if self._symbol_versions is None:
            return
        path = self._versions_path()
        tmp = path.with_name(f"{path.name}.tmp")
        try:
            # One line per symbol: the manifest is committed as a warm cache,
            # and a line-per-entry diff stays reviewable where a pretty-printed
            # nested object would balloon to five lines per icon. Serializing
            # inside the handler keeps an unexpected entry value (TypeError)
            # from escaping into the caller's fetch — the manifest is an
            # optimization, so failing to write it must never fail the fetch.
            entries = ",\n".join(
                f"{json.dumps(k)}: {json.dumps(v, sort_keys=True, separators=(',', ':'))}"
                for k, v in sorted(self._symbol_versions.items())
            )
            tmp.write_text(f"{{\n{entries}\n}}\n" if entries else "{}\n", encoding="utf-8")
            tmp.replace(path)  # atomic on POSIX
        except (OSError, TypeError, ValueError) as e:
            logger.error(f"Error saving symbol version manifest: {e}")

    @contextmanager
    def batch_symbol_writes(self) -> Iterator[None]:
        """Defer *this thread's* manifest persistence to one write on exit.

        The startup preload saves many symbols in a row; without batching each
        save rewrites the whole manifest (O(N^2) I/O on the boot path). The
        defer state is thread-local, so a request thread saving concurrently
        still persists immediately. Nesting is safe — only the outermost block
        flushes.
        """
        self._batch.depth = getattr(self._batch, "depth", 0) + 1
        try:
            yield
        finally:
            self._batch.depth -= 1
            if self._batch.depth == 0 and getattr(self._batch, "dirty", False):
                self._batch.dirty = False
                with self._symbol_lock:
                    self._write_symbol_versions_locked()

    def get_symbol(self, set_id: str, expected_version: str | None = None) -> str | None:
        """
        Get cached symbol file path.

        Args:
            set_id: Set ID
            expected_version: If given, the cached file is only returned when the
                manifest records this exact version. A mismatch (or missing
                manifest entry) is treated as a cache miss so the caller
                re-downloads the current artwork. Pass ``None`` to ignore
                versioning entirely.

        Returns:
            Path to cached symbol file or None if not cached/invalid/stale
        """
        safe_id = self._sanitize_symbol_id(set_id)
        if not safe_id:
            logger.warning(f"Invalid symbol ID after sanitization: {set_id!r}")
            return None
        symbol_file = self.symbol_cache_dir / f"{safe_id}.svg"

        if not symbol_file.exists():
            return None

        # Version check: a stale/missing manifest entry is a miss, triggering
        # a re-download of the current icon.
        if expected_version is not None:
            with self._symbol_lock:
                if self._load_symbol_versions().get(safe_id, {}).get("version") != expected_version:
                    return None

        # Validate file (check if it's not empty and readable)
        try:
            if symbol_file.stat().st_size == 0:
                logger.warning(f"Symbol file {symbol_file} is empty, invalidating")
                symbol_file.unlink()
                self._bump_symbol_generation()
                return None

            # Basic SVG validation (check if it starts with SVG content)
            # Read only first 100 bytes to avoid loading entire file into memory
            with symbol_file.open("rb") as f:
                header = f.read(100)
            if not header.startswith(b"<svg") and not header.startswith(b"<?xml"):
                logger.warning(f"Symbol file {symbol_file} appears invalid, invalidating")
                symbol_file.unlink()
                self._bump_symbol_generation()
                return None

            return str(symbol_file)
        except Exception as e:
            logger.error(f"Error validating symbol file {symbol_file}: {e}")
            return None

    def save_symbol(
        self,
        set_id: str,
        content: bytes,
        version: str | None = None,
        etag: str | None = None,
        last_modified: str | None = None,
    ) -> str | None:
        """
        Save symbol to file cache.

        Args:
            set_id: Set ID
            content: SVG file content
            version: Icon version to record in the manifest (see
                :meth:`symbol_version`). When provided, subsequent
                :meth:`get_symbol` calls with a different version miss and
                re-download. Pass ``None`` to leave the manifest untouched.
            etag: ``ETag`` response header, stored for conditional revalidation.
            last_modified: ``Last-Modified`` response header, same.

        Returns:
            Path to saved file or None on error
        """
        safe_id = self._sanitize_symbol_id(set_id)
        if not safe_id:
            logger.warning(f"Invalid symbol ID after sanitization: {set_id!r}")
            return None
        symbol_file = self.symbol_cache_dir / f"{safe_id}.svg"

        # Write atomically (unique temp + rename) so a concurrent get_symbol
        # reader never observes a partial file and wrongly deletes it as invalid.
        tmp = symbol_file.with_name(f"{symbol_file.name}.{os.getpid()}.{threading.get_ident()}.tmp")
        try:
            tmp.write_bytes(content)
            tmp.replace(symbol_file)  # atomic on POSIX
            logger.debug(f"Saved symbol to cache: {symbol_file}")
            self._bump_symbol_generation()
        except Exception as e:
            logger.error(f"Error saving symbol to cache {symbol_file}: {e}")
            try:
                tmp.unlink(missing_ok=True)
            except OSError:
                pass
            return None

        # Record the validators even without a version. They describe the bytes
        # just written, so keeping the previous file's ETag would make the next
        # revalidation send a stale If-None-Match and take a needless 200.
        if version is not None or etag or last_modified:
            self.record_symbol_version(set_id, version, etag, last_modified)

        return str(symbol_file)

    def symbol_validators(self, set_id: str) -> tuple[str | None, str | None]:
        """Return the cached ``(etag, last_modified)`` for a symbol.

        Feeding these back as ``If-None-Match`` / ``If-Modified-Since`` lets a
        version bump be settled with a 304 instead of re-downloading bytes that
        did not change. Scryfall rolls the icon version query for *every* set at
        once (a periodic cache-buster), so without this a single roll would
        re-download the entire icon set.

        Returns ``(None, None)`` when nothing is recorded for the symbol.
        """
        safe_id = self._sanitize_symbol_id(set_id)
        if not safe_id:
            return None, None
        with self._symbol_lock:
            entry = self._load_symbol_versions().get(safe_id, {})
        return entry.get("etag"), entry.get("last_modified")

    def record_symbol_version(
        self,
        set_id: str,
        version: str | None = None,
        etag: str | None = None,
        last_modified: str | None = None,
    ) -> None:
        """Record a symbol's version and validators without touching the file.

        Used when a conditional request answers 304: the bytes on disk are
        current, only the version the server advertises has moved on. Existing
        validators are kept when the caller has none to supply, and passing
        ``version=None`` refreshes the validators while leaving any recorded
        version as it is.
        """
        safe_id = self._sanitize_symbol_id(set_id)
        if not safe_id:
            return
        with self._symbol_lock:
            manifest = self._load_symbol_versions()
            entry = dict(manifest.get(safe_id, {}))
            if version is not None:
                entry["version"] = version
            if etag:
                entry["etag"] = etag
            if last_modified:
                entry["last_modified"] = last_modified
            manifest[safe_id] = entry
        self._save_symbol_versions()

    @property
    def symbol_generation(self) -> int:
        """Counter that changes whenever a cached symbol file is written or removed."""
        return self._symbol_generation

    def _bump_symbol_generation(self) -> None:
        with self._symbol_lock:
            self._symbol_generation += 1

    def invalidate_symbol(self, set_id: str) -> None:
        """
        Invalidate cached symbol file.

        Args:
            set_id: Set ID
        """
        safe_id = self._sanitize_symbol_id(set_id)
        if not safe_id:
            return
        symbol_file = self.symbol_cache_dir / f"{safe_id}.svg"
        try:
            if symbol_file.exists():
                symbol_file.unlink()
                self._bump_symbol_generation()
                logger.debug(f"Invalidated symbol cache: {symbol_file}")
        except Exception as e:
            logger.error(f"Error invalidating symbol cache {symbol_file}: {e}")

    # Statistics and monitoring

    def get_hit_rate(self) -> float:
        """
        Get cache hit rate.

        Returns:
            Hit rate as float between 0 and 1, or 0.0 if no requests
        """
        total = self._hits + self._misses
        if total == 0:
            return 0.0
        return self._hits / total

    def get_stats(self) -> dict[str, Any]:
        """
        Get cache statistics.

        Returns:
            Dictionary with cache statistics
        """
        total = self._hits + self._misses
        return {
            "hits": self._hits,
            "misses": self._misses,
            "errors": self._errors,
            "total_requests": total,
            "hit_rate": self.get_hit_rate(),
            "cache_size": len(self._memory_cache),
            "max_size": self.max_size,
        }


# Global cache manager instance
_cache_manager: CacheManager | None = None


def get_cache_manager() -> CacheManager:
    """
    Get global cache manager instance (singleton pattern).

    Returns:
        CacheManager instance
    """
    global _cache_manager
    if _cache_manager is None:
        _cache_manager = CacheManager()
    return _cache_manager
