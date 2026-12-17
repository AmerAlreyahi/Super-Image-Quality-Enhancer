# Changelog

User-facing changes to SIQE Studio. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/). When you publish a GitHub release, copy its section here into the release notes; they appear in the app's Update Center.

## [Unreleased]

> **Breaking change — Library & Studio removal (S2):** This release removes the Library and the Studio editor. Their albums, tags and edits are deleted (`0009` migration), so download any AI results you want to keep before upgrading.

### Added

- **Visual design parity, familiar UX behaviors, and Tauri 2 desktop runtime wiring:** aligned Flows (`yes`/`no` ports, readable rule summaries, left-to-right orthogonal layout), Model Designer (left-to-right node layout without overlap, separated skip handles), Home recent results, Results duration formatting, and Enhance comparison/gold primary action with Ground Station specs; added toast notifications (`Toast`), `Ctrl/Cmd+,` & Command Palette quick actions/arrow navigation, canvas `Ctrl/Cmd+Z` / `Ctrl+Shift+Z` / `Delete` shortcuts, Enhance clipboard image paste (`Ctrl/Cmd+V`) and hold-`\` peek original, Results double-click to Enhance, and shared `ConfirmDialog` deletion confirmations; wired Tauri 2 desktop runtime commands (`get_server_connection`, `restart_server`, `update_tray_status`, `notify_job_finished`), OS keyring API key management in Desktop settings, dynamic API/SSE/upload base URL + Bearer auth forwarding, and live job completion notifications.

- **Ground Station UI, Tauri 2 desktop app scaffold & runtime APIs:** rebuilt the frontend into the Ground Station app shell (`Home`, `Enhance`, `Jobs & Results`, `Flows`, `Model designer`, `Training`, `Datasets`, `Models`, modal `Settings`, and `/kit`) plus `desktop/` Tauri 2 shell and `.github/workflows/desktop.yml`; added persistent `GET`/`PATCH /api/settings` (with `needs_restart` flags), Flows **Erase region** and **Your own ONNX** blocks plus the active watched-folder scanner, Connected Apps scopes & HMAC-signed finish webhooks (`X-SIQE-Signature`), job `origin` labels and `?asset_id=` / `GET /api/jobs/{id}/events` endpoints, and throttled per-model download progress over SSE.

- **Backend security, durability & query hardening:** enforced `admin` scope on `/api/keys`, added sliding-window failed sign-in rate limiting (`429 auth.rate_limited`) and HTTPS-aware sign-out cookies, made Forge dataset/run deletes commit before removing directories, cleaned failed ONNX upload staging files/dirs, added cooperative cancel hooks on scheduler shutdown, handled concurrent `PUT /api/v1/inputs` and update-cache inserts cleanly, checked disk space and buffered `.zip` uploads off the event loop, purged expired `/api/v1` inputs and orphaned dataset zips on startup and every 6 hours, memoized Forge templates, eliminated N+1 queries in `/api/flows` and `/api/forge/projects`, and offloaded remaining filesystem checks from the event loop.
- **`SIQE_FAKE_MODELS=1` fixture mode & Lucidra guide:** added deterministic synthetic inference/embeddings/analyze outputs (`SIQE_FAKE_MODELS=1`) so Lucidra CI tests the full `/api/v1/` contract without GPUs or downloaded weights, documented in `docs/integrations/README.md`.
- **Performance optimizations (S4):** enabled ONNX Runtime `CUDAExecutionProvider` (plus opt-in `SIQE_ORT_TENSORRT`) with CPU fallback for ISNet/LaMa/NAFNet/user ONNX models, added bounded LRU warm PyTorch model pooling (`SIQE_WARM_MODEL_POOL_SIZE`), opt-in `SIQE_TORCH_COMPILE`, and 1-worker pipelined tile prefetching (`33.6%` faster / `1.51×` overlapped CPU throughput).
- **Single-process Option D architecture & SQLite WAL (`siqe serve`):** replaced Temporal, PostgreSQL + pgvector, Caddy, and WebSockets with one `siqe serve` process using SQLite in WAL mode, an in-process priority job scheduler, Server-Sent Events (`/api/events/stream`), built-in SPA serving with CSP headers, and a lazy GPU worker subprocess (`SIQE_GPU_IDLE_EXIT_MINUTES`). Reduced Docker stack from 7+2 containers to 1 (`siqe` / `siqe-cuda`), cold start from `18.23 s → 5.43 s` (3.36×), idle RAM from `912.4 MiB → 168.2 MiB` (5.42×), and idle DB writes to zero. Added `siqe migrate-db --from postgresql://...` and preserved `compose.legacy.yaml` for one release.
- **Centered TopBar search & smooth UI motions:** centered the command palette search trigger in `TopBar` and added lightweight CSS transitions across modals, drawers, navigation, and workspace switches (respecting `prefers-reduced-motion`).
- **Floating UI & Settings modal:** updated the web interface with floating widgets, soft rounded edges everywhere, and a centered Settings modal with a soft blurred backdrop.
- **Folder & `.zip` Forge datasets, folder Flow runs:** Forge datasets now build directly from folders inside `SIQE_PATH_ROOTS` or uploaded `.zip` archives (`POST /api/forge/datasets/upload-zip`); Flows now run directly on `SIQE_PATH_ROOTS` folders and flag legacy Library blocks removed in 0.4.

