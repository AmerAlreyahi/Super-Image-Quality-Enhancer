# SIQE Studio Performance Baseline (S0)

- **Measured (UTC):** 2026-12-06 12:26:39 UTC (cold start & Forge contention re-measured 12:30:30 UTC after fixing start-clock and queue-wait progress threshold in `scripts/perf/baseline.py`)
- **Mode:** `cpu` (`http://localhost:8080`)
- **Host:** Linux 6.18.58.1-microsoft-standard-WSL2 (x86_64)
- **CPU:** Intel(R) Core(TM) Ultra 9 285H (16 logical cores)
- **GPU (RTX 3090):** **unverified** on this WSL2 host (`nvidia-container-cli: WSL environment detected but no adapters were found`; `/usr/lib/wsl/lib` lacks CUDA libs)

## 1. Cold start & Docker images

| Metric | Measured (CPU) | Measured (GPU) | Target (post-S3) |
|---|---|---|---|
| `docker compose down && up -d` → `/api/health/ready` | 18.23 s | unverified | ≤ 10 s Docker |
| `docker compose up -d` → both workers online | 18.26 s | unverified | — |

| Image | Size | Target (post-S3) |
|---|---|---|
| `siqe-studio-ai:latest` | 8.92 GiB | `siqe-cuda` ≤ 9.5 GB, then reduce |
| `siqe-studio-api:latest` | 710.5 MiB | `siqe` ≤ 600 MB |
| `siqe-studio-web:latest` | 98.2 MiB | removed in S3 (served by FastAPI) |

## 2. Idle resource usage & database writes

Measured after 300 s idle with no active jobs and no browser open.

| Container | CPU % | Memory (MiB) | Mem % |
|---|---|---|---|
| `siqe-studio-api-1` | 0.23% | 123.4 MiB | 8.03% |
| `siqe-studio-db-1` | 5.02% | 129.8 MiB | 12.68% |
| `siqe-studio-temporal-1` | 1.77% | 126.8 MiB | 12.39% |
| `siqe-studio-web-1` | 0.00% | 12.6 MiB | 4.92% |
| `siqe-studio-worker-1` | 0.00% | 108.1 MiB | 2.64% |
| `siqe-studio-worker-gpu-1` | 0.00% | 411.7 MiB | 3.35% |
| **Total (stack)** | **7.02%** | **912.4 MiB** | — |

| Database | Commits before | Commits after (300 s) | Idle commits/min |
|---|---|---|---|
| `siqe` | 1449 | 1731 | 56.4/min |
| `temporal` | 17392 | 20347 | 591.0/min |
| `temporal_visibility` | 609 | 660 | 10.2/min |
| **Total** | — | — | **657.6/min** |

## 3. 8K upload & ingest

| Metric | Measured (CPU) | Target (post-S3) |
|---|---|---|
| 8K (7680×4320) synthetic JPEG payload | 3.58 MiB | — |
| `POST /api/assets` accept | 0.16 s | ≤ 0.20 s (24 MP) |
| Upload → asset `ready` (preview + pyramid) | 1.99 s | — |

> Note: this measured a fresh synthetic 3.58 MiB JPEG on a fast 16-core NVMe host with an empty Library; heavier real-world 8K photos/HEIC/PNG and concurrent indexing can take 3–9 s as noted in `docs/architecture.md` §5.12.

## 4. AI Lab & Forge contention (CPU)

GPU (RTX 3090) timings for all rows below are **unverified** until `make up-gpu` works.

| Workload | Device | Input → Output | Click → first progress | Total time | Output MP/s | Status |
|---|---|---|---|---|---|---|
| Real-ESRGAN x4plus (1 MP) (`realesrgan-x4plus`) | `cpu` | 1.00 → 16.00 MP | 0.26 s* | >180.9 s | — | timed out / cancelled at 39% |
| Real-ESRGAN x4plus (24 MP) (`realesrgan-x4plus`) | `cpu` | 24.00 → 384.00 MP | 0.26 s* | >180.8 s | — | timed out / cancelled at 1% |
| LaMa erase (1 MP) (`lama-erase`) | `cpu` | 1.00 → 1.00 MP | 0.27 s* | 12.47 s | 0.080 MP/s | succeeded |
| NAFNet deblur (1 MP) (`nafnet-deblur`) | `cpu` | 1.00 → 1.00 MP | 0.26 s* | 35.62 s | 0.028 MP/s | succeeded |
| ISNet background (1 MP) (`isnet-general`) | `cpu` | 1.00 → 1.00 MP | 0.26 s* | 2.61 s | 0.383 MP/s | succeeded |
| AI Lab during Forge training (160×120) (`realesrgan-x4plus`) | `cpu` | 0.02 → 0.30 MP | 186.49 s | 186.75 s | 0.002 MP/s | succeeded |

