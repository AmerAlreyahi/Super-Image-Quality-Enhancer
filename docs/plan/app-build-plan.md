# Build plan: new app UI, Docker images and desktop app

**For:** the agent who builds it (the owner plans to hand this to Gemini). **Written:** 16 December 2026.
**Status:** ready to start once the owner approves the design. Read this file in full first, then
`AGENTS.md` (project rules), then `docs/plan/frontend-redesign-brief.md`.

The owner's binding rules are in `docs/plan/HANDOVER.md` §3. The ones that matter most here:
- **GIT-01:** no AI attribution in any commit, PR, tag or release note.
- `make check` must pass before every commit.
- One logical change per commit, using Conventional Commits.
- Ask before anything outward-facing: publishing images or releases, signing, renaming the repository.
- Never route around a failing check; report it.

## 1. What you are building

One product, three ways to run it, all with the same UI:

| Way to run | What it is | Who uses it |
|---|---|---|
| **Browser** | `siqe serve` serves the web UI at `http://localhost:8080`, natively or in Docker | Default. Servers, NAS, a GPU box on the LAN |
| **Docker image** | `siqe` (CPU) and `siqe-cuda` (NVIDIA), one container each, already defined in `Dockerfile` | Self-hosting, the owner's RTX 3090 |
| **Desktop app** | A **Tauri 2** app for Windows, macOS and Linux that shows the same UI in a native window, with a tray icon | People who want an app rather than a browser tab |

**Name:** the owner may rename the product (it is "SIQE Studio" today). Section 7 lists everything a
rename touches. Until the owner gives a name, keep `siqe` in code and keep the product name in one
constant (`frontend/src/lib/brand.ts`, plus `productName` in `tauri.conf.json`), so a rename is a small change.

## 2. The design (source of truth)

