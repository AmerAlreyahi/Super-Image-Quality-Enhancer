# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (6 December 2026)

- **Done:** planning branch squash-merged onto `main` (`6ce605c`, no AI attribution); `uv` + backend/frontend dev deps installed; `.env` created and Docker stack built and verified healthy in CPU mode at `http://localhost:8080`.
- **Done (S0 Tasks 1 & 2):** added `scripts/perf/baseline.sh` (+ `scripts/perf/baseline.py`) and unit tests (`backend/tests/unit/test_baseline_script.py`). Recorded CPU baseline in [docs/perf.md](../perf.md):
  - Cold start: `18.23 s` to `/api/health/ready`, `18.26 s` to both workers online.
  - Idle (300 s, no browser/jobs): `912.4 MiB` total RAM, `7.02%` CPU, **657.6 DB commits/min** (`temporal` 591.0/min, `siqe` 56.4/min, `temporal_visibility` 10.2/min).
  - Forge contention **confirmed**: 160×120 AI Lab run waited **186.49 s** behind a Forge training chunk (`186.75 s` total).
  - 8K JPEG upload: `0.16 s` accept → `1.99 s` ready.
  - CPU ONNX 1 MP: LaMa `12.47 s`, NAFNet `35.62 s`, ISNet `2.61 s`; Real-ESRGAN x4plus timed out (>180 s) on CPU at 1 MP (39%) and 24 MP (1%).
  - Integration suite: 1/1 passed (65 passed, 4 skipped in `198.1 s`).
- **In progress:** S0 (stabilise and measure). Feature freeze on Studio, Library and the Flows editor.

## Do next (S0)

1. **Cut idle waste that survives the trim** (one small commit each, with before/after numbers in `docs/perf.md`):
   - No `/api/system` refetch while the WebSocket is live (`frontend/src/lib/api/queries.ts`).
   - Slower heartbeats when no browser is connected (`siqe/workers/heartbeat.py`).
   - Import schedule off when the import folder is empty or `SIQE_IMPORT_SCAN_SECONDS=0` by default (`siqe/library/schedule.py`).
2. **Collect the owner's crash and annoyance list**, triage into "fix now" vs "goes away with the trim", and fix what survives with a failing test first.
3. **Ask the owner the questions still open** in [ai-focus.md §9.2](ai-focus.md#92-still-open) (Flows edit blocks, Update Center opt-in, VPS, web UI scope, `siqe migrate-db`). None blocks S0.
4. **GPU baseline & 5× integration reliability check** once WSL2 CUDA passthrough is enabled on this machine (`make up-gpu` + `./scripts/perf/baseline.sh --mode gpu --output docs/perf.md` and `--integration-runs 5`).

## Then (S1)

Build `/api/v1/` exactly as in [ai-focus.md §5](ai-focus.md#5-lucidra-integration-contract-v1), behind a thin `jobs.service` layer so S3 can swap Temporal out without touching the API. Contract tests in `backend/tests/contract/`, committed `openapi-v1.json`, CI check for breaking diffs.

## Blockers and notes

- **GitHub push (`main`):** local commits are ahead of `origin/main`; configure GitHub auth in WSL (`gh auth login`, SSH key, or Windows GCM) and run `git push origin main`.
- **WSL2 GPU passthrough:** `make up-gpu` failed at container start (`nvidia-container-cli: initialization error: WSL environment detected but no adapters were found`; `/usr/lib/wsl/lib` lacks CUDA libs). GPU RTX 3090 baseline numbers remain **unverified**.
- The first release after the rename needs a CHANGELOG note: installs whose `.env` sets `SIQE_REGISTRY` or `SIQE_UPDATE_REPO` to the old account must change them to `ghcr.io/ameralreyahi` and `AmerAlreyahi/super-image-quality-enhancer`.
