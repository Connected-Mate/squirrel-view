"""Numpy-only goshawk geometry, shared by Blender and the web bake."""
import numpy as np
from meshlib import tube, grid_faces
from geo_consts import sstep as ss

class Plume:
    """Collects feathers and tapered bones of one rigid part of the bird."""
    def __init__(s, g): s.g = g; s.V, s.F, s.U, s.C, s.K, s.n = [], [], [], [], [], 0
    def add(s, v, f, uv, c, k): s.V.append(v); s.F.append(f + s.n); s.U.append(uv); s.C.append(np.broadcast_to(c, len(v))); s.K.append(np.broadcast_to(k, len(v))); s.n += len(v)
    def feather(s, base, dr, L, w, bars, tip=.2, dark=0., bend=.06, cut=0., lift=(0, 0, 1.), camber=.12, r0=.45, n=17, m=7):
        """base point, direction, length, half width; `cut` narrows the outer vane (fingers), bend raises the tip."""
        g = s.g; d = np.asarray(dr, float); d /= np.linalg.norm(d); N = np.asarray(lift, float); N = N - d * (N @ d); N /= np.linalg.norm(N); S_ = np.cross(N, d); v = np.linspace(0, 1, n)[:, None]; v = 1 - (1 - v) ** 1.9; q = np.linspace(-1, 1, m)[None]; v, q = np.broadcast_arrays(v, q)
        W = w * (.42 + .58 * ss(0, .20, v)) * (1 - cut * ss(.34, .62, v)) * np.sqrt(np.clip(1 - np.clip((v - (1 - r0 * w / L * 2.2)) / (r0 * w / L * 2.2 + 1e-6), 0, 1) ** 2, 0, 1)); tw = g.uniform(.05, .12); z = bend * L * v ** 2.2 - camber * W * q * q + tw * W * q
        X = np.asarray(base)[None, None] + d * (v * L)[..., None] + S_ * (W * q)[..., None] + N * z[..., None]; uv = np.stack([.5 + .5 * q, v * bars + g.uniform(-.06, .06)], -1); s.add(X.reshape(-1, 3), grid_faces(n, m), uv.reshape(-1, 2), g.uniform(.15, .95), np.clip(dark + tip * ss(.86, .99, v), 0, 1).reshape(-1))
    def tube(s, P, r, bars, flat=.7, c=.7, k=0., m=14):
        T = tube(P, r, m, 1, 1, c); P = np.asarray(P, float); ce = np.repeat(P, m, 0); v = T['v'].copy(); v[:, 2] = ce[:, 2] + (v[:, 2] - ce[:, 2]) * flat; L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); s.add(v, T['f'], np.stack([T['uv'][:, 0] * .8 + .1, np.repeat(L / L[-1] * bars, m)], 1), c, np.repeat(np.broadcast_to(k, len(P)), m))
    def build(s, name, mirror=False):
        V, F = np.concatenate(s.V), np.concatenate(s.F); K = np.concatenate(s.K)
        if mirror: V = V * [1, -1, 1]; F = F[:, ::-1]
        from bl import obj, mesh
        from extras import feather_mat
        o = obj(mesh(name, V, F, np.concatenate(s.U), dict(c=np.concatenate(s.C), k=K), feather_mat()), name); o.cycles.use_motion_blur = True; return o
