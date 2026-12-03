#!/usr/bin/env bash
set -euo pipefail

tag="$1"
out="$2"
work="$(mktemp -d)"

git clone --quiet --depth 1 --branch "$tag" https://github.com/facebook/hermes.git "$work/src"
cmake -S "$work/src" -B "$work/build" -G Ninja -DCMAKE_BUILD_TYPE=Release -DHERMES_ENABLE_INTL=ON
ninja -C "$work/build" hermes
mkdir -p "$out"
cp "$work/build/bin/hermes" "$out/hermes"
"$out/hermes" -version
