#!/usr/bin/env bash
# One-command golden parity sweep for the Borcaslicer Blood pipeline.
# Runs `blood test src/parity` (all 46 oracle runs; big_sphere_1m__arachne is
# skipped by default) and writes the markdown table to $PARITY_OUT/parity_table.md.
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT" || exit 1

export PATH="$HOME/.blood/bin:$HOME/.homebrew/bin:$PATH"
export BLOOD_DB="${BLOOD_DB:-${TMPDIR:-/tmp}/blood-db-borcaslicer}"
export BORCA_ROOT="${BORCA_ROOT:-$ROOT}"
if [ -f "$ROOT/tools/env.sh" ]; then
  # shellcheck disable=SC1091
  . "$ROOT/tools/env.sh"
fi

PARITY_OUT="${PARITY_OUT:-$HOME/.capy/work/parity-out}"
PARITY_GOLDEN="${PARITY_GOLDEN:-$HOME/.capy/work/orcaslicer-oracle/golden}"
PARITY_MODELS="${PARITY_MODELS:-$HOME/.capy/work/orcaslicer-oracle/models}"
PARITY_CONFIGS="${PARITY_CONFIGS:-$ROOT/parity/configs}"
PARITY_FILTER="${PARITY_FILTER:-}"
PARITY_SKIP="${PARITY_SKIP:-}"
PARITY_INCLUDE_SLOW="${PARITY_INCLUDE_SLOW:-0}"
PARITY_KEEP="${PARITY_KEEP:-0}"
PARITY_TIMEOUT="${PARITY_TIMEOUT:-}"
PARITY_BIG_SPHERE_TIMEOUT="${PARITY_BIG_SPHERE_TIMEOUT:-180}"
PARITY_SPHERE30_TIMEOUT="${PARITY_SPHERE30_TIMEOUT:-180}"
PARITY_SLOW_TIMEOUT="${PARITY_SLOW_TIMEOUT:-300}"