- **Versioned `/api/v1/` server contract & `siqe enhance` CLI:** added `/api/v1/health`, `ETag`-cached `/api/v1/capabilities`, content-addressed `HEAD`/`PUT /api/v1/inputs/sha256:…` (and `SIQE_PATH_ROOTS` read-only shared paths), idempotent `/api/v1/jobs` with `dry_run`, interactive priority, `Range`-resumable output downloads, coalesced Server-Sent Events (`/api/v1/events`) with `Last-Event-ID` replay, CLIP `/api/v1/embeddings/*` + `/api/v1/analyze`, frozen `backend/openapi-v1.json`, and `siqe enhance <files> --task upscale --download DIR`.
- **Erase objects:** paint over what you don't want (a post, a passer-by, a sensor spot) in AI Lab and it is filled in from its surroundings. Only the painted areas change. Uses LaMa (Apache-2.0) on the CPU, about 10 seconds per area.
- **Colorize black and white photos** with the SIGGRAPH 2017 colorizer (BSD-2-Clause). Every detail of the photo is kept; only colour is added. Also a block in Flows.
- **Deblur** slightly blurred or shaken photos with NAFNet (MIT). Runs on the CPU at any size; the plan tells you when it will take minutes. Also a block in Flows.
- **Add your own ONNX models** in AI Lab → Models. Each file is checked by running it on test images, which finds its scale, the image sizes it accepts and its speed on your computer. Files it can't run are refused with a reason and how to re-export them. Added models work in AI Lab and Flows on the CPU, tiled at any image size, and can be removed again.
- **Export Forge models to ONNX:** one click on a training run exports its best checkpoint, checks the file against PyTorch, and offers it as a download that works with any batch and image size the model accepts. You can add it straight back as your own model, or use it in other apps.

- **Forge is here: design, train and publish your own models.** Start from SIQE Classic, ESPCN, EDSR-lite, a bicubic-plus-detail ×4 model or a U-Net denoiser, or from just an input and an output, and change it block by block: convolutions, residual and residual dense blocks, channel attention, add and concat, depth-to-space, resize, down and up.
- **Checked as you draw:** every link shows its channels and size, and the model's parameters, compute and training memory update as you go. Blocks that can't work turn red and say why, usually with a one-click fix.
- **Read the code:** the Code tab shows the plain PyTorch module your design compiles to, ready to copy or download. Trained weights load straight into it.
- **Datasets from your Library:** cut training crops from selected images, an album, rules or everything. Training damages each crop differently every time (blur, downscaling, noise and JPEG, each with a range you choose), and a preview shows exactly what the model will learn to undo.
- **Train with live charts:** loss and PSNR on held-out photos (against bicubic) stream in as it learns, with a side-by-side sample from the best checkpoint. Pause, resume or stop at any time; training runs in short chunks so your other AI jobs still get their turn, and picks up exactly where it left off after a restart. If the GPU runs out of memory the batch shrinks automatically; if training becomes unstable it slows down and tells you.
- **Publish to AI Lab:** the best checkpoint is scored on your held-out photos and added to AI Lab as a new version, with a "Trained in Forge" badge and its score. Use it like any other model in AI Lab and Flows, or download its weights.

