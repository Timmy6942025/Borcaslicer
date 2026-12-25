#!/bin/sh
# Borcaslicer build environment. Source from any shell:
#   . /Users/Timothy/Borcasclier/tools/env.sh
#
# Verified toolchain (macOS arm64, 2026-12-23):
#   blood 0.0.20            ~/.blood/bin/blood
#   BLOOD_CC                Homebrew LLVM 21 clang (Apple clang has no wasm32 backend)
#   BLOOD_WASM_LD           Homebrew LLD 21 wasm-ld (brew install lld@21)
#
# Fallback pair (also verified, LLVM 20 from emsdk):
#   BLOOD_CC=/Users/Timothy/emsdk/upstream/bin/clang
#   BLOOD_WASM_LD=/Users/Timothy/emsdk/upstream/bin/wasm-ld
#
# Blood store: each crew thread should use its own store to avoid concurrent
# writers. Blood 0.0.23 refuses a BLOOD_DB inside the checkout (/Users/Timothy is a
# git work tree), so keep stores under $TMPDIR (or leave BLOOD_DB unset to use
# blood's default user cache). Set BLOOD_DB before sourcing, e.g.
#   export BLOOD_DB="${TMPDIR:-/tmp}/blood-db-BORC-3"
#   . /Users/Timothy/Borcasclier/tools/env.sh

export PATH="${BLOOD_TOOLCHAIN:-$HOME/.blood/toolchains/v0.0.23}:$HOME/.blood/bin:$HOME/.homebrew/bin:$PATH"
export BLOOD_CC="${BLOOD_CC:-$HOME/.homebrew/opt/llvm@21/bin/clang}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-$HOME/.homebrew/opt/lld@21/bin/wasm-ld}"
export BLOOD_DB="${BLOOD_DB:-${TMPDIR:-/tmp}/blood-db-borcaslicer}"
export BORCA_ROOT="${BORCA_ROOT:-/Users/Timothy/Borcasclier}"
