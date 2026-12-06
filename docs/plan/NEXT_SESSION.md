# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (6 December 2026)

- **Done:** the refocus is planned and accepted. Master plan [ai-focus.md](ai-focus.md), decision [ADR 0014](../adr/0014-ai-focus-and-lucidra-integration.md), README note and roadmap, AGENTS.md pointer. Lucidra's side of the contract is in the Lucidra repository, `docs/integrations/siqe.md`.
- **Done:** the owner answered questions 1, 2, 4 and 6 ([ai-focus.md §9.1](ai-focus.md#91-answered-6-december-2026)):
  1. Owner renamed to `AmerAlreyahi` everywhere (compose image names `ghcr.io/ameralreyahi/…`, Update Center default `SIQE_UPDATE_REPO`, CI image scan, model manifest links, README, docs, frontend fixtures). Only `docs/research/resolution-revolution.pdf` still contains the old name (historical, embedded links to a pinned commit). Backend unit tests (240) and `UpdatesDrawer.test.tsx` pass.
  2. Infrastructure: **option D decided** for S3; option B is the fallback only.
  4. Face recognition: no non-commercial weights bundled or auto-downloaded; opt-in download with licence acceptance at most; people grouping out of S0–S3.
  6. **No export tool**: S2 drops Library and Studio data with a release note warning.
- **In progress:** nothing.
- **Phase:** S0 (stabilise and measure). Feature freeze on Studio, Library and the Flows editor.

## Do first (S0)

1. **Ask the owner the questions still open** in [ai-focus.md §9.2](ai-focus.md#92-still-open) (Flows edit blocks, Update Center opt-in, VPS, web UI scope, `siqe migrate-db`). None blocks S0.
2. **Write the baseline script** (`scripts/perf/baseline.sh` or `siqe bench`) for every row of [ai-focus.md §8](ai-focus.md#8-budgets-for-the-ai-server). It must run on the owner's PC with `make up` and `make up-gpu` and print a block to paste into `docs/perf.md`. A cloud session has no Docker daemon and no GPU: write and unit-test the script here, and ask the owner to run it.
3. **Confirm or reject the suspected causes** in [ai-focus.md §1.2](ai-focus.md#12-pain-points-with-evidence) with numbers, most importantly: does an AI Lab run wait behind a Forge training chunk (single `siqe-gpu` queue)?
4. **Cut idle waste that survives the trim** (small PRs, each with before/after numbers): no `/api/system` refetch while the socket is live (`frontend/src/lib/api/queries.ts`); slower heartbeats when no browser is connected (`siqe/workers/heartbeat.py`); no import-folder schedule when the folder is unused (`siqe/library/schedule.py`).
5. **Ask the owner for their crash and annoyance list**, triage it into "fix now" and "goes away with the trim".

## Then (S1)

Build `/api/v1/` exactly as in [ai-focus.md §5](ai-focus.md#5-lucidra-integration-contract-v1), behind a thin `jobs.service` layer so S3 can swap Temporal out without touching the API. Contract tests in `backend/tests/contract/`, committed `openapi-v1.json`, CI check for breaking diffs.

## Blockers and notes

- The first release after the rename needs a CHANGELOG note: installs whose `.env` sets `SIQE_REGISTRY` or `SIQE_UPDATE_REPO` to the old account must change them to `ghcr.io/ameralreyahi` and `AmerAlreyahi/super-image-quality-enhancer`. The Release images workflow already pushes to `ghcr.io/<repository owner, lowercased>`, so it needs no change.

- No Docker and no GPU in cloud sessions; all measurements come from the owner's machines (Windows 11 and Ubuntu, RTX 3090).
- The git clone in cloud sessions may be shallow (one commit), so history-based bug counts are not possible there.
- `huggingface.co` and `download.pytorch.org` may be blocked in sandboxes (AGENTS.md).
