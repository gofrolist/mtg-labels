# ============================================================================
# MTG Label Generator — multi-stage image
#
#   pybase  : the pinned Python/Alpine base, shared by builder and runtime so
#             the venv's compiled .so files stay ABI-compatible with the
#             runtime interpreter (one digest — the two stages can't drift).
#   builder : resolves the locked dependency set with uv into a virtualenv.
#             Every runtime dependency ships a musllinux wheel (or is pure
#             Python), so no compiler toolchain is installed.
#   runtime : minimal Alpine image carrying only the prebuilt virtualenv and
#             the application assets. Runs non-root.
#   mtg, pokemon : the runtime for one game. mtg is the default target.
#
# Base images are pinned by literal tag + immutable @sha256 digest, so builds
# are reproducible and supply-chain-safe. The tags are LITERAL (not built from
# ARGs) so Dependabot's docker ecosystem can parse them and bump tag+digest
# together — its parser rejects ARG-interpolated tags. See .github/dependabot.yml.
#
# No `# syntax=` line: BuildKit's built-in Dockerfile frontend supports the
# RUN --mount cache mounts used here, and a syntax line pulled the frontend from
# Docker Hub by a mutable tag on every build.
#
# CI installs the same uv version as the uvbin stage (it reads it from here).
# ============================================================================

# uv binary as a pinned alias stage (copied into the builder below).
FROM ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f AS uvbin

# Shared, pinned Python base — one digest for both builder and runtime. CI pulls
# it through mirrors of Docker Hub, as registries rate-limit GitHub's shared
# runners: see .github/buildkitd.toml.
FROM python:3.15-alpine3.24@sha256:0f9552bb28711333da16915ec146f5e6bb44a7fdac9ced15dc17c2e0206346dd AS pybase

# ---------------------------------------------------------------------------
# Build stage
# ---------------------------------------------------------------------------
FROM pybase AS builder

# Pinned uv binary — never :latest (see the uvbin alias stage above).
COPY --from=uvbin /uv /usr/local/bin/uv

# uv tuning:
#   UV_COMPILE_BYTECODE  precompile .pyc for installed deps (faster cold starts)
#   UV_LINK_MODE=copy    cache mount is a separate fs; copy avoids hardlink warnings
#   UV_PYTHON_DOWNLOADS  use the base image's interpreter, never fetch a managed one
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=0 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# 1) Install third-party deps first. This layer is cached and only rebuilds
#    when pyproject.toml / uv.lock change — not on every source edit.
#    --locked fails the build if uv.lock is out of date with pyproject.toml.
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-install-project

# 2) Copy the source and install the project on top of the cached deps layer.
COPY . .
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev

# Pre-compile the app source so cold starts skip import-time compilation.
# UV_COMPILE_BYTECODE only compiles installed packages, not the modules imported
# from /app/src; compileall writes .pyc explicitly (unaffected by
# PYTHONDONTWRITEBYTECODE). The emitted src/**/__pycache__ rides along with the
# `COPY --from=builder /app/src` below. main.py is intentionally excluded — its
# .pyc would land in /app/__pycache__, which the runtime stage doesn't copy, and
# the module is trivial. unchecked-hash keeps .pyc valid regardless of source
# mtimes for deterministic rebuilds.
RUN python -m compileall -q --invalidation-mode unchecked-hash /app/src

# ---------------------------------------------------------------------------
# Runtime stage
# ---------------------------------------------------------------------------
FROM pybase AS runtime

LABEL org.opencontainers.image.source="https://github.com/gofrolist/mtg-labels"

# Unprivileged user to run the app.
RUN addgroup -g 1000 -S appgroup \
    && adduser -u 1000 -S appuser -G appgroup

# Put the venv on PATH so `python` / `uvicorn` resolve without absolute paths.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/app/.venv/bin:${PATH}"

WORKDIR /app

# Code and dependencies stay owned by root, so the app user can't modify them.
# (The mtg stage adds one folder that is the app's own.)
# Virtualenv first — changes only when dependencies change.
COPY --from=builder /app/.venv ./.venv

# Then only the files actually needed at runtime (no tests, caches, or tooling).
# pyproject.toml is required: src/mtg_labels reads it for __version__.
COPY --from=builder /app/main.py ./main.py
COPY --from=builder /app/pyproject.toml ./pyproject.toml
COPY --from=builder /app/src ./src
COPY --from=builder /app/fonts ./fonts

USER appuser

EXPOSE 8080

# Liveness probe against the LOCAL app's /healthz, which answers with no
# outbound call. timeout=5 stays below Docker's --timeout=10s.
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD python -c "import urllib.request as u; u.urlopen('http://localhost:8080/healthz', timeout=5)" || exit 1

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8080"]

# ---------------------------------------------------------------------------
# One image per game (GAME, src/games.py). The last one is the default.
# ---------------------------------------------------------------------------
# Built with its data folder (sets.json, symbols/, rarities/) as a named context,
# which only this image gets:
#   docker build --target pokemon --build-context game-data=<folder> backend
FROM runtime AS pokemon

LABEL org.opencontainers.image.title="poke-labels" \
      org.opencontainers.image.description="Printable Avery label sheet generator for Pokémon TCG sets"

ENV GAME=pokemon

COPY --from=game-data sets.json ./game-data/sets.json
COPY --from=game-data symbols ./game-data/symbols
COPY --from=game-data rarities ./game-data/rarities

FROM runtime AS mtg

LABEL org.opencontainers.image.title="mtg-labels" \
      org.opencontainers.image.description="Printable Avery label sheet generator for Magic: The Gathering sets"

# The app user's: it downloads new set icons into static/images at runtime.
COPY --from=builder --chown=appuser:appgroup /app/static ./static
