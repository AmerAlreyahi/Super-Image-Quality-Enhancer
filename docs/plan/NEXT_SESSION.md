# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (10 December 2026)

- **Done (S0 Tasks 1, 2, 4):** planning branch squash-merged (`6ce605c`), `scripts/perf/baseline.sh` added (`162c7be`), CPU baseline and idle-waste reductions recorded in [docs/perf.md](../perf.md).
- **Done (S1 Freeze and API v1):** full `/api/v1/` contract (`backend/openapi-v1.json`, `tests/contract/`), `siqe enhance` CLI, Forge interactive yield (`186.49 s → 30.19 s`, 83.8% faster, 6.18×), and live Docker walkthrough verified.
- **Done (S2 Trim Library & Studio + UI Pass):** deleted Library and Studio editor frontend & backend code, added Alembic `0009_drop_library`, Forge `folder`/`zip` datasets, Flows `folder` sources, floating widgets with soft edges everywhere (`SettingsModal` with soft blurred backdrop, centered TopBar search trigger, smooth CSS motions).
- **Done (S3 Simplify infrastructure — Option D):** single-process `siqe serve` with SQLite WAL (`0010_job_scheduler`), `siqe.jobs.scheduler`, lazy GPU subprocess (`gpu_proc.py`), SSE (`/api/events/stream`), FastAPI SPA+CSP serving, `siqe migrate-db`, single-service `compose.yaml` (keeping `compose.legacy.yaml`). Cold start `18.23 s → 5.43 s` (**3.36×**), idle RAM `912.4 MiB → 168.2 MiB` (**5.42×**), idle DB writes `657.6/min → 0/min`.
- **Done (S4 Performance):** ORT CUDA/TRT provider selection (`select_ort_providers`) with CPU fallback, bounded LRU warm PyTorch `ModelPool` (`SIQE_WARM_MODEL_POOL_SIZE`), opt-in `SIQE_TORCH_COMPILE`, and 1-worker pipelined tiling (`run_tiled(..., prefetch=True)`: `0.5384 s → 0.3575 s`, **33.6% faster**, **1.51×** on CPU).
- **Done (S5 Lucidra extension GA readiness):** `SIQE_FAKE_MODELS=1` deterministic CI fixture mode (`ai/fake.py`), end-to-end Lucidra `/api/v1` test (`test_s5_fake_models.py`), and [docs/integrations/lucidra.md](../integrations/lucidra.md).
- **Done (Backend Hardening Passes 1–3 & UI Polish):** hardened GPU capabilities & cancel scoping, SSE replay dedup, stale lease reclamation, scoped `/api/keys` (`admin`), sign-in rate limiting, crash-safe deletes, periodic 6 h cleanup (expired v1 inputs/outputs + orphan dataset zips), ONNX upload & scheduler shutdown cleanup, savepoint concurrency handling, N+1 query fixes, template caching, and non-blocking event-loop I/O (`dbdc857`, `50df9e4`, and latest commit).

## Do next (Owner / RTX 3090 verification)

1. Push local `main` to GitHub (`git push origin main`) once WSL/GitHub credentials are configured.
2. Verify `make up-gpu` (`siqe-cuda`) and measure RTX 3090 GPU benchmarks (real model throughput, ORT CUDA vs CPU, TensorRT/`torch.compile` ≥ 1.5× eval, warm pool, CLIP 100k thumbnails) on native Windows/Linux with NVIDIA driver, updating [docs/perf.md](../perf.md).
3. Answer remaining open product questions in [ai-focus.md §9.2](ai-focus.md#92-still-open) and run `make gallery` once ready to refresh screenshots.
4. Revisit parked Phase 7 ([phase7-model-packages.md](phase7-model-packages.md)) when ready.

## Blockers and notes

- **GitHub push (`main`):** local commits are ahead of `origin/main`; configure GitHub auth and run `git push origin main`.
- **WSL2 GPU passthrough:** `make up-gpu` fails on this host because `/usr/lib/wsl/lib` lacks CUDA libraries. All RTX 3090 GPU & `siqe-cuda` benchmarks remain **unverified**.
