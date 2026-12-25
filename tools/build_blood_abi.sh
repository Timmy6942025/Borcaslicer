#!/bin/sh
# Build and verify the Borcaslicer Blood C ABI (BORC-15).
#   1. blood check + test (bridge + wasm packages)
#   2. build build/orca_slicer.wasm (wasm32-unknown-unknown cdylib, zero imports)
#   3. regenerate include/orca_slicer_abi.h from src/bridge/abi.blood + src/wasm/wasm.blood
#   4. compile + run the C/C++ header layout checks
#   5. run the Node ABI harness, the JS glue harness and the Wave 1 probe verifier
set -eu

ROOT="${BORCA_ROOT:-/Users/Timothy/Borcasclier}"
cd "$ROOT"

: "${BLOOD_DB:=${TMPDIR:-/tmp}/blood-db-borcaslicer}"
export BLOOD_DB
. "$ROOT/tools/env.sh"

mkdir -p build include

echo "== blood check (bridge + wasm)"
blood check src/bridge src/wasm
echo "== blood test (bridge + wasm)"
blood test src/bridge src/wasm
echo "== build build/orca_slicer.wasm"
export BLOOD_WASM_LD="$ROOT/tools/wasm_ld_borc15.sh"
blood build orca.wasm.main --target wasm32-unknown-unknown --emit cdylib -o build/orca_slicer.wasm
echo "== generate include/orca_slicer_abi.h"
node tools/gen_abi_header.mjs
echo "== C header layout check"
clang -std=c11 -Wall -Wextra -Werror -Iinclude tools/test_abi_header.c -o build/test_abi_header
./build/test_abi_header
echo "== C++ header layout check"
clang++ -std=c++17 -Wall -Wextra -Werror -Iinclude -x c++ tools/test_abi_header.c -o build/test_abi_header_cpp
./build/test_abi_header_cpp
echo "== Node ABI harness"
node tools/test_blood_abi.mjs build/orca_slicer.wasm
echo "== Node JS glue harness"
node tools/test_blood_glue.mjs build/orca_slicer.wasm
echo "== Wave 1 probe verifier"
node tools/verify_wasm.mjs build/orca_slicer.wasm
echo "== done: $ROOT/build/orca_slicer.wasm + $ROOT/include/orca_slicer_abi.h"
