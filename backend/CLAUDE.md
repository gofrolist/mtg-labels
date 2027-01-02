# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with the backend.

## Overview

FastAPI app for generating printable Avery label sheets for Magic: The Gathering sets. PDF generation via ReportLab, data from Scryfall API.

## Architecture

Layered: `src/api/` (`routes` app factory + endpoints, `middleware`, `form_parsing`, `pdf_request`, `rate_limit`, `dependencies` error handlers) → `src/services/` (scryfall_client, pdf_generator, helpers, `icon_preload`, and `set_icons` / `json_payload` for the cached API payloads) → `src/models/` (set_data). `src/label_layouts/` (label layouts: fonts, model, fields, text fitting, planner, Classic builder, fixture export). Caching in `src/cache/cache_manager.py` (in-memory TTL + file-based SVG cache). Config centralized in `src/config.py` (env vars with defaults). Error reporting in `src/monitoring.py` (Sentry). Entry point: `main.py`.

## Commands

```bash
uv sync                          # Install dependencies
uv run uvicorn main:app --reload --host 0.0.0.0 --port 8080  # Dev server
uv run pytest                    # All tests
uv run pytest tests/unit/ -v     # Unit tests only
uv run pytest tests/unit/test_scryfall_client.py::TestClassName::test_name -v  # Single test
uv run pytest -m unit            # By marker (unit, integration, contract, performance)
uv run pytest -m network         # Tests that call the real Scryfall API (deselected by default)
uv run pytest --cov --cov-fail-under=80  # With coverage and CI's floor (same as make test)
uv run ruff check                # Lint
uv run ruff format .             # Format
uv run pyright                   # Type check
make check                       # What CI checks: lint, format, types, pip-audit, bandit
make test                        # Run all tests
```

## Environment

- Python 3.15+ (`.python-version`)
- `SENTRY_DSN` is optional and set only as a Fly secret. Without it errors are only logged; with it ERROR log records are reported, repeats from the same line at most once per 15 minutes (`src/monitoring.py`), so keep ERROR for failures on our side
- No system dependencies: SVG symbols render through svglib + ReportLab (pure Python / prebuilt wheels)

## Code Style

Ruff linter+formatter, line length 100, double quotes, Python 3.15 target. Pyright for types (basic mode). Pre-commit hooks configured at repo root.

## Testing

pytest with markers (`@pytest.mark.unit`, `integration`, `contract`, `performance`, `network`). Tests in `tests/{unit,integration,contract}/`. 80% minimum coverage, enforced by CI and `make test` (not by plain `uv run pytest`, so single files run clean). Coverage config in `pyproject.toml`.

Tests run offline: `tests/conftest.py` fails any connection or DNS lookup off this machine and stubs the startup icon preload. Mock `ScryfallClient` instead of hitting Scryfall; a test that truly needs the internet gets `@pytest.mark.network` and is deselected by default.

## Domain Details

- Scryfall API (`https://api.scryfall.com/sets`) is the data source for MTG set info and symbols
- A deployment serves one card game, set by `GAME` (default `mtg`). Its profile in `src/games.py` holds what differs between games (names, site address, rarities) and gives `config.py` its defaults; an unknown game stops startup. Code that needs the sets takes a `SetSource` (`get_set_source()` in `src/services/set_source.py`), which for MTG is the shared Scryfall client
- Pokémon (`GAME=pokemon`) ships its data: `GAME_DATA_DIR` holds `sets.json`, `symbols/` and `rarities/`, read once at startup by `FileSetSource`, which stops startup if they can't be read. The data isn't in this repo; tests use the made-up sets in `tests/fixtures/pokemon-data/`. Run it with `GAME=pokemon GAME_DATA_DIR=<folder> make dev`. It has no card types, and a rarity prints a symbol of its own (`rarity_symbol`) where MTG has the mana symbol, leaving the set symbol black. Each game has its own target in the `Dockerfile`
- Get the Scryfall client from `get_scryfall_client()`: one instance per process, so every caller shares its session and the request spacing Scryfall asks for (`SCRYFALL_API_RATE_LIMIT_DELAY`)
- Backend only excludes digital-only sets via `ScryfallClient.filter_non_digital`; set-type, ignored-set, and minimum-size filtering live in the frontend (`frontend/src/utils/filtering.ts` and `useSetFilterPreferences`)
- Label templates (Avery 5160, L7160, L7157, J8158, 94208, 64x30-R, and the hand-cut `sticky-a4` / `sticky-letter` and card-sized `cards-a4` / `cards-letter`, which the frontend prints with its own Card divider layout) defined in `config.py` LABEL_TEMPLATES with point-based dimensions
- The names printed for sets come from the frontend: `/generate-pdf` takes `set_names`, a JSON object of set id to name, printed as `{short_name}`. Without one, `{short_name}` is Scryfall's name cut to `MAX_SET_NAME_LENGTH`. The default names are in `frontend/src/constants/setNames.ts`
- Labels are drawn from a block layout (`src/label_layouts/`). `/generate-pdf` takes an optional `label_layout` JSON; without one the backend builds Classic for the template (`classic_layout`), the default label (recorded by `tests/unit/test_classic_golden.py` — regenerate its golden only for a deliberate change to how Classic prints, never to make another change pass). Fonts are the ten faces in `fonts/` registered by `label_layouts/fonts.py` (new faces come from `scripts/fetch_fonts.py`)
- The frontend matches the backend's text measuring, planner and Classic through fixtures in `tests/fixtures/label_layouts/`; after changing any of those, run `make layout-fixtures` and commit the result
- SVG set symbols cached to `static/images/` as `{set_id}.svg`, with `static/images/versions.json` mapping each id to `{version, etag, last_modified}`. Lookups pass the current version; a mismatch revalidates with a conditional request (`If-None-Match` / `If-Modified-Since`) and only downloads on a 200. This matters because Scryfall's icon version query is a global cache-buster that rolls for *every* set at once (~28 days), so without revalidation one roll would re-download ~1000 unchanged icons. Their ETag is the MD5 of the content, so a cached file with no recorded ETag is revalidated by hashing its bytes. Keeping filenames stable lets the committed cache serve as a warm cache across restarts
- PDF rendering never waits on the network for an icon already on disk: if only an older version is cached it prints that copy and asks for a background refresh (`request_icon_refresh`, single-flight, at most every `ICON_REFRESH_MIN_INTERVAL_SECONDS`). A failed refresh also falls back to the cached copy
- Icons downloaded at runtime on Fly are lost on the next deploy, so the committed cache is refreshed by the weekly `refresh-set-icons` workflow, which runs `uv run python -m src.services.icon_preload` (the same preload the app runs on startup) and opens a PR when anything changed. Locally, `make dev` and `make run` keep their icons in the ignored `.cache/set-icons/` (a copy of `static/images/`, via `SYMBOL_CACHE_DIR`), so running the app doesn't change the committed ones
