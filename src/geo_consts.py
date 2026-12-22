"""Analytic centre lines of the hero wood (same formulas as geo_hero.py)."""
import numpy as np
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
HOLE = dict(az=0.0, z=6.56, ry=.050, rz=.060)                    # hollow mouth on the trunk (+x side)
def axis(z): return np.stack([.030 * np.sin(z * .55 + .4) - .030 * np.sin(.55 * 6.56 + .4), .035 * np.sin(z * .42 + 2) - .035 * np.sin(.42 * 6.56 + 2)], -1)
def radius(z): return .305 - .0065 * z
def limb_axis(s):                                                # s = metres from trunk axis
    x = s; y = .10 * np.sin(s * 1.15 + .2) * sstep(.2, 1.6, s) + .02 * np.sin(s * 3.7); z = 6.395 + .070 * s + .055 * np.sin(s * 1.55 - .6) * sstep(.2, 1.4, s) + .012 * np.sin(s * 5.1)
    return np.stack([x, y, z], -1)
def limb_r(s):
    r = .084 * (1 - s / 5.35) ** .72 + .030 * np.exp(-((s - .24) / .10) ** 2)
    for k, a in ((1.15, .010), (2.05, .008), (2.95, .009), (3.75, .006)): r = r + a * np.exp(-((s - k) / .05) ** 2)
    return np.maximum(r, .007)
def land_axis(s):                                                # neighbour's limb: s=0 at its tip (towards the gap)
    x = 6.55 + s; y = -.10 + .16 * np.sin(s * .9 + .3) + .015 * np.sin(s * 4.3); z = 6.02 + .10 * s + .03 * np.sin(s * 2.2)
    return np.stack([x, y, z], -1)