SH, WR = np.array([.045, .034, .012]), np.array([.092, .262, .016])                 # shoulder and wrist of the left wing: x ahead, y left, z up
def hawk_parts(seed=2):
    g = np.random.default_rng(seed); lerp = lambda a, b, u: np.asarray(a, float) * (1 - u) + np.asarray(b, float) * u; B, A, H = Plume(g), Plume(g), Plume(g)
    x = np.array([.176, .168, .158, .146, .130, .110, .090, .070, .040, .005, -.035, -.075, -.110, -.140, -.170, -.195]); r = np.array([.0015, .006, .0105, .0205, .0290, .0330, .0345, .0400, .0560, .0640, .0610, .0500, .0390, .0290, .0200, .0110]); xx = np.linspace(x[0], x[-1], 46); rr = np.interp(-xx, -x, r); rr = np.convolve(np.pad(rr, 2, 'edge'), np.ones(5) / 5, 'valid'); z = -.010 * np.exp(-((xx - .01) / .07) ** 2) + .008 * np.exp(-((xx - .12) / .04) ** 2)
    B.tube(np.column_stack([xx, 0 * xx, z]), rr, 27, .92, .95, np.clip((xx - .150) / .012, 0, 1) * .9, 26)
    for i in range(150):                                                             # soft body plumage breaks the outline
        a, u = g.uniform(0, 6.28), g.uniform(.12, .97); q = xx[0] + (xx[-1] - xx[0]) * u; R = np.interp(-q, -xx, rr); n = np.array([0, np.cos(a), np.sin(a) * .92]); B.feather(np.array([q, 0, np.interp(-q, -xx, z)]) + n * R * .90, [-1, .16 * np.cos(a), .10 * np.sin(a) + .02], g.uniform(.030, .050), g.uniform(.008, .012), 3.2, .0, .0, -.02, 0, n, .5, .9, 8, 5)
    for i, a in enumerate(np.radians(np.linspace(-21, 21, 12))): B.feather([-.150, .024 * a / .37, .004 + .0012 * abs(i - 5.5)], [-np.cos(a), np.sin(a), .0], .236 - .010 * (abs(a) / .37) ** 2, .0225, 4.25, -.0, .0, .03, 0, (0, 0, 1), .10, .55)
    for a in np.radians(np.linspace(-17, 17, 9)): B.feather([-.118, .030 * a / .3, -.010], [-np.cos(a), np.sin(a), .02], .105, .019, .6, 0, 0, .02, 0, (0, 0, 1), .2, .8)
    for i, u in enumerate(np.linspace(0, 1, 13)):                                    # secondaries and tertials
        th = np.radians(-6 + 22 * u); L = .128 + .046 * np.sin(np.pi * np.clip(.12 + .80 * u, 0, 1)); A.feather(lerp([.004, .040, .006], [.066, .258, .010], u) + [0, 0, .0009 * i], [-np.cos(th), np.sin(th), 0], L, .0225, 4.6 * L / .17, .12, .02, .035, 0, (.05, 0, 1))
    for row, (dx, L, w, nb, nn, dz) in enumerate(((.000, .078, .0165, 2.4, 15, -.0045), (.017, .056, .0135, 2.2, 18, -.0080), (.033, .040, .0110, 1.9, 21, -.0110), (.045, .032, .0095, 1.6, 23, -.0120), (.056, .028, .0085, 1.4, 25, -.0125), (.066, .024, .0080, 1.2, 25, -.0120))):
        for u in np.linspace(0, 1, nn): th = np.radians(-4 + 20 * u + g.normal(0, 2.5)); A.feather(lerp([.014, .036, .006], [.072, .262, .010], u) + [dx * (1 - .35 * u), 0, dz], [-np.cos(th), np.sin(th), -.02], L * g.uniform(.92, 1.06), w, nb, 0, 0, .02, 0, (0, 0, 1), .16, .8, 10, 5)
    s = np.linspace(0, 1, 16)[:, None]; arm = SH * (1 - s) + WR * s + np.array([.020, 0, 0]) * np.sin(np.pi * s); A.tube(np.vstack([[SH + [-.03, -.022, 0]], arm]), np.concatenate([[.030], np.linspace(.024, .0105, 16)]), 21, .62, .8)
    th = np.radians([13, 20, 27, 35, 43, 51, 59, 67.5, 76, 85]); L = np.array([.158, .164, .176, .194, .216, .234, .240, .232, .208, .164]); bp = np.array([lerp([.076, .262, .010], [.074, .372, .012], u) for u in np.linspace(0, 1, 10) ** .9])
    for i in range(10): H.feather(bp[i] - [0, 0, .0011 * i], [-np.cos(th[i]), np.sin(th[i]), 0], L[i], .0200 - .0008 * max(i - 3, 0), 5.6 * L[i] / .22, .55, .05 + .02 * i, .05 + .010 * i, .30 * (i > 3), (0, 0, 1), .10, .6)
    for row, (dx, L_, w, nb, nn, dz) in enumerate(((.000, .070, .0145, 2.2, 10, -.0055), (.012, .050, .0120, 2.0, 12, -.0085), (.021, .034, .0095, 1.6, 13, -.0105))):
        for u in np.linspace(0, 1, nn): a = np.radians(14 + 62 * u); H.feather(lerp([.078, .258, .010], [.078, .366, .012], u) + [dx * (1 - .5 * u), 0, dz], [-np.cos(a), np.sin(a), -.01], L_ * g.uniform(.94, 1.06), w, nb, 0, .02, .02, 0, (0, 0, 1), .16, .8, 10, 5)
    for j, a in enumerate(np.radians([30, 40, 52])): H.feather([.094, .266 + .008 * j, .014], [-np.cos(a) * .7, np.sin(a), .05], .058 - .008 * j, .0085, 1.2, .3, .35, .03)
    H.tube(np.array([WR + [-.004, -.012, 0], WR, [.093, .30, .015], [.088, .335, .014], [.080, .368, .013], [.066, .392, .012]]), [.0095, .0098, .0085, .0068, .0050, .0020], 4, .65, .8, .15); return B, A, H
