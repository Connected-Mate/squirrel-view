#!/bin/sh
# Optional offline regeneration of the game geometry and textures only.
set -eu
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
PY="${PY:-python3}"
BLENDER="${BLENDER:-blender}"
OUT="$ROOT/build"
mkdir -p "$OUT/tex" "$OUT/geo"
"$PY" src/tex_bark.py "$OUT/tex"
"$PY" src/tex_leaf.py "$OUT/tex"
"$PY" src/geo_hero.py "$OUT/tex" "$OUT/geo" trunk limb land cavity
"$PY" src/geo_trees.py "$OUT/geo" sprays
"$PY" src/geo_floor.py "$OUT/tex" "$OUT/geo" ground litter fern sorrel moss shroom acorn twigs
"$PY" src/geo_paw.py "$OUT/geo"
"$BLENDER" -b --factory-startup --python-exit-code 1 -P src/geo_pile.py -- 17 11
mv "$OUT/geo/nest_17.npz" "$OUT/geo/nest.npz"
"$PY" tools/game_assets.py
"$PY" tools/pov_assets.py
"$PY" tools/grove_assets.py
"$PY" tools/trees.py
"$BLENDER" -b --factory-startup --python-exit-code 1 -P tools/daylight.py
"$BLENDER" -b --factory-startup --python-exit-code 1 -P tools/woodlight.py
"$BLENDER" -b --factory-startup --python-exit-code 1 -P tools/skylight.py
"$PY" tools/pack_light.py
