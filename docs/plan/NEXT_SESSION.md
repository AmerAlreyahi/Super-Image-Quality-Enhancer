# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (17 December 2026 — Ground Station UI + Backend §4 Gaps + Docker CPU Integration Verified)

- **Done (Backend §4 gaps & API wiring — 5 new commits on `main`):**
  - `f506c3c` `feat(settings): add GET/PATCH /api/settings backed by app_settings` — persisted runtime/engine settings with `needs_restart` / `pending_restart` flags and live GPU idle-timeout updates.
  - `8806259` `feat(access): add API key scopes, PATCH updates, and signed finish webhooks` — `ApiKey.webhook_url` (`0011_api_key_webhooks.py`), `PATCH /api/keys/{key_id}`, scope validation, and async HMAC-SHA256 `job.finished` webhooks (`X-SIQE-Signature`).
  - `4484aa0` `feat(flows): add erase and onnx blocks plus active watch-folder scanner` — `erase` (rectangular LaMa mask) and `onnx` ("Your own ONNX") catalog/activity support plus `siqe.flows.watcher.watch_loop`.
  - `6ba3ed8` `feat(jobs,models): add job origins, asset filter, job events endpoint, and model SSE progress` — `JobOut.origin`, `GET /api/jobs?asset_id=...`, `GET /api/jobs/{job_id}/events`, and throttled `model.updated` `bytes_done`/`bytes_total` over SSE.
  - `7a41044` `feat(ui): wire settings, webhooks, job origins/events, onnx filter, and home polish` — regenerated `frontend/openapi.json` & `schema.d.ts`, wired all new endpoints into Settings/Results/Enhance/Training/Flows/Models, and eliminated quick-action subtitle truncation on Home (`1440×900`).
- **Done (Live Docker CPU stack, Gallery & E2E):**
  - Rebuilt `siqe-studio:d1-test` via `--target siqe` (**677 MB** / `677,273,269 B` unpacked, **167 MB** compressed) and running as `siqe-live` on `http://localhost:8080`.
  - `make test-integration`: **48 passed, 9 skipped** (torch/CUDA/optional tests skipped in CPU container), 0 failed.
  - `pnpm gallery`: **11/11 passed** (refreshed `gallery/*.png` and updated `README.md`, `CHANGELOG.md`, `docs/robustness.md`, `docs/integrations/README.md`, `docs/perf.md`).
  - Playwright E2E (`shell`, `f1`, `f2`, `f3`): **20/20 passed**.
  - `make desktop-test` (`cargo test --manifest-path desktop/Cargo.toml`): **4/4 passed**.

## Open problems / unverified items

- **`siqe` CPU image size vs budget:** `677,273,269 B` (`677 MB` unpacked, `167 MB` compressed) vs `≤ 600 MB` D1 budget (+77 MB).
- **`siqe-cuda` GPU image & RTX 3090 benchmarks:** **Unverified locally** (WSL2 lacks host CUDA libs).
- **Full `desktop/src-tauri` native compile:** **Unverified locally** (`libwebkit2gtk-4.1-dev` missing on WSL2 host); handled by `.github/workflows/desktop.yml`.
- **Minor pre-existing quirk noted:** `handle_ai_run` under `SIQE_FAKE_MODELS=1` still passes `AiRunRequest` (missing `output_format`) to `fake_v1_run` (only affects `/api/ai/runs` when `SIQE_FAKE_MODELS=1` is turned on; `/api/v1/jobs` uses `V1AiRunRequest` and passes cleanly).

## Decisions waiting on the owner

1. **Desktop built-in server packaging:** `uv` sidecar with first-run install (scaffolded default) vs frozen PyInstaller backend (`app-build-plan.md` §8.1).
2. **Code signing:** Windows certificate and Apple Developer ID vs unsigned builds for now (`app-build-plan.md` §8.2; `desktop.yml` builds unsigned artifacts only).
3. **Product rename & GitHub repo rename** (`app-build-plan.md` §7, §8.3; `desktop/src-tauri/tauri.conf.json` currently uses `"SIQE Studio"` / `dev.ameralreyahi.siqe-studio`).
4. **Web UI scope:** whether single-image Enhance stays in the app (`app-build-plan.md` §8.4).
5. **Pushing `main` / publishing:** held until owner OK (SEC-11).

## Exact next steps

1. Review the refreshed UI on running `siqe-live` (`http://localhost:8080`) or updated `gallery/*.png`.
2. Approve pushing `main` so CI runs full checks and `.github/workflows/desktop.yml` builds Windows/macOS/Linux desktop packages.
3. On the RTX 3090 GPU host, run `make up-gpu` and record `siqe-cuda` image size + GPU/ONNX/CLIP benchmarks in `docs/perf.md`.
4. Decide §8.1–§8.4 items so T2 `uv` sidecar download/bootstrap or product rename can land next.
