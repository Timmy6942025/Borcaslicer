#!/bin/sh
# Rebuild the Borcaslicer spine from source:
#   1. blood check + test + lint (workspace)
#   2. build src/wasm -> build/orca.wasm (wasm32-unknown-unknown cdylib)
#   3. verify wasm in Node (zero imports, ABI, scratch buffer)
#   4. embed wasm + inline worker into single-file index.html
#   5. verify index.html in headless Chrome (inline worker roundtrip)
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

: "${BLOOD_DB:=${TMPDIR:-/tmp}/blood-db-borcaslicer}"
export BLOOD_DB
. "$ROOT/tools/env.sh"

mkdir -p build

echo "== blood check"
blood check
echo "== blood test"
blood test
echo "== blood lint"
blood lint
echo "== build wasm (orca.wasm.main -> build/orca.wasm)"
blood build orca.wasm.main --target wasm32-unknown-unknown --emit cdylib -o build/orca.wasm
echo "== verify wasm in Node"
node tools/verify_wasm.mjs build/orca.wasm
echo "== embed single-file index.html"
node tools/embed.mjs build/orca.wasm index.html
echo "== verify index.html in headless Chrome"
node tools/verify_index.mjs index.html
echo "== done: $ROOT/index.html"
