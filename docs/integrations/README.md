# Integrate any app with SIQE (API v1)

Any app can use SIQE as its AI engine through the versioned `/api/v1/` API: upload or share inputs,
start jobs, follow progress over SSE, download results, and get embeddings, tags and faces. Each app
signs in with its own API key and scopes and appears under Settings → Connected apps. **Nyra** (the
owner's photo library, formerly Nyra) is the first client and is used as the example below.

SIQE Studio (`0.4.x`) exposes the stable `/api/v1/` contract consumed by any client; Nyra's side lives in `docs/integrations/siqe.md` in `AmerAlreyahi/nyra`. Within `v1`, changes are strictly additive and guarded by the committed schema snapshot at `backend/openapi-v1.json`.

## Compatibility matrix

| SIQE Studio | API Version | Example client: Nyra extension | Notes |
|---|---|---|---|
| `0.4.x` (S3–S5) | `v1` | `0.6.x+` | Single-process `siqe serve`, SQLite WAL, SSE `/api/v1/events`, Range outputs, CLIP + face detect |
| `0.3.x` (S1) | `v1` | `0.6.x+` | Initial `/api/v1/` contract over Temporal |

## Deployment profiles

### 1. Localhost (same machine as the app)

Default bind is `127.0.0.1:8080`. Create one API key per app, with only the scopes it needs:

```bash
docker compose up -d
docker compose exec siqe siqe keys create "Nyra desktop" --scope run,embed
```

If photos sit on the same machine or mounted NAS, configure read-only shared path roots in `.env` to skip byte uploads:

```env
SIQE_PATH_ROOTS=photos=/mnt/photos:ro
```

### 2. Home server / NAS (Tailscale recommended)

Never expose plain HTTP or public unauthenticated ports. SIQE refuses to start if `SIQE_BIND` is non-loopback while `SIQE_API_AUTH=off`. Keep SIQE bound on loopback or require keys + TLS via Tailscale Serve:

```bash
tailscale serve --https=443 http://127.0.0.1:8080
```

Set `SIQE_API_AUTH=keys` in `.env` and store the `siqe_...` key only in the app's OS keyring.

### 3. Native Windows / Linux (`uv tool`)

```bash
uv tool install siqe[ai]   # or `siqe` for CPU/ONNX only
SIQE_DATA_DIR=./data siqe serve --host 127.0.0.1 --port 8080
```

## CI test fixture mode (`SIQE_FAKE_MODELS=1`)

A client's CI can run the full `/api/v1/` protocol (inputs, upscaled outputs, Range downloads, SSE progress, idempotency, embeddings, tags, and faces) without GPU hardware or downloaded model weights:

```bash
docker run -d --rm -p 8080:8080 -e SIQE_FAKE_MODELS=1 ghcr.io/ameralreyahi/siqe:latest
```

With `SIQE_FAKE_MODELS=1`:
- `GET /api/v1/capabilities` marks every catalog model `installed: true` and `analyze: ["tags", "faces"]`.
- Image jobs (`POST /api/v1/jobs`) validate and scale inputs via libvips (`device: "fake"`).
- `POST /api/v1/embeddings/*` and `POST /api/v1/analyze` return deterministic SHA-256-seeded vectors, tags, and face boxes.

## Finish webhooks

Every API key under **Settings → Connected apps** (or `POST /api/keys` / `PATCH /api/keys/{key_id}`) can configure an optional `webhook_url` (`http://` or `https://`). When a job created with that key reaches a terminal state (`succeeded`, `failed`, or `cancelled`), SIQE sends an asynchronous `POST` to `webhook_url`:

- Headers:
  - `X-SIQE-Event: job.finished`
  - `X-SIQE-Signature: sha256=<hex>` — HMAC-SHA256 of the raw JSON request body, keyed with the UTF-8 hex SHA-256 digest of the app's API key (`sha256(api_key)`).
- Body: `{"event": "job.finished", "job": <JobOut>}` (compact sorted JSON).