- **Flows are here.** Chain blocks on a canvas to automate what you repeat: sort images with **If** (orientation, size, tags, faces, anything a smart album can use), edit them (adjustments, your Studio edits, resize, crop to a shape, rotate, trim, place on a canvas, watermark), enhance them with AI (upscale, denoise, remove background, restore faces), then export, save to the Library, tag, add to an album or quarantine.
- **Five recipes to start from:** wallpaper pipeline, product shots, web gallery, old photo restoration and blurry photo triage. Flows save as you edit, and blocks that need fixing turn red and say why.
- **Run on what you choose:** the images selected in the Library ("Run a flow" in the selection bar), an album, a set of rules, or everything. A **dry run** tries a flow on 10 images first and only pretends to change your Library.
- **Batches that keep going:** each image runs on its own, so one broken file never stops the rest. Every image shows its steps, timings, exported files and any error with a fix; each block on the canvas shows how many images went through it last time. Download a run's files as one zip.
- **Watched folders:** a flow can run on new images as they arrive in a folder inside the import folder.
- **API keys and sign-in:** set `SIQE_API_AUTH=keys` and every browser and script needs a key. Create and revoke keys in **Settings → Access**, or with `siqe keys create` where the app runs.
- **The `siqe` command** lists flows, uploads images and runs a flow (by name or from a `.flow.json` file) on files from your computer, then saves the results: `siqe run "Web gallery" ./photos --download ./out`.
- **People in the Library:** faces are counted in every image (only the number is kept) once the face restoration model is installed. Filter with **People**, or use the new **Faces** rule in smart albums and flows.
- New settings: `SIQE_OUTPUT_PATH`, `SIQE_FLOW_CONCURRENCY` and `SIQE_API_AUTH`. `make env` now also creates the `output` folder.

- **The Library is here.** Every image you add is analysed in the background: sharpness, main colour, the date it was taken and where, and a fingerprint for finding copies.
- **Search by describing a photo** ("mountain lake at sunrise"), **find similar images**, and **automatic tags**, after a one-click download of the CLIP search model (578 MB, MIT, runs on the CPU). Without it, the search box matches file names and tags.
- **Duplicates:** resized, recompressed and lightly edited copies are grouped, and the best copy (largest, sharpest, least compressed) is marked to keep. Keep the best of one group or all of them, or mark them as not duplicates.
- **Quarantine:** removing images moves them to quarantine first, hidden from Studio and AI Lab until you restore them or delete them for good.
- **Albums:** smart albums fill themselves from rules (orientation, size, aspect, colour, tags, sharpness, location, date, file name, import folder); hand-picked albums hold what you choose. Any set of filters can be saved as a smart album. Four starter albums are included.
- **Filters** for orientation, low resolution, blur, location, AI results, colour and your most common tags, plus sorting by date added, date taken, name, size, resolution or sharpness.
- **Camera details and location:** see camera, lens, exposure and where a photo was taken, and **remove the location** from originals without re-encoding: the pixels and other camera data stay exactly as they were, and the original waits in quarantine.
- **Import folder:** copy images into the `import` folder (set by `SIQE_IMPORT_PATH`) and they're added within a minute. Files still being copied wait until they're finished, and the originals are never changed.
- Select several images with Ctrl-click or Shift-click (or Ctrl A) to tag them, add them to an album, remove their location or quarantine them together. The Library works on a phone too.
- New settings: `SIQE_IMPORT_PATH`, `SIQE_IMPORT_SCAN_SECONDS` and `SIQE_IMPORT_SETTLE_SECONDS`.

- **AI Lab is here.** Upscale ×2, ×3 or ×4, remove noise, cut out the subject, or restore faces. Every result becomes a new image linked to its original, which never changes.
- **Model library:** seven commercial-safe models download with one click from their authors' GitHub releases, are checked against a published checksum, and can be removed again. Interrupted downloads pick up where they stopped.
- **SIQE Classic is back:** the original Super Image Quality Enhancer model, ported from its Keras weights.
- **Face restoration** with GFPGAN, on its own or as an option when upscaling.
- **See the plan before you run:** result size, GPU or CPU, tiles, memory and disk, with warnings when something won't fit.
- **Any size, any GPU:** images are processed in tiles that fit your GPU's memory, measured on the first run. If memory still runs out, the run steps down (smaller batches, smaller tiles, then the CPU) instead of failing, and tells you.
- **Full-resolution compare** of an original and its result: a split divider or synced side-by-side view, zoomable down to single pixels.
- AI results open in Studio for editing and export like any other image, and carry an AI badge.
- New setting `SIQE_MAX_OUTPUT_MEGAPIXELS` (default 1000) caps the size of AI results.

