# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (6 December 2026)

- **Done (S0 Tasks 1, 2, 4):** planning branch squash-merged (`6ce605c`), `scripts/perf/baseline.sh` added (`162c7be`), CPU baseline and idle-waste reductions recorded in [docs/perf.md](../perf.md) (`3267a49`, `63498d3`, `e9b5654`, `147931a`).
- **Done (S1 Freeze and API v1):** `0675a85`, `63eb608`, `623f8ed`, `6427c32`, `a6920fd` — full `/api/v1/` contract (`backend/openapi-v1.json`, `tests/contract/`), `siqe enhance` CLI, Forge interactive yield (`186.49 s → 30.19 s`, 83.8% faster, 6.18×), and live Docker walkthrough verified.
- **Done (S2 Trim Library & Studio + UI Pass):**
  - `38b855b`, `c6956e1`, `01a7d34`: `SIQE_LEGACY_WORKSPACES` transition flag and AI Lab helper decoupling into `lib/` & `components/`.
  - `b904cf7`, `d90e57c`, `69b264c`: Forge `folder`/`zip` dataset sources (`POST /api/forge/datasets/upload-zip`) and Flows `folder` source + catalog filtering.
  - `5e85e29`: Deleted `features/studio/`, `features/library/`, `/studio` & `/library` routes, and shader parity spec.
  - `e757d6d`: Applied floating widgets with soft edges everywhere and Settings floating modal (`SettingsModal`) with blurred backdrop.
  - Deleted Library/Studio backend modules, removed dropped Flow blocks (emitting `"removed in 0.4"` check problems), and added Alembic migration `0009_drop_library` dropping `album_assets`, `albums`, `import_files`, `renditions` and 19 Library/Studio columns on `assets`.
  - **Code size delta (S2 before → after):**
    - `backend/src/siqe` (`.py`): `22,922 → 20,086` lines (**12.4% smaller**, **1.14×**)
    - `frontend/src` (`.ts/.tsx/.css`, excl. `schema.d.ts`): `18,051 → 12,369` lines (**31.5% smaller**, **1.46×**)
    - Combined: `40,973 → 32,455` lines (**20.8% smaller**, **1.26×**)
  - **Test counts:** `236 passed, 4 skipped` (pytest, incl. contract tests) and `36 passed` (vitest).

## Do next (S3 — Simplify infrastructure)

1. **S3 Option D (Single-process SQLite + lazy GPU subprocess):**
   - Implement `siqe.jobs.scheduler` on SQLite (WAL mode) with `jobs` / `job_events`, queues (`interactive`, `batch`, `train`), leases, retries, cancellation, resume on start, and in-process SSE event hub.
   - Port workflows (`V1AiRunWorkflow`, `AiRunWorkflow`, `ModelInstallWorkflow`, `ModelImportWorkflow`, `FlowRunWorkflow`, `Forge*Workflow`, `SelfTestWorkflow`, `IngestAssetWorkflow`) to resumable handlers.
   - Lazy GPU worker subprocess with `SIQE_GPU_IDLE_EXIT_MINUTES`, FastAPI serving built SPA + CSP middleware, and single-service `compose.yaml` (keeping `compose.legacy.yaml` for one release).
2. **S4 & S5:** ONNX CUDA provider, TensorRT/fp16 benchmarks, warm model pool, pipelined tiling, and end-to-end verification with Lucidra.
3. **Owner-dependent items:** crash/annoyance list triage, [ai-focus.md §9.2](ai-focus.md#92-still-open) open questions, RTX 3090 GPU baseline (`make up-gpu`), and `make gallery` screenshots once GPU/UI refresh is ready.

## Blockers and notes

- **GitHub push (`main`):** local commits are ahead of `origin/main`; configure GitHub auth in WSL (`gh auth login`, SSH key, or Windows GCM) and run `git push origin main`.
- **WSL2 GPU passthrough:** `make up-gpu` failed at container start (`nvidia-container-cli: initialization error: WSL environment detected but no adapters were found`; `/usr/lib/wsl/lib` lacks CUDA libs). GPU RTX 3090 measurements remain **unverified**.
