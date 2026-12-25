#!/bin/sh
# Launch the single-file Borcaslicer bundle: serves index.html with the COOP/COEP
# headers the GUI's pthreads need, then opens Chrome. Extra args go to serve.mjs
# (e.g. ./open.sh --port=9000 --no-open).
exec node "$(dirname "$0")/serve.mjs" "$@"
