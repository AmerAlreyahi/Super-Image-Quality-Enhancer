# Lucidra Integration (`lucidra-ext-siqe`)

SIQE Studio (`0.4.x`) exposes the stable `/api/v1/` contract consumed by Lucidra (`docs/integrations/siqe.md` in `AmerAlreyahi/lucidra`). Within `v1`, changes are strictly additive and guarded by the committed schema snapshot at `backend/openapi-v1.json`.

## Compatibility matrix

| SIQE Studio | API Version | Lucidra Extension (`lucidra-ext-siqe`) | Notes |
|---|---|---|---|
| `0.4.x` (S3–S5) | `v1` | `0.6.x+` | Single-process `siqe serve`, SQLite WAL, SSE `/api/v1/events`, Range outputs, CLIP + face detect |
| `0.3.x` (S1) | `v1` | `0.6.x+` | Initial `/api/v1/` contract over Temporal |

## Deployment profiles

### 1. Localhost (same machine as Lucidra)

Default bind is `127.0.0.1:8080`. Create an API key scoped cleanly for Lucidra:

```bash
docker compose up -d
docker compose exec siqe siqe keys create "Lucidra desktop" --scope run,embed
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

Set `SIQE_API_AUTH=keys` in `.env` and store the `siqe_...` key only inside Lucidra's OS keyring.

### 3. Native Windows / Linux (`uv tool`)

```bash
uv tool install siqe[ai]   # or `siqe` for CPU/ONNX only
SIQE_DATA_DIR=./data siqe serve --host 127.0.0.1 --port 8080
```

## CI test fixture mode (`SIQE_FAKE_MODELS=1`)

Lucidra CI can run the full `/api/v1/` protocol (inputs, upscaled outputs, Range downloads, SSE progress, idempotency, embeddings, tags, and faces) without GPU hardware or downloaded model weights:

```bash
docker run -d --rm -p 8080:8080 -e SIQE_FAKE_MODELS=1 ghcr.io/ameralreyahi/siqe:latest
```

With `SIQE_FAKE_MODELS=1`:
- `GET /api/v1/capabilities` marks every catalog model `installed: true` and `analyze: ["tags", "faces"]`.
- Image jobs (`POST /api/v1/jobs`) validate and scale inputs via libvips (`device: "fake"`).
- `POST /api/v1/embeddings/*` and `POST /api/v1/analyze` return deterministic SHA-256-seeded vectors, tags, and face boxes.
