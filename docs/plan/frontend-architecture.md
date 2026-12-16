# Frontend architecture: one shared kit, screens that only compose

**For:** whoever builds the new UI (the owner plans Gemini). Read this before writing frontend code.
It turns the owner's engineering rules (rule IDs from the SDLC Kit `RULES.md`) into a concrete
structure for this repository, with checks that enforce them. The design reference is the Claude
Design canvas; its local source copy is in `.claude/artifacts/design/project/` (git-ignored, on the
owner's machine). The **"Shared components"** board (`Components.dc.html`) is the inventory of the kit.

## 1. The rules that shape the code

| Rule | What it means here |
|---|---|
| **Rule of two** (ENG-02, ENG-03) | The second time anything is needed (a control, a style, a helper, a hook, a format function), it moves into one shared place and both uses import it. No duplicate code, not even a small helper. Search before you write. A duplicate found in review is a fix, not a note. |
| **One shared UI kit** (ARC-03) | Every kind of control is built once, **one file per control**, with all its states (hover, focus, pressed, disabled, loading, error) and sizes. One design per object. |
| **Tokens only** (ARC-04) | Colours, spacing, radii, type roles, shadows and motion timings live only in `styles/tokens.css`. Nothing outside `ui/` and `styles/` writes a colour, border, shadow or layout number. Themes are data (dark and light). |
| **Screens only compose** (ARC-05, UI-01) | A screen arranges kit parts and wires data. It never styles anything and never holds business logic. Don't invent elements; reuse the kit. |
| **Lists drive the UI** (ARC-06, ENG-07) | The sidebar, settings, view options, status chips, canvas palettes and table columns are **data** (arrays and schemas), rendered by one component each. A new feature is one list entry plus at most one view file. |
| **Climb the ladder** (ENG-08) | Does it need to exist → already in the codebase → standard library → platform feature → existing dependency → one line → only then new code. React Flow, TanStack, Zustand and Tailwind are already installed; add no new UI library. |
| **Structure first** (ENG-01, ENG-06) | Find where a change belongs before writing it. Keep `ARCHITECTURE.md` recipes current (section 4). |
| **Harmony** (ARC-10) | Same-kind cards are the same size and same-kind rows the same height, on one grid with 16 px gaps. Layouts re-arrange by width instead of squeezing. |
| **One motion module** (ARC-08) | Durations and easings come from tokens. Animate only while something moves. Reduced motion shows the end state. |
| **Only what ships** (ARC-11) | No "Coming soon". Unfinished work goes behind a Labs flag. |
| **Shortcuts are marked** (ENG-11) | `// ponytail: <limit>, <upgrade path>` on every deliberate shortcut. |
| **UI details** (UI-02 to UI-05) | No white focus rings: keyboard focus is a soft background; a mouse click doesn't take focus. Every control has a unique accessible label. Every path field has Browse. |
| **Gold means AI; status needs more than colour** | Project golden rules 12 and 13 (`AGENTS.md`). |
| **Generated client only** | Project golden rule 7: the frontend talks to the backend only through `make gen-api` output. |
| **Tests** (TST-01, TST-05, TST-06) | A fix ships with a test that fails without it. Every kit control has screenshot goldens in light and dark. CI is the reference. |
| **Git** (GIT-01, GIT-03) | No AI attribution, ever. One logical change per commit, only after `make check` passes. |

## 2. Folder structure (`frontend/src/`)

```
styles/
  tokens.css          ← the only place with colours, sizes, radii, shadows, motion (from Ground Station)
  base.css            ← resets, fonts, scrollbars, focus style
ui/                   ← THE KIT: one file per control, all states, no app data
  index.ts            ← the kit's only entry point; features import from "@/ui"
  Button.tsx  IconButton.tsx  StatusChip.tsx  status.ts  ViewSwitcher.tsx  SwitcherMenu.tsx  Tag.tsx  EmptyState.tsx
  fields/      TextField  SearchField  Select  PathField (always with Browse)
  controls/    Switch  Segmented  Slider  Stepper  Checkbox
  data/        Meter  Sparkline  KpiTile  Thumbnail
  collection/  Collection (one component, four views)  DataTable  ListRow  GridCard  BoardColumn
  layout/      AppShell  Sidebar  PageHeader  Panel  SidePanel (closes and reopens)  Floating (panel, toolbar)  Modal
  canvas/      NodeCanvas (React Flow wrapper)  Palette  Inspector  ZoomControl  nodes/FlowNode  nodes/ModelNode
  settings/    SettingsGroup  SettingRow (renders every control type from a schema row)
  motion.ts    durations and easings, read from tokens; reduced-motion aware
  icons.tsx    the one icon set
app/                  ← router, providers, AppShell mount
features/<screen>/    ← one folder per screen: Page.tsx + its data config (columns.ts, views.ts, blocks.ts)
  home/ enhance/ results/ flows/ designer/ training/ datasets/ models/ settings/
lib/
  api/                ← generated client (golden rule 7)
  queries/            ← TanStack Query hooks, one per resource
  prefs.ts            ← one Zustand store for UI preferences: sidebar collapsed, side panel open
                        per page, view per page, theme. Persisted.
```

**Import rules:** `features/*` may import `ui`, `lib` and `app`, but never another feature. `ui/` may
import only `styles` and `ui`: no `lib`, no app data. A component used by two features moves into
`ui/` (rule of two).

## 3. How the shared parts fit the design

| Pattern on the canvas | Built once as | Used by |
|---|---|---|
| Window-high shell, collapsible sidebar, header per page, no page scroll | `ui/layout/AppShell`, `Sidebar`, `PageHeader` | every screen |
| Right-hand panel with a header toggle and × | `ui/layout/SidePanel` + `prefs.sidePanel[page]` | Home, Enhance, Results, Training, Datasets, Models |
| Table / List / Grid / Board of the same items | `ui/collection/Collection` with `views={['table','list','grid','board']}`, plus a row and a card renderer per feature | Results, Models (Datasets: grid) |
| Status chip (colour + icon + word) | `ui/StatusChip` + one map in `ui/status.ts` | queue, results, models, training, boards |
| Header switcher (instead of a second side bar) | `ui/SwitcherMenu` | Training runs, Datasets, Flows |
| Node canvas with palette rail, floating inspector, toolbar, zoom, minimap | `ui/canvas/NodeCanvas` with slots; blocks come from the backend catalogs | Flows, Model designer |
| Settings rows | `ui/settings/SettingRow`, driven by `features/settings/schema.ts` | the Settings dialog |
| Modal dialog (focus moves in, Tab trapped, Esc and backdrop close, focus restored, page behind inert) | `ui/layout/Modal` (on the native `<dialog>` with `showModal()`: platform first, ENG-08) | Settings, confirmations |
| About content (identity, links, projects) | data in `features/settings/about.ts`, rendered by kit parts | Settings → About |

## 4. Recipes (copy into `frontend/ARCHITECTURE.md`)

- **A new setting:** one row in `features/settings/schema.ts` (id, label, help, control type, restart
  flag), plus the backend key in `app_settings` and `.env.example`. No new component.
- **A new view of a list:** a renderer passed to `Collection`. Never a second list component.
- **A new Flows or Forge block:** backend catalog only (`siqe.flows.catalog`, `siqe.forge.catalog`).
  The palette and node render it from data.
- **A new status:** one entry in `ui/status.ts`.
- **A new screen:** a route, plus `features/<name>/Page.tsx` composing kit parts, plus one sidebar
  list entry.
- **A new control:** a file in `ui/`, with every state, a `/kit` entry and goldens. Only when no
  existing control fits.

## 5. How the rules are enforced (architecture tests, ARC-14)

These run in `make check` and in CI, so a broken rule fails the build:

1. **Tokens only:** a source-scan test fails on a hex colour, `rgb(`, `px` literal or inline `style`
   in `features/**`. There is a ratchet list for legacy files, which can only shrink.
2. **Layers:** an import-scan test fails if `features/a` imports `features/b`, or `ui/` imports `lib/`.
3. **No duplicates:** `jscpd` (MIT, dev-only) at a low threshold over `src/`. A copy-paste block fails CI.
4. **Kit coverage:** a `/kit` route renders every `ui/` control in every state. Playwright screenshots
   it in light and dark (TST-06). A `ui/` file without a kit entry fails the test.
5. **No page scroll:** every route at 1280×720 and 1440×900 has
   `document.scrollingElement.scrollHeight <= innerHeight`.
6. **Accessibility:** every interactive element has a unique accessible name (axe check in Playwright, UI-03).

## 6. Definition of done for a screen

It only composes kit parts. The architecture tests pass. It has an e2e test of its main flow and
screenshots in light and dark. Its right panel closes and reopens. It doesn't scroll at 1280×720.
`make check` is green. The commit carries no AI attribution.
