#!/bin/zsh
# Rebuilds the film from nothing but the code in src/.
# Needs: Blender 5.1 (as "blender"), ffmpeg, and a Python 3 with numpy scipy numba opencv-python OpenEXR scikit-image (path in $PY).
set -e
cd "${0:A:h}/src"; B=../build; PY=${PY:-python3}; export CYCLES_METAL_GROW_PERCENT=0
mkdir -p $B/tex $B/geo $B/exr $B/frames
B=${B:A}

# 1. textures: bark, oak leaves in eight ages, humus
$PY tex_bark.py $B/tex
$PY tex_leaf.py $B/tex

# 2. geometry: hero oak, trees and twigs, forest-floor kit, forelimb with fur roots, nest with acorn cache (rigid bodies)
$PY geo_hero.py  $B/tex $B/geo trunk limb land cavity
$PY geo_trees.py $B/geo oakA oakB oakC under under2 br0 br1 br2 sprays
$PY geo_floor.py $B/tex $B/geo ground litter fern sorrel moss shroom acorn twigs crumbs
$PY geo_paw.py   $B/geo
blender -b -P geo_pile.py -- 17 11
mv $B/geo/nest_17.npz $B/geo/nest.npz

# 3. the squirrel: 30 s of eye path, gaze, focus, exposure, blinks, footfalls
$PY film.py $B

# 4. tone curve, and the shape of the sunbeam that enters the hollow
blender -b --factory-startup -P lut.py -- $B/agx.npz
blender -b -P sunmap.py

# 5. picture (hours; can be stopped and resumed), finishing, sound
#    Blender renders 50 frames per process and ends with status 3 while there is more to do
for n in {1..60}; do s=0; blender -b -P render.py -- $B/exr 0 899 0 0 || s=$?; (( s == 3 )) || break; done
(( s == 0 ))
$PY post.py $B/exr $B/frames 0 899 1 5
$PY audio.py $B/audio.wav

# 6. film
ffmpeg -y -framerate 30 -i $B/frames/p%04d.png -i $B/audio.wav -frames:v 900 -t 30 \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv" \
  -c:v libx264 -preset slow -crf 19 -profile:v high -level 4.2 -c:a aac -b:a 320k -movflags +faststart ../squirrel_view.mp4
