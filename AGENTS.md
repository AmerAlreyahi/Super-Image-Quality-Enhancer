# AGENTS.md

Guidelines for AI coding agents (and humans) working in this repository. Read this file in full before changing anything. Keep it short and current: if you change structure, commands or conventions, update it in the same change.

## What this is

**SIQE Studio** is a self-hosted image platform: enhance (AI super-resolution and restoration), edit, organise, automate, and design and train your own models. It runs as a Docker Compose stack on the user's machine, usually for one person, often with an NVIDIA GPU (the owner's is an RTX 3090, 24 GB).

- Architecture and decisions: [docs/architecture.md](docs/architecture.md) and [docs/adr/](docs/adr/)
- Limits, error codes, fallbacks: [docs/robustness.md](docs/robustness.md)
- Product plan and UI mockups: [docs/plan/blueprint.html](docs/plan/blueprint.html)
- **New session on a local machine: read [docs/plan/HANDOVER.md](docs/plan/HANDOVER.md) first** (state, the owner's rules incl. no AI attribution in commits, decisions, first tasks).
- **Read first: [docs/plan/ai-focus.md](docs/plan/ai-focus.md)** (ADR 0014). SIQE is refocused into an AI server **any app can integrate with** through `/api/v1`; the owner's photo library [Nyra](https://github.com/AmerAlreyahi/nyra) (formerly Lucidra, renamed 2026-12-16) is its first client: AI Lab, Forge and the Flows engine stay; the Studio editor and Library were removed in S2. Then read [docs/plan/NEXT_SESSION.md](docs/plan/NEXT_SESSION.md) and update it at the end of your session.
- Current phase: **S5 complete (AI-focus master plan S0–S5 implemented; GPU/RTX 3090 benchmarks & GitHub push awaiting host drivers/auth)**. P7 (model packages, [plan](docs/plan/phase7-model-packages.md)) stays parked.
- **Durable UI decisions (2026-12-07):** single app-wide `.dot-grid` canvas with transparent React Flow stages (`bg-transparent`, no nested box backgrounds), desktop single-viewport lock (`overflow-hidden` on `<main>`, internal scrolling inside side panels/tables), collapsible desktop sidebar (`sidebarCollapsed` in `ui-store`), floating soft-edged widgets (`rounded-2xl`/`rounded-xl` corners, `--widget-shadow`) that can be toggled/closed independently (`AiLabPage`, `ForgePage`, `FlowsPage`), centered tabbed `SettingsModal` with soft blurred backdrop, centered TopBar search (`grid-cols-[1fr_auto_1fr]`), and lightweight GPU-composited CSS motions respecting `prefers-reduced-motion`.
- The `/api/v1/` contract (section 5 of the plan) is a **generic integration API** (owner, 2026-12-16): no client-specific endpoints, fields or wording; each app gets its own API key and scopes and shows under Settings → Connected apps. It changes only additively. Guide: [docs/integrations/README.md](docs/integrations/README.md). Nyra's side lives in its repository, `docs/integrations/siqe.md`; a change that affects Nyra is made on both sides together.
- **New app UI, Docker and desktop (owner, 2026-12-12 → 2026-12-17):** the web UI is rebuilt from scratch on Ground Station. It is a true app: **the page never scrolls, only panes inside it**; no status bar; collapsible sidebar holds search and system status; no second full-height side bar (use header switchers, chips, tabs or floating panels); canvases are full-bleed with collapsible floating palette and inspector; every right panel closes and reopens; collections offer Table/List/Grid/Board; Settings is a modal dialog over the current page (focus trapped, Esc closes, focus restored) and its About is simple and centred like Nyra's, with a developer pill (developer avatar, name, "Solution Architect", portfolio and GitHub only); frontend structure follows docs/plan/frontend-architecture.md (one shared kit, rule of two); Flows and the Forge Model designer are node canvases; Forge is split into Model designer, Training and Datasets. The same UI ships in the browser, as the `siqe`/`siqe-cuda` Docker images, and as a **Tauri 2 desktop app** (Windows, macOS, Linux). **2026-12-17 (owner):** Desktop builds ship unsigned (no Windows/Apple code-signing certificates required for now). Local lab VM details live in gitignored `AGENTS.local.md`. Builder (likely Gemini) follows [docs/plan/app-build-plan.md](docs/plan/app-build-plan.md); design source in `.claude/artifacts/design/project/`. The 2026-12-07 UI decisions apply only until the new UI replaces the old one.

## Map

| Path | What lives there |
|---|---|
| `backend/src/siqe/api/` | FastAPI app, routes, response schemas |
| `backend/src/siqe/core/` | Settings (`SIQE_*` env), logging, typed errors |
| `backend/src/siqe/db/` | SQLAlchemy models, dialect-portable types (`types.py`), SQLite WAL / asyncpg sessions, `pg_to_sqlite` migration helper, Alembic migrations |
| `backend/src/siqe/jobs/` | Durable `JobScheduler` (`scheduler.py`), resumable handlers (`handlers.py`), `JobContext` bridge (`context.py`), throttled progress (`progress.py`), and `/api/v1` job service (`service.py`) |
| `backend/src/siqe/workers/` | Lazy GPU worker subprocess client & stdio entrypoint (`gpu_proc.py`) |
| `backend/src/siqe/events/` | Transactional `EventHub` (`bus.py`) feeding `/api/events/stream` and `/api/v1/events` SSE |
| `backend/src/siqe/imaging/` | Admission (`io.inspect`), working space, edit/adjustment ops, export, GPS reading and in-place removal (`metadata`) |
| `backend/src/siqe/storage/` | Content-addressed media store on the data volume (`store.py`, `v1.py`) |
| `backend/src/siqe/assets/` | Asset rows, events, and `ingest.add_file` |
| `backend/src/siqe/ai/` | Model catalog (`manifest`), downloads (`registry`), tiling with prefetch and OOM ladder (`tiling`), memory planning (`governor`, `plan`), bounded LRU warm pool (`pool`), synthetic CI mode (`fake`, `SIQE_FAKE_MODELS=1`), ORT CUDA/CPU (`onnx_model`, `background`), `inpaint`, `colorize`, `pth`, numpy `clip`; `runtime` and `archs/` need torch |
| `backend/src/siqe/library/` | Remaining AI services used by `/api/v1/` and Flows: CLIP `embedder`, `vocabulary`, RetinaFace `faces` detector, and Python `rules` |
| `backend/src/siqe/forge/` | Forge: block catalog, graph checks and plan (`graph`, torch-free), code generation (`codegen`), templates, degradation (`degrade`), datasets (`folder`/`zip`), training settings, the trainer (`trainer`, torch), benchmark (`publish`) and ONNX export (`onnx_export`, torch), rows and events (`records`) |
| `backend/src/siqe/flows/` | Flows: block catalog (`catalog`), document checks (`document`), recipes, edit operations (`ops`), run records and starting runs (`start`) |
| `backend/src/siqe/auth/` | API keys (`keys`) and the optional sign-in middleware (`middleware`, `SIQE_API_AUTH=keys`) |
| `backend/src/siqe/system/` | Container-aware CPU, memory and disk readings |
| `backend/src/siqe/updates/` | GitHub release checks for the Update Center |
| `frontend/src/app/` | Router, floating-widget app shell, command palette, Update Center drawer |
| `frontend/src/features/` | One folder per page or workspace; `ailab/` the model library and compare viewer, `flows/` the editor (React Flow), runs and run dialog, `forge/` the model canvas, datasets, training charts and publishing, `settings/` floating Settings modal and page fallback, `access/` sign-in and API keys |
| `frontend/src/components/ui/` | Lattice design-system primitives |
| `frontend/src/lib/api/` | Generated OpenAPI types (`schema.d.ts`), client, queries |
| `frontend/e2e/` | Playwright tests; `gallery.spec.ts` captures README screenshots |
| `output/` | Where flows export files in development (mounted into the container; not in git) |

## Commands

```bash
make env               # create .env and ./output
make up                # build and run single-container SIQE (CPU)  →  http://localhost:8080
make up-gpu            # same, with the NVIDIA GPU (siqe-cuda)
make dev               # single-process backend (SQLite WAL) and Vite with hot reload
make check             # lint + type-check + unit tests, backend and frontend (what CI runs first)
make test-integration  # API tests against a running stack
make e2e               # Playwright against a running stack
make gen-api           # regenerate frontend/openapi.json and schema.d.ts after changing an endpoint
make gallery           # refresh gallery/*.png (stack must be running)
```

The `siqe` command also talks to a running app (`SIQE_URL`, `SIQE_API_KEY`): `siqe serve`, `siqe migrate-db --from postgresql://...`, `siqe enhance <files>`, `siqe flows list`, `siqe upload <files>`, `siqe run <flow name or .flow.json> <files>`. Inside the container: `docker compose exec siqe siqe keys create|list|revoke`.

Single tests: `cd backend && uv run pytest tests/unit/test_tiling.py -k ladder` · `cd frontend && pnpm vitest run src/lib/format.test.ts` · `cd frontend && pnpm exec playwright test e2e/smoke.spec.ts`. `e2e/shader-parity.spec.ts` needs no running stack. PyTorch tests (`tests/unit/test_ai_torch.py`, `test_forge_torch.py`) skip without torch; run them in the `ai` image or after `uv sync --extra ai`, with `SIQE_TEST_MODELS` pointing at downloaded weights (the CLIP tokenizer test needs `bpe_simple_vocab_16e6.txt.gz` there too).

## Golden rules

Breaking one of these is a bug, even if tests pass.

1. **Job handlers are resumable and cancellable.** Background work runs inside `siqe.jobs.scheduler.JobScheduler` handlers (`siqe.jobs.handlers`) backed by SQLite WAL. Handlers persist progress checkpoints (`ctx.report(..., checkpoint=...)` / `ctx.save_checkpoint`), check `ctx.raise_if_cancelled()` at step/tile boundaries, and register subprocess cleanup hooks on cancel so interrupted work resumes cleanly on restart.
2. **Activities are idempotent and report progress.** Use `siqe.jobs.progress.ProgressReporter` (which forwards to the active `JobContext` or throttles DB updates). Write outputs to a temporary file and rename into place.
3. **GPU work runs only in the lazy GPU subprocess (`siqe.workers.gpu_proc`).** `GpuWorkerClient` serializes GPU calls one at a time, starts lazily on first GPU job, keeps one model warm, exits after `SIQE_GPU_IDLE_EXIT_MINUTES`, and is killed immediately on cancel. Never call `.cuda()` from API handlers. Run image models through `siqe.ai.tiling.run_tiled` (or `run_with_halving`). Import torch only inside GPU activities or `siqe.ai.runtime`/`archs`: the CPU `siqe` image has no torch.
4. **Never load a full-resolution user image naively.** Check user files with `siqe.imaging.io.inspect` (header only) and open them with `siqe.imaging.io.open_image` (libvips, streamed). Don't call `PIL.Image.open` or `cv2.imread` on user files.
5. **Errors are typed.** Raise `siqe.core.errors.AppError` (or a subclass) with a stable dotted `code` and a `fix` hint. Add new codes to `docs/robustness.md`. Never return ad-hoc error dicts or leak exception text from unexpected errors.
6. **Schema changes go through Alembic.** Add a new migration in `siqe/db/migrations/versions/`. Never edit a migration that has been released.
7. **The frontend only talks to the backend through the generated client.** After changing a route or schema, run `make gen-api` and commit `frontend/openapi.json` and `schema.d.ts`. CI fails on drift. The exceptions are progress-tracked uploads in `src/lib/api/uploads.ts` (images and ONNX models) and zip dataset uploads in `src/features/forge/api.ts`, which still take their paths and types from `schema.d.ts`.
8. *(Retired in S2 — WebGL Studio shader parity removed with `features/studio/`.)*
9. *(Retired in S2 — background Library indexing removed with Library.)*
10. **Flow blocks come from the catalog.** A new block is a `NodeSpec` in `siqe.flows.catalog` (params validated there, which also drives the editor's form) plus its handling in `siqe.flows.ops` (edits) or `siqe.activities.flows` (conditions, AI, finishes). Finish blocks must record their output per step (`_record`) so a retried activity never exports twice, and must honour dry runs. Flow If blocks use `siqe.library.rules`: a new rule field needs `matches_rule` (Python) and `frontend/src/lib/rules.ts`.
11. **No model weights in git.** Models are added to `siqe.ai.manifest` with URL, size, sha256 and license (ADR 0006). Commercial-safe licenses only (MIT, BSD-2-Clause, BSD-3-Clause, Apache-2.0; no CodeFormer, no non-commercial Depth Anything sizes). The one planned exception (P7, ADR 0010): a package with a personal-use licence, such as Qwen-Image-2.1, may be offered only as opt-in, never installed by default, installed only after the user accepts its licence in the app, and labelled "Personal use only" wherever it is used. Load `.pth` with `weights_only=True` (or, without torch, `siqe.ai.pth`); prefer safetensors or ONNX.
12. **Gold means AI.** In the UI, gold (`--gold`, `variant="ai"`) marks things that run an AI model. Use cyan for everything else. Colours come from tokens in `frontend/src/styles/tokens.css`; never hard-code hex values in components. Every view must work in dark and light themes and at phone width.
13. **Status needs more than colour.** States (ok, warning, error) always pair a colour with an icon and a label.
14. **Forge's checker, models and code agree.** `siqe.forge.graph.analyze` (plain Python) is the only source of shapes and of the plan; `GraphNet` (`ai/archs/forge.py`) and `siqe.forge.codegen` both build from that plan with the same module names, so weights load into either. A new block needs its spec in `siqe.forge.catalog`, its shape and cost in `graph.py`, its module in `ai/archs/forge_blocks.py` and its constructor in `codegen`; `tests/unit/test_forge_torch.py` checks that the generated code and `GraphNet` give identical output. Training stays in chunks on the GPU queue and must save a checkpoint when cancelled.

## Definition of done

- `make check` passes; behaviour changes have tests (unit, integration or e2e).
- New settings are added to `Settings` **and** documented in `.env.example`.
- New error codes and limits are in `docs/robustness.md`.
- If the UI changed visibly, `make gallery` was run and the screenshots committed.
- `CHANGELOG.md` has an entry under "Unreleased", written for users.
- Architecture-level changes update `docs/architecture.md` and add an ADR.

## Conventions

- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `build:`, `ci:`). Small and focused.
- **Python:** 3.12, Ruff (line length 110), strict mypy, async everywhere I/O happens. Blocking CPU or GPU work inside async activities goes through `asyncio.to_thread`.
- **TypeScript:** strict, Biome formatting (2 spaces, double quotes, line width 110), `@/` imports from `src/`. Server state in TanStack Query; UI-only state in Zustand.
- **Copy:** plain, specific, active voice. Buttons say what happens ("Run self-test"). Errors say what went wrong and how to fix it.
- **Dependencies:** pnpm's minimum-release-age check stays on. Don't add exclusions; pin a slightly older version instead. Prefer libraries with permissive licenses.
- **Releases:** tag `vX.Y.Z` and publish a GitHub release with user-facing notes. Those notes appear in the in-app Update Center; `release.yml` publishes the images.

## Environment notes for cloud agents

- In Claude Code on the web, `.claude/hooks/session-start.sh` installs backend and frontend dependencies at session start, so `make check` works right away. Docker targets still need a Docker daemon.
- Docker builds in sandboxed environments may need a proxy CA: the Dockerfiles accept an optional BuildKit secret `extra_ca` (never stored in the image).
- `huggingface.co` and `download.pytorch.org` may be blocked in some sandboxes; GitHub-hosted model weights still work.
- If Playwright can't download browsers, set `PW_CHROMIUM_PATH` to an installed Chromium.