- **The owner's canvas:** Claude Design, "SIQE Studio redesign"
  (https://claude.ai/artifact/VR4rP56pWjjvkc91dDGf6L). Only the owner can open this link.
- **A local copy:** `.claude/artifacts/design/project/*.dc.html` (git-ignored: on the owner's machine only), one file per screen. Each is HTML with inline
  styles plus a small script that holds the sample data and the interactions. Read them as a
  specification: layout, sizes, copy, states and behaviour. Don't copy the markup verbatim; rebuild
  it as React components.
- **Design tokens:** `.claude/artifacts/design/ground-station-tokens.json` (Ground Station). Dark is the main
  theme; light is a designed twin. Every screen's `<helmet>` repeats the same CSS variables
  (`--bg`, `--panel`, `--gold`, …). These become `frontend/src/styles/tokens.css`.

| Screen | File | What it is |
|---|---|---|
| Home | `Main.dc.html` | Running job, today's numbers, quick actions, latest results, queue |
| Enhance | `Enhance.dc.html` | Task chips above the viewer · before/after viewer (split, side by side, what changed) with filmstrip · options-and-plan card |
| Jobs and results | `Results.dc.html` | **Table, List, Grid or Board** (kanban by status); status filters; detail panel that closes |
| Flows | `Flows.dc.html` | **Full-bleed node canvas** (see canvas rules below): nodes with header, key settings and named ports (If has yes/no ports) |
| Model designer | `Designer.dc.html` | **Full-bleed node canvas** for Forge models: category tag, settings, an output-shape footer on every node, a dashed gold skip connection, live shape check |
| Training | `Training.dc.html` | **Run switcher menu in the header** · quality chart, KPIs, samples · event log card |
| Datasets | `Datasets.dc.html` | **Dataset switcher menu in the header** · crop grid (clean or as the model sees it) · damage settings card |
| Models | `Models.dc.html` | Catalog as **Table, Grid or Board** (by install state) · details panel that closes |
| Settings | `SettingsDialog.dc.html` (shown open in `Settings.dc.html`) | **A modal dialog over the current page** (owner picked layout B, 16 Dec), opened from the sidebar's Settings button on every screen. Categories on the left, grouped `SettingRow`s on the right. **Focus:** moves into the dialog (search field) on open and is trapped inside (Tab and Shift+Tab wrap). Escape, the × or a click on the dimmed backdrop closes it, and focus returns to the Settings button. `aria-modal`; the page behind is inert. Deep link `?settings=<category>`. **About** = simple and centred, in the style of Nyra's About: app icon, name, tagline, chips (version, API, licence, update status), text links (source code, what's new, licence, credits, report a problem), a **developer pill** (round dragon avatar, "Amer Alreyahi", "Solution Architect", Portfolio and GitHub links; owner: keep personal info to this), four small capability tiles and the privacy line |
| Shared | `Sidebar.dc.html` | **Collapsible** sidebar (232 px ↔ 64 px icon rail): search (Ctrl K) at the top, navigation, and a compact **system card** at the bottom (GPU and memory, queue, connected apps). It replaces the status bar the owner removed |

### App-shell rules (the owner's explicit requirement)

1. **The page itself never scrolls.** The shell is a grid exactly the height of the window: sidebar ·
   (top bar / content). There is no status bar (owner, 16 Dec). Only panels, lists, tables and canvases inside it scroll, each
   in its own box.
2. Every screen fits **1280 × 720 and larger** with no page scroll. Under 760 px wide, the sidebar
   becomes a menu button.
3. Each screen is panes separated by 1 px lines, not floating website sections.
4. Gold means AI (golden rule 12). A status always shows a colour, an icon and a word (rule 13).
5. Selection, view mode (table, list or grid) and pane sizes are remembered per screen.
6. **No second side bar** (owner, 16 Dec): never put a full-height list right next to the sidebar. A
   secondary choice becomes a switcher menu in the top bar (Training runs, datasets), chips (Enhance
   tasks), tabs (Settings) or a floating, collapsible panel (canvas palettes). Content panes are
   separate rounded cards with 12 px gaps on the background, never panes glued together by 1 px lines.
7. The sidebar's collapsed state is remembered.
9. **Every right panel closes and reopens** (owner, 16 Dec): a side-panel toggle in the top bar
   plus a × in the panel; the main area takes the space. Gaps are 16 px; don't make layouts compact.
10. **Structure:** follow [frontend-architecture.md](frontend-architecture.md) (one shared kit, rule
    of two, screens only compose, architecture tests). The kit inventory is the `Components.dc.html`
    board. A paste-ready brief for the builder is [gemini-brief.md](gemini-brief.md).
8. **Canvases get all the room** (owner, 16 Dec). On Flows and the Model designer the canvas fills the
   whole work area, and the sidebar starts collapsed. The block palette is an icon rail that opens into a
   panel. The inspector is a floating panel that closes and reopens when a node is selected. A floating
   toolbar holds undo/redo, tidy layout, fit, the check status and the inspector toggle. Zoom (bottom-left)
   and the minimap (bottom-right) move aside when the panels open. Build on React Flow
   (`@xyflow/react`): custom node types, handles as named ports, `MiniMap`, `Controls`, `Panel`.

Enforce rule 1 with one Playwright test: for every route at 1280×720 and 1440×900, check that
`document.scrollingElement.scrollHeight <= innerHeight`.

## 3. Stack (keep what exists)

React 19, TypeScript, Vite, TanStack Router and Query, Zustand, Tailwind 4, Biome, Vitest, Playwright,
and **`@xyflow/react` (React Flow) for both canvases**. All are already in `frontend/package.json`;
add no new UI framework. The frontend talks to the backend only through the generated client
(`make gen-api`, golden rule 7). Live updates use SSE (`/api/events/stream`), never polling.

## 4. Backend: what each screen uses, and what is missing

| Screen | Uses (exists) | Missing: build it, or show less |
|---|---|---|
| Home | `/api/jobs`, `/api/system`, SSE, `/api/models` | "GPU time today" and similar KPIs have no endpoint. Compute them from jobs, or drop them. **Never invent a number.** |
| Enhance | `/api/assets` upload, `/api/ai/plan`, `/api/ai/runs`, `/api/assets/{id}/dz/…`, `/api/models` | "Earlier runs on this image" needs a filter by input hash (optional) |
| Jobs and results | `/api/jobs`, `/api/jobs/{id}`, cancel, downloads | Source labels (the connected app's name, CLI, flow) need the job's origin in the response. Check what exists |
| Flows | `/api/flows/*` (catalog, CRUD, runs, dry run) | **Erase** block and **your-own-ONNX** block; a working **watched-folder** watcher (only the fields exist today; see `NEXT_SESSION.md` gap audit) |
| Model designer | `/api/forge/catalog`, `/api/forge/check`, projects CRUD, `/code` | — |
| Training | `/api/forge/runs/*` (pause, resume, stop, sample, onnx, publish) | An event log per run (use `job_events`) |
| Datasets | `/api/forge/datasets/*` (folder, zip, degradation, rebuild, preview) | — |
| Models | `/api/models` (install, remove, ONNX upload) | Download progress per model over SSE. Check what exists |
| Settings | `/api/keys` (scopes, last used), `/api/updates`, `/api/system` | **Connected apps:** a display name per key and a last-request time (check what exists); an optional **finish webhook** per app (new, additive, signed with the app's key). The UI never names a specific client. **A general settings endpoint** (`GET`/`PATCH /api/settings` over `app_settings`), with a "needs restart" flag per setting |

Backend changes follow `AGENTS.md`: typed errors, Alembic, `make gen-api`, and tests. `/api/v1` (the generic integration API, used by Nyra and any other app;
contract) changes **only additively**.

## 5. Phases (each ends with a gate; merge each step alone, with everything green)

### F: the new UI in the browser
- **F0 Shell.** `tokens.css` from the tokens (dark and light), the app shell (grid, collapsible sidebar
  with search and system card, top bar), routes for all 9 screens, the no-page-scroll test, and the brand constant.
  *Gate:* the shell renders every route with no page scroll at 1280×720.
- **F1 Core screens.** Home, Enhance, Jobs and results on real data. *Gate:* upload → plan → run →
  compare → download works end to end against `make up`.
- **F2 Canvases.** Flows and Model designer on React Flow: drag, connect, zoom, minimap and inspector;
  the designer's shapes come from `/api/forge/check` (golden rule 14). Add the missing Flows blocks
  and the watcher. *Gate:* build a flow, dry-run it and run it; build a model from a template that
  passes the check.
- **F3 The rest.** Training, Datasets, Models, Settings (with the new settings endpoint).
- **F4 Cut over.** Delete the old UI code. Rewrite the e2e suite: delete `library.spec.ts` and
  `studio.spec.ts`; one spec per screen. Run `make gallery`, then update `README.md` and `CHANGELOG.md`.
  *Gate:* the full-stack CI job is green, including browser tests (it has been red since October;
  board item #25).

### D: Docker images
- The images already exist: `Dockerfile` targets `siqe` and `siqe-cuda`; `compose.yaml` and
  `compose.gpu.yaml`; `release.yml` publishes them to `ghcr.io/ameralreyahi`.
- **D1:** after F4, rebuild both images. Record their sizes against the budget (`siqe` ≤ 600 MB,
  `siqe-cuda` ≤ 9.5 GB; plan §8) in `docs/perf.md`. Check that `make up` and `make up-gpu` start the new UI.
- **D2:** publish only with the owner's OK for that release (REL-04). The rename (section 7) changes
  the image names, so do the rename first if it is coming.

### T: the Tauri desktop app (Windows, macOS, Linux)
- **T0 Scaffold.** `desktop/` with Tauri 2 (`src-tauri`). The window loads the **same Vite build**:
  one codebase, with `isDesktop()` checks only for desktop-only UI (the Settings → Desktop app section).
  Use the minimal Tauri capabilities. The CSP matches the server's.
- **T1 "Connect to a server" mode.** The user enters a URL (this PC's Docker, a LAN box, or Tailscale)
  and an API key. Store the key in the OS keychain (the `keyring` crate), never in a file.
- **T2 "Built-in server" mode.** The app runs `siqe serve` itself on `127.0.0.1` with a random port
  and a generated key, and stops it on quit. **Packaging is the owner's decision (section 8, Q1).**
  Recommended: ship the small `uv` binary as a Tauri sidecar. On first run, the app installs the
  backend from the pinned lockfile into its data folder, choosing CUDA wheels when an NVIDIA GPU is
  present. That keeps the installer small and gives real CUDA on Windows without WSL2.
- **T3 Desktop features.** Tray icon with queue status; start at sign-in (off by default);
  single instance; a native notification when a long job finishes; native file pickers and
  drag-and-drop of files onto the window.
- **T4 Builds.** A GitHub Actions matrix using `tauri-action`: Windows (NSIS or MSI), macOS (universal
  `.dmg`), Linux (AppImage and `.deb`). Build artifacts only; **no publishing and no signing without
  the owner** (Q2). Code signing and notarization need the owner's certificates.
- **T5 Updates.** The Tauri updater stays **off unless the user asks** (privacy rule SEC-12: no
  network call the user didn't trigger).
- *Gate:* on Windows 11 and Ubuntu, install → first run → enhance an image in built-in mode;
  connect mode works against `make up-gpu`. macOS runs on the CPU (there is no CUDA there).

### R: rename (when the owner picks a name)
Do it **before the first public desktop release**, because a Tauri bundle identifier
(`com.<owner>.<app>`) and image names are hard to change afterwards. Section 7 has the checklist.

## 6. Order and tracking

F0 → F1 → F2 → F3 → F4 → D1 → T0 … T4. Parallel workers use separate worktrees and branches. The
lead merges, updates `docs/plan/NEXT_SESSION.md` and the repository's board (SIQE Studio, project
17), and never pushes or publishes on a worker's behalf.

## 7. Rename checklist (when a name is chosen)

Changes the owner must approve first: the GitHub repository name, the GHCR image names, the Tauri
bundle identifier.

- The brand constant and every visible "SIQE" string in the UI, README, docs, gallery and logo.
- The Docker image names in `compose*.yaml`, `.env.example`, `release.yml`, and the Update Center
  default (`SIQE_UPDATE_REPO`).
- The Tauri `productName`, `identifier`, icons and installer names.
- **Keep for compatibility:** the Python package and CLI `siqe`, and the `SIQE_*` environment
  variables. Renaming them breaks existing installs and the frozen config contract (SEC-06). If they
  must change, accept both old and new names for at least one release.
- **Integrations:** `/api/v1` stays generic. Nyra (formerly Lucidra) keeps its side in its own
  repository (`docs/integrations/siqe.md`); change anything that affects it on both sides together.

## 8. Decisions waiting on the owner

1. **Desktop built-in server packaging:** the `uv` sidecar with a first-run install (small
   installer, real CUDA; recommended), or a frozen PyInstaller backend (bigger, CPU only, no first-run
   download).
2. **Code signing:** Windows certificate and Apple Developer ID, or unsigned builds for now.
3. **The new name** (section 7), and whether the GitHub repository is renamed too.
4. **Web UI scope** (plan §9.2 question 8): this design keeps single-image Enhance in the app. Say so
   if it should move to Nyra only.
