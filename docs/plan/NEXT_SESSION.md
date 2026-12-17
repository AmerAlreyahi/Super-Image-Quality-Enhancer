# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (17 December 2026 — Phases A–D Complete: Design Parity, UX Behaviors, Tauri 2 Runtime & Live Docker Verified)

- **Current state:** All planned phases (**Phase A** design parity, **Phase B** familiar UX behaviors, **Phase C** Tauri 2 desktop runtime wiring, and **Phase D** live Docker rebuild, gallery fix, E2E/integration verification, and handover docs) are complete on `main`. `siqe-live` is running cleanly on `http://localhost:8080` (`SIQE_API_AUTH=off`, CPU mode).
- **What changed (latest commits on `main`, chronologically):**
  - `f506c3c` `feat(settings): add GET/PATCH /api/settings backed by app_settings` — persisted runtime/engine settings with `needs_restart` / `pending_restart` flags and live GPU idle-timeout updates.
  - `8806259` `feat(access): add API key scopes, PATCH updates, and signed finish webhooks` — `ApiKey.webhook_url` (`0011_api_key_webhooks.py`), `PATCH /api/keys/{key_id}`, scope validation, and async HMAC-SHA256 `job.finished` webhooks.
  - `4484aa0` `feat(flows): add erase and onnx blocks plus active watch-folder scanner` — `erase` and `onnx` flow blocks plus `siqe.flows.watcher.watch_loop`.
  - `6ba3ed8` `feat(jobs,models): add job origins, asset filter, job events endpoint, and model SSE progress` — `JobOut.origin`, `GET /api/jobs?asset_id=...`, `GET /api/jobs/{job_id}/events`, and throttled `model.updated` progress over SSE.
  - `7a41044` `feat(ui): wire settings, webhooks, job origins/events, onnx filter, and home polish` — regenerated OpenAPI schema/types and wired backend §4 endpoints into the UI.
  - `cd4a39a` `test: guard non-array API responses and expand Playwright UI/gallery tests` — defensive array guards and Playwright specs.
  - `b86ebbb` `docs: record D1 Docker verification, refreshed gallery screenshots, and handover` — baseline gallery and handover.
  - `022fbfa` `fix(ui): align canvas handles, rule summaries, compare view, and result table with design` (**Phase A**) — horizontal `Position.Left`/`Position.Right` handles on `FlowNode` & `ModelNode`, readable `If` rule summaries, non-overlapping Model Designer auto-layout, valid-asset filtering on Home recent results, `tabular-nums` duration in Results, gold AI CTA + clean empty CompareViewer state in Enhance.
  - `8d5d8df` `feat(ux): add command palette actions, shortcuts, clipboard paste, confirm dialog, and toasts` (**Phase B**) — `Toast` system + `ConfirmDialog`, `confirmDelete` pref + Settings toggle, `Ctrl/Cmd+,`, Command Palette quick actions & arrow-key navigation, canvas `Ctrl/Cmd+Z` / `Ctrl+Shift+Z` / `Delete` shortcuts (`useCanvasShortcuts`), Enhance clipboard paste (`Ctrl/Cmd+V`) & hold-`\` peek original, Results double-click to Enhance, confirmation modals before model removal and API key revocation.
  - `d95cb92` `feat(desktop): wire Tauri server connection, keyring auth, tray status, and notifications` (**Phase C**) — added `ServerConnection` & `build_server_env` in `siqe-desktop-core`, `get_server_connection` / `restart_server` / `update_tray_status` / `notify_job_finished` Tauri commands + CSP updates, `client.ts`/`uploads.ts`/`events.ts` base URL + Bearer forwarding, `ShellLayout` tray status + hidden-window job notifications, and Desktop settings remote keyring/reconnect panel.
  - *(final docs/gallery commit from Phase D)* — fixed `gallery.spec.ts` `useTheme()` key (`"siqe-prefs"` + `dataset.theme`) so light screenshots (`flows-light.png`, `forge-data.png`) capture in light mode, fixed strict toast locator in `f1.spec.ts`, refreshed `gallery/*.png`, updated `CHANGELOG.md`, `docs/perf.md`, and `docs/plan/NEXT_SESSION.md`.

## What you verified, and how

- **`make check`:** Backend `ruff check`, `ruff format --check`, `mypy` (145 source files), and `pytest` (**291 passed, 2 skipped, 55 deselected**; torch/CUDA unit tests skipped locally); Frontend `biome check`, `tsc --noEmit`, and `vitest` (**26 test files, 85 tests passed** including `architecture.test.ts` layer/token/kit/duplicate checks). *(Re-run after final docs edits.)*
- **`make desktop-test`:** `cargo test --manifest-path desktop/Cargo.toml` (**5/5 passed** in `siqe-desktop-core`).
- **Live Docker stack (`siqe-studio:d1-test`, `--target siqe`, `675,215,250 B` / `675.2 MB` / `643.9 MiB`):**
  - `GET /api/v1/health`: `{"status":"ok","api":"v1"}`
  - `make test-integration`: **48 passed, 9 skipped, 291 deselected** (`73.92 s`)
  - `pnpm gallery`: **11/11 passed** (`14.9 s`), visually verified dark & light screenshots (`overview-dark.png`, `ailab-compare.png`, `jobs.png`, `flows-editor.png`, `flows-light.png`, `forge-design.png`, `forge-data.png`).
  - `pnpm e2e`: **20/20 passed** (`13.5 s`).

## Open problems / unverified items

- **Full `desktop/src-tauri` native link & OS installers:** `libwebkit2gtk-4.1-dev` (and Windows/macOS toolchains) are not installed on this WSL2 host, so full `.msi`/`.exe`/`.dmg`/`.AppImage`/`.deb` bundling is **unverified locally** and relies on `.github/workflows/desktop.yml`.
- **Built-in desktop server bootstrap with `SIQE_API_AUTH=keys`:** `maybe_start_builtin_server` launches local `siqe serve` on loopback `127.0.0.1` with `SIQE_API_AUTH=off` (trusted loopback in `siqe.core.config`); `SIQE_BOOTSTRAP_KEY` env support in the Python CLI would be needed if loopback key-auth is desired for the bundled local sidecar.
- **`siqe-cuda` GPU image & RTX 3090 benchmarks:** **Unverified locally** (WSL2 host lacks CUDA container runtime libraries).
- **`siqe` CPU Docker image size vs D1 target:** `675.2 MB` (`643.9 MiB`) unpacked vs `≤ 600 MB` target (`+75.2 MB`).

## Decisions waiting on the owner

1. **Desktop built-in server packaging:** `uv` sidecar with first-run install (current scaffold) vs frozen PyInstaller backend (`docs/plan/app-build-plan.md` §8.1).
2. **Desktop code signing:** Windows certificate / Apple Developer ID vs unsigned artifacts (`docs/plan/app-build-plan.md` §8.2; `desktop.yml` builds unsigned).
3. **Product / repository rename:** keep `"SIQE Studio"` / `dev.ameralreyahi.siqe-studio` or finalize new product name (`docs/plan/app-build-plan.md` §7, §8.3).
4. **Push `main` & run Desktop CI workflow:** approve pushing `main` so GitHub Actions compiles the Tauri 2 desktop installers across Windows, macOS, and Linux (SEC-11).

## Exact next steps

1. Inspect the running app at `http://localhost:8080` or review refreshed `gallery/*.png` (`flows-light.png` & `forge-data.png` now in light mode).
2. Approve pushing `main` (`git push origin main`) to run CI and `.github/workflows/desktop.yml` for cross-OS desktop installers (`.exe`/`.msi`, `.dmg`, `.deb`/`.AppImage`).
3. On the RTX 3090 GPU host, run `make up-gpu` and record `siqe-cuda` + GPU benchmarks in `docs/perf.md`.
