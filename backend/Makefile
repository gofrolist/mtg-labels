.DEFAULT_GOAL := help

.PHONY: help install dev test check format run clean pre-commit openapi-export layout-fixtures

help: ## Show available commands
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z_-]+:.*?## / {printf "  %-15s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

install: ## Install dependencies (from uv.lock, as CI does)
	uv sync --locked

dev: ## Start dev server with hot reload
	uv run uvicorn main:app --host 0.0.0.0 --port 8080 --reload

test: ## Run all tests with coverage (80% floor, as in CI)
	uv run pytest --cov --cov-report=term-missing --cov-fail-under=80

check: ## What CI checks: lint, format, types, dependency + security scans
	uv run ruff check .
	uv run ruff format --check .
	uv run pyright
	uv run --locked pip-audit
	uv run --locked bandit -q -r src

format: ## Fix lint issues and format the code
	uv run ruff check --fix .
	uv run ruff format .

run: ## Run the app
	uv run python main.py

clean: ## Clean temporary files
	find . -type d -name __pycache__ -exec rm -r {} + 2>/dev/null || true
	find . -type f -name "*.pyc" -delete
	rm -rf .pytest_cache .ruff_cache htmlcov coverage.xml

pre-commit: ## Run pre-commit hooks
	uv run pre-commit run --all-files

layout-fixtures: ## Regenerate the label-layout parity fixtures the frontend tests read
	uv run python -m src.label_layouts.export tests/fixtures/label_layouts

openapi-export: ## Export OpenAPI spec to frontend/openapi.json
	uv run python -c "import json, sys, io; _o = sys.stdout; sys.stdout = io.StringIO(); from main import app; spec = app.openapi(); sys.stdout = _o; print(json.dumps(spec, indent=2))" > ../frontend/openapi.json
