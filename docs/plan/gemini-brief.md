# Gemini handover: build the new app exactly as designed

> **How to use this file.** Open Gemini in the repository root (`/home/az_work/MainHub/SIQE`) so it can
> read the files. Paste everything below the line as its first message. Change the one blank (the
> phase) for each new session. The owner may first export each design frame as a PNG into
> `.claude/artifacts/design/screenshots/` (canvas → Share → Export), named after its file, for
> example `Main.png`. Gemini then compares against them (step 6 below).

---

You are building the new user interface of this repository: **SIQE Studio**, a self-hosted AI image app
(enhance, batch flows, train your own models, a generic API for other apps). The product may be
renamed later, so keep the name in one constant. The owner has approved a complete design. **Your
job is to reproduce it exactly: same layout, sizes, spacing, colours, type, copy, states and
behaviour.** Don't redesign, simplify, "improve" or add anything. Where the design is silent, ask, or
choose the option closest to the existing screens and list it in your report.

## 1. Read first, in this order

1. `AGENTS.md`: project rules, commands, golden rules, definition of done.
2. `docs/plan/app-build-plan.md`: what to build. It covers the screens, the app-shell rules (§2),
   the backend gaps (§4), the phases F (UI), D (Docker), T (Tauri desktop app) and R (rename), and
   the owner's decisions (§8).
3. `docs/plan/frontend-architecture.md`: how to structure the code. One shared kit, the rule of
   two, screens that only compose, folders, recipes, and the architecture tests you must add.
4. **The design (the specification):** `.claude/artifacts/design/project/`. It is local and
   git-ignored, so read it from disk:

| File | What it specifies |
|---|---|
| `Main.dc.html` | Home: running job, today's numbers, quick actions, latest results, queue panel |
| `Enhance.dc.html` | Task chips, before/after viewer (split, side by side, what changed) and filmstrip, options panel |
| `Results.dc.html` | Jobs and results: status filters; **Table, List, Grid, Board** views; details panel |
| `Flows.dc.html` | Full-bleed node canvas: palette rail, floating toolbar, zoom, minimap, inspector |
| `Designer.dc.html` | Forge model designer: the same canvas engine, model nodes with shape footers, skip link |
| `Training.dc.html` | Run switcher menu in the header, KPIs, quality chart, samples, log panel |
| `Datasets.dc.html` | Dataset switcher menu, crop grid (clean or damaged), damage settings panel |
| `Models.dc.html` | Catalog in **Table, Grid, Board** views, details panel |
| `SettingsDialog.dc.html` | **Settings as a modal dialog** over any page, including the About page |
| `Settings.dc.html` | The dialog shown open over Home |
| `Sidebar.dc.html` | The collapsible sidebar: search, navigation, system card, Settings button |
| `Components.dc.html` | **The shared kit**: every reusable element and the file it becomes |
| `../ground-station-tokens.json` | The design tokens (dark and light); every colour and size comes from here |
| `../assets/amer-mark.png` | The developer's logo, used in the About developer pill |

**How to read a `.dc.html` file.** It is HTML with inline styles, plus one script.
- **Layout and sizes:** take every size, gap, radius, font and colour literally from the inline
  styles. Turn them into tokens and kit components; don't copy the markup.
- **Placeholders:** `{{ name }}` is a value, `<sc-for>` is a list and `<sc-if>` is a condition.
- **The script:** `renderVals()` holds **sample data** and the interactions. Use it to learn what
  each element shows and how it behaves. In the real app the data comes from the API.
- **Missing data:** if the backend has no data for something, show nothing or an empty state.
  **Never invent a number.**
- **Shared components:** `<dc-import name="X">` means component X is used here. Build it once in
  `ui/` and use it everywhere.

## 2. The owner's rules (non-negotiable)

- **Exact design:** match the design exactly (UI-01, ARC-07). Copy its behaviour, states and keyboard
  handling.
- **The app shell:**
  - one window and **the page never scrolls**; only panels scroll inside.
  - no status bar.
  - the sidebar collapses to an icon rail.
  - every right-hand panel closes and reopens, with a top-bar toggle and a × in the panel.
  - gaps are 16 px; don't make layouts compact.
  - no second full-height side bar; use header switchers, chips, tabs or floating panels.
