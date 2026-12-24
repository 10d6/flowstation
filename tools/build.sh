#!/usr/bin/env bash
# Builds everything into dist/: the Piano's WebAssembly (kept in build/, only
# rebuilt when the piano moves), then the page.
#   tools/build.sh           both
#   tools/build.sh page      only the page
set -euo pipefail
cd "$(dirname "$0")/.."
piano=instruments/piano
stamp="$(git -C $piano rev-parse HEAD)"
if [ "${1:-}" != page ] && { [ ! -f build/piano.wasm ] || [ "$(cat build/piano.rev 2>/dev/null)" != "$stamp" ]; }; then
  cmake -S $piano -B build/piano -G Ninja -DCMAKE_TOOLCHAIN_FILE=synthkit/cmake/wasm32-wasi.cmake -DCMAKE_BUILD_TYPE=Release
  cmake --build build/piano --target piano_wasm
  cp build/piano/piano_wasm.wasm build/piano.wasm
  echo "$stamp" > build/piano.rev
fi
node tools/build.mjs
