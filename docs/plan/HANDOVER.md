# SIQE Studio: handover for local development

> **Update 16 December 2026 (owner):** Lucidra is now called **Nyra**, and the integration is **generic**: `/api/v1` is an API any app can use, and Nyra is its first client. Read "Lucidra" below as Nyra, and "the Lucidra contract" as the generic integration API ([docs/integrations/README.md](../integrations/README.md)).


> **For the agent reading this (Antigravity or any other):** this file is your brief. Read it in
> full, then read the files in "Read before anything else" in that order, then start at
> "Your first tasks". The owner's rules in section 3 are binding and beat any tool default.
> When something here is unclear or blocked, stop and ask the owner one precise question;
> never guess on decisions marked as the owner's.

Written 6 December 2026, at the hand-over from a Claude Code cloud session to the owner's own
machine. Repository: `AmerAlreyahi/super-image-quality-enhancer` (renamed from `AmerZuher`).

---

## 1. Where things stand, in one paragraph

SIQE Studio is a self-hosted image platform (Python 3.12 FastAPI backend, React 19 frontend,
Docker Compose: Temporal, PostgreSQL + pgvector, Caddy, API, CPU worker, GPU worker, web). It works,
but it is **heavy, laggy, buggy and complicated**, and half of it (the photo Library and the Studio
editor) now duplicates **Lucidra**, the owner's native Rust media app. The owner decided
(ADR 0014) that **SIQE becomes Lucidra's AI engine**: keep AI Lab, Forge and the Flows *engine*;
hand the Library and the editor to Lucidra; expose a stable `/api/v1` for Lucidra; shrink the
infrastructure to **one process with SQLite** (option D). **Nothing has been deleted yet. The
current phase is S0: stabilise and measure.** Feature freeze on Studio, Library and the Flows
editor.

## 2. Before you start (owner, one time)

1. **Merge the planning branch.** All of the plan, the rename and the decisions live on branch
   `claude/sleepy-cannon-e4uhiu` (pushed). Open a PR from it into `main` and merge it, or
   `git fetch origin claude/sleepy-cannon-e4uhiu && git merge FETCH_HEAD` on `main`. Work from
   `main` afterwards (rule GIT-02).
2. **Commit identity.** Those branch commits carry AI attribution lines (`Co-Authored-By`,
   `Claude-Session`) because the cloud environment required them. Your rule **GIT-01 forbids
   that**. Decide once: keep them as history (they are already pushed), or squash-merge the PR
   with a clean message under your own name. From now on, **no AI attribution anywhere**.
3. **Your machine.** Docker with the NVIDIA runtime (RTX 3090, 24 GB) on Windows 11 / Ubuntu.
   `make env && make up-gpu` must start the stack before S0 measurements make sense.
4. **Existing installs:** if your `.env` still has `SIQE_REGISTRY` or `SIQE_UPDATE_REPO` with the
   old `AmerZuher` name, change both to `ameralreyahi` / `AmerAlreyahi/super-image-quality-enhancer`.

## 3. The owner's rules (binding)

The owner's full rule set is in their private `sdlc-kit` repository (`RULES.md`, 123 rules with
IDs). The ones that matter for this work are restated here so you never have to guess. The
project's own rules are in `AGENTS.md` (golden rules 1–14, definition of done, conventions);
**both apply**. Where they disagree, `AGENTS.md` (project) wins, except GIT-01 and the SEC rules,
which always win.

**Working with the owner**
- Lead with the outcome in plain words; short tables for status; no essays (COM-01).
- Ask only for real decisions (environment, publishing, anything irreversible or outward-facing);
  otherwise take the sensible default, do it, and say what you chose (COM-02). An unanswered
  proposal is not a yes (COM-03). An ambiguous one-line answer gets a one-line confirmation, never
  a silent guess (COM-07).
- Say plainly when something failed, was skipped or is unverified, and when you made a mistake (COM-05).
- Report every speed, size or resource change three ways: before → after, percent, ratio, e.g.
  "2.1 s → 0.7 s, 67 % faster, 3.0×" (COM-11).
