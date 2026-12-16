# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (12 December 2026; S0–S5 marked done below, see the gap audit)

- **Done (S0 Tasks 1, 2, 4):** planning branch squash-merged (`6ce605c`), `scripts/perf/baseline.sh` added (`162c7be`), CPU baseline and idle-waste reductions recorded in [docs/perf.md](../perf.md).
- **Done (S1 Freeze and API v1):** full `/api/v1/` contract (`backend/openapi-v1.json`, `tests/contract/`), `siqe enhance` CLI, Forge interactive yield (`186.49 s → 30.19 s`, 83.8% faster, 6.18×), and live Docker walkthrough verified.
- **Done (S2 Trim Library & Studio + UI Pass):** deleted Library and Studio editor frontend & backend code, added Alembic `0009_drop_library`, Forge `folder`/`zip` datasets, Flows `folder` sources, floating widgets with soft edges everywhere (`SettingsModal` with soft blurred backdrop, centered TopBar search trigger, smooth CSS motions).
- **Done (S3 Simplify infrastructure — Option D):** single-process `siqe serve` with SQLite WAL (`0010_job_scheduler`), `siqe.jobs.scheduler`, lazy GPU subprocess (`gpu_proc.py`), SSE (`/api/events/stream`), FastAPI SPA+CSP serving, `siqe migrate-db`, single-service `compose.yaml` (keeping `compose.legacy.yaml`). Cold start `18.23 s → 5.43 s` (**3.36×**), idle RAM `912.4 MiB → 168.2 MiB` (**5.42×**), idle DB writes `657.6/min → 0/min`.
- **Done (S4 Performance):** ORT CUDA/TRT provider selection (`select_ort_providers`) with CPU fallback, bounded LRU warm PyTorch `ModelPool` (`SIQE_WARM_MODEL_POOL_SIZE`), opt-in `SIQE_TORCH_COMPILE`, and 1-worker pipelined tiling (`run_tiled(..., prefetch=True)`: `0.5384 s → 0.3575 s`, **33.6% faster**, **1.51×** on CPU).
- **Done (S5 Lucidra extension GA readiness):** `SIQE_FAKE_MODELS=1` deterministic CI fixture mode (`ai/fake.py`), end-to-end Lucidra `/api/v1` test (`test_s5_fake_models.py`), and [docs/integrations/README.md](../integrations/README.md).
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
0d. **Design APPROVED by the owner (16 Dec 2026).** Next: the owner (optionally) exports each canvas frame as PNG to `.claude/artifacts/design/screenshots/`, then starts Gemini with [gemini-brief.md](gemini-brief.md) at phase F0. Not committed yet: `docs/plan/app-build-plan.md`, `frontend-architecture.md`, `gemini-brief.md` and the doc edits; commit them so the builder works from a clean tree.
0b. **New app (16 Dec):** design v2 done (one window, no page scroll, node canvases, Forge split into 3 screens; 9 screens + collapsible sidebar; 16 Dec v3/v4: no status bar, search and system card in the sidebar, no second side bars, full-bleed pro canvases with collapsible panels; v5: collapsible right panels, Board/Grid views, shared-components board, 4 Settings layouts; owner picked B: Settings is now a modal dialog on every page with focus handling; About = simple centred page like Nyra's with a developer pill). Builder docs: [frontend-architecture.md](frontend-architecture.md) and the paste-ready [gemini-brief.md](gemini-brief.md) on the Claude Design canvas, source copied to `.claude/artifacts/design/project/`. Owner added a Docker image and a **Tauri desktop app** (Windows/macOS/Linux) and may rename the product; the full plan for the builder (owner plans Gemini) is [app-build-plan.md](app-build-plan.md). Waiting on the owner: answer §8 of that plan (sidecar packaging, signing, name, web UI scope). Stale e2e specs (#25) are rewritten in phase F4.
0c. **Integration is generic (owner, 16 Dec):** Lucidra is now **Nyra**; `/api/v1` is an API for any app (one key + scopes per app, "Connected apps" in Settings), Nyra is the first client. Guide moved to `docs/integrations/README.md`; old plans carry a dated note. Backend gap: a display name and last-request time per key, plus an optional signed finish webhook (additive). **Product rename:** owner to pick a new name (shortlist given 16 Dec; availability checks follow the pick).

1. ~~Push local `main`~~: done, `origin/main` is at `0fd08d5`.
2. Verify `make up-gpu` (`siqe-cuda`) and measure RTX 3090 GPU benchmarks (real model throughput, ORT CUDA vs CPU, TensorRT/`torch.compile` ≥ 1.5× eval, warm pool, CLIP 100k thumbnails) on native Windows/Linux with NVIDIA driver, updating [docs/perf.md](../perf.md).
3. Answer remaining open product questions in [ai-focus.md §9.2](ai-focus.md#92-still-open) and run `make gallery` once ready to refresh screenshots.
4. Revisit parked Phase 7 ([phase7-model-packages.md](phase7-model-packages.md)) when ready.

## Blockers and notes

- **GitHub push (`main`):** local commits are ahead of `origin/main`; configure GitHub auth and run `git push origin main`.
- **WSL2 GPU passthrough:** `make up-gpu` fails on this host because `/usr/lib/wsl/lib` lacks CUDA libraries. All RTX 3090 GPU & `siqe-cuda` benchmarks remain **unverified**.