- **Studio is here.** Upload images by dropping them anywhere on the page or with Add images; each one gets a thumbnail, a preview and full-resolution zoom tiles. The same file uploaded twice is recognised and opened instead of stored again.
- **Live editing:** exposure, contrast, highlights, shadows, whites, blacks, temperature, tint, vibrance, saturation, black and white, sharpen and vignette, previewed instantly on your graphics card. Your original file is never changed.
- **Edit stack and history:** switch any adjustment off or remove it, undo and redo (Ctrl Z, Ctrl Shift Z), or jump back to any step. Edits save automatically.
- **Crop, rotate and flip** with draggable handles and aspect presets (1:1, 3:2, 4:3, 16:9, 4:5, 9:16 or the original shape).
- **Compare** your edit with the original: split view with a draggable divider, side by side, or a difference view. Hold `\` to see the original.
- **Histogram** with warnings when shadows or highlights are clipped.
- **Export** to JPEG, PNG, WebP, AVIF or TIFF at full resolution, with a longest-side limit and an optional target file size. Camera data and GPS location are removed by default. Exports show live progress, can be cancelled, and stay available to download.
- **Inspect** (press `I`) opens the original at full resolution with smooth zoom, down to single pixels.
- New setting `SIQE_MAX_UPLOAD_MB` (default 2048) caps the size of one upload.

### Changed

- **Interactive AI jobs no longer wait behind Forge training:** active Forge training chunks yield at the next step boundary (saving their checkpoint) whenever an interactive AI job is waiting, cutting CPU contention wait from 186.5 s to 30.2 s (6.2× faster, mostly CPU model load).
- **Scoped API keys & bind guard:** `siqe keys create` accepts `--scope run,embed,admin`, and the server refuses to start on a non-loopback `SIQE_BIND` with `SIQE_API_AUTH=off`.
- **Lower idle background work:** the web app no longer polls `/api/system` while the live WebSocket stream is open, worker heartbeats default to every 60 seconds (`SIQE_WORKER_HEARTBEAT_SECONDS=60`, down from 10 s), and automatic import-folder polling defaults to off (`SIQE_IMPORT_SCAN_SECONDS=0`; "Check now" still works, or set e.g. `60` to re-enable periodic scans).
- The app shows the SIQE crystal logo at the top left and on the sign-in screen.
- Big AVIF exports are about three times faster (an 8K image: 18 seconds instead of 52), for files about 15% larger. Exports with a target size on large images are quicker too.
- The free disk space SIQE Studio keeps in reserve is capped at 20 GB, so large drives aren't held back, and the "not enough disk" message explains the reserve.
- The app's first load is about a quarter smaller.
- The Overview marks Studio as ready; the other workspaces still describe what's coming.
- The API's default memory cap (`SIQE_API_MEMORY`) is now 1.5 GB, to hold the search model.

### Fixed

- A damaged or truncated image now fails with a clear "can't read this image" message instead of a bare "Error".
- Unexpected failures and timeouts show a stable error with a hint instead of internal details.

- Some interface text could fall back to a system font, because small font files were blocked by the app's security policy.

## [0.1.0] - Foundation

The first version of the rebuilt platform. It replaces the original Super Image Quality Enhancer app, and absorbs the ideas from Image-modifier and Image-Modifier-.

### Added

- **Overview:** live health of every service, the GPU (name, video memory, temperature, utilisation), memory and disk, updated every few seconds.
- **System self-test:** sends a job through the whole pipeline and benchmarks your hardware (image engine speed and GPU throughput), with live progress and cancel.
- **Update Center:** the version button in the top bar tells you when a new release is out and shows its release notes and the command to update.
- **Jobs page** with live progress for everything that runs.
- **Command palette** (Ctrl K) for pages, actions and theme.
- Dark and light themes, and a layout that works on a phone.
- Previews of the five workspaces (Studio, AI Lab, Library, Flows, Forge) describing what each phase brings.
- One-command install with Docker Compose, CPU by default, NVIDIA GPU with `make up-gpu`.

### Changed

- The old TensorFlow app, Next.js frontend and notebook have been removed. Your original model returns as "SIQE Classic" in the AI Lab phase. The old code remains in git history.
