# Frontend Architecture

One shared UI kit (`src/ui/`), screens that only compose (`src/features/`), and data-driven navigation and settings.

## Folder Map (`frontend/src/`)

```text
styles/
  tokens.css          # Only source of colours, spacing, radii, type roles, shadows, and motion (dark + light)
  base.css            # Resets, fonts, scrollbars, focus style
ui/                   # The shared kit: one file per control, all states, no app data
  index.ts            # The kit's sole public entry point; features import from "@/ui"
  Button.tsx  IconButton.tsx  StatusChip.tsx  status.ts  ViewSwitcher.tsx  SwitcherMenu.tsx  Tag.tsx  EmptyState.tsx
  fields/             # TextField, SearchField, Select, PathField (always with Browse)
  controls/           # Switch, Segmented, Slider, Stepper, Checkbox
  data/               # Meter, Sparkline, KpiTile, Thumbnail
  collection/         # Collection (table/list/grid/board), DataTable, ListRow, GridCard, BoardColumn
  layout/             # AppShell, Sidebar, PageHeader, Panel, SidePanel, Floating, Modal
  canvas/             # NodeCanvas (React Flow wrapper), Palette, Inspector, ZoomControl, nodes/FlowNode, nodes/ModelNode
  settings/           # SettingsGroup, SettingRow (renders every control type from a schema row)
  motion.ts           # Durations and easings read from tokens; reduced-motion aware
  icons.tsx           # Single shared icon set
app/                  # Router, providers, nav.ts, AppShell mount
features/<screen>/    # One folder per screen: Page.tsx + data config (columns.ts, views.ts, blocks.ts, schema.ts)
  home/ enhance/ results/ flows/ designer/ training/ datasets/ models/ settings/
lib/
  api/                # Generated OpenAPI client (make gen-api)
  queries/            # TanStack Query hooks, one per resource
  prefs.ts            # Persisted UI preferences store (sidebar collapsed, side panel open per page, view per page, theme)
  brand.ts            # Single source of product name and public links
```

## Import Rules

- `features/*` may import from `@/ui`, `@/lib`, and `@/app`, **never** from another `features/*` folder.
- `ui/*` may import **only** from `@/styles` and `@/ui`: never from `@/lib`, `@/app`, or `@/features`.
- `features/*` never writes hex colours, `rgb(`, `px` literals, or inline `style={{ ... }}` objects.
- If a component, helper, or hook is needed a second time, move it into `ui/` or `lib/` (rule of two).

## Recipes

- **A new setting:** Add one row in `features/settings/schema.ts` (id, label, help, control type, default, and optional `restart` flag), plus the backend key in `app_settings` and `.env.example`. Never build a one-off control component.
- **A new view of a list:** Pass a row or card renderer to `Collection` in `ui/collection/`. Never build a second list or grid component.
- **A new Flows or Forge block:** Add it to the backend catalog (`siqe.flows.catalog` or `siqe.forge.catalog`). The canvas palette and node renderers build from that data automatically.
- **A new status:** Add one entry in `ui/status.ts` (pairing tone, icon, and label).
- **A new screen:** Add a route in `app/router.tsx`, a `features/<name>/Page.tsx` composing kit parts, and one entry in `app/nav.ts`.
- **A new control:** Only when no existing kit control fits. Add one file in `ui/` covering every state (hover, focus, pressed, disabled, loading, error), export it from `ui/index.ts`, and add a `/kit` showcase entry with dark and light screenshots.

## Architecture & Verification Commands

```bash
# Lint, type-check, and unit tests (includes architecture scan tests)
cd frontend && pnpm lint && pnpm typecheck && pnpm test

# Architecture tests only
cd frontend && pnpm test src/test/architecture.test.ts

# Shell & layout e2e check against a running Vite preview / app server
cd frontend && SIQE_BASE_URL=http://127.0.0.1:4173 pnpm exec playwright test e2e/shell.spec.ts

# Full repository check (backend + frontend)
make check
```
