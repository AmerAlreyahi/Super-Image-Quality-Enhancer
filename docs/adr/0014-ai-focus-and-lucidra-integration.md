# 0014. SIQE becomes an AI server for Lucidra; Studio and Library move out

- **Status:** Accepted by the owner, 6 December 2026; amended the same day with the owner's answers (infrastructure option D decided, no export tool, face-recognition licence rule)
- **Raised by:** the owner: SIQE Studio is "heavy, buggy, laggy and complicated", and its photo library and editor duplicate Lucidra, the owner's native Rust media player and library.
- **Plan:** [docs/plan/ai-focus.md](../plan/ai-focus.md)
- **Affects:** ADR 0002 (database), 0003 (Temporal), 0005 (edit documents), 0007 (Library), 0008 (Flows). Those records stay as history; they are superseded as each phase lands.

## Context

SIQE Studio has five workspaces (Studio, AI Lab, Library, Flows, Forge), about 21,000 lines of Python and 18,000 of TypeScript, 97 HTTP routes, 15 Temporal workflows, and a Compose stack of seven services and two one-shot jobs. Lucidra's plan locks a split: the photo library, viewer, albums, duplicates and trash live in Lucidra; AI lives outside Lucidra's core, in extensions and in SIQE. Reading the code also showed waste unrelated to features: work every 10 to 60 seconds with nothing to do, one GPU queue shared by interactive clicks and three-minute training chunks, every AI result processed and indexed as a new Library photo, and ONNX models that never use the GPU.

## Decision

1. **SIQE is an AI server, headless first.** It keeps AI Lab (all models, your own ONNX, tiling and the OOM ladder), Forge, and the Flows engine (batch and watched-folder pipelines, API keys, CLI). Its web UI shrinks to jobs, a before/after viewer, models, flows and Forge.
2. **Lucidra owns photos.** The Studio editor and the Library UI (browsing, albums, smart albums, duplicates, quarantine, location removal, import folder) are dropped, after a release that hides them behind a flag. There is no export tool: existing installs lose Library and Studio state when those parts are removed, and the release notes warn about it. AI services the Library used (CLIP embeddings, tags, face detection) stay as API endpoints; Lucidra stores the results.
3. **A versioned contract, `/api/v1/`**, for Lucidra and scripts: health and capabilities, content-addressed inputs (upload or a read-only shared path root), jobs with idempotency keys and interactive/batch priority, progress over Server-Sent Events (polling only as a fallback with backoff), cancel, results as files with provenance, embeddings, tags and faces, RFC 9457 errors, scoped API keys, additive-only changes within v1. Binds to localhost by default; reachable elsewhere only with keys, preferably over Tailscale; never a public port by default.
4. **Lighter infrastructure after the trim (decided: option D of plan §3.2):** one `siqe serve` process with SQLite in WAL mode, its own durable job queues, SSE for progress, and a GPU worker subprocess that starts on demand and exits when idle. Temporal, PostgreSQL, pgvector and Caddy are removed in S3. Option B (keep PostgreSQL, run Temporal's single-binary dev server) is the documented fallback only, used if D slips badly and after writing to the owner.
5. **No non-commercial weights by default.** SIQE (MIT) and Lucidra (GPL) both allow commercial use; open source is not the same as non-commercial. Face-recognition weights with a non-commercial licence (InsightFace/ArcFace) are never bundled or downloaded automatically; at most an explicit, user-initiated optional download that shows the licence and asks the user to accept "personal, non-commercial use", kept out of default builds. A permissively licensed recognition model (researched in S4) or one trained on a cleanly licensed dataset is preferred. People grouping is out of S0 to S3.
6. **Phases S0 to S5:** measure and stabilise, freeze and API v1, trim behind flags then delete, simplify infrastructure, performance (GPU ONNX, warm pool, tiling), Lucidra extension GA. Phase 7 (model packages) is parked until after S3.

## Alternatives considered

- **Keep SIQE as a full studio and make Lucidra call it anyway:** two libraries of the same photos, two sources of truth for tags and albums, and none of the weight goes away.
- **Fold the AI into Lucidra directly:** against Lucidra's locked decision (AI out of process, core works without AI or network), and Forge training needs Python and PyTorch.
- **Trim features but keep Temporal and PostgreSQL (option B):** less rewrite risk, but most of the start-up chain, idle load and moving parts remain for a single-user server. Kept as the documented fallback only.
- **Export tool for Library and Studio data:** planned at first; the owner has no real Library data worth migrating, so it was dropped.
- **gRPC or JSON-RPC instead of REST:** Lucidra's extension already speaks JSON-RPC to Lucidra over stdio; REST with SSE is easier to call from curl, the CLI and the web UI, and file downloads with `Range` come free.

## Consequences

- Golden rules 8 (edit formulas in three places) and 9 (Library indexing) and the SQL half of rule 10 retire in S2; rule 1 (deterministic workflows) is replaced in S3.
- Existing installs lose Library and Studio state (albums, tags, edits, AI results stored as Library assets) in the deletion release; the CHANGELOG and GitHub release notes of the flags-off and deletion releases carry a warning, which the Update Center shows.
- Forge datasets come from folders, zip uploads or shared paths instead of Library images.
- SIQE no longer stores per-photo data for Lucidra; inputs and outputs expire (24 hours and 7 days by default).
- The v1 OpenAPI document is committed and CI fails on a breaking diff.
