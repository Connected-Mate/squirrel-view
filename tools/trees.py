"""Reduce the source oak and hazel growth model for instancing in WebGL.

All leaf centres, angles, lengths and colours come from src/geo_trees.py.
Pack one oriented blade as 14 bytes and keep an ordered subset of the
actual wood sections. The two nearest levels use the same parent stems.
"""

import math
import runpy
import sys

import numpy as np

from pov_assets import ROOT, GEO, Pack, mesh

# The upstream generator expects a destination even with an empty job list.
sys.argv = ["geo_trees.py", str(GEO)]
trees = runpy.run_path(str(ROOT / "src" / "geo_trees.py"))


def xyz(v):
    x, y, z = np.moveaxis(v, -1, 0)
    return np.stack((x, z, -y), -1)


def pack_tree(out, name, job, seed):
    rng = np.random.default_rng(seed)
    _, leaf, wood = job()
    mature = name.startswith("oak")
    stem = wood[0][0]
    height = stem[-1, 2]

    def align(v):
        # The climbable trees already have a collision-bearing trunk.
        # Bring its crown onto the vertical axis below the last fork.
        v = v.copy()
        if mature:
            z = np.minimum(v[..., 2], height * 0.77)
            for i in range(2):
                v[..., i] -= np.interp(z, stem[:, 2], stem[:, i])
        return v

    # Limit the silhouette cost of tiny shoots and retain the hand-grown
    # shape of primary arms. Socket most of the stem into the game trunk.
    parts = []
    for p, r, rings, vs, us, tip in wood:
        if rings == 18 and mature:
            k = max(0, int(len(p) * 0.63))
            p, r = p[k:], r[k:]
        if rings == 3 and rng.random() > (0.22 if mature else 0.36):
            continue
        step = 2 if rings >= 8 else 3 if rings == 5 else len(p)
        ids = np.unique(np.r_[np.arange(0, len(p), step), len(p) - 1])
        sides = {18: 9, 8: 5, 5: 3, 3: 3}[rings]
        reach = 1.04 if rings >= 8 else 1.63 if rings == 5 else 1.85
        part = trees["tube"](align(p[ids]), r[ids] * reach, sides, vs, us)
        parts.append(part)
    wood = trees["merge"](parts)
    mesh(out, name, xyz(wood["v"]), wood["f"], wood["uv"], wood["c"])

    if name.startswith("br"):
        # Strip the 20 petiole vertices from each close-up 25x5 blade.
        leaf = {
            k: v.reshape(-1, 145, *v.shape[1:])[:, :125].reshape(-1, 25, 5, *v.shape[1:])[:, :, ::2]
            for k, v in leaf.items()
            if k in ("v", "uv", "c")
        }
    rows = 5 if mature else 25 if name.startswith("br") else 7
    pts = xyz(align(leaf["v"].reshape(-1, rows, 3, 3)))
    uv = leaf["uv"].reshape(-1, rows, 3, 2)
    root, end = pts[:, 0, 1], pts[:, -1, 1]
    dx = end - root
    dz = pts[:, rows // 2, 2] - pts[:, rows // 2, 0]
    middle = 0.5 * (root + end)
    cell = np.floor(4 * uv[:, 0, 1, 0]) + 4 * np.floor(2 * uv[:, 0, 1, 1])
    shade = leaf["c"].reshape(-1, rows, 3)[:, 0, 1]
    # Stable nested subsets for foliage LOD, independent of chunk order.
    choice = rng.permutation(len(pts))
    choice = choice[: math.ceil(len(choice) * (0.51 if mature else 0.76))]
    mid = middle[choice]
    lo = mid.min(0)
    span = mid.max(0) - lo
    extent = np.max(np.abs([dx, dz]), axis=(1, 2))
    basis = np.concatenate((dx / extent[0], dz / extent[1]), axis=1)
    out.add(name + "scale", np.r_[lo, span, extent, height], "<f4")
    out.add(name + "mid", np.rint(65535 * (mid - lo) / span), "<u2")
    out.add(
        name + "blades",
        np.column_stack(
            (np.rint((basis[choice] + 1) * 127.5), cell[choice], np.rint(255 * shade[choice]))
        ),
        "u1",
    )


if __name__ == "__main__":
    bundle = Pack()
    for i, name in enumerate(("oakA", "oakB", "oakC", "under", "under2", "br1", "br2")):
        pack_tree(bundle, name, trees["JOBS"][name], i + 815)
    bundle.write("trees")
