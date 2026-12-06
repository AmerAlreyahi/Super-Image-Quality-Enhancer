#!/usr/bin/env bash
# Runs the single-process SIQE server (SQLite WAL + scheduler + GPU subprocess) and Vite with hot reload.
set -euo pipefail
cd "$(dirname "$0")/.."

set -a
# shellcheck disable=SC1091
[ -f .env ] && source .env
set +a

export SIQE_DATA_DIR="${SIQE_DATA_DIR:-$PWD/data}"
export SIQE_OUTPUT_DIR="${SIQE_OUTPUT_DIR:-$PWD/output}"
export SIQE_ENVIRONMENT=development
export SIQE_LOG_JSON=false
export SIQE_LEGACY_WORKSPACES="${SIQE_LEGACY_WORKSPACES:-off}"

pids=()
cleanup() {
  trap - INT TERM EXIT
  kill "${pids[@]}" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

(cd backend && uv run siqe init)
(cd backend && uv run siqe serve --reload --host 127.0.0.1 --port 8000) & pids+=($!)
(cd frontend && pnpm dev) & pids+=($!)

echo "API http://127.0.0.1:8000/api/docs  ·  App http://localhost:5173  ·  Ctrl+C stops everything"
wait -n