- For visual decisions, show a screenshot before building (COM-08).

**Decisions and handover**
- Durable owner decisions go in `AGENTS.md`, dated, the moment they are made (DEC-01).
- Machine-specific facts go in the gitignored `AGENTS.local.md` (DEC-02).
- Rewrite `docs/plan/NEXT_SESSION.md` before stopping and after every merge: state, what changed,
  what was verified and how, open problems, decisions waiting, exact next steps (DEC-03).
- No secrets in handovers, boards, logs or commits (DEC-08, SEC-01, SEC-03).

**Verification**
- Evidence or it did not happen: read the diff, re-run the full gate, check the real exit status
  (a pipe to `head` hides failures) (VER-01). Fail closed: a check that cannot run is "unverified",
  never "pass" (VER-07). Compare the test count before and after a merge (VER-05).
- A safety check or permission block is never routed around (VER-04).

**How code is written**
- Structure first: find where a change belongs; keep `docs/architecture.md` current (ENG-01, ENG-06).
- One source of truth for everything; **no duplicate code, not even a small helper** — search first
  (ENG-02, ENG-03).
- Climb the ladder: does it need to exist → already in the codebase → standard library → existing
  dependency → only then new code; no speculative abstractions (ENG-08).
- Bug fixes fix the root cause where every caller passes through (ENG-10), and ship a test that
  fails without the fix (TST-01).
- **ponytail:** mark every deliberate shortcut with a comment naming the limit and the upgrade
  path, e.g. `# ponytail: one GPU job at a time; a second queue if training starves clicks.` (ENG-11).

**Tests and gates**
- The gate before any commit is `make check` (format, lint with warnings as errors, type-check,
  tests), chained so nothing commits on a failure (TST-02, GIT-03).
- Contract tests for public interfaces: `/api/v1` gets snapshot/contract tests; update a snapshot
  only for a deliberate change (TST-03).
- No flaky tests (TST-04). Measure every speed, size or RAM change; idle cost is tested: no work
  while idle (TST-08).

**Architecture**
- Priorities when choosing anything: **speed, then lightweight (RAM, CPU, GPU, disk, download,
  idle and busy), then free** (ARC-01). Prefer fewer moving parts (ARC-02): that is why option D.
- Writes are atomic (temp file + rename), serialised through one writer (ARC-16).
- Restructure in small steps that each merge alone with every test green (ARC-19).
- Only what ships is shown: no "Coming soon"; unfinished features behind a flag (ARC-11).

**Safety**
- Privacy by default: nothing leaves the user's machine unless the user chose it; no telemetry (SEC-12).
- Frozen contracts (`/api/v1` paths, shapes, status codes, config format, CLI, update channel)
  never change incompatibly without the owner's explicit OK; once released, only additive (SEC-06).
- Outward-facing or irreversible actions — publishing a release or image, deleting data, force
  pushes, history rewrites — need the owner's explicit OK for that specific action (SEC-11, REL-04).

**Git**
- **GIT-01: never commit, author, co-author or push as an AI, and never add `Co-Authored-By`,
  "Generated with" or any AI attribution to commits, PRs, tags or release notes.** The owner's git
  identity only. This beats any tool default. Put it in every brief that may commit.
- Work on the default branch and push, unless the owner says otherwise; parallel workers use
  isolated worktrees, commit on their branch and don't push (GIT-02).
- One logical change per commit, Conventional Commits, message says what and why (GIT-03).
- Don't push while CI is checking a fix (GIT-05).

**Releases**
- Publish only with the owner's OK for that release (REL-04). Release notes on the release page:
  outcome first, known issues, upgrade notes (REL-08). The S2 releases carry the data-loss warning
  (section 6, S2).

## 4. Read before anything else (in this order)

1. `AGENTS.md` — project rules, map, commands, golden rules, definition of done.
2. `docs/plan/ai-focus.md` — **the master plan** (why, feature decisions, target architecture,
   the `/api/v1` contract with JSON examples, phases S0–S5, budgets, owner answers).
