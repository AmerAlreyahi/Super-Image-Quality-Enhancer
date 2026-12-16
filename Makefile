# SIQE Studio developer commands. `make help` lists them.
SHELL := /bin/bash
COMPOSE := docker compose
GPU := -f compose.yaml -f compose.gpu.yaml

.DEFAULT_GOAL := help

.PHONY: help
help: ## Show this list
	@grep -hE '^[a-zA-Z0-9_-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*## "}{printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}'

.env:
	@cp .env.example .env
	@mkdir -p output
	@echo "Created .env and ./output for flow exports."

.PHONY: env
env: .env ## Create .env from .env.example

# --- Run ----------------------------------------------------------------------------
.PHONY: up
up: .env ## Build and start SIQE Studio (CPU)
	$(COMPOSE) up -d --build
	@echo "SIQE Studio: http://localhost:$${SIQE_PORT:-8080}"

.PHONY: up-gpu
up-gpu: .env ## Build and start SIQE Studio with NVIDIA GPU
	$(COMPOSE) $(GPU) up -d --build
	@echo "SIQE Studio: http://localhost:$${SIQE_PORT:-8080}"

.PHONY: pull
pull: .env ## Start from published release images instead of building
	$(COMPOSE) pull
	$(COMPOSE) up -d --no-build

.PHONY: down
down: ## Stop SIQE Studio (data is kept)
	$(COMPOSE) down

.PHONY: logs
logs: ## Follow server logs
	$(COMPOSE) logs -f --tail=100

.PHONY: ps
ps: ## Show container status
	$(COMPOSE) ps

# --- Develop --------------------------------------------------------------------------
.PHONY: install
install: ## Install backend and frontend dependencies locally
	cd backend && uv sync
	cd frontend && pnpm install

.PHONY: dev
dev: ## Run single-process backend (SQLite WAL) and Vite dev server locally with hot reload
	./scripts/dev.sh

.PHONY: gen-api
gen-api: ## Regenerate the frontend API client from the backend's OpenAPI schema
	cd backend && uv run siqe openapi > ../frontend/openapi.json
	cd frontend && pnpm gen:api

# --- Quality ----------------------------------------------------------------------------
.PHONY: lint
lint: ## Lint and type-check backend and frontend
	cd backend && uv run ruff check . && uv run ruff format --check . && uv run mypy
	cd frontend && pnpm lint && pnpm typecheck

.PHONY: format
format: ## Auto-format backend and frontend
	cd backend && uv run ruff check --fix . && uv run ruff format .
	cd frontend && pnpm format

.PHONY: test
test: ## Unit tests (no running stack needed)
	cd backend && uv run pytest
	cd frontend && pnpm test

.PHONY: test-integration
test-integration: ## API integration tests against the running stack
	cd backend && uv run pytest -m integration

.PHONY: e2e
e2e: ## Browser tests against the running stack
	cd frontend && pnpm e2e

.PHONY: gallery
gallery: ## Capture README screenshots into gallery/ (stack must be running)
	cd frontend && pnpm gallery

.PHONY: check
check: lint test ## Everything CI runs before building images

.PHONY: desktop-icons
desktop-icons: ## Regenerate web and Tauri desktop app icons
	cd backend && uv run python ../scripts/gen_icons.py

.PHONY: desktop-test
desktop-test: ## Run Rust unit tests for the desktop core crate
	cargo test --manifest-path desktop/Cargo.toml
