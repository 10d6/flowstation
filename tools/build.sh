#!/usr/bin/env bash
# Builds everything into dist/: each synth's WebAssembly (kept in build/, only
# rebuilt when that synth moves), then the page.
#   tools/build.sh           both
#   tools/build.sh page      only the page
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${1:-}" != page ]; then
  node tools/synths.mjs | while read -r dir target; do
    stamp="$(git -C "instruments/$dir" rev-parse HEAD)"
    if [ ! -f "build/$dir.wasm" ] || [ "$(cat "build/$dir.rev" 2>/dev/null)" != "$stamp" ]; then
      cmake -S "instruments/$dir" -B "build/$dir" -G Ninja -DCMAKE_TOOLCHAIN_FILE=synthkit/cmake/wasm32-wasi.cmake -DCMAKE_BUILD_TYPE=Release < /dev/null
      cmake --build "build/$dir" --target "${target}_wasm" < /dev/null
      cp "build/$dir/${target}_wasm.wasm" "build/$dir.wasm"
      echo "$stamp" > "build/$dir.rev"
    fi
  done
fi
node tools/build.mjs
