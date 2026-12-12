# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (12 December 2026; S0–S5 marked done below, see the gap audit)

- **Done (S0 Tasks 1, 2, 4):** planning branch squash-merged (`6ce605c`), `scripts/perf/baseline.sh` added (`162c7be`), CPU baseline and idle-waste reductions recorded in [docs/perf.md](../perf.md).
- **Done (S1 Freeze and API v1):** full `/api/v1/` contract (`backend/openapi-v1.json`, `tests/contract/`), `siqe enhance` CLI, Forge interactive yield (`186.49 s → 30.19 s`, 83.8% faster, 6.18×), and live Docker walkthrough verified.
- **Done (S2 Trim Library & Studio + UI Pass):** deleted Library and Studio editor frontend & backend code, added Alembic `0009_drop_library`, Forge `folder`/`zip` datasets, Flows `folder` sources, floating widgets with soft edges everywhere (`SettingsModal` with soft blurred backdrop, centered TopBar search trigger, smooth CSS motions).
- **Done (S3 Simplify infrastructure — Option D):** single-process `siqe serve` with SQLite WAL (`0010_job_scheduler`), `siqe.jobs.scheduler`, lazy GPU subprocess (`gpu_proc.py`), SSE (`/api/events/stream`), FastAPI SPA+CSP serving, `siqe migrate-db`, single-service `compose.yaml` (keeping `compose.legacy.yaml`). Cold start `18.23 s → 5.43 s` (**3.36×**), idle RAM `912.4 MiB → 168.2 MiB` (**5.42×**), idle DB writes `657.6/min → 0/min`.
- **Done (S4 Performance):** ORT CUDA/TRT provider selection (`select_ort_providers`) with CPU fallback, bounded LRU warm PyTorch `ModelPool` (`SIQE_WARM_MODEL_POOL_SIZE`), opt-in `SIQE_TORCH_COMPILE`, and 1-worker pipelined tiling (`run_tiled(..., prefetch=True)`: `0.5384 s → 0.3575 s`, **33.6% faster**, **1.51×** on CPU).
- **Done (S5 Lucidra extension GA readiness):** `SIQE_FAKE_MODELS=1` deterministic CI fixture mode (`ai/fake.py`), end-to-end Lucidra `/api/v1` test (`test_s5_fake_models.py`), and [docs/integrations/lucidra.md](../integrations/lucidra.md).
- **Done (Backend Hardening Passes 1–3 & UI Polish):** hardened GPU capabilities & cancel scoping, SSE replay dedup, stale lease reclamation, scoped `/api/keys` (`admin`), sign-in rate limiting, crash-safe deletes, periodic 6 h cleanup (expired v1 inputs/outputs + orphan dataset zips), ONNX upload & scheduler shutdown cleanup, savepoint concurrency handling, N+1 query fixes, template caching, and non-blocking event-loop I/O (`dbdc857`, `50df9e4`, and latest commit).

## Gap audit against ai-focus.md (12 December 2026)

Fresh clone of `main` at `0fd08d5` into `MainHub/SIQE`; `make install` OK. **Update, same day:** the flaky test is fixed (its wait now allows up to 10 s and still ends as soon as the job succeeds); `make check` is green: backend **277 passed, 4 skipped**, frontend **42/42**. Original finding: the failure,
`test_gpu_proc_crash_recovers_and_retries`, fails every run on this WSL2 PC because its 1.6 s wait
is shorter than the retry plus two worker spawns; it passes with a longer wait. That makes it a flaky
test (TST-04) and it blocks the gate.

Still missing or unverified, by phase:
- **S0:** `docs/perf.md` lacks AI Lab Real-ESRGAN ×4 click → result (timed out at >180 s on CPU),
  "AI click while Forge trains", erase/deblur/background CPU timings, and the per-model throughput
  table (plan §8). No owner crash list collected.
- **S1:** error codes `server.busy` and `api.version_unsupported` (plan §5.9) are not in the code.
  The CI "breaking-change check" is an exact diff of `openapi-v1.json`, so additive changes also fail
  it. The curl walkthrough exit gate is not recorded.
- **S2:** Flows has no **erase** block or **your-own-ONNX** block (plan §2.4). Watched folders keep
  `watch_folder` fields, but no file-system watcher exists (no watchfiles/inotify), so they do
  nothing. Watermark/canvas blocks are still in (open question 3). Previews are still made at upload
  (2.0 s for 8K), not lazily. The size of the cut (line counts, image sizes) is not recorded.
- **S3:** `docs/architecture.md` (48 mentions) and `README.md` (14) still describe Temporal,
  PostgreSQL and Caddy, and README still asks for `POSTGRES_PASSWORD`. No `uv tool install`
  instructions for Windows. `worker_heartbeats` is still a table (plan: in memory). Docker image
  sizes are not measured against budget. No kill-the-GPU-worker robustness test beyond the unit test
  above.
- **S4:** all RTX 3090 numbers are unverified (ORT CUDA/TRT, `torch.compile`, warm pool, CLIP 100k).
- **S5:** depends on Lucidra Phase 6; the Windows 11 + Ubuntu end-to-end exit gate is not run.
- **Release:** there are no GitHub releases yet (version `0.1.0`); the CHANGELOG data-loss warning is there.
- `/api/ops` (Studio edit operations) is still served, although the plan drops it.
- **Owner decisions still open:** plan §9.2 questions 3, 5, 7, 8 and 9; the redesign's design source.

## Do next (Owner / RTX 3090 verification)

0. ~~Fix the flaky GPU worker test~~: done 12 Dec (test-only change, not committed yet).
0a. **CI (12 Dec):** every run on `main` since October failed at 'Set up job' (`setup-uv@v10` and `trivy-action@0.36.0` don't exist); fixed in `81b0fe3` and `ce29150`. Now green: frontend, backend, backend AI, Docker build, API integration tests. **Still red: 5 of 10 browser tests (e2e)**, never run since the S2 trim and the 7 Dec UI pass: `library.spec.ts` and `studio.spec.ts` test features deleted in S2 (delete them); `ailab.spec.ts`, `flows.spec.ts` and `forge.spec.ts` can't find their elements after the UI changes (update them, or rewrite them with the redesign). The image scan step was skipped because the tests failed before it.
0b. **Frontend redesign: parked.** Owner to pick the design source (COARCH, Lucidra or Ground Station) and say where COARCH lives; then a worker starts at Step 0 of [frontend-redesign-brief.md](frontend-redesign-brief.md).

1. ~~Push local `main`~~: done, `origin/main` is at `0fd08d5`.
2. Verify `make up-gpu` (`siqe-cuda`) and measure RTX 3090 GPU benchmarks (real model throughput, ORT CUDA vs CPU, TensorRT/`torch.compile` ≥ 1.5× eval, warm pool, CLIP 100k thumbnails) on native Windows/Linux with NVIDIA driver, updating [docs/perf.md](../perf.md).
3. Answer remaining open product questions in [ai-focus.md §9.2](ai-focus.md#92-still-open) and run `make gallery` once ready to refresh screenshots.
4. Revisit parked Phase 7 ([phase7-model-packages.md](phase7-model-packages.md)) when ready.

## Blockers and notes

- **GitHub push (`main`):** local commits are ahead of `origin/main`; configure GitHub auth and run `git push origin main`.
- **WSL2 GPU passthrough:** `make up-gpu` fails on this host because `/usr/lib/wsl/lib` lacks CUDA libraries. All RTX 3090 GPU & `siqe-cuda` benchmarks remain **unverified**.
