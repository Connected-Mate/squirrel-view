"""Shared analytic description of the set (metres, z up). Used by generators, scatterers and the squirrel's path."""
import numpy as np
PATH_A = np.array([.62, .40]); ACORN = np.array([2.78, 1.92])     # ground run: trunk -> acorn (towards the sun) and back
def ground_z(x, y):
    d = np.hypot(x, y)
    z = .034 * np.sin(x * 1.7 + .8) * np.cos(y * 1.3 - .4) + .022 * np.sin(x * 3.1 - y * 2.3 + 1.1) + .011 * np.sin(x * 6.3 + y * 5.1)
    z = z * np.clip(d / 1.2, 0, 1) + .075 * np.exp(-np.clip(d - .38, 0, None) / .34)
    far = np.clip((d - 6) / 20, 0, 1); h = np.clip((d - 45) / 130, 0, 1); return z + far * (.55 * np.sin(x * .13 + 1) * np.cos(y * .11) + .35 * np.sin(x * .05 - y * .07)) + 15 * h * h * (3 - 2 * h) * (1 + .35 * np.sin(np.arctan2(y, x) * 3 + 1))
def path_dist(x, y):
    a, b = PATH_A, ACORN + (ACORN - PATH_A) * .22; ab = b - a; t = np.clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1]) / (ab @ ab), 0, 1)
    return np.hypot(x - a[0] - t * ab[0], y - a[1] - t * ab[1])
