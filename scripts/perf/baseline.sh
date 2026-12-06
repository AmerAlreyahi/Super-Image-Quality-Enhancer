#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export PATH="$HOME/.local/bin:$PATH"
exec uv run --project "$ROOT/backend" python "$ROOT/scripts/perf/baseline.py" "$@"
