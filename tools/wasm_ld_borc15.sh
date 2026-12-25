#!/bin/sh
# wasm-ld wrapper for the Borcaslicer Blood module (BORC-15, spec §6/§7):
# 16 MB initial memory, hard 256 MB cap, exported memory, zero host imports.
exec "$HOME/.homebrew/opt/lld@21/bin/wasm-ld" --max-memory=268435456 --initial-memory=16777216 --export-memory "$@"
