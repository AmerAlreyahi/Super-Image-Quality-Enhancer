# Planning artifacts

Review pages produced while planning the rebuild. Open the HTML files in a browser; they are self-contained.

| File | What it is | Published copy |
|---|---|---|
| [HANDOVER.md](HANDOVER.md) | **Start here when continuing locally** (any agent, e.g. Antigravity): state, the owner's binding rules, decisions, phases with exit gates, first tasks | |
| [ai-focus.md](ai-focus.md) | **Current master plan:** SIQE becomes Lucidra's AI engine. Keep/trim/drop per feature, target architecture, the `/api/v1/` contract, phases S0 to S5, budgets | |
| [frontend-redesign-brief.md](frontend-redesign-brief.md) | **(Parked)** Full frontend redesign in Claude Design: goals, design-source choice (COARCH, Lucidra, Ground Station), backend feature list, gates | |
| [NEXT_SESSION.md](NEXT_SESSION.md) | Handover: what to do first in the next session | |
| [blueprint.html](blueprint.html) | Plan v1: product vision, interactive UI mockups (Studio, AI Lab, Library, Flows, Forge), operation catalog, decision form | [claude.ai artifact](https://claude.ai/artifact/HE5trVkqVBFrXt41QV67oy) |
| [architecture.html](architecture.html) | Architecture (v3, approved), rendered from [../architecture.md](../architecture.md) | [claude.ai artifact](https://claude.ai/artifact/124cg3ktgoJFkMbeh6P6oj) |
| [phase7-model-packages.md](phase7-model-packages.md) | (Parked until after S3) Phase 7 plan: model packages for text to image and image to image (Qwen-Image, Qwen-Image-2.1), prerequisites, steps and error codes | |
| [render.py](render.py) | Regenerates `architecture.html` from `docs/architecture.md` | |

`docs/architecture.md` is the source of truth. After editing it, run `python docs/plan/render.py` (needs `pip install markdown`). Diagrams in the Markdown use Mermaid and render on GitHub.