usage() {
  cat <<'EOF'
Usage: tools/parity_sweep.sh [options]

Runs `blood test src/parity -k parity` and writes the golden parity table to
$PARITY_OUT/parity_table.md (default ~/.capy/work/parity-out/parity_table.md).

Options:
  --include-slow       also run big_sphere_1m__arachne (slow; default skipped)
  --filter TEXT        only run configs whose name contains TEXT (comma-separated substrings)
  --skip TEXT          skip configs whose name contains TEXT (comma-separated substrings)
  --out DIR            output dir (default: $PARITY_OUT or ~/.capy/work/parity-out)
  --golden DIR         golden dir (default: $PARITY_GOLDEN or ~/.capy/work/orcaslicer-oracle/golden)
  --models DIR         models dir (default: $PARITY_MODELS or ~/.capy/work/orcaslicer-oracle/models)
  --configs DIR        flattened config dir (default: <project>/parity/configs)
  --timeout SEC        blood test global timeout in seconds (optional)
  --big-sphere-timeout SEC  per-test timeout for big_sphere_1m non-arachne runs (default 180)
  --sphere30-timeout SEC  per-test timeout for sphere30 runs (default 180; sphere30__bbl_arachne
                      takes ~32 s even unloaded, over blood's 30 s per-case default)
  --slow-timeout SEC   per-test timeout for big_sphere_1m__arachne with --include-slow (default 300)
  --keep               keep existing per-run outputs in the output dir
  -h, --help           show this help

Environment: BLOOD_DB (default ${TMPDIR:-/tmp}/blood-db-borcaslicer), PARITY_OUT,
PARITY_GOLDEN, PARITY_MODELS, PARITY_CONFIGS, PARITY_FILTER, PARITY_SKIP,
PARITY_INCLUDE_SLOW=1, PARITY_KEEP=1, PARITY_TIMEOUT, PARITY_BIG_SPHERE_TIMEOUT,
PARITY_SPHERE30_TIMEOUT, PARITY_SLOW_TIMEOUT.
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --include-slow) PARITY_INCLUDE_SLOW=1; shift ;;
    --filter) [ $# -ge 2 ] || { echo "missing value for --filter" >&2; exit 2; }; PARITY_FILTER="$2"; shift 2 ;;
    --filter=*) PARITY_FILTER="${1#--filter=}"; shift ;;
    --skip) [ $# -ge 2 ] || { echo "missing value for --skip" >&2; exit 2; }; PARITY_SKIP="$2"; shift 2 ;;
    --skip=*) PARITY_SKIP="${1#--skip=}"; shift ;;
    --out) [ $# -ge 2 ] || { echo "missing value for --out" >&2; exit 2; }; PARITY_OUT="$2"; shift 2 ;;
    --out=*) PARITY_OUT="${1#--out=}"; shift ;;
    --golden) [ $# -ge 2 ] || { echo "missing value for --golden" >&2; exit 2; }; PARITY_GOLDEN="$2"; shift 2 ;;
    --golden=*) PARITY_GOLDEN="${1#--golden=}"; shift ;;
    --models) [ $# -ge 2 ] || { echo "missing value for --models" >&2; exit 2; }; PARITY_MODELS="$2"; shift 2 ;;
    --models=*) PARITY_MODELS="${1#--models=}"; shift ;;
    --configs) [ $# -ge 2 ] || { echo "missing value for --configs" >&2; exit 2; }; PARITY_CONFIGS="$2"; shift 2 ;;
    --configs=*) PARITY_CONFIGS="${1#--configs=}"; shift ;;
    --timeout) [ $# -ge 2 ] || { echo "missing value for --timeout" >&2; exit 2; }; PARITY_TIMEOUT="$2"; shift 2 ;;
    --timeout=*) PARITY_TIMEOUT="${1#--timeout=}"; shift ;;
    --big-sphere-timeout) [ $# -ge 2 ] || { echo "missing value for --big-sphere-timeout" >&2; exit 2; }; PARITY_BIG_SPHERE_TIMEOUT="$2"; shift 2 ;;
    --big-sphere-timeout=*) PARITY_BIG_SPHERE_TIMEOUT="${1#--big-sphere-timeout=}"; shift ;;
    --sphere30-timeout) [ $# -ge 2 ] || { echo "missing value for --sphere30-timeout" >&2; exit 2; }; PARITY_SPHERE30_TIMEOUT="$2"; shift 2 ;;
    --sphere30-timeout=*) PARITY_SPHERE30_TIMEOUT="${1#--sphere30-timeout=}"; shift ;;
    --slow-timeout) [ $# -ge 2 ] || { echo "missing value for --slow-timeout" >&2; exit 2; }; PARITY_SLOW_TIMEOUT="$2"; shift 2 ;;
    --slow-timeout=*) PARITY_SLOW_TIMEOUT="${1#--slow-timeout=}"; shift ;;
    --keep) PARITY_KEEP=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

export PARITY_OUT PARITY_GOLDEN PARITY_MODELS PARITY_CONFIGS PARITY_FILTER PARITY_SKIP PARITY_INCLUDE_SLOW PARITY_TIMEOUT PARITY_BIG_SPHERE_TIMEOUT PARITY_SPHERE30_TIMEOUT PARITY_SLOW_TIMEOUT

