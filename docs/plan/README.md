# Planning artifacts

Review pages produced while planning the rebuild. Open the HTML files in a browser; they are self-contained.

| File | What it is | Published copy |
|---|---|---|
| [HANDOVER.md](HANDOVER.md) | **Start here when continuing locally** (any agent, e.g. Antigravity): state, the owner's binding rules, decisions, phases with exit gates, first tasks | |
| [ai-focus.md](ai-focus.md) | **Current master plan:** SIQE becomes an AI engine for any app (first client: Nyra, formerly Lucidra). Keep/trim/drop per feature, target architecture, the `/api/v1/` contract, phases S0 to S5, budgets | |
| [gemini-brief.md](gemini-brief.md) | **Paste-ready first message for the builder (Gemini)**: read order, the owner's rules, scope, how to report | |
| [frontend-architecture.md](frontend-architecture.md) | **Frontend structure**: one shared kit (rule of two), screens only compose, folders, recipes, architecture tests | |
| [app-build-plan.md](app-build-plan.md) | **Build plan for the new app** (for Gemini or any builder): screens, app-shell rules, backend gaps, phases F/D/T/R, the Docker images, the Tauri desktop app, the rename checklist, owner decisions | |
| [frontend-redesign-brief.md](frontend-redesign-brief.md) | Full frontend redesign in Claude Design: goals, design-source choice (COARCH, Lucidra/Nyra, Ground Station), backend feature list, gates | |
| [NEXT_SESSION.md](NEXT_SESSION.md) | Handover: what to do first in the next session | |
| [blueprint.html](blueprint.html) | Plan v1: product vision, interactive UI mockups (Studio, AI Lab, Library, Flows, Forge), operation catalog, decision form | [claude.ai artifact](https://claude.ai/artifact/HE5trVkqVBFrXt41QV67oy) |
| [architecture.html](architecture.html) | Architecture (v3, approved), rendered from [../architecture.md](../architecture.md) | [claude.ai artifact](https://claude.ai/artifact/124cg3ktgoJFkMbeh6P6oj) |
| [phase7-model-packages.md](phase7-model-packages.md) | (Parked until after S3) Phase 7 plan: model packages for text to image and image to image (Qwen-Image, Qwen-Image-2.1), prerequisites, steps and error codes | |
| [render.py](render.py) | Regenerates `architecture.html` from `docs/architecture.md` | |

`docs/architecture.md` is the source of truth. After editing it, run `python docs/plan/render.py` (needs `pip install markdown`). Diagrams in the Markdown use Mermaid and render on GitHub.