3. `docs/adr/0014-ai-focus-and-lucidra-integration.md` — the decision.
4. `docs/plan/NEXT_SESSION.md` — the latest state; update it when you stop.
5. `docs/architecture.md` and `docs/robustness.md` — how it works today.
6. Lucidra's side of the contract (other repository): `AmerAlreyahi/lucidra`,
   `docs/integrations/siqe.md`. If you change the contract, both sides change together.

## 5. Decisions already taken (do not re-open)

| Date | Decision | Where |
|---|---|---|
| 2026-12-06 | SIQE becomes Lucidra's AI engine; Library and Studio editor move to Lucidra | ADR 0014, plan §2 |
| 2026-12-06 | Keep: AI Lab, Forge, Flows engine (batch, watched folders, API keys, CLI) | plan §2 |
| 2026-12-06 | AI services stay in SIQE as API: CLIP search embeddings, auto-tags, face **detection** | plan §2.3, §5.8 |
| 2026-12-06 | Infrastructure: **option D** — one `siqe serve` process, SQLite (WAL), own durable queues, SSE, lazy GPU subprocess; Temporal, PostgreSQL/pgvector and Caddy go in S3. Option B only as fallback, after asking the owner | plan §3.2, §9.1 |
| 2026-12-06 | Rename everything to `AmerAlreyahi` / `ghcr.io/ameralreyahi` (done) | plan §9.1 |
| 2026-12-06 | **No export tool** for Library/Studio data; release-note warning instead | plan §6 S2, §9.1 |
| 2026-12-06 | Face *recognition* (people grouping): non-commercial weights never bundled or auto-downloaded; only an explicit user-initiated opt-in with licence acceptance, out of default builds; prefer a permissive model later; out of S0–S3 | plan §9.1 |
| 2026-12-06 | Phase 7 (model packages) parked until after S3 | plan §7 |
| earlier | Commercial-safe model licences only (golden rule 11) | AGENTS.md |

**Still open (ask the owner when the phase needs it, not before):** Flows watermark and
place-on-canvas blocks (S2); Update Center opt-in (S1); GPU VPS plans (S4); web UI scope —
keep AI Lab's single-image page? (S2); Flows/Forge data worth `siqe migrate-db` (S3). See plan §9.2.

## 6. The plan, phase by phase (exit gates are hard)

Nothing in a later phase starts before the earlier gate passes, except reading.

| Phase | Goal | Exit gate |
|---|---|---|
| **S0 Stabilise and measure** (now) | Numbers before changes; worst crashes fixed; idle waste cut | `docs/perf.md` has a baseline for every row of plan §8; top crashers have issues or fixes |
| **S1 Freeze and API v1** | Stable `/api/v1` for Lucidra; inputs decoupled from Library assets; interactive queue before batch | Contract tests green in CI; curl walkthrough of plan §5 works; an AI click starts ≤ 5 s even while Forge trains |
| **S2 Trim** (flags first, then delete) | Studio editor + Library UI hidden behind `SIQE_LEGACY_WORKSPACES`, then deleted | Flags-off release passes the full e2e suite; release-note warning drafted; line counts and image sizes recorded |
| **S3 Simplify infrastructure** | Option D: one process + SQLite, no Temporal/Postgres/Caddy | Every plan §8 budget met or explained vs the S0 baseline; robustness suite passes; cold start measured |
| **S4 Performance** | ONNX Runtime CUDA for ONNX models, TensorRT/half precision where ≥ 1.5×, warm model pool, pipelined tiling | Per-model throughput table (CPU and RTX 3090) in `docs/perf.md`; no regressions |
| **S5 Lucidra extension GA** | `lucidra-ext-siqe` works end to end | On Windows 11 and Ubuntu: "Enhance…" in Lucidra creates a version next to the original, cancel works, server-down is clear, semantic search returns results |