mkdir -p "$PARITY_OUT" || exit 1
if [ "$PARITY_KEEP" != "1" ]; then
  rm -f "$PARITY_OUT"/*.gcode "$PARITY_OUT"/*.txt "$PARITY_OUT"/*.skip "$PARITY_OUT"/*.timeout "$PARITY_OUT"/*.failed "$PARITY_OUT"/meta.json "$PARITY_OUT"/parity_table.md "$PARITY_OUT"/blood_test.log
fi

STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
START_EPOCH="$(date +%s)"
BLOOD_VERSION="$(blood --version 2>/dev/null | head -n 1)"

BLOOD_ARGS=(test src/parity -k parity)
if [ -n "$PARITY_TIMEOUT" ]; then
  BLOOD_ARGS+=(--timeout "$PARITY_TIMEOUT")
else
  for id in big_sphere_1m__standard big_sphere_1m__grid big_sphere_1m__snug big_sphere_1m__tree big_sphere_1m__bbl_standard; do
    BLOOD_ARGS+=(--timeout "orca.parity.parity $id=$PARITY_BIG_SPHERE_TIMEOUT")
  done
  for id in sphere30__standard sphere30__grid sphere30__snug sphere30__tree sphere30__bbl_standard sphere30__arachne sphere30__bbl_arachne sphere30__bbl_tree; do
    BLOOD_ARGS+=(--timeout "orca.parity.parity $id=$PARITY_SPHERE30_TIMEOUT")
  done
fi
if [ "$PARITY_INCLUDE_SLOW" = "1" ]; then
  BLOOD_ARGS+=(--timeout "orca.parity.parity big_sphere_1m__arachne=$PARITY_SLOW_TIMEOUT")
fi

echo "==> blood ${BLOOD_ARGS[*]}"
blood "${BLOOD_ARGS[@]}" > "$PARITY_OUT/blood_test.log" 2>&1
TEST_EXIT=$?
tail -n 3 "$PARITY_OUT/blood_test.log"
if [ "$TEST_EXIT" -ne 0 ]; then
  echo "blood test exited $TEST_EXIT; failing lines:" >&2
  grep -E "fail|refused|timeout|error" "$PARITY_OUT/blood_test.log" | tail -n 20 >&2 || true
fi

LOG_PATH="$PARITY_OUT/blood_test.log" node -e '
const fs = require("fs");
const path = require("path");
const outDir = process.env.PARITY_OUT;
const lines = fs.readFileSync(process.env.LOG_PATH, "utf8").split(/\r?\n/);
let current = null;
for (const line of lines) {
  const m = line.match(/^orca\.parity\.parity (\S+) \(depth/);
  if (m) { current = m[1]; continue; }
  if (current && /^\s*timeout\b/.test(line)) {
    fs.writeFileSync(path.join(outDir, current + ".timeout"), line.trim() + "\n");
    current = null;
  } else if (current && /^\s*fail\b/.test(line)) {
    fs.writeFileSync(path.join(outDir, current + ".failed"), line.trim() + "\n");
    current = null;
  }
}
'

FINISHED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
END_EPOCH="$(date +%s)"
DURATION_S=$((END_EPOCH - START_EPOCH))

META_PATH="$PARITY_OUT/meta.json" \
STARTED_AT="$STARTED_AT" FINISHED_AT="$FINISHED_AT" DURATION_S="$DURATION_S" \
TEST_EXIT="$TEST_EXIT" BLOOD_VERSION="$BLOOD_VERSION" WORKSPACE="$ROOT" \
node -e '
const fs = require("fs");
const e = process.env;
const meta = {
  generated_at: e.FINISHED_AT,
  started_at: e.STARTED_AT,
  finished_at: e.FINISHED_AT,
  duration_s: Number(e.DURATION_S),
  blood_test_exit: Number(e.TEST_EXIT),
  blood_test_status: Number(e.TEST_EXIT) === 0 ? "ok" : "failed",
  filter: e.PARITY_FILTER || "",
  skip: e.PARITY_SKIP || "",
  include_slow: e.PARITY_INCLUDE_SLOW === "1",
  timeout: e.PARITY_TIMEOUT || "",
  big_sphere_timeout: e.PARITY_BIG_SPHERE_TIMEOUT || "",
  sphere30_timeout: e.PARITY_SPHERE30_TIMEOUT || "",
  slow_timeout: e.PARITY_SLOW_TIMEOUT || "",
  out_dir: e.PARITY_OUT,
  golden_dir: e.PARITY_GOLDEN,
  models_dir: e.PARITY_MODELS,
  configs_dir: e.PARITY_CONFIGS,
  blood_version: e.BLOOD_VERSION || "",
  workspace: e.WORKSPACE || "",
  host: require("os").hostname(),
};
fs.writeFileSync(e.META_PATH, JSON.stringify(meta, null, 2) + "\n");
'

node tools/parity_report.mjs --out "$PARITY_OUT" --golden "$PARITY_GOLDEN" --models "$PARITY_MODELS" --configs "$PARITY_CONFIGS" > "$PARITY_OUT/parity_table.md"
REPORT_EXIT=$?
if [ "$REPORT_EXIT" -ne 0 ]; then
  echo "parity_report failed (exit $REPORT_EXIT)" >&2
  exit "$REPORT_EXIT"
fi
cat "$PARITY_OUT/parity_table.md"
echo
echo "Wrote $PARITY_OUT/parity_table.md (blood test exit $TEST_EXIT, ${DURATION_S}s)"
exit "$TEST_EXIT"
