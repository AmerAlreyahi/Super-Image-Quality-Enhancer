# Brief: full frontend redesign (Claude Design)

**Status: DESIGN v2 DONE (16 December 2026). Build plan: [app-build-plan.md](app-build-plan.md).**
Base: Ground Station (parts of COARCH allowed). v2 is a true app: one window, no page scroll, panes that
scroll inside, node canvases for Flows and the Forge Model designer, and Forge split into Model designer,
Training and Datasets. Canvas: "SIQE Studio redesign" (https://claude.ai/artifact/VR4rP56pWjjvkc91dDGf6L,
owner-only); source copy in `.claude/artifacts/design/project/`. The same UI ships in the browser, in Docker and as a
Tauri desktop app. Original request: 12 December 2026.

## 1. Goal

Build the SIQE web UI again from scratch. Keep the product idea and the backend's features, and
nothing else from today's UI. The new UI must be:

- **clear and easy to understand**: someone new can tell what each page is for and what to do next;
- **easy to work with**: fewer clicks for common jobs, with progress and results always visible;
- **organised by logic**: pages follow what the user is doing. Split, merge or add pages as the
  design needs; today's page list is not a constraint;
- **cleaner**: less on screen at once, and details shown only when asked for;
- **flexible**: more view options (for example grid, list, table, compact or detailed, side-by-side
  compare) and a remembered choice per page;
- **well configured**: a proper Settings section, grouped and searchable, with every setting
  explained, safe defaults, and clear notes on what needs a restart.

## 2. Design source: the owner's decision first

The owner hasn't picked one yet. The first deliverable is a side-by-side comparison, so the owner
can choose.

| Candidate | Where | Notes |
|---|---|---|
| **COARCH** | **Unknown: the owner must say where it is.** It isn't in `MainHub`, the owner's GitHub account, the `Chrono-Horizon-AI` or `Optima-Tech-Hub` organisations, or the owner's claude.ai artifacts (searched 12 Dec 2026). | The owner leans this way and wants to **reuse much of COARCH's frontend code**. Check its licence, stack (React 19 + Vite here) and component library before planning reuse. |
| **Lucidra** | claude.ai artifact "Lucidra Design v0.0" (https://claude.ai/artifact/WuusPdVmhMhJ97KFsEtHRY); repo `AmerAlreyahi/lucidra` | SIQE becomes Lucidra's AI engine (ADR 0014), so a shared look makes the two feel like one product. Lucidra is a native Rust app, so expect design reuse only, no code reuse. |
| **Ground Station** | claude.ai Design System "Ground Station" (https://claude.ai/artifact/EFjqo5pVZqq6AZmiNiH2Zi; older page https://claude.ai/artifact/Rk9r5Y64ZrRosLrirFpUrd) | Already used for ZeroLab's admin skin (dark-first, petrol accent). It's a design system, so it gives tokens and components, not screens. |

The links work only for the owner. A worker reads them through the claude-artifacts tools.

**Step 0 (before any code):** in Claude Design, mock the same 3 key screens (Jobs, AI Lab run,
Settings) in each available candidate. Show them to the owner with a one-line recommendation and
wait for the pick (COM-08: a screenshot before building). Mixing is allowed, for example Ground
Station tokens with COARCH components, if the owner chooses that.

## 3. Hard rules for the worker

- **Don't open `frontend/src/`** (today's UI) for ideas. Work from this brief, `docs/plan/ai-focus.md`
  (product idea, §2 keep/drop decisions, §3.1 "headless first") and the backend's API.
- Talk to the backend only through the generated client (golden rule 7): `make gen-api`, which
  generates from the backend's OpenAPI schema. Keeping the generator and its output is fine.
- Keep the project's UI rules from `AGENTS.md`: gold marks AI (rule 12); a status always pairs a
  colour with an icon and a word (rule 13); show only what ships, with no "Coming soon" (ARC-11).
- Live updates come over SSE (`/api/events/stream`), never by polling. Fetch nothing while a page
  is hidden (budgets in plan §8).
- New Settings fields need a backend home. Today there's an `app_settings` table but no general
  settings endpoint, so plan that endpoint with the lead; it isn't a frontend-only change.
- Keep accessibility basics: keyboard use, focus rings, contrast at WCAG AA, and a phone layout.
- Ship in small, separate steps (ARC-19). The old UI stays until the new one passes the e2e suite.
- GIT-01: no AI attribution in commits. Workers commit on their own branch and don't push.

## 4. What the backend can do (the UI must cover all of it)

Read from the live OpenAPI schema on 12 December 2026. Recheck before starting.

| Area | Functions |
|---|---|
| Access | sign-in status, sign in, sign out; API keys with scopes: list, create, revoke |
| System | services, GPU, memory, disk (`/api/system`); live, ready; self-test job; updates check |
| Jobs | list, detail, cancel; live progress over SSE |
| Inputs / images | upload, list, get, delete; thumbnail, preview, deep-zoom tiles, original |
| AI Lab | plan before running (size, device, tiles, memory); run: upscale ×2/×3/×4, denoise, deblur, colorize, erase (with a mask), background removal, face restoration |
| Models | catalog with licences, install (resumable, SHA-256 checked), remove, add your own ONNX |
| Flows | block catalog, recipes; create, edit, duplicate, delete, import/export `.flow.json`; run (dry run too); recent runs, run detail, files, zip download; watched folder per flow |
| Forge | block catalog, templates, shape check; projects (CRUD, duplicate, generated code); datasets (from a folder or a zip upload, degradation settings, rebuild, preview); training runs (start, pause, resume, stop, sample, weights, ONNX export, publish to AI Lab) |
| API v1 (for any connected app, e.g. Nyra, plus the CLI and scripts) | health, capabilities, inputs, jobs, outputs, events, embeddings, analyze. The UI can show the capabilities and the limits. |

`/api/ops` (Studio edit operations) is left over from the removed editor. Don't design for it.

## 5. Starting ideas for the page structure (the designer may change them)

Home (what's running, GPU state, quick actions) · Enhance (single image: pick a task, plan, run,
compare) · Batch / Flows · Jobs and results (one place for every output, with filters and views) ·
Models · Forge (projects, datasets, training) · Settings (General, Performance and GPU, Storage and
retention, Access and API keys, Updates, About). The open owner questions in `ai-focus.md` §9.2
(especially 8, the web UI's scope) affect this list. Ask the owner before fixing it.

## 6. Deliverables and gates

1. Step 0 comparison, then the owner's pick. **Owner gate.**
2. A design system in Claude Design (tokens exported into the repo) and every screen with its
   states (empty, loading, error, busy GPU, offline, phone). **Owner gate.**
3. The build, page by page behind a flag, with e2e tests for each flow, `make check` green and
   `make gallery` screenshots.
4. Remove the old UI only after the new one passes the full e2e suite and the owner gives an OK.

Suggested workers: `sdlc:designer` for steps 1 and 2, then `sdlc:builder` for each page, with
`sdlc:reviewer` on every diff.
