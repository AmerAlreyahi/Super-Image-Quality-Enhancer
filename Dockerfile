# syntax=docker/dockerfile:1.7
#
# Single-container Option D images:
#   siqe      – API + job scheduler + SSE + built SPA (CPU & ONNX).
#   siqe-cuda – Same server plus PyTorch + CUDA for the lazy GPU subprocess.
#
# Behind a TLS-intercepting proxy, pass its CA as a build secret (never stored in the image):
#   docker build --secret id=extra_ca,src=/path/to/ca.pem ...

ARG PYTHON_IMAGE=python:3.12-slim

FROM node:24-alpine AS web-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/pnpm-lock.yaml ./
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi; \
    npm install --global --no-fund --no-audit pnpm@12.8.1 \
 && pnpm install --frozen-lockfile
COPY frontend/ ./
RUN pnpm build

FROM ${PYTHON_IMAGE} AS base
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/app/.venv \
    MALLOC_ARENA_MAX=2 \
    SIQE_DATA_DIR=/data \
    SIQE_STATIC_DIR=/app/web \
    PATH="/app/.venv/bin:${PATH}"
WORKDIR /app
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export PIP_CERT=/run/secrets/extra_ca; fi; \
    pip install --no-cache-dir --root-user-action=ignore "uv>=0.8,<1" \
 && groupadd --system --gid 1000 siqe \
 && useradd --system --uid 1000 --gid siqe --home-dir /app --shell /usr/sbin/nologin siqe \
 && mkdir -p /data /output /app/web && chown -R siqe:siqe /data /output /app/web

# --------------------------------------------------------------------------- siqe (CPU)
FROM base AS siqe
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=backend/uv.lock,target=uv.lock \
    --mount=type=bind,source=backend/pyproject.toml,target=pyproject.toml \
    --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export SSL_CERT_FILE=/run/secrets/extra_ca; fi; \
    uv sync --frozen --no-dev --no-install-project
COPY backend/pyproject.toml backend/uv.lock backend/README.md backend/alembic.ini ./
COPY backend/src ./src
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export SSL_CERT_FILE=/run/secrets/extra_ca; fi; \
    uv sync --frozen --no-dev --no-editable
COPY --from=web-build /app/frontend/dist /app/web
ARG SIQE_VERSION=0.4.0-dev
ENV SIQE_VERSION=${SIQE_VERSION}
USER siqe
VOLUME ["/data"]
EXPOSE 8080
CMD ["siqe", "serve", "--host", "0.0.0.0", "--port", "8080"]

# ---------------------------------------------------------------------- siqe-cuda (GPU)
FROM base AS siqe-cuda
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=backend/uv.lock,target=uv.lock \
    --mount=type=bind,source=backend/pyproject.toml,target=pyproject.toml \
    --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export SSL_CERT_FILE=/run/secrets/extra_ca; fi; \
    uv sync --frozen --no-dev --no-install-project --extra ai
COPY backend/pyproject.toml backend/uv.lock backend/README.md backend/alembic.ini ./
COPY backend/src ./src
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export SSL_CERT_FILE=/run/secrets/extra_ca; fi; \
    uv sync --frozen --no-dev --no-editable --extra ai
COPY --from=web-build /app/frontend/dist /app/web
ARG SIQE_VERSION=0.4.0-dev
ENV SIQE_VERSION=${SIQE_VERSION}
USER siqe
VOLUME ["/data"]
EXPOSE 8080
CMD ["siqe", "serve", "--host", "0.0.0.0", "--port", "8080"]
