# MTG Label Generator

Printable Avery label sheets for Magic: The Gathering collections: a React +
Vite frontend ([mtg-labels.vercel.app](https://mtg-labels.vercel.app)) and a
FastAPI + ReportLab backend that renders the PDFs, with set data and icons from
the [Scryfall API](https://scryfall.com/docs/api).

## Features

- Labels for MTG sets (name, code, release date, set icon) or for card types by color
- Divider labels: each set crossed with rarities, A–Z letters and/or card types (Matrix tab); rarity labels print the set symbol in the rarity's color
- Avery presets (5160, L7160, L7157, J8158, 94208, 64x30-R), plain sticky sheets (A4, Letter) with crop marks, label printer rolls (DYMO 30252 and 30334, Brother DK-1201, 50 x 30mm), and a custom template editor with live preview and saved templates
- Set filters (set types, ignored sets, minimum size), search, sorting by date, name or code, per-item quantities, placeholder offsets
- Selections, templates and filters persist in the browser

## Repository layout

```
backend/    FastAPI app: PDF generation, Scryfall client, caching (see backend/CLAUDE.md)
  src/api/        app factory + routes, middleware, form parsing
  src/services/   Scryfall client, PDF generator, icon cache/preload
  static/images/  committed set icon cache (refreshed weekly by a workflow)
frontend/   React 19 + Vite + TypeScript + Tailwind app (see frontend/CLAUDE.md)
docs/archive/   design docs and plans for shipped features
.github/    CI, deploy and maintenance workflows; Dependabot config
```

## Requirements

- Python 3.15+ and [uv](https://docs.astral.sh/uv/)
- [Bun](https://bun.sh) (version pinned by `packageManager` in `frontend/package.json`)

## Getting started

```bash
make install   # uv sync (backend) + bun install (frontend)
make dev       # backend on :8080, frontend on :5173
make test      # both test suites
make check     # lint + typecheck both
```

For the frontend, copy `frontend/.env.example` to `frontend/.env`
(`VITE_API_BASE_URL=http://localhost:8080` for local development). Backend
settings are environment variables with defaults in `backend/src/config.py`
(rate limits, request size caps, cache TTLs, PDF concurrency, …).

Per-side commands (single tests, API client generation, …) are in
`backend/CLAUDE.md` and `frontend/CLAUDE.md`.

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/sets` | Non-digital MTG sets (cached, ETag'd) |
| `GET /api/card-types` | Card types grouped by color |
| `GET /api/set-icons?v=2` | All set icons as one gzip'd payload |
| `POST /generate-pdf` | The label PDF (form fields: `set_ids` or `card_type_ids`, `template` / `custom_template`, `placeholders`, `letters`, `divider_types`) |
| `GET /healthz` | Health check for Fly.io and the Docker HEALTHCHECK |

`/` redirects to the frontend. Errors use one JSON envelope:
`{"error": {"type", "status_code", "detail", "path"}}`.

## CI/CD

- **Backend CI** / **Frontend CI** run on every PR and on `main`: lint, format,
  typecheck, tests, browser tests (Playwright), `pip-audit` + `bandit`, the generated API client staying in
  sync, and a Docker build + smoke test that renders a real PDF. Required
  checks: `tests & lint`, `Frontend CI`, `pre-commit` (the repo-wide hooks, run on
  PRs only).
- **Releases** come from [release-please](https://github.com/googleapis/release-please):
  each push to `main` updates one release PR with the next versions and
  CHANGELOGs for `frontend` and `backend`, worked out from the Conventional
  Commits since the last release. Only `feat`, `fix`, `perf`, `revert` and
  `deps` commits start a release; `ci`, `chore`, `refactor`, `test`, `docs` and
  `build` ride along with the next one.
- **Deploys** happen when a release PR is merged, not on every commit. They
  still only follow a green CI run on `main`, and only for the component whose
  version the release bumped: the backend image is pushed to GHCR and deployed
  to Fly.io by digest; the frontend is built and deployed with the Vercel CLI
  (`git.deploymentEnabled: false` in `frontend/vercel.json`: Vercel creates no
  deployments for Git pushes, which would count toward the Hobby plan's 100
  deployments a day even when cancelled). Magic's deploy jobs run in the
  `Production` environment, the Pokémon site's in `Pokemon`. To deploy `main` without a release, run
  **Backend CI** or **Frontend CI** by hand on `main` (Actions → Run workflow).
- **Dependabot** opens grouped weekly updates (7-day cooldown; security updates
  immediately), auto-merged once the required checks pass. Updates to what runs
  in production (backend packages, the Docker base image, frontend packages) are
  committed as `deps:` and so land in the release PR, and deploy when it's
  merged. Actions, pre-commit, the Vercel CLI and backend dev tools use `ci:` /
  `chore:` and don't start a release.
- **Refresh set icons** runs weekly: it refreshes `backend/static/images` from
  Scryfall and opens a PR when anything changed.

Secrets: `FLY_API_TOKEN`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`
(in each environment), and `DEPENDABOT_AUTOMERGE_TOKEN` (Dependabot).

### The Pokémon site

The same releases deploy a second site, `poke-labels`, with its own Vercel
project and Fly app (`backend/fly.pokemon.toml`). It is off until the repository
variable `DEPLOY_POKEMON` is `true`. Either site's deploy can fail without
stopping the other's.

Its backend image contains set data from a separate repository, at the commit in
`backend/pokemon-data.ref`; the `Pokemon` environment's `DATA_DEPLOY_KEY` is a
read-only deploy key for it. To ship new sets, change that commit in a
`feat(backend)` PR and merge the release. The image goes to Fly's private
registry, not GHCR.

Errors are reported to Sentry when a DSN is set: `VITE_SENTRY_DSN` in Vercel for
the frontend, and for the backend a Fly secret
(`fly secrets set SENTRY_DSN=<dsn> -a mtg-labels`, or `-a poke-labels`).

Usage statistics go to PostHog when `VITE_POSTHOG_KEY` is set in Vercel. The
events are listed in `frontend/src/utils/analytics.ts`.

### Rolling back

The backend deploy checks `https://mtg-labels.fly.dev/healthz` afterwards and
redeploys the previous image by itself if the check fails. To go back to an
older release by hand, re-run an earlier **Backend Build & Deploy** run, or:

```bash
cd backend
fly releases --image                          # find the image of a good release
fly deploy --image ghcr.io/gofrolist/mtg-labels@sha256:<digest>
```

For the Pokémon site add `--config fly.pokemon.toml` to both commands and use the
`registry.fly.io/poke-labels@sha256:<digest>` image.

Avoid a plain `fly deploy`: it builds locally and skips CI and GHCR.

## License

The code is under the [MIT License](LICENSE). It doesn't cover the bundled
third-party material: the fonts in `backend/fonts/` are under the SIL Open Font
License (texts beside them), and the set and mana symbols are property of
Wizards of the Coast.