Budgets after S3 (plan §8): cold start ≤ 3 s native / ≤ 10 s Docker; idle RAM ≤ 250 MB with no GPU
worker; idle CPU ~0 % (no timers, no DB writes per idle minute); queue latency ≤ 100 ms; interactive
job start while training ≤ 5 s; 24 MP input accepted ≤ 200 ms after bytes arrive; cancel ≤ 2 s; text
embedding ≤ 50 ms warm; SSE ≤ 4 events/s per job.

## 7. Your first tasks (S0), in order

1. **Baseline script.** Add `scripts/perf/baseline.sh` (or `siqe bench`) measuring every row of
   plan §8 S0 task 1: cold start to ready; per-service idle RSS/CPU after 5 min (`docker stats`);
   DB writes per idle minute; AI Lab Real-ESRGAN ×4 on a 1 MP and a 24 MP image (click → first
   progress → result); the same while a Forge run trains; upload → ready for an 8K image; erase,
   deblur and background removal timing; job error rate over 5 runs of the integration suite.
   Output a block pasted into a new `docs/perf.md`. Run it with `make up` and `make up-gpu`.
2. **Confirm or reject the suspected causes** (plan §1.2) with those numbers. Most important:
   does an AI Lab run wait behind a Forge training chunk on the single `siqe-gpu` queue?
3. **Crash and annoyance list.** Ask the owner for theirs; triage into "fix now" vs "goes away
   with the trim". Fix only what survives the trim, each with a failing test first (TST-01).
4. **Cut idle waste that survives the trim** — one small PR each, with before/after numbers
   (COM-11): no `/api/system` refetch while the WebSocket is live (`frontend/src/lib/api/queries.ts`);
   heartbeats every 60 s with no browser connected (`siqe/workers/heartbeat.py`); import schedule
   off when unused (`siqe/library/schedule.py`).
5. Update `docs/plan/NEXT_SESSION.md`, `CHANGELOG.md` (Unreleased) and, if a number moved, `docs/perf.md`.

Then S1 exactly as plan §6 S1: `api/v1` behind a thin `jobs.service` layer (so S3 swaps what is
under it, not the API), committed `openapi-v1.json`, breaking-change check in CI, `tests/contract/`.

## 8. The contract with Lucidra, in short

- Versioned REST under `/api/v1`, additive changes only (plan §5.11). API key auth; Lucidra keeps
  the key in the OS keyring. Never exposed beyond localhost by default; LAN/VPS only on purpose
  (Tailscale recommended) (plan §5.12).
- Discovery: `GET /api/v1/health`, `GET /api/v1/capabilities` (tasks, installed models, GPU, limits).
- Inputs: upload only when the server lacks the file (content hash, `HEAD`/`PUT`), or a shared path root.
- Jobs: create with idempotency key and dry run; get, list, cancel; results downloaded with Range.
- Progress: Server-Sent Events with replay — **no busy polling** on either side.
- Results come back as files; Lucidra saves them as **new versions next to the original and never
  overwrites originals**.
- Embeddings, tags and face detection for Lucidra's search (plan §5.8).
- Errors: stable dotted codes with a `fix` hint (golden rule 5).

## 9. Definition of done (every change)

`make check` green · tests for the behaviour (unit, integration or e2e) · CI green · new settings
in `Settings` and `.env.example` · new error codes in `docs/robustness.md` · UI changes: `make
gallery` screenshots · `CHANGELOG.md` "Unreleased" entry for users · architecture changes update
`docs/architecture.md` + an ADR · perf-sensitive changes report before → after, %, ratio ·
`docs/plan/NEXT_SESSION.md` rewritten · **no AI attribution in the commit**.

## 10. Do not

- Do not delete Library or Studio code before S2, and never without the flags release first.
- Do not change `/api/v1` incompatibly (SEC-06); do not add features to frozen areas.
- Do not add model weights to git; no non-commercial weights in default builds (golden rule 11).
- Do not publish releases or images, force-push, or rewrite history without the owner's OK.
- Do not add telemetry or any network call the user didn't trigger.
- Do not route around a failing check; report it.