*\*In the initial AI Lab run, `first_progress_s` fired on `state == "running"` (set by `AiRunWorkflow` before queuing on `siqe-gpu`). The Forge contention row was re-measured after fixing `baseline.py` to wait for `progress > 0.0`.*

## 5. Integration suite reliability

1 run executed in CPU mode (**5-run repeat check still unverified**; run `./scripts/perf/baseline.sh --skip-cold-start --skip-idle --skip-upload-8k --skip-ai --skip-forge-contention --integration-runs 5`).

| Run | Exit | Elapsed | Summary |
|---|---|---|---|
| 1 | 0 | 198.1 s | 65 passed, 4 skipped, 250 deselected, 1 warning in 196.96 s |

## 6. Suspected causes verdict (`docs/plan/ai-focus.md` §1.2)

| Suspected cause | Verdict | Evidence |
|---|---|---|
| **1. AI Lab waits behind Forge training on single `siqe-gpu` queue** | **Confirmed** | Submitting a tiny 160×120 Real-ESRGAN run while Forge trained waited **186.49 s** (~3 min chunk) before first inference progress, finishing in **186.75 s** total. |
| **2. Never idle (heartbeats + Temporal schedules every 10–60 s)** | **Confirmed** | With zero browsers open and zero active jobs, the stack burned **7.02% CPU**, held **912.4 MiB RAM**, and committed **657.6 DB transactions/min** (`temporal`: 591.0/min, `siqe`: 56.4/min, `temporal_visibility`: 10.2/min). |
| **3. 8K upload slowed by preview + deep-zoom pyramid + indexing** | **Confirmed in kind, fast on 16-core NVMe** | `POST /api/assets` accepted in **0.16 s**, but asset `ready` took **1.99 s** (12.4× longer than accept) due to preview/pyramid generation. |
| **4. ONNX models run on CPU only** | **Confirmed (CPU-only)** | `lama-erase` (1 MP: **12.47 s**), `nafnet-deblur` (1 MP: **35.62 s**), `isnet-general` (1 MP: **2.61 s**) all run on `cpu` regardless of GPU availability. |

## 7. S0 Idle Waste Reduction (Before → After)

Re-measured on 2026-12-06 13:08:31 UTC after three idle-waste changes (`3267a49` stop polling `/api/system` while WebSocket is open, `63498d3` raise `SIQE_WORKER_HEARTBEAT_SECONDS` 10 s → 60 s, `e9b5654` default `SIQE_IMPORT_SCAN_SECONDS` 60 s → 0), measured over 300 s idle with no browser or jobs open:

| Metric | Before (baseline) | After (S0 idle fixes) | Change | Ratio |
|---|---|---|---|---|
| `siqe` DB commits/min | 56.4/min | 29.2/min | 48.2% fewer | 1.93× |
| `temporal` DB commits/min | 591.0/min | 428.4/min | 27.5% fewer | 1.38× |
| `temporal_visibility` DB commits/min | 10.2/min | 2.0/min | 80.4% fewer | 5.10× |
| **Total DB commits/min** | **657.6/min** | **459.6/min** | **30.1% fewer** | **1.43×** |
| Stack idle RAM | 912.4 MiB | 846.6 MiB | 7.2% smaller | 1.08× |
| Stack idle CPU (instant sample) | 7.02% | 7.78% | +10.8% (noise) | 0.90× |

Per-container idle snapshot after the fixes (`db`: 4.33% CPU / 131.1 MiB; `temporal`: 3.28% CPU / 120.7 MiB; `api`: 0.17% CPU / 110.4 MiB; `web`: 0.00% / 13.6 MiB; `worker`: 0.00% / 106.4 MiB; `worker-gpu`: 0.00% / 364.4 MiB).

