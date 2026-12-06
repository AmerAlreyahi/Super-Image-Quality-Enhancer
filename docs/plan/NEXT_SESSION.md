# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (6 December 2026)

- **Done:** the refocus is planned and accepted. Master plan [ai-focus.md](ai-focus.md), decision [ADR 0014](../adr/0014-ai-focus-and-lucidra-integration.md), README note and roadmap, AGENTS.md pointer. No code has changed. Lucidra's side of the contract is in the Lucidra repository, `docs/integrations/siqe.md`.
- **In progress:** nothing.
- **Phase:** S0 (stabilise and measure). Feature freeze on Studio, Library and the Flows editor.

## Do first (S0)

1. **Get the owner's answers** to the open questions in [ai-focus.md §9](ai-focus.md#9-open-questions-for-the-owner), at least 1 (repository and registry names: `AmerZuher` vs `AmerAlreyahi`), 2 (infrastructure option D or B) and 6 (is there real data to export).
2. **Write the baseline script** (`scripts/perf/baseline.sh` or `siqe bench`) for every row of [ai-focus.md §8](ai-focus.md#8-budgets-for-the-ai-server). It must run on the owner's PC with `make up` and `make up-gpu` and print a block to paste into `docs/perf.md`. A cloud session has no Docker daemon and no GPU: write and unit-test the script here, and ask the owner to run it.
3. **Confirm or reject the suspected causes** in [ai-focus.md §1.2](ai-focus.md#12-pain-points-with-evidence) with numbers, most importantly: does an AI Lab run wait behind a Forge training chunk (single `siqe-gpu` queue)?
4. **Cut idle waste that survives the trim** (small PRs, each with before/after numbers): no `/api/system` refetch while the socket is live (`frontend/src/lib/api/queries.ts`); slower heartbeats when no browser is connected (`siqe/workers/heartbeat.py`); no import-folder schedule when the folder is unused (`siqe/library/schedule.py`).
5. **Ask the owner for their crash and annoyance list**, triage it into "fix now" and "goes away with the trim".

## Then (S1)

Build `/api/v1/` exactly as in [ai-focus.md §5](ai-focus.md#5-lucidra-integration-contract-v1), behind a thin `jobs.service` layer so S3 can swap Temporal out without touching the API. Contract tests in `backend/tests/contract/`, committed `openapi-v1.json`, CI check for breaking diffs.

## Blockers and notes

- No Docker and no GPU in cloud sessions; all measurements come from the owner's machines (Windows 11 and Ubuntu, RTX 3090).
- The git clone in cloud sessions may be shallow (one commit), so history-based bug counts are not possible there.
- `huggingface.co` and `download.pytorch.org` may be blocked in sandboxes (AGENTS.md).
