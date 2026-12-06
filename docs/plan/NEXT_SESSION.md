# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (6 December 2026)

- **Done (S0 Tasks 1, 2, 4):** planning branch squash-merged (`6ce605c`), `scripts/perf/baseline.sh` added (`162c7be`), CPU baseline and idle-waste reductions recorded in [docs/perf.md](../perf.md) (`3267a49`, `63498d3`, `e9b5654`, `147931a`).
- **Done (S1 Freeze and API v1):**
  - `0675a85`: Alembic migration `0008_api_v1`, scoped API keys (`run`, `embed`, `admin`), `--scope` on `siqe keys create`, non-loopback `SIQE_BIND` + `SIQE_API_AUTH=off` startup guard.
  - `63eb608`: Forge training chunks yield at step boundaries when interactive AI jobs wait (CPU contention wait **186.49 s → 30.19 s**, 83.8% faster, 6.18×).
  - `623f8ed`: `storage/v1.py`, `jobs/service.py`, and decoupled `V1AiRunWorkflow` / activities.
  - `6427c32`: Full `/api/v1/` router (`health`, `ETag` `capabilities`, `HEAD`/`PUT` `inputs`, `Idempotency-Key` + `dry_run` `jobs`, `Range` `outputs`, coalesced SSE with `Last-Event-ID` replay, CLIP `embeddings` & `analyze`).
  - `a6920fd`: Frozen `backend/openapi-v1.json`, CI breaking-diff check, `backend/tests/contract/`, `siqe enhance` CLI, and live Docker `/api/v1/` walkthrough verified (ISNet background job succeeded in `5.6 s`).
- **Done (S2 Slice 1 & Slice 2 — Flags-first & Decoupling):**
  - `38b855b`: Added `SIQE_LEGACY_WORKSPACES=on|off` (default `on`), hiding Studio & Library in `Rail`, `CommandPalette`, and `OverviewPage`, and skipping Library indexer + import schedule when `off`.
  - `c6956e1`, `01a7d34`: Decoupled shared `useJob`, `useCatalog`, `useAssets`, `uploads`, `formatDimensions`, `useUploader`, and `Filmstrip` from `features/studio/` into `src/lib/` & `src/components/`, leaving zero `studio/` imports in `ailab`, `forge`, and `flows`, and drafted the S2 deprecation/data-loss notice in `CHANGELOG.md`.
  - `b904cf7`: Added Forge dataset `folder` (`SIQE_PATH_ROOTS`) and `zip` upload (`POST /api/forge/datasets/upload-zip`) sources without `Asset` DB dependency, plus `NewDatasetDialog` UI support and 4 unit tests (`test_forge_datasets_sources.py`).
  - `d90e57c`: Updated `GET /api/flows/catalog` to omit `writes_library` blocks when `SIQE_LEGACY_WORKSPACES=off`, added `folder` Flow run source (`store.stage_file` + `add_file(..., prepare_previews=False)`), updated `RunDialog`, added unit test in `test_flows_model.py`, and live-verified against Docker stack (`legacy_workspaces: false`, 18 Flow blocks with 0 `writes_library`, `/api/v1/health` 200).
  - Pre-deletion code size baseline: `backend/src/siqe` **22,922** Python lines, `frontend/src` **18,051** TypeScript/TSX/CSS lines (excluding `schema.d.ts`). Current test counts: **271 passed, 4 skipped** (pytest) and **213 passed** (vitest).

## Do next (S2 Slice 3 + S3)

1. **S2 Task 6 (Deletion release):** Remove Studio editor & Library UI/backend (keeping `embedder`, `vocabulary`, `faces`), remove `ExportWorkflow`, `RemoveLocationWorkflow`, `ImportFolderWorkflow`, `LibraryIndexWorkflow`, edit ops & parity fixture, add Alembic migration dropping Library tables/columns, retire golden rules 8/9 and SQL half of 10 in `AGENTS.md`, flip default `SIQE_LEGACY_WORKSPACES` (or remove flag), update `docs/architecture.md` & `CHANGELOG.md`, and record post-deletion line counts + image sizes.
2. **S3 (Simplify infrastructure — Option D):** Single `siqe serve` process with SQLite WAL scheduler, lazy GPU subprocess, FastAPI serving SPA + SSE, remove Temporal/Postgres/Caddy from default `compose.yaml`.
3. **Remaining S0 items when owner provides input/hardware:** crash/annoyance list triage, [ai-focus.md §9.2](ai-focus.md#92-still-open) open questions (Flows edit blocks, Update Center opt-in, VPS, web UI scope, `siqe migrate-db`), GPU RTX 3090 baseline (`make up-gpu`), and 5× integration repeat run.

## Blockers and notes

- **GitHub push (`main`):** local commits are ahead of `origin/main`; configure GitHub auth in WSL (`gh auth login`, SSH key, or Windows GCM) and run `git push origin main`.
- **WSL2 GPU passthrough:** `make up-gpu` failed at container start (`nvidia-container-cli: initialization error: WSL environment detected but no adapters were found`; `/usr/lib/wsl/lib` lacks CUDA libs). GPU RTX 3090 baseline numbers remain **unverified**.
- The first release after the rename needs a CHANGELOG note: installs whose `.env` sets `SIQE_REGISTRY` or `SIQE_UPDATE_REPO` to the old account must change them to `ghcr.io/ameralreyahi` and `AmerAlreyahi/super-image-quality-enhancer`.
