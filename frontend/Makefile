.DEFAULT_GOAL := help

.PHONY: help install dev test e2e lint check format clean

help: ## Show available commands
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z_-]+:.*?## / {printf "  %-15s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

install: ## Install dependencies (from bun.lock, as CI does)
	bun install --frozen-lockfile

dev: ## Start Vite dev server
	bun run dev

test: ## Run tests with coverage (thresholds as in CI)
	bun run test:coverage

e2e: ## Run the browser tests (first: bunx playwright install chromium)
	bun run test:e2e

lint: ## Run ESLint
	bun run lint

check: lint ## What CI checks: audit, generated API, lint, format, build (run `make test` too)
	bun audit --audit-level=high
	bun run api:gen
	@test -z "$$(git status --porcelain -- src/api)" || { git status --short -- src/api; echo "Generated API code is out of date: commit src/api"; exit 1; }
	bun run format:check
	bun run build

format: ## Format the code
	bun run format

clean: ## Clean build artifacts
	rm -rf dist node_modules/.vite
