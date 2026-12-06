# Next session: start here

Update this file at the end of every session: done, in progress, next, blockers.

## State (6 December 2026)

- **Done (S0 Tasks 1, 2, 4):** planning branch squash-merged (`6ce605c`), `scripts/perf/baseline.sh` added (`162c7be`), CPU baseline and idle-waste reductions recorded in [docs/perf.md](../perf.md) (`3267a49`, `63498d3`, `e9b5654`, `147931a`).
- **Done (S1 Slice 1 — schema, auth scopes, bind guard, Forge priority yield):**
  - `0675a85`: Alembic migration `0008_api_v1` (`api_keys.scopes`, `jobs.priority`/`client_ref`/`key_id`, `v1_inputs`, `v1_idempotency`), `require_scope` + `--scope` on `siqe keys create`, `/api/v1/health` open path, and startup guard refusing `SIQE_API_AUTH=off` on non-loopback `SIQE_BIND`.
  - `63eb608`: Forge training chunks poll every 1 s for waiting interactive AI jobs, yield cleanly at the next step boundary with checkpoint saved, and pause 2 s before re-queuing.
  - Verified live on CPU stack: migration `0007 -> 0008` succeeded; Forge contention wait dropped **186.49 s → 30.19 s** (83.8% faster, 6.18×) and total time **186.75 s → 31.52 s** (83.1% faster, 5.92×), with `forge.yield_for_interactive` firing within ~1 s ([docs/perf.md §8](../perf.md#8-s1-forge-yield-contention-before--after)).
- **In progress:** **S1 (Freeze and API v1)**. Feature freeze on Studio, Library and the Flows editor.

## Do next (S1 Slice 2+)

1. **Build `jobs.service` + `/api/v1/` routes** as specified in [ai-focus.md §5](ai-focus.md#5-lucidra-integration-contract-v1):
   - `GET /api/v1/health`, `GET /api/v1/capabilities` (with `ETag`)
   - `HEAD` / `PUT /api/v1/inputs/sha256:{digest}` (streaming SHA-256 verification, `imaging.io.inspect` header check, no previews/indexing, retention expiry) + shared `SIQE_PATH_ROOTS` resolution
   - `POST /api/v1/jobs` (`Idempotency-Key`, `dry_run`, `priority`, `client.ref`, `max_active_jobs_per_key` limit `429 limits.too_many_jobs`), `GET /api/v1/jobs`, `GET /api/v1/jobs/{id}`, `POST /api/v1/jobs/{id}/cancel`, `DELETE /api/v1/jobs/{id}`
   - `GET /api/v1/events` and `GET /api/v1/jobs/{id}/events` (SSE with `Last-Event-ID` replay ring buffer and ≤ 4 events/s coalescing)
   - `GET /api/v1/jobs/{id}/outputs/{name}` (streaming with `ETag` and `Range`)
   - `POST /api/v1/embeddings/image`, `POST /api/v1/embeddings/text`, `GET /api/v1/embeddings/models/{id}`, `POST /api/v1/analyze`
2. **Contract tests & OpenAPI v1 freeze:** `backend/openapi-v1.json`, CI breaking-diff check, `backend/tests/contract/`, and `siqe enhance` CLI command on top of v1.
3. **Remaining S0 items when owner provides input/hardware:** crash/annoyance list triage, [ai-focus.md §9.2](ai-focus.md#92-still-open) open questions, GPU RTX 3090 baseline (`make up-gpu`), and 5× integration repeat run.

## Blockers and notes

- **GitHub push (`main`):** local commits are ahead of `origin/main`; configure GitHub auth in WSL (`gh auth login`, SSH key, or Windows GCM) and run `git push origin main`.
- **WSL2 GPU passthrough:** `make up-gpu` failed at container start (`nvidia-container-cli: initialization error: WSL environment detected but no adapters were found`; `/usr/lib/wsl/lib` lacks CUDA libs). GPU RTX 3090 baseline numbers remain **unverified**.
- The first release after the rename needs a CHANGELOG note: installs whose `.env` sets `SIQE_REGISTRY` or `SIQE_UPDATE_REPO` to the old account must change them to `ghcr.io/ameralreyahi` and `AmerAlreyahi/super-image-quality-enhancer`.
