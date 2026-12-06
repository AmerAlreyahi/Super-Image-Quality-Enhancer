# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (6 December 2026)

- **Done:** planning branch squash-merged onto `main` (`6ce605c`, no AI attribution); `uv` + backend/frontend dev deps installed; `.env` created and Docker stack built and verified healthy in CPU mode at `http://localhost:8080`.
- **Done (S0 Tasks 1 & 2):** added `scripts/perf/baseline.sh` (+ `scripts/perf/baseline.py`) and unit tests (`backend/tests/unit/test_baseline_script.py`). Recorded CPU baseline and suspected-cause verdicts in [docs/perf.md](../perf.md).
- **Done (S0 Task 4 — idle waste):**
  - `3267a49`: stopped `/api/system` refetch while the WebSocket is live (`frontend/src/lib/api/queries.ts`).
  - `63498d3`: raised default `SIQE_WORKER_HEARTBEAT_SECONDS` from 10 s to 60 s (`siqe/core/config.py`, `compose.yaml`, `.env.example`, `docs/robustness.md`).
  - `e9b5654`: disabled periodic import-folder schedule by default (`SIQE_IMPORT_SCAN_SECONDS=0`, manual "Check now" unchanged).
  - Re-measured 300 s idle in [docs/perf.md §7](../perf.md#7-s0-idle-waste-reduction-before--after): total DB commits `657.6/min → 459.6/min` (30.1% fewer, 1.43×), `siqe` commits `56.4/min → 29.2/min` (48.2% fewer, 1.93×), `temporal_visibility` `10.2/min → 2.0/min` (80.4% fewer, 5.10×), idle RAM `912.4 MiB → 846.6 MiB` (7.2% smaller, 1.08×). Remaining 430.4/min commits are Temporal's internal loops (addressed in S3 Option D).
- **In progress:** S0 (stabilise and measure). Feature freeze on Studio, Library and the Flows editor.

## Do next (S0 → S1)

1. **Collect the owner's crash and annoyance list** (S0 Task 3), triage into "fix now" vs "goes away with the trim", and fix what survives with a failing test first.
2. **Ask the owner the questions still open** in [ai-focus.md §9.2](ai-focus.md#92-still-open) (Flows edit blocks, Update Center opt-in, VPS, web UI scope, `siqe migrate-db`). None blocks S0.
3. **GPU baseline & 5× integration reliability check** once WSL2 CUDA passthrough is enabled on this machine (`make up-gpu` + `./scripts/perf/baseline.sh --mode gpu --output docs/perf.md` and `--integration-runs 5`).
4. **Start S1 (Freeze and API v1)** once the owner gives the crash list / S0 exit gate sign-off: build `/api/v1/` behind a thin `jobs.service` layer, `interactive` vs `batch` queues so AI clicks start ≤ 5 s while Forge trains, committed `openapi-v1.json`, CI breaking-diff check, and `backend/tests/contract/`.

## Blockers and notes

- **GitHub push (`main`):** local commits are ahead of `origin/main`; configure GitHub auth in WSL (`gh auth login`, SSH key, or Windows GCM) and run `git push origin main`.
- **WSL2 GPU passthrough:** `make up-gpu` failed at container start (`nvidia-container-cli: initialization error: WSL environment detected but no adapters were found`; `/usr/lib/wsl/lib` lacks CUDA libs). GPU RTX 3090 baseline numbers remain **unverified**.
- The first release after the rename needs a CHANGELOG note: installs whose `.env` sets `SIQE_REGISTRY` or `SIQE_UPDATE_REPO` to the old account must change them to `ghcr.io/ameralreyahi` and `AmerAlreyahi/super-image-quality-enhancer`.
