.DEFAULT_GOAL := help

.PHONY: help install dev test check clean

help: ## Show available commands
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z_-]+:.*?## / {printf "  %-15s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

install: ## Install all dependencies
	@$(MAKE) -C backend install
	@$(MAKE) -C frontend install

# Stop the whole process group when the frontend exits, the terminal closes or
# make is killed; otherwise the backend lives on and keeps holding port 8080.
# `wait` lets the trap run at once, `<&0` keeps Vite's keyboard shortcuts.
dev: ## Start backend and frontend dev servers
	@trap 'trap - EXIT INT TERM HUP; kill 0' EXIT INT TERM HUP; \
	$(MAKE) -C backend dev & \
	$(MAKE) -C frontend dev <&0 & \
	wait $$!

test: ## Run all tests
	@$(MAKE) -C backend test
	@$(MAKE) -C frontend test

check: ## Run CI's checks for backend and frontend (make test runs the tests)
	@$(MAKE) -C backend check
	@$(MAKE) -C frontend check

clean: ## Clean temporary files
	@$(MAKE) -C backend clean
	@$(MAKE) -C frontend clean