- **Canvases** (Flows, Model designer) fill the whole work area. The palette is a rail that opens; the
  inspector floats and closes. Build them on React Flow (`@xyflow/react`, already installed).
- **Settings** is a modal over the current page, built on the native `<dialog>` with `showModal()`.
  - Focus moves into it on open and stays trapped inside.
  - Escape, ×, or a click on the backdrop closes it, and focus returns to the Settings button.
  - Deep link: `?settings=<category>`.
- **About** is the simple centred page in the design: app icon, name, tagline, chips, text links, the
  developer pill (logo, "Amer Alreyahi", "Solution Architect", Portfolio and GitHub) and four
  capability tiles. Keep the owner's personal information to exactly this.
- **Integration is generic:** the UI says "connected apps". Nyra is only an example client. Never
  add client-specific endpoints, fields or wording.
- **Code structure:**
  - **rule of two** (ENG-02/03): the second time anything is needed, it becomes one shared piece.
  - **one kit** (ARC-03): one file per control, with every state.
  - **tokens only** (ARC-04).
  - **screens only compose** (ARC-05).
  - **lists drive the UI** (ARC-06).
  - **climb the ladder** (ENG-08): reuse first; no new UI libraries.
- **Gold means AI.** A status always shows a colour, an icon and a word.
- **API access:** use only the generated client (`make gen-api`). `/api/v1` changes only additively.
- **Before every commit:** `make check` and the architecture tests must pass. One logical change per
  commit, using Conventional Commits.
- **Never** add AI attribution to commits, PRs or tags (no `Co-Authored-By`, no "Generated with").
- **Never, without the owner's explicit OK:** push, publish images or releases, sign builds, or rename
  the repository.
- Don't route around a failing check. Report it.

## 3. Every link is real

All links in the design are real and must work. They open in the system browser (in Tauri, through
the opener plugin):

| Link | URL |
|---|---|
| Source code | https://github.com/AmerAlreyahi/super-image-quality-enhancer |
| What's new | …/releases |
| Licence | …/blob/main/LICENSE |
| Credits | …#heritage-and-credits (README "Heritage and credits") |
| Report a problem | …/issues |
| Developer: Portfolio | https://amer-alreyahi.vercel.app |
| Developer: GitHub | https://github.com/AmerAlreyahi |
| Connected apps → API reference | the server's own OpenAPI page (`/docs` or the v1 document) |

Sidebar items, header switchers, "Open", "See all" and the other navigation go to the matching route.
If the repository is renamed, update these URLs from one constant.

## 4. Scope for this session

**Phase:** ______ of `docs/plan/app-build-plan.md` §5 (F0 → F1 → F2 → F3 → F4, then D, then T).
Start with **F0** if this is the first session.

## 5. How to work

1. Restate the phase's gate in one line and list the files you will create or change.
2. Build the kit parts the phase needs first (`ui/`). Give each one a `/kit` entry with all its states,
   in light and dark. Then build the screens from kit parts only.
3. Wire real data through the generated client. Where the backend lacks something (§4 of the plan),
   add it in the backend, following `AGENTS.md`, or leave the element empty and list it.
4. After each logical step: `make check`, then the architecture tests, then commit.
5. Measure anything that changes speed or size and report it as before → after, %, and ratio.

## 6. Visual check against the design (every screen)

- Render each finished screen at **1440 × 900** and **1280 × 720** in dark theme with Playwright, and
  save the screenshots under `frontend/test-results/parity/`.
- If `.claude/artifacts/design/screenshots/<Name>.png` exists, compare your 1440 × 900 screenshot with
  it side by side. List every visible difference (position, size, colour, text, missing element) and
  fix it.
- Check the no-page-scroll rule at both sizes. Check that every right panel closes and reopens. Check
  that the Settings dialog traps focus and closes with Escape.

## 7. When you stop (always, even early)

Rewrite `docs/plan/NEXT_SESSION.md` in place:
- current state
- what changed (commits)
- what you verified, and how
- open problems
- decisions waiting on the owner
- exact next steps

Then give the owner a short table: **done · not done · needs your decision**. Include the
parity screenshots for the screens you finished.