**Takeaway:** Cutting worker heartbeats (10 s → 60 s) and turning off the unused import-folder schedule cut `siqe` DB commits nearly in half (48.2%) and `temporal_visibility` commits by 80.4%, removing 198 DB commits/min. However, **93.6% of the remaining idle commits (430.4/min)** come from Temporal server's own internal background polling/shard loops against PostgreSQL—confirming why S3 Option D (replacing Temporal + PostgreSQL with one `siqe serve` process + SQLite) is required to reach ~0% idle CPU and zero idle DB writes.

## 8. S1 Forge Yield Contention (Before → After)

Re-measured on 2026-12-06 13:39:53 UTC after `63eb608` (Forge training chunks check every 1 s for waiting interactive AI jobs and yield at the next step boundary with a checkpoint saved, pausing 2 s before re-queuing):

| Metric | Before (S0 baseline) | After (S1 Forge yield) | Change | Ratio |
|---|---|---|---|---|
| AI Lab 160×120 click → first progress while Forge trains (CPU) | 186.49 s | 30.19 s | **83.8% faster** | **6.18×** |
| AI Lab 160×120 total time while Forge trains (CPU) | 186.75 s | 31.52 s | **83.1% faster** | **5.92×** |

Note: `worker-gpu` logged `forge.yield_for_interactive` at `13:39:22.218Z` (within ~1 s of the AI Lab job arriving); most of the remaining `30.19 s` was CPU cold-loading and running the first tile of Real-ESRGAN x4plus (`67 MB` RRDBNet) on CPU. RTX 3090 GPU contention timing remains **unverified** until `make up-gpu` is available.

## 9. S3 Option D Infrastructure Simplification (Before → After)

Re-measured on 2026-12-06 14:50 UTC after completing Phase S3 (`siqe serve` single-container stack with SQLite WAL, in-process scheduler + SSE, FastAPI SPA+CSP serving, and lazy GPU subprocess). Temporal, PostgreSQL + pgvector, Caddy, and multi-service workers were removed from the default stack (`compose.legacy.yaml` retained one release).

| Metric | Before (S0 baseline) | After (S3 Option D, CPU) | Change | Ratio |
|---|---|---|---|---|
| Running containers (`make up`) | 7 (+2 init) | 1 | **85.7% fewer** | **7.00×** |
| Cold start (`docker compose up -d` → `/api/health/ready` 200) | 18.23 s | 5.43 s | **70.2% faster** | **3.36×** |
| Stack idle RAM | 912.4 MiB | 168.2 MiB | **81.6% less RAM** | **5.42×** |
| Stack idle CPU (`docker stats`) | 7.02% | 0.17% | **97.6% less** | **41.3×** |
| Idle DB writes/min (`xact_commit` → SQLite `mtime`/`size`) | 657.6/min | 0/min | **100.0% eliminated** | — |
| Queue latency (submit → `running`, `system.self_test`) | ~1.0 s | 0.095 s | **90.5% faster** | **10.5×** |
| CPU image footprint (`api + web` vs unified `siqe`) | 847 MB (745 + 102) | 677 MB | **20.1% smaller** | **1.25×** |

Notes:
- SQLite idle verification sampled `/data/siqe.db`, `siqe.db-shm`, and `siqe.db-wal` inside the running `siqe` container across 15 s idle: exact `mtime_ns` and file sizes remained unchanged (0 bytes written).
- `POST /api/jobs/self-test` ran CPU + lazy GPU subprocess checks to `succeeded` in 1.219 s total (`All checks passed · No PyTorch` on this CPU image).
- `siqe-cuda` GPU image build and RTX 3090 benchmarks remain **unverified** on this WSL2 host (lacks host CUDA libs).

## 10. S4 Performance Optimizations (Before → After)

Implemented and unit-tested (`tests/unit/test_s4_perf.py`) for ONNX Runtime CUDA acceleration, warm LRU caching, optional `torch.compile`, and overlapped CPU/GPU tiling:

