<div align="center">

<img src="docs/brand/siqe-logo.png" alt="SIQE crystal logo" width="96" />

# SIQE Studio

**Enhance, edit, organise and automate your images, and design and train the AI models that do it.**
Self-hosted. One command to run. Your GPU, your files, your models.

[![CI](https://github.com/AmerAlreyahi/super-image-quality-enhancer/actions/workflows/ci.yml/badge.svg)](https://github.com/AmerAlreyahi/super-image-quality-enhancer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-f5bd45.svg)](LICENSE)
![Python 3.12](https://img.shields.io/badge/python-3.12-4dcbf3.svg)
![React 19](https://img.shields.io/badge/react-19-4dcbf3.svg)
![Docker Compose](https://img.shields.io/badge/docker-compose-4dcbf3.svg)

<img src="gallery/overview-dark.png" alt="SIQE Studio Overview: services, GPU, memory and disk health, the system self-test with a throughput chart, recent jobs, and the five workspaces" width="100%" />

</div>

> [!NOTE]
> **SIQE Studio (`0.4.x`)** runs as a single self-hosted server (`siqe serve`, SQLite WAL, in-process scheduler + lazy GPU subprocess, SSE events) with a Ground Station desktop/web UI and a stable `/api/v1/` integration API any app can use (starting with [Nyra](https://github.com/AmerAlreyahi/nyra)). Plan: [docs/plan/ai-focus.md](docs/plan/ai-focus.md) · integration guide: [docs/integrations/README.md](docs/integrations/README.md).

---

## Contents

[What it is](#what-it-is) · [Screenshots](#screenshots) · [Quick start](#quick-start) · [Updating](#updating) · [Hardware](#hardware) · [Configuration](#configuration) · [Automation](#automation-flows-api-and-cli) · [How it works](#how-it-works) · [Development](#development) · [Releasing](#releasing) · [Troubleshooting](#troubleshooting) · [Roadmap](#roadmap) · [Heritage and credits](#heritage-and-credits)

## What it is

SIQE Studio brings the **Super Image Quality Enhancer** research model together with modern upscaling, restoration, automation, and neural architecture design:

| Workspace | What it does |
|---|---|
| **Home** | Live server health, active queue status, recent outputs, GPU/CPU self-test benchmark, and quick-start links. |
| **Enhance** | Upscale ×2/×3/×4 with tiled inference, restore faces, remove backgrounds, denoise, deblur, colorize black-and-white photos, erase painted regions, run custom ONNX models, inspect memory/tile plans upfront, and compare before/after at full resolution. Includes **SIQE Classic**, the original model. |
| **Jobs & Results** | Filterable job queue (`Table`, `List`, `Grid`, `Board`), batch downloads, failure diagnostics with fix hints, connected-app origins, and per-job lifecycle logs. |
| **Flows** | Visual node-canvas pipelines for folders and watched directories (`input`, `If` rules, edits, AI blocks including **Erase region** and **Your own ONNX**, exports, zip downloads, and dry runs). |
| **Model designer / Training / Datasets** | Draw super-resolution or denoising networks with live shape checking (`graph.py` / `GraphNet`) and PyTorch code generation, build folder or `.zip` datasets with tunable degradation chains, train in interruptible GPU chunks with live loss/PSNR curves, publish to Enhance/Models, or export verified ONNX files. |
| **Models** | Download commercial-safe weights from GitHub releases with SHA-256 verification and live SSE progress, or upload your own ONNX models with automated shape probing. |

Built for real hardware limits: images are planned before processing, large ones are tiled and streamed, and running out of GPU memory steps down gracefully instead of crashing. See [docs/robustness.md](docs/robustness.md).

## Screenshots

<img src="gallery/overview-dark.png" alt="Home overview in dark theme showing system KPIs, active queue, and recent results" width="100%" />

| | |
|---|---|
| <img src="gallery/overview-light.png" alt="Home overview in light theme" /> | <img src="gallery/ailab-compare.png" alt="Enhance workspace with image preview, model task bar, and run plan" /> |
| Home overview, light theme | Enhance: preview, task bar, and run plan |
| <img src="gallery/jobs.png" alt="Jobs & Results table and details drawer" /> | <img src="gallery/ailab-models.png" alt="Models catalog with commercial-safe weights and ONNX upload" /> |
| Jobs & Results with origin labels | Models: catalog & custom ONNX weights |
| <img src="gallery/flows-editor.png" alt="Flows node canvas editor with block palette and inspector" /> | <img src="gallery/flows-light.png" alt="Flows node canvas in light theme" /> |
| Flows: chain blocks & branch with If | Flows, light theme |
| <img src="gallery/forge-design.png" alt="Model designer canvas with shape checks" /> | <img src="gallery/forge-train.png" alt="Forge training workspace with metrics chart and event log" /> |
| Model designer: live shape checks | Training: live metrics & event log |
| <img src="gallery/forge-data.png" alt="Forge dataset builder in light theme" /> | <img src="gallery/settings.png" alt="Settings dialog modal with runtime engine options and connected apps" /> |
| Datasets: folder & zip preparation | Settings modal: runtime options & connected apps |

<p align="center"><img src="gallery/overview-phone.png" alt="Home overview at phone width with bottom drawer toggle" width="240" /> &nbsp; <img src="gallery/command-palette.png" alt="Command palette (Ctrl K) over Home" width="480" /></p>

All screenshots are regenerated with `make gallery`.

## Quick start

**You need:** Docker with Compose v2 (Docker Desktop on Windows or macOS, Docker Engine on Linux), about 12 GB of free disk for the images, and optionally an NVIDIA GPU.

```bash
git clone https://github.com/AmerAlreyahi/super-image-quality-enhancer.git
cd super-image-quality-enhancer
make up          # CPU
make up-gpu      # or: with your NVIDIA GPU
```

Open **http://localhost:8080** and press **Run self-test** on the Overview. In about a second it confirms every service works and benchmarks your hardware.

Then open **Studio** (second icon in the left rail) and drop a photo onto the page. For AI, open **AI Lab** (third icon), download a model from the **Models** tab (Real-ESRGAN General v3 is 5 MB and fast even without a GPU), and press **Upscale ×4**. Keyboard shortcuts there: `Ctrl Z` / `Ctrl Shift Z` undo and redo, hold `\` to see the original, `[` and `]` move between images, `I` inspects at full resolution.

To organise photos, open **Library** (fourth icon). Drop images onto it, or copy them into the `import` folder next to `compose.yaml`; they appear within a minute. Click **Download** on the gold banner to turn on search by description, similar images and automatic tags (CLIP, 578 MB, runs on the CPU). Duplicates and filters work without it.

<details>
<summary>Without <code>make</code> (for example on Windows)</summary>

```bash
cp .env.example .env            # then set POSTGRES_PASSWORD to something random
docker compose up -d --build
# with an NVIDIA GPU:
docker compose -f compose.yaml -f compose.gpu.yaml up -d --build
```
</details>

The first build downloads PyTorch with CUDA (the GPU worker image is about 9 GB). Once releases are published you can skip building with `make pull`.

Stop with `make down`. Your data stays in Docker volumes (`pgdata`, `data`) until you remove them.

## Updating

When a new version is released, the version button in the top bar changes to **"vX.Y.Z available"**. Click it to read the release notes and copy the update command:

```bash
docker compose pull && docker compose up -d      # pre-built images
git pull && docker compose up -d --build         # from source
```

Database changes are applied automatically when the new version starts. To stay on a version, set `SIQE_VERSION=0.1.0` in `.env`.

## Hardware

| Setup | What to expect |
|---|---|
| CPU only | Everything works. AI runs are slower: a ×4 upscale of a 1 MP photo takes about 25 s with Real-ESRGAN General v3. The Library analyses about 10 photos a second on four cores, so 10,000 photos take under 20 minutes, once. Forge trains SIQE Classic at about 8 steps a second (batch 8, 32 px patches): enough to try a design, not to finish one. |
| NVIDIA, 8 GB VRAM | Full feature set. Tile size is measured per model; if memory still runs out, runs step down automatically instead of failing. |
| NVIDIA, 24 GB VRAM (for example RTX 3090) | The reference setup. Bigger tiles and batches, and room for training in Forge at batch 16 and up, in bfloat16. |
| Apple Silicon | Runs on CPU; Docker can't pass the Apple GPU through. |

GPU support needs the NVIDIA driver and the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html). The Overview shows exactly what the GPU worker sees.

## Configuration

All settings live in `.env` (created by `make env` from [.env.example](.env.example), where each one is documented). The most useful:

| Variable | Default | Purpose |
|---|---|---|
| `SIQE_BIND` / `SIQE_PORT` | `127.0.0.1` / `8080` | Where the web app listens. Use `0.0.0.0` to open it to your network, ideally with `SIQE_API_AUTH=keys`. |
| `SIQE_API_AUTH` | `off` | `keys` asks every browser and script for an API key (see [Automation](#automation-flows-api-and-cli)) |
| `SIQE_VERSION` | `latest` | Image tag to run; pin a version to stay on it |
| `SIQE_MAX_INPUT_MEGAPIXELS` | `250` | Largest image accepted |
| `SIQE_MAX_UPLOAD_MB` | `2048` | Largest single upload |
| `SIQE_MAX_OUTPUT_MEGAPIXELS` | `1000` | Largest AI result (8K ×4 is 531 MP) |
| `SIQE_GPU_VRAM_RESERVE_MB` | `1536` | VRAM always left free |
| `SIQE_GPU_WORKER_MEMORY` | `12g` | System RAM cap for the GPU worker |
| `SIQE_IMPORT_PATH` | `./import` | The Library's import folder on your computer (mounted read-only) |
| `SIQE_IMPORT_SCAN_SECONDS` | `60` | How often the import folder is checked; `0` turns automatic checks off |
| `SIQE_OUTPUT_PATH` | `./output` | Where flows export files, one folder per run |
| `SIQE_FLOW_CONCURRENCY` | `4` | How many images a flow run works on at once |
| `SIQE_UPDATE_REPO` | this repository | Where the Update Center looks for releases |
| `SIQE_UPDATE_INCLUDE_PRERELEASES` | `false` | Also offer pre-releases |

## Automation: Flows, API and CLI

A **flow** is a chain of blocks: pick images, sort them with **If** (any rule a smart album can use: orientation, size, tags, faces…), edit or enhance them, then export, tag, file or quarantine them. Start from a recipe (wallpapers, product shots, web gallery, old photo restoration, blurry photo triage) or a blank canvas. Each image runs on its own, so one broken file never stops the batch, and a **dry run** tries the flow on 10 images without changing your Library. Exports land in `./output/<flow>/<date time>/` and download as a zip.

To run a flow on new images automatically, open its settings and **Start watching** a folder inside the import folder.

The same flows run from scripts. Everything the app does is in the REST API (`/api/docs`), and the `siqe` command wraps the common parts:

```bash
uv tool install ./backend             # once, gives you the `siqe` command (or: cd backend && uv run siqe …)
siqe flows list
siqe run "Web gallery" ~/Pictures/trip --download ./web     # uploads, runs, waits, saves the results
siqe run wallpaper.flow.json ~/Pictures/new --dry-run      # a flow file exported from the editor
```

To ask for a key, set `SIQE_API_AUTH=keys` in `.env`, restart, and make the first key where the app runs:

```bash
docker compose exec api siqe keys create "my laptop"     # prints the key once
export SIQE_API_KEY=siqe_…                               # for the siqe command
curl -H "Authorization: Bearer $SIQE_API_KEY" http://localhost:8080/api/flows
```

The web app then shows a sign-in screen; more keys can be made and revoked in **Settings → Access**. Set `SIQE_URL` if the app isn't on `http://localhost:8080`.

## How it works

```mermaid
flowchart LR
  B[Browser] --> C[web: Caddy + React app]
  C -->|/api, WebSocket| A[api: FastAPI]
  A --> P[(PostgreSQL 18 + pgvector)]
  A -->|start, cancel| T[Temporal]
  T --> W1[worker: CPU queue]
  T --> W2[worker-gpu: GPU queue]
  W1 --> P
  W2 --> P
  P -->|live events| A
```

- **FastAPI** serves the REST API (documented at `/api/docs`) and a WebSocket of live events.
- **Temporal** runs every job durably: retries, heartbeats, cancellation, and resume after crashes.
- **Workers** do the work: the CPU worker runs workflows, image processing, Library indexing and flow blocks; the GPU worker runs one GPU task at a time (AI runs, AI flow blocks, face counting, Forge training in three-minute chunks) so jobs never fight over VRAM.
- **PostgreSQL** is the only stateful service. It also delivers live events, so progress bars update the moment a worker commits.
- **Caddy** serves the React app with a strict Content Security Policy and proxies the API.

Full details: [docs/architecture.md](docs/architecture.md) · decisions: [docs/adr/](docs/adr/) · limits and error codes: [docs/robustness.md](docs/robustness.md) · Temporal UI: `make ops`, then http://localhost:8233.

## Development

```bash
make install        # backend (uv) and frontend (pnpm) dependencies
make dev-services   # PostgreSQL + Temporal in Docker, on localhost
make dev            # API, both workers and Vite with hot reload → http://localhost:5173
make check          # lint, type-check and unit tests (backend + frontend)
make test-integration e2e   # against a running stack
```

| Path | Contents |
|---|---|
| `backend/` | Python package `siqe`: API, Temporal workflows and activities, workers, CLI |
| `frontend/` | Vite + React + TypeScript app, Lattice design system, Playwright tests |
| `deploy/` | Caddy and Temporal configuration |
| `docs/` | Architecture, ADRs, robustness, brand, research, planning pages |
| `gallery/` | README screenshots |
| `samples/` | Demo and test images |

Read [AGENTS.md](AGENTS.md) before contributing; it has the golden rules (deterministic workflows, typed errors, generated API client) and the definition of done.

## Releasing

1. Add the user-facing changes to [CHANGELOG.md](CHANGELOG.md).
2. Create a GitHub release with a tag like `v0.2.0`, and paste the changelog section as its notes.
3. The **Release images** workflow publishes `ghcr.io/ameralreyahi/siqe-studio-{api,ai,web}` tagged `0.2.0`, `0.2` and `latest`.
4. Running installs show the update and your notes in the Update Center within 6 hours, or straight away with **Check now**.

The first time images are published, make the three packages public in GitHub (Profile → Packages → package settings → Change visibility) so installs can pull them without logging in.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Overview says **No GPU in use** on a GPU machine | Start with `make up-gpu` and check the NVIDIA Container Toolkit: `docker run --rm --gpus all ubuntu nvidia-smi` |
| **GPU worker offline** | `docker compose logs worker-gpu`. Usually the toolkit is missing or `SIQE_GPU_WORKER_MEMORY` is below what your jobs need. |
| Error `temporal.unavailable` | `docker compose ps`; restart with `docker compose up -d temporal` |
| Port 8080 already in use | Set `SIQE_PORT` in `.env`, then `make up` |
| Update Center says it can't reach GitHub | Check internet access; set `SIQE_GITHUB_TOKEN` if you hit GitHub's rate limit |
| `toomanyrequests` while pulling images | Docker Hub's anonymous limit: `docker login`, or wait an hour |
| Studio says the live preview needs WebGL 2 | Turn on hardware acceleration in your browser's settings. Edits still apply to exports. |
| An upload is refused as too large | Raise `SIQE_MAX_UPLOAD_MB` or `SIQE_MAX_INPUT_MEGAPIXELS` in `.env`, then `make up` |
| A model download fails | Downloads come from github.com release assets; check that the machine can reach it. Interrupted downloads resume on retry |
| An AI run says it was "adjusted" | It ran out of GPU memory and stepped down (smaller batch or tile, or the CPU). The result is the same, just slower |
| Files in the import folder don't appear | The Library's **Import folder** card shows when it last checked and lists files it couldn't read. Files wait until they've stopped changing for 15 seconds. After changing `SIQE_IMPORT_PATH`, run `make up` |
| Library search says it needs CLIP | Download it from the gold banner in the Library (or AI Lab → Models). Without it, the search box matches file names and tags |
| An image I expected is missing from Studio or AI Lab | It may be in the Library's **Quarantine**; restore it from there |
| Forge won't start training | The model must have no problems (red blocks; the Design tab offers fixes), the dataset must be built, and the patch must fit: at most the crop size divided by the model's scale |
| A Forge run says the batch was halved | It ran out of GPU memory; it now accumulates gradients over more steps, so the result is the same, just slower |
| Forge training stopped as `forge.diverged` | Lower the learning rate or use L1 loss, then train again; the best checkpoint so far is kept |
| Export refused with `format.dimension_limit` | WebP and AVIF stop at about 16,000 px per side: pick a smaller longest side, or PNG, TIFF or JPEG |

Every API error has a stable code and a suggested fix; the full list is in [docs/robustness.md](docs/robustness.md#error-codes).

## Roadmap

SIQE Studio's first roadmap (P0 to P6) is done: foundation, Studio, AI Lab, Library, Flows, Forge and hardening. The next roadmap turns it into an AI server for any app; details, exit gates and budgets are in [docs/plan/ai-focus.md](docs/plan/ai-focus.md).

| Phase | Delivers | Status |
|---|---|---|
| P0 to P6 | Foundation, Studio, AI Lab, Library, Flows, Forge, hardening (8K+ robustness, erase, colorize, deblur, your own ONNX and ONNX export) | ✅ Done |
| **S0** Stabilise and measure | Baseline numbers (start-up, idle memory and CPU, job latency, error rate), reliability fixes, idle background work cut | ✅ Done |
| **S1** Freeze and API v1 | `/api/v1/`: capabilities, inputs, jobs with idempotency and priorities, progress over SSE, cancel, results, embeddings, tags and faces; scoped API keys; interactive jobs never wait behind training | ✅ Done |
| **S2** Trim | Studio editor and Library removed (`0009`); Forge datasets and Flows inputs from folders and `.zip` | ✅ Done |
| **S3** Lighter infrastructure | Single `siqe serve` process with SQLite WAL, SSE, and an on-demand lazy GPU worker subprocess | ✅ Done |
| **S4** Performance | ONNX models on CUDA/TensorRT, warm model LRU pool, pipelined tile prefetching | ✅ Done |
| **S5** App integration & Ground Station UI | Generic `/api/v1/` ([guide](docs/integrations/README.md)) + `SIQE_FAKE_MODELS=1`, Ground Station UI rebuild, Tauri 2 desktop scaffold, runtime settings/webhooks APIs | ✅ Done (RTX 3090 GPU benchmarks pending) |
| P7 Model packages | Text to image and image to image ([plan](docs/plan/phase7-model-packages.md)) | Parked until after S3 |

## Heritage and credits

SIQE Studio grows out of **Super Image Quality Enhancer**, a research project on super-resolution with Residual Dense Blocks working on the luminance (Y) channel. Read the paper, *Resolution Revolution: Unleashing AI for Superior Image Quality*, in [docs/research/](docs/research/resolution-revolution.pdf). The trained model is back as **SIQE Classic** in the AI Lab: the original Keras weights, ported to PyTorch and checked layer for layer.

**SIQE Studio** is by Amer Zuher ALriahy. The original Super Image Quality Enhancer model and its architecture were created by Amer Zuher ALriahy and Hisham Maher Sunjaq (co-author).

Built with FastAPI, Temporal, PostgreSQL and pgvector, libvips, PyTorch, React, Vite, TanStack, React Flow and Caddy. Watermark text uses DejaVu Sans Bold (Bitstream Vera license, bundled in `backend/src/siqe/flows/fonts/`). AI models (each shown with its license in the app; all allow commercial use): [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) (BSD-3-Clause), [SwinIR](https://github.com/JingyunLiang/SwinIR) (Apache-2.0), [SCUNet](https://github.com/cszn/SCUNet) (Apache-2.0), [ISNet/DIS](https://github.com/xuebinqin/DIS) (Apache-2.0), [GFPGAN](https://github.com/TencentARC/GFPGAN) (Apache-2.0) and the RetinaFace detector from [facexlib](https://github.com/xinntao/facexlib) (MIT), loaded through [spandrel](https://github.com/chaiNNer-org/spandrel) (MIT); [LaMa](https://github.com/advimman/lama) (Apache-2.0) and [NAFNet](https://github.com/megvii-research/NAFNet) (MIT) as ONNX files from the [OpenCV Zoo](https://github.com/opencv/opencv_zoo); the [SIGGRAPH 2017 colorizer](https://github.com/richzhang/colorization) (BSD-2-Clause); and [OpenCLIP](https://github.com/mlfoundations/open_clip) ViT-B/32 trained on LAION-400M (MIT) for Library search.

The images in `samples/` were collected from the web for testing and have unknown licenses; replace them before any commercial use.

## License

[MIT](LICENSE)
