# SIQE becomes Lucidra's AI engine

> **Update 16 December 2026 (owner):** Lucidra is now called **Nyra**, and the integration is **generic**: `/api/v1` is an API any app can use, and Nyra is its first client. Read "Lucidra" below as Nyra, and "the Lucidra contract" as the generic integration API ([docs/integrations/README.md](../integrations/README.md)).


| | |
|---|---|
| **Status** | Accepted by the owner, 6 December 2026. Master plan from now on; it replaces Phase 7 as "what comes next" (Phase 7 is parked, see section 7). |
| **Decision record** | [ADR 0014](../adr/0014-ai-focus-and-lucidra-integration.md) |
| **Handover** | [NEXT_SESSION.md](NEXT_SESSION.md): what to do first in the next session |
| **Partner project** | [Lucidra](https://github.com/AmerAlreyahi/lucidra), a native Rust media player and library. Its side of the contract: `docs/integrations/siqe.md` in that repository. |

The owner's request: SIQE Studio is "heavy, buggy, laggy and complicated", and its photo library and editor now duplicate Lucidra. Trim it, drop what Lucidra does, and make it **an AI server** that Lucidra (and scripts) can call. This document is the plan for that. No code is deleted by this document; the phases below schedule it.

Everything marked **verified** was read in the code at commit `b48f0ff`. Everything marked **suspected** is a hypothesis from reading the code that S0 must confirm with a measurement before anyone acts on it.

---

## 1. Why

### 1.1 Overlap with Lucidra

Lucidra's master plan (its `PLAN.md` §0 and §1) locks this split: Lucidra is "a native, GPU-accelerated, all-in-one media player + local media library", AI "is not in the core app" and "lives in out-of-process extensions (Phase 6) and in the separate SIQE server (becomes AI-only, may run on a VPS)". Lucidra already plans, natively and without AI:

| SIQE feature | Lucidra equivalent (Lucidra `PLAN.md`) |
|---|---|
| Library grid, filters, sorting, camera details | Phase 3 Library: timeline, folders, query language (`is:ultrawide tag:x camera:…`), info panel |
| Smart albums from rules, hand-picked albums | Phase 3/4: `smart_albums(query)`, `albums`, tags |
| Duplicates (perceptual hash, keep the best) | Phase 4 Organise: duplicates with 2-up compare and "keep best" |
| Quarantine | Lucidra trash (OS trash or its 30-day trash) |
| Import folder | Lucidra has no import step: it indexes the folders you already have and watches them |
| Location removal, camera data | Lucidra reads EXIF; never modifies originals without an explicit user action |
| Studio viewer, deep zoom | Phase 1 Viewer: screen-sized preview first, tiled full resolution, ≤ 16 ms next image |
| Semantic search, auto-tags, faces | Phase 6: `index.embed`, `index.faces` capabilities provided by extensions, i.e. by SIQE |
| Enhance (upscale, denoise, erase, background) | Phase 6: `image.enhance`, `image.edit` capabilities: "Enhance…" in the viewer, results saved as new versions |

What Lucidra does **not** plan and SIQE does well: running heavy models on a GPU with tiling and graceful out-of-memory handling, a pinned and checksum-verified model catalog, bring-your-own ONNX models, batch pipelines over thousands of files, and designing and training models (Forge). That is what SIQE keeps.

### 1.2 Pain points, with evidence

Size today (counted with `wc -l`, generated files excluded): backend `src/siqe` **20,800** lines of Python in 20 packages, 97 HTTP routes in 12 route modules, 15 Temporal workflows; frontend **17,900** lines of TypeScript/TSX/CSS (plus 15,300 generated lines in `openapi.json` and `schema.d.ts`); tests about 7,000 lines (backend 5,570, Playwright 1,410).

**Heavy (verified from `compose.yaml` and `docs/architecture.md` §7.1):**

| Item | Evidence |
|---|---|
| 7 long-running services + 2 one-shot jobs | `db` (pgvector, 1 GB cap), `temporal` (1 GB cap), `api` (1.5 GB cap), `worker` (4 GB cap), `worker-gpu` (12 GB cap), `web` (Caddy), `temporal-ui` (optional); one-shots `temporal-schema`, `init` |
| Serial startup chain of five health-gated stages | `db` healthy → `temporal-schema` completes (runs `setup-schema` and `update-schema` on **every** start) → `temporal` healthy (polled every 3 s, up to 60 tries) → `init` (Alembic + namespace) → `api` healthy (every 5 s) → `web`. CI allows 300 s for `/api/health/ready` (`.github/workflows/ci.yml`). No measured cold-start number exists anywhere in the repo. |
| Image sizes | `siqe-studio-ai` 9.3 GB (CUDA PyTorch), `siqe-studio-api` 537 MB (architecture §7.1) |
| Two databases inside the app database | Temporal keeps `temporal` and `temporal_visibility` in the same PostgreSQL; `max_connections` raised to 200 to make room (ADR 0002) |

**Never idle (verified in code):**

| Background activity with nothing to do | Where |
|---|---|
| Each worker writes a heartbeat row and a NOTIFY every 10 s; the GPU worker also queries NVML and torch each time | `siqe/workers/heartbeat.py`, `worker_heartbeat_seconds = 10.0` |
| A Temporal Schedule starts an `ImportFolderWorkflow` every 60 s (a workflow history in PostgreSQL each time) even when the import folder is empty | `siqe/library/schedule.py`, `SIQE_IMPORT_SCAN_SECONDS=60` |
| The web app refetches `/api/system` every 15 s even while the live socket is open, and every open tab receives a heartbeat event every 10 s | `frontend/src/lib/api/queries.ts` (`useFallbackInterval(15_000, 5_000)`), `lib/events.ts` |
| The API loads CLIP's text half (about 250 MB) at start-up if CLIP is installed | `siqe/api/app.py` `_warm_search` |

**Laggy (suspected, each needs an S0 measurement):**

1. **An AI click can wait minutes behind other GPU work.** There is one `siqe-gpu` queue with `max_concurrent_activities=1` (`siqe/workers/runner.py`). Forge trains in chunks of about three minutes, flows send every AI block there, and face counting after each indexing pass runs there too. Architecture §5.6 says interactive and batch work "will use separate task queues … (Phase 4)"; a search for `interactive` in `backend/src` finds nothing, so it was never built. *Suspected top cause of "laggy" AI Lab runs.*
2. **Every AI result is processed like a new photo.** `AiRunWorkflow` runs the model, registers the output as a new asset, then runs `prepare_asset` (thumbnail, 2,048 px preview and a full deep-zoom pyramid, with a 2-hour timeout) and wakes the Library indexer (hashes, CLIP embedding, tags, duplicate regrouping, face counting) (`siqe/workflows/ai.py`, `siqe/activities/ai.py`). A ×4 upscale of an 8K photo is 531 MP; architecture §5.12 measured about 30 s just to prepare a 240 MP image.
3. **Every input must become a Library asset first.** `/api/ai/runs` takes an `asset_id` and refuses assets that are not `ready` (`siqe/api/routes/ai.py`), so a run waits for the upload's thumbnail, preview and pyramid (3 to 9 s for an 8K photo, §5.12) before the model starts.
4. **ONNX models never use the GPU.** Background removal (ISNet), erase (LaMa), deblur (NAFNet) and every bring-your-own ONNX model run on ONNX Runtime **CPU** in the CPU worker (ADR 0011, 0012, `CPU_ARCHS` in `routes/ai.py`); the CHANGELOG itself says deblur "tells you when it will take minutes". The owner has an RTX 3090.
5. **Indexing storms refetch the Library.** Every `asset.updated` event invalidates all Library queries (throttled to one refetch per 400 ms, `lib/events.ts` `refreshLibrary`); during a big import the grid refetches continuously while it is open. Studio and AI Lab load up to 500 assets in one list (`features/studio/api.ts`).

**Buggy / fragile (suspected unless stated):**

- **Fixed (6 December 2026):** the Update Center, the compose image names and the README badges pointed at the owner's old account name instead of `AmerAlreyahi/super-image-quality-enhancer` and `ghcr.io/ameralreyahi`, so the Update Center and `make pull` looked in the wrong place. Everything now uses `AmerAlreyahi` (section 9.1, answer 1).
- Many moving parts per click: an upload crosses Caddy → API → PostgreSQL → Temporal → CPU worker → NOTIFY → WebSocket → TanStack cache. Each hop has its own timeout and retry policy; a failure in any of them looks like "nothing happens" in the UI.
- Three copies of every edit formula must agree (golden rule 8: `imaging/ops.py`, `gl/glsl.ts`, `gl/reference.ts`) plus a shared fixture; this is a standing source of drift bugs for a feature Lucidra will own.
- The repository clone here has one commit of history, so bug frequency per area can't be counted; S0 collects the owner's own list of crashes and annoyances instead.

**Complicated (verified):** 13 golden rules in `AGENTS.md`, of which rules 8 (edit formulas in three places) and 9 (Library indexing) and half of rule 10 (smart-album rules in SQL and Python and TypeScript) exist only for the features Lucidra takes over.

---

## 2. Feature-by-feature decision

Legend: **Keep** as is · **Trim** keep the core, remove parts · **Drop** delete · **Move** Lucidra owns it (SIQE drops its UI; SIQE may keep an AI *service* for it).

Default intent came from the owner and lead. Where the code says otherwise, the "Reason" column explains the adjustment.

### 2.1 Studio (editor)

| Sub-feature | Decision | Reason |
|---|---|---|
| Upload by drop / Add images, SHA-256 dedup | **Trim** | Uploads stay, but as job **inputs**, not Library assets (section 4). `features/studio/uploads.ts`, `useUploader.ts`, `api.ts` (`useJob`, `useAssets`) and `components/Filmstrip.tsx` are imported by AI Lab, Flows and Forge (verified), so they move to `src/lib/` before Studio is deleted. |
| Thumbnail, 2,048 px preview, deep-zoom pyramid at upload | **Trim** | Make previews lazy: generate a pyramid only when the web UI opens a compare view. API jobs never generate one. |
| Live adjustments (WebGL), edit stack, history, undo | **Move** | Lucidra's viewer; not AI. Removes `features/studio/gl/`, `doc.ts`, `store.ts`, `imaging/edits.py`, `imaging/ops.py`, `imaging/parity.py`, `ops_parity.json`, `e2e/shader-parity.spec.ts`, golden rule 8. |
| Crop, rotate, flip | **Move** | Lucidra. (Flows keeps its own resize/crop/rotate blocks, see 2.4.) |
| Compare (split, side by side, difference), histogram, Inspect | **Trim** | AI Lab's `DeepCompare` stays as the one before/after viewer. Studio's compare, histogram and difference view go. |
| Export to JPEG/PNG/WebP/AVIF/TIFF with target size | **Trim** | `ExportWorkflow` and the Export panel go. The encoder (`imaging/export.py`, `formats.py`) stays for **job outputs** (`output.format` in API v1) and the Flows Export block. |
| Edit documents on assets, `/api/assets/{id}/edits`, `/api/ops` | **Drop** | Lucidra owns edits. Existing edits are rendered out before the drop (S2 migration). |

### 2.2 AI Lab

| Sub-feature | Decision | Reason |
|---|---|---|
| Upscale ×2/×3/×4 (Real-ESRGAN ×3 variants, SwinIR), SIQE Classic | **Keep** | Core. |
| Denoise (SCUNet), deblur (NAFNet), colorize (SIGGRAPH17), erase (LaMa), background removal (ISNet), face restoration (GFPGAN + RetinaFace) | **Keep** | Core. Move the ONNX ones to the GPU when one is present (S4). |
| Your own ONNX models (upload, check by running, remove) | **Keep** | Core; also the bridge to Lucidra's planned local `lucidra-ext-upscale` (same ONNX files). |
| Model library: one-click install, SHA-256 pinned, resumable downloads, licences shown | **Keep** | Core. Becomes part of `GET /api/v1/capabilities`. |
| Plan before you run (size, device, tiles, memory, disk) | **Keep** | Exposed as `POST /api/v1/jobs?dry_run=true` so Lucidra can warn before it uploads. |
| Tiling, VRAM calibration, OOM ladder, resume from last tile | **Keep** | Core; SIQE's main technical asset. |
| Full-resolution compare (`DeepCompare`) | **Keep** | The "minimal before/after result viewer" in the slim web UI, with lazy tiles. |
| Results as new Library assets with `parent_id` | **Trim** | Results become **job outputs** (files with metadata, kept for a retention period); Lucidra stores them as versions. No previews or indexing of outputs. |
| Erase mask painting (`EraseCanvas`) | **Keep** | Needed to use erase from the web UI. Lucidra sends masks as PNG files. |

### 2.3 Library

| Sub-feature | Decision | Reason |
|---|---|---|
| Grid, filters, sorting, camera details panel, phone layout | **Move** | Lucidra Phase 3. |
| Smart albums, hand-picked albums, starter albums | **Move** | Lucidra Phase 3/4. Removes `compile_rule` (SQL), album tables and routes. |
| Duplicates (pHash + CLIP ≥ 0.95, keep best) | **Move** | Lucidra Phase 4 (perceptual hash, no AI). SIQE could later offer "near-duplicate by embedding" through the embeddings endpoint, but Lucidra can compute that from the vectors it already stores. |
| Quarantine | **Drop** | Lucidra's trash. SIQE no longer holds a user's library, so nothing to quarantine. |
| Import folder, Temporal Schedule every 60 s | **Drop** for the Library | The 60 s schedule goes. A **watched folder** stays for Flows only, as a file-system watcher that does nothing when idle (2.4). |
| Location removal without re-encoding | **Move** | Lucidra (metadata, not AI). `imaging/metadata.py` GPS stripping stays only as the "strip metadata" option on job outputs. |
| Search by description (CLIP), similar images | **Trim → service** | UI moves to Lucidra. SIQE keeps CLIP as `POST /api/v1/embeddings/{image,text}`; Lucidra stores the vectors and ranks locally (section 5.7). pgvector and the per-photo index in SIQE go. |
| Automatic tags (CLIP zero-shot vocabulary) | **Trim → service** | `POST /api/v1/analyze` with `"tags"`. The vocabulary (`library/vocabulary.py`) stays. |
| People / face counts | **Trim → service** | `POST /api/v1/analyze` with `"faces"`: boxes, landmarks and scores from RetinaFace. **Adjustment:** SIQE has a face *detector* only, no face *recognition* model, so "group photos by person" is not something SIQE can do today. People grouping stays out of S0–S3 (section 9.1, answer 4). |
| Per-image analysis (sharpness, colour, date, GPS) | **Move** | Lucidra's indexer computes these natively; they are not AI. |

### 2.4 Flows

| Sub-feature | Decision | Reason |
|---|---|---|
| Flow documents, catalog, checks, `.flow.json` files | **Keep** | The engine. |
| Batch runs, one item per image, failures isolated, dry runs, run history, zip download | **Keep** | The engine. |
| API keys, `siqe` CLI (`flows list`, `upload`, `run`) | **Keep** | Headless-first. Keys gain scopes in S1. |
| AI blocks: upscale, denoise, deblur, colorize, remove background, restore faces | **Keep** | Core. Add erase (with a mask from a file) and "your own ONNX model" if missing. |
| Edit blocks: resize, crop to a shape, rotate, trim | **Keep** | Cheap libvips steps people need around AI (resize after ×4, crop to 16:9). |
| Edit blocks: adjustments, "your Studio edits", place on canvas, watermark | **Drop** | Adjustments and Studio edits depend on the edit-formula triangle being dropped. Canvas and watermark are not AI and not needed by Lucidra (owner may veto, section 9). |
| Inputs: Library selection, album, rules, everything | **Trim** | Replace with **files**: uploaded inputs, a server folder, or a shared path root (section 5.4). |
| If conditions | **Trim** | Keep conditions computed from the image itself (orientation, size, aspect, faces, tags) through the Python `matches_rule`; drop the SQL compiler and Library-column conditions (date taken, location, sharpness score, album). |
| Finish: Export | **Keep** | To the output folder or as job outputs. |
| Finish: save to Library, tag, add to album, quarantine | **Drop** | No Library. A Lucidra-triggered flow returns outputs; Lucidra files them. |
| Watched folders | **Keep, re-implement** | Today it rides on the Library import schedule and indexer (`flow_trigger` after indexing). Re-implement as a debounced file-system watcher per watching flow (no timer when idle). |
| Visual editor (React Flow) | **Trim** | Keep it: `@xyflow/react` stays in the bundle for Forge anyway, so dropping the Flows canvas saves code (about 2,660 lines in `features/flows/`) but no dependency. Remove the dropped blocks and inputs from it; keep the recipes that still make sense (old photo restoration, blurry photo triage). |
| Recipes: wallpaper, product shots, web gallery | **Trim** | Rewrite without watermark/canvas/Library finishes, or drop. |

### 2.5 Forge

| Sub-feature | Decision | Reason |
|---|---|---|
| Visual model builder, shape checker, fixes, generated PyTorch | **Keep** | Owner's intent. |
| Templates (SIQE Classic, ESPCN, EDSR-lite, …) | **Keep** | |
| Datasets from Library images | **Trim** | **Adjustment:** datasets are cut from Library images today (`siqe/forge/datasets.py`). Replace the source with a folder on the server, an uploaded zip, or a shared path root. Existing datasets keep their crops on disk. |
| Training in GPU chunks with live charts, pause/resume, OOM halving | **Keep** | Make chunks yield to interactive jobs (S1/S4). |
| Publish to AI Lab, ONNX export | **Keep** | Published models appear in `capabilities` and are usable from Lucidra. |

### 2.6 Shell and platform

| Sub-feature | Decision | Reason |
|---|---|---|
| Overview: services, GPU, memory, disk, self-test | **Trim** | Keep GPU, models, queue and self-test. Data arrives only while the page is visible; no 15 s refetch while live. |
| Jobs page | **Keep** | The main page of the slim UI. |
| Command palette, themes, phone layout | **Keep** | Cheap; already built. |
| Update Center | **Keep, off by default?** | It contacts GitHub when the UI asks and the cache is older than 6 h (`updates/service.py`). Lucidra's rule is "no network call the user did not trigger"; aligning SIQE is the owner's call (section 9). |
| Settings → Access (API keys) | **Keep** | Add scopes and "last used". |

### 2.7 Size of the cut (estimate)

| Area | Lines removed (approx.) |
|---|---|
| Frontend: Studio editor, Library pages, Flows Library inputs/finishes | 6,000 to 6,500 of 17,900 |
| Backend: `library/` (except embedder, vocabulary, faces), Library routes and activities, edit and export workflows, edit ops, metadata stripping on originals, album/quarantine code | 3,500 to 4,500 of 20,800 |
| Tests: Library, Studio, shader parity, location removal | about 1,200 |
| Services: Temporal, temporal-schema, PostgreSQL, Caddy (S3) | 4 to 5 containers |

These are estimates from file sizes; the S2 PRs report the real numbers.

---

## 3. Target architecture

### 3.1 Shape

**Headless first.** SIQE is an AI server with a versioned API; the web UI is one client of it, next to Lucidra and the `siqe` CLI.

```mermaid
flowchart LR
  L[Lucidra + lucidra-ext-siqe] -->|HTTPS or localhost, API key| S
  C[siqe CLI, scripts] --> S
  B[Browser: slim web UI] --> S
  subgraph S[siqe serve: one process]
    A[HTTP API v1 + SSE + static web UI]
    Q[Job scheduler: interactive and batch queues]
    D[(SQLite, WAL)]
    A --- Q --- D
  end
  Q -->|one job at a time, pipe| G[GPU worker subprocess: torch, ORT-CUDA]
  Q -->|thread pool| P[CPU work: libvips, ORT-CPU, CLIP]
  S --- F[/data: inputs, outputs, models, checkpoints/]
```

The slim web UI has five pages: **Jobs** (with the before/after viewer), **AI Lab** (run a model on an uploaded image), **Models** (install, add ONNX, remove), **Flows** (trimmed editor, runs) and **Forge**, plus Settings → Access.

### 3.2 Can Temporal, PostgreSQL (and Caddy) go?

There is no Redis or Valkey today (removed with Celery, ADR 0003). The heavy pieces are Temporal and PostgreSQL. After S2, SIQE no longer holds a photo library, so most of what justified them goes away: no per-photo index, no pgvector search, no indexing storms, no 15 workflows.

| Option | Services | Effort | Gains | Loses |
|---|---|---|---|---|
| **A. Keep** | 7 + 2 one-shot | none | nothing | none of the pain goes |
| **B. Temporal dev server** (`temporal server start-dev`, SQLite file) + PostgreSQL | 5 + 1 | small: drop `temporal-schema`, keep all workflow code | one container and the schema job | still two servers, Temporal's idle load, the startup chain |
| **C. PostgreSQL only, own queue** (`FOR UPDATE SKIP LOCKED`, already used by Flows) | 4 | medium: rewrite ~10 workflows as job handlers | Temporal gone | still a database server for one user |
| **D. One process + SQLite** (recommended) | 1 (2 processes inside: server + GPU worker) | medium to large: rewrite ~10 workflows as resumable job handlers, port 7 migrations to a fresh SQLite schema | one container or a plain `uv tool install`; start-up in seconds; zero idle work; no database password; backup = copy `/data` | Temporal's UI and event history (replaced by a `job_events` table and logs); multi-host workers (not needed for one user); `FOR UPDATE SKIP LOCKED` (not needed with one scheduler) |

**Decided (owner, 6 December 2026): D, staged after the trim (S3).** One `siqe serve` process with SQLite in WAL mode, its own durable job queues, SSE for progress, and a GPU subprocess started lazily. Temporal, PostgreSQL, pgvector and Caddy go. **B is the documented fallback only**, used if D slips badly in S3; nobody builds toward B in the meantime.

Why D is safe enough here: durability already lives in SIQE's own code, not in Temporal. A tiled run keeps finished tiles in a memory-mapped file and resumes from the last one (architecture §5.4); Forge resumes exactly from `last.pt` (§5.9); flow items are rows with their own state (§4.6). Temporal currently carries the "which tile was last" in heartbeats; that becomes a column on the job row. What D has to provide is small: a durable `jobs` table with `state`, `queue` (`interactive` | `batch` | `train`), `priority`, `lease_until`, `attempt`, `checkpoint` JSON; a scheduler loop woken by an `asyncio.Event` (no polling); cancellation through a flag the activity checks at each tile, plus killing the GPU subprocess as a last resort; retries with backoff for transient errors; and resume on start-up of anything left `running`.

Why a GPU **subprocess**: torch and CUDA cost hundreds of MB and seconds to import; out-of-memory or a driver fault must not take down the API; and killing the process is the only cancellation that always works. The subprocess starts on the first GPU job and exits after `SIQE_GPU_IDLE_EXIT_MINUTES` (default 10) with nothing to do, so idle RAM stays small. While it lives, it keeps one model warm (as today, §5.6).

SQLite: one writer at a time is fine for one user and one scheduler. Progress stays in memory and is published over SSE; it is written to SQLite only on state changes and at most every 5 s. Vectors are not stored at all (Lucidra stores them).

Caddy: FastAPI serves the built SPA as static files with the same CSP headers (a middleware), so the `web` container goes. Anyone who wants HTTPS on a LAN puts `tailscale serve` or their own reverse proxy in front (section 6).

Docker stays the recommended install (two images: `siqe` CPU and `siqe-cuda`), but D also runs natively (`uv tool install siqe[ai]`), which matters on the owner's Windows 11 PC where Docker GPU passthrough goes through WSL2.

### 3.3 Things that stay as they are

Typed errors with stable dotted codes and a `fix` hint (RFC 9457); the model manifest with URL, size, SHA-256 and licence; commercial-safe licences only; `weights_only=True` loading; header-only admission checks and libvips streaming; tiling and the OOM ladder; Forge's checker/codegen/`GraphNet` agreement (golden rule 14).

---

## 4. Data model after the trim

| Today | After |
|---|---|
| `assets` (uploads, AI results, Library columns, edits, quarantine) | `inputs`: uploaded or referenced files, keyed by SHA-256, with a retention time. No previews unless the web UI asks. |
| `renditions` (exports) | `outputs`: files a job produced, with metadata (model, params, device, seconds, fallbacks), kept for `SIQE_OUTPUT_RETENTION_DAYS` (default 7) or until the client deletes the job. |
| `jobs` + Temporal history | `jobs` (+ `job_events`), the scheduler's own durable state |
| `albums`, `album_assets`, `import_files`, Library columns, `vector(512)` | removed |
| `flows`, `flow_runs`, `flow_run_items` | kept; items point at inputs, not assets |
| `forge_*`, `ai_models`, `api_keys`, `app_settings`, `worker_heartbeats` | kept (`worker_heartbeats` becomes in-memory) |

---

## 5. Lucidra integration contract, v1

This is the server side. Lucidra's side (extension, settings, UI) is in Lucidra's `docs/integrations/siqe.md`. Both documents describe the same contract; if they disagree, fix both in the same pair of PRs.

### 5.1 Principles

1. **Versioned:** everything under `/api/v1/`. The existing `/api/...` routes stay for the web UI until S2 moves it onto v1 too.
2. **Files, not base64.** Images go up as raw request bodies or multipart and come back as file downloads with `Content-Length` and `Range` support. Only small things (vectors, tags, boxes) are JSON.
3. **No busy polling.** Progress comes over Server-Sent Events. Polling is a fallback with server-given backoff.
4. **Idempotent.** Inputs are content-addressed; job creation takes an `Idempotency-Key`.
5. **Never exposed by default.** Binds to `127.0.0.1`. Any other bind requires API keys (section 6).
6. **Stateless for Lucidra's library.** SIQE never keeps a copy of Lucidra's library; inputs and outputs expire.

### 5.2 Authentication

- `Authorization: Bearer siqe_<43 chars>` on every request except `GET /api/v1/health`.
- Keys are created in SIQE (Settings → Access, or `siqe keys create "Lucidra on desktop" --scope run,embed`) and pasted once into Lucidra, which stores them only in the OS keyring.
- **Scopes (new in S1):** `run` (inputs, jobs, outputs), `embed` (embeddings, analyze), `admin` (models install/remove, flows edit, Forge, keys). Lucidra needs `run,embed`. Existing keys get all scopes.
- Keys are stored as SHA-256 hashes (as today), revocable, and show "last used" (new).
- Wrong or missing key: `401 auth.required` / `auth.invalid_key`; missing scope: `403 auth.scope`.

### 5.3 Discovery: health and capabilities

`GET /api/v1/health` (no auth; reveals nothing but liveness):

```json
{ "status": "ok", "api": "v1" }
```

`GET /api/v1/capabilities` (any scope). Lucidra calls it when the user turns the AI server on, when Settings opens, and before the first job of a session; it caches it with the `ETag`.

```json
{
  "server": { "name": "SIQE", "version": "0.3.0", "api_versions": ["v1"], "instance_id": "6b0f…" },
  "devices": [
    { "id": "cuda:0", "kind": "gpu", "name": "NVIDIA GeForce RTX 3090", "vram_mb": 24576, "vram_free_mb": 22100 },
    { "id": "cpu", "kind": "cpu", "name": "AMD Ryzen 9 5900X", "cores": 12, "ram_mb": 32768 }
  ],
  "tasks": [
    {
      "task": "upscale",
      "models": [
        { "id": "realesrgan-x4plus", "name": "Real-ESRGAN x4plus", "version": "sha256:4fa0…", "scale": 4,
          "installed": true, "devices": ["cuda:0", "cpu"], "license": "BSD-3-Clause", "source": "catalog",
          "params": { "restore_faces": { "type": "boolean", "default": false } } },
        { "id": "forge-myxl-v3", "name": "My XL v3", "version": "sha256:9c1d…", "scale": 2,
          "installed": true, "devices": ["cuda:0", "cpu"], "license": "user", "source": "forge" }
      ],
      "default_model": "realesrgan-x4plus"
    },
    { "task": "erase", "inputs": ["image", "mask"], "models": [ { "id": "lama-erase", "installed": true } ] },
    { "task": "embed", "models": [ { "id": "clip-vit-b32", "installed": true, "dims": 512, "input_px": 224 } ] }
  ],
  "analyze": ["tags", "faces"],
  "input_modes": {
    "upload": true,
    "path_roots": [ { "id": "photos", "label": "NAS photos", "read_only": true } ]
  },
  "limits": {
    "max_upload_mb": 2048, "max_input_megapixels": 250, "max_output_megapixels": 1000,
    "max_active_jobs_per_key": 8, "embed_batch_max": 64, "embed_max_side_px": 512
  },
  "events": { "sse": true },
  "retention": { "inputs_hours": 24, "outputs_days": 7 }
}
```

Task ids in v1: `upscale`, `denoise`, `deblur`, `colorize`, `erase`, `background`, `face_restore`, `flow` (run a saved flow), plus `embed` and analysis. A model id is stable; `version` changes when its weights change, so Lucidra can tell results apart.

### 5.4 Inputs: upload or shared path

**Upload** (`run` scope). Before uploading, Lucidra asks whether the server already has the bytes:

```http
HEAD /api/v1/inputs/sha256:9f2c…e1        → 200 (have it) or 404
PUT  /api/v1/inputs/sha256:9f2c…e1
Content-Type: image/jpeg
Content-Length: 8123456
<raw bytes>
```

```json
201 Created
{ "id": "sha256:9f2c…e1", "width": 6000, "height": 4000, "format": "jpeg", "bytes": 8123456,
  "expires_at": "2026-12-07T10:15:00Z" }
```

The server hashes while streaming to disk and refuses with `422 input.hash_mismatch` if the bytes don't match the name. It reads only the header (`imaging.io.inspect`) and returns at once: no previews, no indexing. Masks for `erase` are uploaded the same way (PNG, white = erase).

**Shared path** (only if the server admin configured `SIQE_PATH_ROOTS`, e.g. `photos=/mnt/nas/photos:ro`). Useful when SIQE runs on the same machine or on the NAS that holds the photos, to avoid copying gigabytes:

```json
{ "path": { "root": "photos", "rel": "2025/Aqaba/IMG_2231.HEIC" } }
```

The server resolves the path inside the root, refuses `..`, absolute paths and symlinks that leave the root (`403 input.path_outside_root`), opens it read-only and never writes there. Lucidra maps its own folder to the root id in its settings; SIQE never learns Lucidra's local paths.

### 5.5 Jobs

**Create** (`run` scope):

```http
POST /api/v1/jobs
Idempotency-Key: 0b6c7d1e-4a7e-4c39-9a0e-2f1d1c3d9b10
Content-Type: application/json
```

```json
{
  "task": "upscale",
  "model": "realesrgan-x4plus",
  "input": { "id": "sha256:9f2c…e1" },
  "params": { "restore_faces": true },
  "output": { "format": "png", "strip_metadata": false },
  "priority": "interactive",
  "client": { "name": "lucidra", "version": "0.6.0", "ref": "asset:3b1f…" }
}
```

`model` may be `"auto"` (the task's default). `priority` is `interactive` (a person is waiting: one image in the viewer) or `batch` (Lucidra's background work, flows); interactive jobs always start first and Forge training yields to them at the next step boundary. `client.ref` is opaque to SIQE and echoed back, so Lucidra can match results to assets after a restart. Add `"dry_run": true` to get only the plan.

```json
202 Accepted
Location: /api/v1/jobs/j_01JEXAMPLE7Q
{
  "id": "j_01JEXAMPLE7Q", "state": "queued", "task": "upscale", "model": "realesrgan-x4plus",
  "plan": { "output_width": 24000, "output_height": 16000, "output_megapixels": 384,
            "device": "cuda:0", "tiles": 96, "estimated_seconds": 140, "disk_bytes": 2304000000,
            "warnings": [] },
  "queue_position": 0,
  "links": { "self": "/api/v1/jobs/j_01JEXAMPLE7Q", "events": "/api/v1/jobs/j_01JEXAMPLE7Q/events" }
}
```

Same `Idempotency-Key` and same body within 24 h: the same job comes back (`200`). Same key, different body: `409 idempotency.mismatch`.

**Status:** `GET /api/v1/jobs/{id}` returns the job (states: `queued`, `running`, `succeeded`, `failed`, `cancelled`). `GET /api/v1/jobs?client_ref=…&state=…` lists a key's jobs, so Lucidra can recover after a crash.

**Cancel:** `POST /api/v1/jobs/{id}/cancel` → `202`; the job reaches `cancelled` within 2 s on CPU and GPU (budget, section 8). Cancelling a finished job is a no-op `200`.

**Forget:** `DELETE /api/v1/jobs/{id}` removes the job and its outputs once Lucidra has saved them.

### 5.6 Progress without busy polling

**Server-Sent Events**, one stream per client, open only while the client has active jobs:

```http
GET /api/v1/events?jobs=j_01JEXAMPLE7Q,j_01JEXAMPLE8R
Accept: text/event-stream
```

```text
event: job
id: 1842
data: {"id":"j_01JEXAMPLE7Q","state":"running","progress":0.42,"stage":"tiles 40/96","eta_seconds":81}

event: job
id: 1907
data: {"id":"j_01JEXAMPLE7Q","state":"succeeded","progress":1.0,"outputs":[{"name":"result.png","bytes":512338211}]}

: keep-alive
```

Progress events are coalesced to at most 4 per second per job; a comment line every 15 s keeps proxies from closing the stream. On reconnect, `Last-Event-ID` replays missed events from a short ring buffer, or sends the current state of each job. `GET /api/v1/jobs/{id}/events` is the same stream for one job.

**Polling fallback** (when SSE is blocked by a proxy): `GET /api/v1/jobs/{id}` with `Retry-After` in the response (1 s while running near the end, up to 10 s for queued or long jobs). Clients double their interval from 1 s up to the `Retry-After` value or 10 s, whichever is smaller, and stop polling when no job is active.

### 5.7 Results

`GET /api/v1/jobs/{id}` when `succeeded`:

```json
{
  "id": "j_01JEXAMPLE7Q", "state": "succeeded",
  "outputs": [
    { "name": "result.png", "media_type": "image/png", "bytes": 512338211,
      "sha256": "c41a…", "width": 24000, "height": 16000,
      "href": "/api/v1/jobs/j_01JEXAMPLE7Q/outputs/result.png" }
  ],
  "provenance": { "task": "upscale", "model": "realesrgan-x4plus", "model_version": "sha256:4fa0…",
                  "params": { "restore_faces": true }, "device": "NVIDIA GeForce RTX 3090",
                  "seconds": 131.4, "fallbacks": [], "siqe_version": "0.3.0" },
  "client": { "ref": "asset:3b1f…" },
  "expires_at": "2026-12-13T10:15:00Z"
}
```

`GET …/outputs/result.png` streams the file with `ETag` (the SHA-256) and `Range`, so an interrupted 500 MB download resumes. `provenance` is what Lucidra writes into the new version's sidecar.

### 5.8 Embeddings, tags and faces

Synchronous for small batches (≤ `embed_batch_max` images, each ≤ `embed_max_side_px`); Lucidra sends its existing thumbnails, not originals.

```http
POST /api/v1/embeddings/image
Content-Type: multipart/form-data; boundary=…
(parts: model=clip-vit-b32, normalize=true, files[] = 64 small JPEG/WebP thumbnails, each with filename = Lucidra asset id)
```

```json
{
  "model": "clip-vit-b32", "model_version": "sha256:…", "dims": 512, "encoding": "f32",
  "items": [ { "ref": "3b1f…", "vector": [0.0123, -0.0441, …] }, { "ref": "7c2a…", "error": { "code": "image.unreadable" } } ]
}
```

`"encoding": "f16-b64"` in the request returns each vector as base64 float16 (1 kB instead of ~6 kB of JSON); this is the one place base64 is allowed, because a vector is small.

```http
POST /api/v1/embeddings/text
{ "model": "clip-vit-b32", "texts": ["mountain lake at sunrise"] }
```

Returns the same shape. To rank like SIQE does today (architecture §4.5, "mean tag phrase subtracted"), `GET /api/v1/embeddings/models/clip-vit-b32` returns the `text_bias` vector and the recommended score formula; Lucidra stores it with the model version. When the model version changes, Lucidra re-embeds in the background.

```http
POST /api/v1/analyze
(multipart: want=tags,faces, files[] = thumbnails, max side 1280 for faces)
```

```json
{ "items": [ { "ref": "3b1f…",
               "tags": [ { "tag": "beach", "score": 0.31 }, { "tag": "sunset", "score": 0.27 } ],
               "faces": [ { "box": [0.41, 0.22, 0.12, 0.17], "score": 0.98,
                            "landmarks": [[0.44,0.28],[0.50,0.28],[0.47,0.31],[0.45,0.35],[0.49,0.35]] } ] } ] }
```

Boxes and landmarks are relative to the image (0–1), so Lucidra can send any thumbnail size. Larger batches go through `POST /api/v1/jobs` with `"task": "embed"` and an input list, with the result as a JSON output file.

### 5.9 Errors

Every error is `application/problem+json` (RFC 9457), as SIQE already does:

```json
{
  "type": "urn:siqe:error:gpu.insufficient_memory",
  "title": "Not enough GPU memory",
  "status": 507,
  "code": "gpu.insufficient_memory",
  "detail": "The result needs 6.4 GB on the GPU and 2.1 GB is free.",
  "fix": "Try a ×2 model, or run it on the CPU.",
  "retryable": false,
  "request_id": "r_01JEXAMPLE…"
}
```

Rules: clients branch on `code`, never on `detail`; `retryable: true` means the same request may succeed later (Lucidra backs off: 2 s, 4 s, 8 s … 60 s, honouring `Retry-After`); unknown codes are treated as non-retryable and shown with `title` and `fix`. Codes reuse `docs/robustness.md` (`image.too_large`, `ai.output_too_large`, `model.not_installed`, `disk.full`, …) plus new v1 codes: `auth.scope`, `input.not_found`, `input.expired`, `input.hash_mismatch`, `input.path_outside_root`, `idempotency.mismatch`, `job.not_found`, `limits.too_many_jobs` (429), `server.busy` (503, `Retry-After`), `api.version_unsupported`.

### 5.10 Limits

All limits appear in `capabilities.limits`, so clients check before they upload. Defaults: uploads ≤ `SIQE_MAX_UPLOAD_MB` (2,048), inputs ≤ 250 MP, outputs ≤ 1,000 MP, 8 active jobs per key (`429 limits.too_many_jobs` with `Retry-After`), embedding batches ≤ 64 images ≤ 512 px. Request bodies other than uploads ≤ 1 MB.

### 5.11 Versioning rules

- Within v1, changes are **additive only**: new endpoints, new optional fields, new tasks, models, params with defaults, new error codes. Clients must ignore unknown fields and unknown event types.
- Never within v1: removing or renaming a field, changing a type or unit, making an optional field required, changing a default that alters results.
- A breaking change means `/api/v2/`, served next to v1 for at least two SIQE minor releases and six months. `capabilities.server.api_versions` lists what is served; Lucidra picks the highest it knows.
- The v1 OpenAPI document is committed (`backend/openapi-v1.json`) and a contract test fails CI on a breaking diff (S1).
- Lucidra's extension sends `User-Agent: lucidra-ext-siqe/<version>`; SIQE never changes behaviour on it, it only logs it.

### 5.12 Where SIQE runs, and how Lucidra reaches it

| Setup | How | Notes |
|---|---|---|
| **Same machine** | `http://127.0.0.1:8080`, default bind | Keys still recommended; path roots let SIQE read photos in place. |
| **Home server / NAS** | Bind to the LAN address **with keys required**; better, put it on a tailnet | Plain HTTP on a LAN exposes the key to anyone sniffing; prefer `tailscale serve` (HTTPS) or a reverse proxy with TLS. |
| **VPS** | Keep the bind on `127.0.0.1` and publish only on the tailnet (`tailscale serve --https=443 http://127.0.0.1:8080`); never a public port | GPU VPS cost is the owner's call. Uploads cross the internet: Lucidra shows sizes before sending. |

Never exposed by default: the server refuses to start when bound to a non-loopback address with `SIQE_API_AUTH=off` (new guard, S1), and the docs never show a public-port example.

---

## 6. Phases

Each phase ends with an exit gate. Nothing in a later phase starts before the gate passes, except preparatory reading. Every phase follows `AGENTS.md` (definition of done, typed errors, CHANGELOG).

### S0. Stabilise and measure (first)

Goal: numbers before changes, and the worst crashes fixed.

Tasks:
1. Add `scripts/perf/baseline.sh` (or a `siqe bench` command) that measures, on the owner's PC (CPU) and with `make up-gpu`: cold start from `docker compose up -d` to `/api/health/ready`; per-service idle RSS and CPU after 5 minutes with no jobs and no browser open (`docker stats`); database writes per idle minute (`pg_stat_database.xact_commit` delta); AI Lab click → first progress → result for Real-ESRGAN ×4 on a 1 MP and a 24 MP image; the same while a Forge run trains (verifies suspected cause 1); upload → asset ready for an 8K image (suspected cause 3); erase, deblur and background on CPU (cause 4); job error rate over the integration suite run 5 times. Store numbers in `docs/perf.md` (new).
2. Collect the owner's list of crashes and annoyances (a short questionnaire in the PR), triage into "fix now" vs "goes away with the trim". Fix only what survives the trim.
3. Fix cheap idle waste that survives the trim: no `/api/system` refetch while the socket is live; heartbeats every 60 s when no browser is connected (event-driven while one is); import schedule off when the import folder is empty or `SIQE_IMPORT_SCAN_SECONDS=0` by default.
4. ~~Resolve the repository and registry names~~ **Done 6 December 2026:** everything points at `AmerAlreyahi/super-image-quality-enhancer` and `ghcr.io/ameralreyahi` (section 9.1, answer 1). Existing installs whose `.env` still sets `SIQE_REGISTRY` or `SIQE_UPDATE_REPO` to the old name must update those two lines; the release notes say so.

Deletes: nothing. Migration: none. Risks: measurements on the cloud sandbox are not the owner's PC; the owner runs the script and pastes the output.

Exit gate: `docs/perf.md` has a baseline for every row of section 8; the top crashers have issues or fixes.

### S1. Freeze and API v1

Goal: Lucidra can be built against a stable contract while the trim happens behind it.

Tasks:
1. **Feature freeze**: no new features in Studio, Library or Flows editor; Phase 7 parked.
2. `api/v1/` router: health, capabilities, inputs (HEAD/PUT, shared path roots), jobs (create with idempotency, dry run, get, list, cancel, delete), events (SSE with replay), outputs (Range), embeddings (image, text, model info), analyze (tags, faces).
3. **Inputs decoupled from assets**: AI runs start from an input directly, no previews, no indexing. The web UI keeps using `/api/...` for now.
4. **Two queues**: `interactive` before `batch`; Forge chunks check for waiting interactive work between steps and yield (save checkpoint, re-queue).
5. API key scopes and last-used; refuse non-loopback bind with auth off.
6. Committed `openapi-v1.json`, a breaking-change check in CI, and `tests/contract/` exercising every example in section 5 with a fake model.
7. `siqe` CLI gains `siqe enhance <files> --task upscale --download DIR` on top of v1 (dogfooding).

Deletes: nothing yet. Migration: none (additive). Risks: building v1 on Temporal first and then moving it in S3 is double work; keep v1 handlers thin (call a `jobs.service` layer) so S3 swaps the layer below, not the API.

Exit gate: contract tests green in CI; a curl walkthrough of section 5 works against `make up`; AI Lab click on an idle GPU with Forge training starts within 5 s (was minutes, if S0 confirms cause 1).

### S2. Trim Library and Studio (flags first, then delete)

Goal: the product is the AI server; Lucidra owns photos.

Tasks:
1. `SIQE_LEGACY_WORKSPACES=on|off` (default **on** in the first release of S2, **off** in the next): hides Studio editor, Library, Flows Library inputs and finishes, and stops the indexer and import schedule.
2. Move shared frontend pieces (uploads, `useJob`, Filmstrip) from `features/studio/` to `src/lib/`; AI Lab uploads create inputs.
3. **No export tool** (owner, 6 December 2026, section 9.1 answer 6). Existing installs simply lose Library and Studio state (edit documents, albums, smart albums, tags, quarantine flags, AI results stored as Library assets) when those parts are removed, including the copies of uploads kept in SIQE's media store. Files in the user's own folders are not touched (the import folder is mounted read-only). The flags-off release and the deletion release carry a **release note warning** at the top of their CHANGELOG entry and GitHub release notes, which the Update Center already displays: "This release removes the Library and the Studio editor. Their albums, tags and edits are deleted. Download any AI results you want to keep first."
4. Forge datasets from a folder, a zip upload or a path root.
5. Flows: file inputs, watched folders on a debounced file-system watcher, drop the blocks in 2.4.
6. Next release: delete the code (section 2.7), Alembic migration dropping Library columns and tables, retire golden rules 8 and 9 and the SQL half of rule 10 in `AGENTS.md`, update `architecture.md` and the gallery.

Deletes: Studio editor, Library UI and backend (except embedder, vocabulary, faces), `ExportWorkflow`, `RemoveLocationWorkflow`, `ImportFolderWorkflow`, `LibraryIndexWorkflow`, edit ops and parity fixture, quarantine, albums.

Migration: none for Library and Studio data, which is lost by design (task 3); Forge datasets and published models are untouched; flows referencing dropped blocks are flagged with a per-block problem ("This block was removed in 0.4; delete it or export with 0.3").

Risks: a user who missed the warning loses edits and albums (accepted by the owner; mitigation: release note warning and the Update Center notice); hidden coupling (Forge and Flows import Library code, verified for the frontend) causes breakage (mitigation: flags release first, e2e suite with flags off).

Exit gate: flags-off release passes the full e2e suite; the release note warning is in the CHANGELOG draft; frontend and backend line counts and image sizes recorded.

### S3. Simplify infrastructure

Goal: option D of section 3.2 (decided).

Tasks:
1. `siqe.jobs.scheduler`: durable SQLite job table, queues, leases, retries, cancellation, resume on start; event bus in-process → SSE and the web UI.
2. Port the remaining workflows (AI run, model install/import, flow run/item, Forge dataset/train/publish/export, self-test) to job handlers; keep their activities as plain functions.
3. GPU worker subprocess with lazy start and idle exit; one model warm.
4. FastAPI serves the SPA with the CSP middleware; WebSocket replaced by SSE in the web UI.
5. `siqe migrate-db --from postgresql://…` copies flows, flow runs, Forge projects/datasets/runs/metrics, models and API keys into SQLite; the compose file for the old stack stays one release as `compose.legacy.yaml`.
6. One image per flavour (`siqe`, `siqe-cuda`), `compose.yaml` with one service, `uv tool install` instructions for Windows.

Deletes: Temporal, `temporal-schema`, `temporal-ui`, PostgreSQL, pgvector, Caddy, `orchestration/`, `workflows/`, `events/` LISTEN/NOTIFY, golden rule 1 (deterministic workflows) replaced by a rule on resumable handlers.

Migration: `migrate-db` as above, tested on a copy of real data; rollback = keep the old volumes and `compose.legacy.yaml`.

Risks: the rewrite loses a resilience case Temporal handled (worker crash mid-tile, retry storm). Mitigation: port `tests/integration/test_robustness.py` and add kill-the-GPU-worker tests before deleting Temporal. Fallback, only if D slips badly: option B (write to the owner first, AGENTS.md).

Exit gate: S0 baseline vs now for every row of section 8, all budgets met or explained; the robustness suite passes; `docker compose up` cold start measured.

### S4. Performance

Goal: make the GPU earn its keep.

Tasks (each with before/after numbers):
1. ONNX Runtime with the CUDA execution provider for ISNet, LaMa, NAFNet and user ONNX models when a GPU is present (CPU stays the fallback).
2. Evaluate TensorRT (via ORT's TensorRT provider) and `torch.compile`/half precision for the most used upscalers; adopt only where the speed-up is ≥ 1.5× and results match within tolerance.
3. Model warm pool: keep the last N models resident within a VRAM budget instead of one.
4. Tiling: overlap decode, inference and encode (pipeline tiles across CPU and GPU), and batch embeddings on the GPU.
5. Embeddings throughput for first-time Lucidra indexing (100k thumbnails): measure and tune.

Deletes: nothing. Risks: TensorRT engine builds are slow and GPU-specific; cache them per GPU and model version.

Exit gate: per-model throughput table in `docs/perf.md` for CPU and RTX 3090; no regression elsewhere.

### S5. Lucidra extension GA

Goal: Lucidra's `lucidra-ext-siqe` (Lucidra Phase 6) works end to end against SIQE.

Tasks: joint test plan (Lucidra repo `docs/integrations/siqe.md`); a SIQE test fixture mode (`SIQE_FAKE_MODELS=1`) that Lucidra's CI can run in a container to test the extension without weights or a GPU; documented setups for localhost, home server and VPS over Tailscale; compatibility matrix (Lucidra version × SIQE API version).

Depends on: Lucidra reaching its Phase 6 (extensions). Until then, S1–S4 are tested with the CLI and contract tests.

Exit gate: on the owner's Windows 11 and Ubuntu machines, "Enhance…" in Lucidra produces a version next to the original, cancel works, the server-down case shows a clear message, and semantic search over a test library returns results.

---

## 7. What happens to Phase 7 (model packages)

Parked, not cancelled. Text-to-image and image editing with a prompt fit "AI engine" well (Lucidra's plan lists `image.generate`), but they add 15 to 60 GB packages and a new workflow type on top of a stack that is being trimmed. Revisit after S3, re-using the S3 job handlers; [phase7-model-packages.md](phase7-model-packages.md) and ADR 0010 stay as they are (proposed).

---

## 8. Budgets for the AI server

Budgets are gates once S0 has a baseline: a PR that makes a measured number worse needs a reason the owner accepts. "Today" is filled in by S0.

| Metric | Today | Target (after S3) |
|---|---|---|
| Cold start to `/api/v1/health` ready (no models loaded) | not measured; CI allows 300 s | ≤ 3 s native, ≤ 10 s in Docker |
| Idle RAM, no jobs, no browser, after 5 min | not measured; memory caps add up to about 19.8 GB across services | ≤ 250 MB (GPU worker not running) |
| Idle CPU | not measured; heartbeats every 10 s, 60 s import schedule | ~0 %: no timers when idle, no DB writes per idle minute |
| Idle network | Update Center on UI request | none |
| Queue latency: submit → running, idle server, model warm | ~1 s measured in P0 (architecture §3.3) | ≤ 100 ms |
| Interactive job start while Forge trains or a batch runs | suspected up to ~3 min | ≤ 5 s |
| Model cold load (Real-ESRGAN x4plus on GPU) | not measured | measure; report in capabilities |
| Input upload accept (24 MP JPEG, server side, after bytes arrive) | upload + previews + pyramid (3–9 s for 8K, §5.12) | ≤ 200 ms (hash while streaming, header check only) |
| Cancel → `cancelled` | ≤ heartbeat throttle (2 s on GPU) | ≤ 2 s CPU and GPU |
| Text embedding (warm) | ~15 ms repeated, ~0.1 s new (§5.12) | ≤ 50 ms |
| Image embeddings, CPU 4 cores / RTX 3090 | not measured | measure (S0), then targets in `docs/perf.md` |
| SSE progress events per job | n/a | ≤ 4/s |
| Docker images | api 537 MB, ai 9.3 GB, web 94 MB | `siqe` ≤ 600 MB, `siqe-cuda` ≤ 9.5 GB, then reduce |

Per-model throughput to measure in S0 and track (output megapixels per second, CPU and RTX 3090, 1 MP and 24 MP inputs): Real-ESRGAN x4plus, x2plus, General v3; SwinIR-M ×4; SIQE Classic; SCUNet; NAFNet; LaMa (per 512 px region); ISNet; GFPGAN (per face); colorizer; CLIP image embeddings (images per second at 224 px). Known today: Real-ESRGAN General v3 ×4 on 1 MP takes about 25 s on CPU (README, Hardware).

---

## 9. Questions for the owner

### 9.1 Answered (6 December 2026)

1. **Repository and registry names: rename everything to `AmerAlreyahi`.** Done in the same branch as this update: `compose.yaml` and `.env.example` image names (`ghcr.io/ameralreyahi/…`, lowercase as GHCR requires), the Update Center default (`SIQE_UPDATE_REPO=AmerAlreyahi/super-image-quality-enhancer`, `siqe/core/config.py`), the CI image scan, the model manifest links, README badges and clone instructions, docs and frontend test fixtures. The only remaining mention of the old account name (`AmerZuher`) is inside `docs/research/resolution-revolution.pdf`, a historical research document whose embedded links point at a pinned commit of the old repository; it is left as it is. Existing installs with the old name in `.env` must update `SIQE_REGISTRY` and `SIQE_UPDATE_REPO`.
2. **Infrastructure: option D.** One `siqe serve` process with SQLite (WAL), its own durable job queues, SSE and a lazily started GPU subprocess. Temporal, PostgreSQL/pgvector and Caddy are dropped in S3. Option B is the documented fallback only (section 3.2, ADR 0014).
4. **Face recognition and people grouping.** The owner asked whether non-commercially licensed weights (InsightFace/ArcFace) are acceptable for an open-source app. They are not, by default: *open source is not the same as non-commercial*. SIQE is MIT and Lucidra is GPL; both licences allow commercial use, and bundling or silently downloading weights that forbid it would put every user and redistributor in breach without knowing it. Rules:
   - NC-licensed recognition weights are **never bundled** in an image or package and **never downloaded automatically** or by default.
   - They are acceptable only as an **explicit, user-initiated optional download** that shows the licence and requires the user to accept it ("personal, non-commercial use"), and they stay **out of default builds**. Today the model catalog accepts only commercially usable licences (`COMMERCIAL_SAFE` in `siqe/ai/manifest.py`, enforced by a unit test), so such a model would need a separate, clearly marked opt-in catalog section; that is designed only when people grouping is scheduled.
   - **Preferred long-term:** a permissively licensed recognition model (research task in S4) or one trained in Forge on a dataset whose licence is clean.
   - **People grouping stays out of S0–S3.** Face *detection* (`/api/v1/analyze` with `"faces"`) is unaffected.
6. **Existing data: no export tool.** There is no real Library data worth migrating. S2 ships no export or migration tool for Library and Studio data; existing installs simply lose that state when those parts are removed, with a release note warning (section 6, S2 task 3). This does not change `siqe migrate-db` in S3, which moves Flows, Forge, models and API keys from PostgreSQL to SQLite; whether to keep that tool is a question for S3 (below).

### 9.2 Still open

3. **Flows edit blocks:** drop watermark and place-on-canvas, or keep them for your own batch work?
5. **Update Center:** keep the GitHub check on UI request, or make it opt-in like Lucidra's network rule?
7. **VPS:** do you plan a GPU VPS? It changes how much S4 should optimise uploads (resumable uploads, downscaled inputs for preview runs).
8. **Web UI scope:** keep AI Lab's single-image page in the web UI, or make the web UI Jobs + Models + Flows + Forge only and leave single-image work to Lucidra and the CLI?
9. **`siqe migrate-db` (S3 task 5):** given answer 6, is there Flows or Forge data on your install worth copying from PostgreSQL to SQLite, or can S3 start from an empty database too?