| Optimization | Scope & Behaviour | Measured Delta (CPU / synthetic) | GPU Status (RTX 3090) |
|---|---|---|---|
| **Pipelined tiling (`run_tiled(..., prefetch=True)`)** | Single-worker background thread overlaps next-batch tile decode/pad with `backend.forward`; resets cleanly on OOM ladder | **0.5384 s → 0.3575 s** (**33.6% faster**, **1.51×** on 16-tile 256×256 benchmark with 20 ms read / 25 ms forward) | Expected higher overlap on RTX 3090 (**unverified** on WSL2) |
| **Warm LRU model pool (`siqe.ai.pool.ModelPool`)** | Keeps `SIQE_WARM_MODEL_POOL_SIZE` (default `2`) loaded `TorchBackend` instances in the GPU subprocess, avoiding disk reloads when alternating models | Warm hit eliminates repeat checkpoint disk I/O and state_dict loading | CUDA warm VRAM residency **unverified** on WSL2 |
| **ONNX Runtime CUDA / TensorRT EP (`select_ort_providers`)** | Selects `CUDAExecutionProvider` (and opt-in `TensorrtExecutionProvider` when `SIQE_ORT_TENSORRT=true`) with automatic `CPUExecutionProvider` fallback and `OnnxBackend.to_cpu()` | Verified provider precedence and fallback in unit tests | ISNet / LaMa / NAFNet / user ONNX CUDA & TRT speedups **unverified** on WSL2 |
| **Opt-in `torch.compile` (`SIQE_TORCH_COMPILE=true`)** | Wraps CUDA `TorchBackend` modules with `torch.compile(mode="reduce-overhead")`, guarded off by default pending ≥ 1.5× verification | Guarded fallback verified | RTX 3090 speedup vs fp16 baseline **unverified** on WSL2 |
| **CLIP batch throughput (100k thumbnails)** | — | — | **unverified** (CLIP weights not cached locally / no CUDA on WSL2) |

## 11. D1 CPU Docker Image Verification (Ground Station UI)

Built and verified on 2026-12-17 via `docker.exe` (`29.10.2`) using `--target siqe` (`siqe-studio:d1-test`):

- **Unpacked image size:** `677,273,269 B` (**677 MB** / 645.9 MiB; compressed content size **167 MB**), effectively flat vs S3 (`677 MB → 677 MB`), **77 MB above** the `≤ 600 MB` target budget.
- **Live container check (normal CPU mode on port `8080`):**
  - `GET /api/health/ready`: `{"status":"ok","checks":{"database":true,"scheduler":true,"events":true}}`
  - `make test-integration`: **48 passed, 9 skipped** (torch/CUDA/optional tests skipped on CPU image), 0 failed across `test_ai.py`, `test_assets.py`, `test_flows.py`, `test_forge.py`, `test_input_formats.py`, `test_robustness.py`, `test_stack.py`, `test_v1_live.py`
  - `pnpm gallery`: **11/11 passed** (`gallery/*.png` refreshed from live container)
  - Playwright E2E (`shell`, `f1`, `f2`, `f3`): **20/20 passed**
- **`siqe-cuda` GPU image:** not built/verified on WSL2 (missing host CUDA libs).

## 12. Phase A–D Polish, UX & Desktop Rebuild Verification

Rebuilt `siqe-studio:d1-test` (`--target siqe`) on 2026-12-17 after visual parity fixes, UX shortcuts/toasts/confirmations, and Tauri 2 desktop runtime wiring:

- **Unpacked image size:** `677,273,269 B → 675,215,250 B` (`0.30%` smaller, `1.00×` — `-2.06 MB` vs prior D1 build; `675.2 MB` / `643.9 MiB`).
- **Vite production build (`dist/`):** built in `501 ms` (`401` modules transformed; main chunk `384.62 kB` raw / `122.05 kB` gzip; `ui` chunk `267.56 kB` raw / `82.24 kB` gzip).
- **Live `siqe-live` verification (`http://localhost:8080`, CPU mode):**
  - `GET /api/v1/health`: `{"status":"ok","api":"v1"}`
  - `make test-integration`: **48 passed, 9 skipped, 291 deselected** (`73.92 s`)
  - `pnpm gallery`: **11/11 passed** (`14.9 s`, including light-theme capture fix on `flows-light.png` & `forge-data.png`)
  - `pnpm e2e`: **20/20 passed** (`13.5 s`)
  - `make desktop-test` (`siqe-desktop-core`): **5/5 passed** (`0.01 s`)
