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
- **In progress (S2 Trim Library & Studio — flags-first release):**
  - `38b855b`: Added `SIQE_LEGACY_WORKSPACES=on|off` (default `on`), hiding Studio & Library in `Rail`, `CommandPalette`, and `OverviewPage`, and skipping Library indexer + import schedule when `off`.
  - Decoupled shared `useJob` and `useCatalog` hooks from `features/studio/api` into `src/lib/api/shared.ts` and drafted the S2 deprecation/data-loss notice in `CHANGELOG.md`.
  - Pre-deletion code size baseline: `backend/src/siqe` **22,922** Python lines, `frontend/src` **18,051** TypeScript/TSX/CSS lines (excluding `schema.d.ts`).

## Do next (S2 remaining + S3)

1. **S2 Task 4–5:** Decouple Forge datasets from Library (`folder` / `zip` / `path_root` sources) and Flows from Library (`file` inputs, debounced watched folders) before flipping `SIQE_LEGACY_WORKSPACES` default to `off` and running the e2e suite with flags off.
2. **S2 Task 6:** Deletion release (remove Studio editor & Library UI/backend, Alembic migration dropping Library tables/columns, retire golden rules 8 & 9, update `docs/architecture.md` + `make gallery`).
3. **Remaining S0 items when owner provides input/hardware:** crash/annoyance list triage, [ai-focus.md §9.2](ai-focus.md#92-still-open) open questions (Flows edit blocks, Update Center opt-in, VPS, web UI scope, `siqe migrate-db`), GPU RTX 3090 baseline (`make up-gpu`), and 5× integration repeat run.

## Blockers and notes

- **GitHub push (`main`):** local commits are ahead of `origin/main`; configure GitHub auth in WSL (`gh auth login`, SSH key, or Windows GCM) and run `git push origin main`.
- **WSL2 GPU passthrough:** `make up-gpu` failed at container start (`nvidia-container-cli: initialization error: WSL environment detected but no adapters were found`; `/usr/lib/wsl/lib` lacks CUDA libs). GPU RTX 3090 baseline numbers remain **unverified**.
- The first release after the rename needs a CHANGELOG note: installs whose `.env` sets `SIQE_REGISTRY` or `SIQE_UPDATE_REPO` to the old account must change them to `ghcr.io/ameralreyahi` and `AmerAlreyahi/super-image-quality-enhancer`.
