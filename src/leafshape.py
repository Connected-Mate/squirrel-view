"""Oak-leaf planform shared by the vein-texture painter and the mesh generator. Leaf length = 1, midrib on +x."""
import numpy as np
NL = 4.6                                   # lobes per side
LEAN = .42                                 # lobes sweep towards the tip
YR = .36                                   # half height of an atlas cell in leaf units
X0, X1 = -.14, 1.04                        # x range of an atlas cell
CELLS = (4, 2)

def width(t, side=1, v=0):
    """Half width at midrib parameter t in [0,1]."""
    t = np.clip(t, 0, 1)
    env = .355 * t ** .80 * (1 - t) ** .60 * 1.98
    k = NL * (t * .96) ** 1.08 + (.14 if side > 0 else -.06) + .05 * np.sin(3.1 * t * 6 + v * 2.1 + side)
    sinus = (.5 + .5 * np.cos(2 * np.pi * k)) ** 1.7
    depth = .60 * np.clip(np.minimum(t / .22, 1), 0, 1) * (1 - .55 * t ** 3)
    return np.maximum(env * (1 - depth * sinus), .006)

def planform(t, s, v=0):
    """(t,s) -> planar leaf coordinates; s in [-1,1]."""
    w = np.where(s >= 0, width(t, 1, v), width(t, -1, v))
    a = np.abs(s)
    x = t + LEAN * w * a ** 1.15 * (1 - .75 * t ** 4)
    return x, s * w

def atlas_uv(x, y, cell):
    cx, cy = cell % CELLS[0], cell // CELLS[0]
    u = (x - X0) / (X1 - X0); v = (y + YR) / (2 * YR)
    return (cx + np.clip(u, .002, .998)) / CELLS[0], (cy + np.clip(v, .002, .998)) / CELLS[1]
