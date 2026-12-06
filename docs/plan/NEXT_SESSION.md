# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (6 December 2026)

- **Done (S0 Tasks 1, 2, 4):** planning branch squash-merged (`6ce605c`), `scripts/perf/baseline.sh` added (`162c7be`), CPU baseline and idle-waste reductions recorded in [docs/perf.md](../perf.md).
- **Done (S1 Freeze and API v1):** full `/api/v1/` contract (`backend/openapi-v1.json`, `tests/contract/`), `siqe enhance` CLI, Forge interactive yield (`186.49 s → 30.19 s`, 83.8% faster, 6.18×), and live Docker walkthrough verified.
- **Done (S2 Trim Library & Studio + UI Pass):**
  - Deleted Library and Studio editor frontend & backend code, added Alembic `0009_drop_library`, added Forge `folder`/`zip` datasets and Flows `folder` sources, kept code size 20.8% smaller overall (`40,973 → 32,455` lines).
  - Updated UI (`e757d6d`, `6d18c22`): floating widgets with soft edges everywhere, centered Settings modal with blurred backdrop, centered TopBar search trigger, and smooth CSS motions respecting `prefers-reduced-motion`.
- **Done (S3 Simplify infrastructure — Option D):**
  - `9a8f276`: Added `aiosqlite`, dialect-portable SQLAlchemy types (`db/types.py`), SQLite WAL engine init, transactional in-process `EventHub`, `JobEvent` (`0010_job_scheduler`), and `siqe.jobs.scheduler`.
  - `4d9085b`: Implemented lazy GPU worker subprocess (`workers/gpu_proc.py`, idle auto-exit, instant kill-on-cancel, crash retry), `JobContext` bridge, and resumable `JobScheduler` handlers (`jobs/handlers.py`).
  - `36aa048`: Switched FastAPI + routes + `/api/v1` to `JobScheduler` + `GpuWorkerClient` + SSE (`/api/events/stream`), SPA + CSP serving, `siqe serve`, and `siqe migrate-db`; deleted Temporal & pgvector dependencies with zero diff on `backend/openapi-v1.json`.
  - Single-service `compose.yaml` (`siqe` CPU 677 MB / `siqe-cuda` GPU) + `compose.legacy.yaml` preserved; cold start `18.23 s → 5.43 s` (**3.36×**), idle RAM `912.4 MiB → 168.2 MiB` (**5.42×**), idle DB writes `657.6/min → 0/min`.

## Do next (S4 — Performance & S5 — Lucidra GA)

1. **S4 (Performance, `docs/plan/ai-focus.md` §6 S4):**
   - ORT CUDA execution provider for ISNet, LaMa, NAFNet, and user ONNX models when a GPU is available (CPU fallback).
   - Benchmark TensorRT / `torch.compile` / fp16 vs baseline (adopt only where ≥ 1.5×).
   - Warm LRU model pool in `gpu_proc.py`, overlapped decode/inference/encode tiling, and 100k thumbnail CLIP embedding benchmark.
2. **S5 (Lucidra extension GA):** `SIQE_FAKE_MODELS=1` test fixture mode for Lucidra CI and end-to-end joint testing with `AmerAlreyahi/lucidra` (`docs/integrations/siqe.md`).
3. **Owner-dependent items:** crash/annoyance list triage, [ai-focus.md §9.2](ai-focus.md#92-still-open) open questions, `make up-gpu` & RTX 3090 benchmarks (`siqe-cuda`), `make gallery` screenshots, and `git push origin main`.

## Blockers and notes

- **GitHub push (`main`):** local commits are ahead of `origin/main`; configure GitHub auth in WSL (`gh auth login`, SSH key, or Windows GCM) and run `git push origin main`.
- **WSL2 GPU passthrough:** `make up-gpu` fails on this host because `/usr/lib/wsl/lib` lacks CUDA libraries. RTX 3090 GPU benchmarks remain **unverified**.
