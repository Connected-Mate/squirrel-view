"""Numpy mesh helpers: every asset is a dict of vertices, quads, per-vertex uv and a per-vertex random tint."""
import numpy as np
import leafshape as LS

def norm(a): return a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-12)

def grid_faces(n, m, wrap=False):
    """n rows x m columns of vertices -> quads."""
    i = np.arange(n - 1)[:, None]; j = np.arange(m if wrap else m - 1)[None]
    a = i * m + j; b = i * m + (j + 1) % m
    return np.stack([a, b, b + m, a + m], -1).reshape(-1, 4)

def frames(P, up=(0, 0, 1)):
    """Parallel-transport frames along a polyline."""
    T = norm(np.gradient(P, axis=0)); n = len(P); N = np.zeros_like(P)
    u = np.array(up, float)
    if abs(T[0] @ u) > .95: u = np.array([1., 0, 0])
    N[0] = norm(u - T[0] * (T[0] @ u))
    for i in range(1, n):
        v = N[i - 1] - T[i] * (N[i - 1] @ T[i]); N[i] = v / (np.linalg.norm(v) + 1e-12)
    return T, N, np.cross(T, N)

def tube(P, r, m=8, vscale=1.0, u=1.0, tint=0.0, cap=False):
    P = np.asarray(P, float); r = np.broadcast_to(np.asarray(r, float), (len(P),))
    T, N, B = frames(P); a = np.linspace(0, 2 * np.pi, m, endpoint=False)
    V = P[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * N[:, None] + np.sin(a)[None, :, None] * B[:, None])
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    uv = np.stack(np.broadcast_arrays(np.linspace(0, u, m, endpoint=False)[None], (L * vscale)[:, None]), -1)
    return dict(v=V.reshape(-1, 3), f=grid_faces(len(P), m, True), uv=uv.reshape(-1, 2), c=np.full(len(P) * m, tint))

def merge(ms):
    o = 0; V, F, U, Cc = [], [], [], []
    for m in ms:
        V.append(m['v']); F.append(m['f'] + o); U.append(m['uv']); Cc.append(m['c']); o += len(m['v'])
    return dict(v=np.concatenate(V), f=np.concatenate(F), uv=np.concatenate(U), c=np.concatenate(Cc))

def xform(m, R=None, t=None, s=1.0):
    v = m['v'] * s
    if R is not None: v = v @ np.asarray(R).T
    if t is not None: v = v + t
    return dict(m, v=v)

def rot(axis, a):
    x, y, z = norm(np.asarray(axis, float)); c, s = np.cos(a), np.sin(a); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])

def leaf(v=0, cell=0, rows=16, cols=6, fold=.25, curl=.6, roll=.5, twist=.2, wave=.03, seed=0, petiole=True, tint=0.0):
    """Curled oak leaf, length 1 along +x, upper face +z."""
    r = np.random.default_rng(seed)
    t = np.linspace(0, 1, rows + 1)[:, None]; s = np.linspace(-1, 1, cols + 1)[None]
    t, s = np.broadcast_arrays(t, s); x, y = LS.planform(t, s, v)
    uv = np.stack(LS.atlas_uv(x, y, cell), -1)
    z = fold * np.abs(y) + wave * np.sin(9 * x + r.uniform(0, 6)) * np.abs(s) ** 1.5 * np.sign(s) + wave * .8 * np.cos(13 * x + r.uniform(0, 6)) * np.abs(s) ** 2
    th = y * roll * 4                                             # transverse roll (true arc bending)
    k = np.where(np.abs(roll) < 1e-3, 1e-3, roll * 4)
    y2 = np.sin(th) / k - z * np.sin(th); z2 = (1 - np.cos(th)) / k + z * np.cos(th)
    a = twist * (x - .3); y3 = y2 * np.cos(a) - z2 * np.sin(a); z3 = y2 * np.sin(a) + z2 * np.cos(a)
    kc = curl if abs(curl) > 1e-3 else 1e-3; ph = x * kc          # longitudinal curl
    X = np.sin(ph) / kc - z3 * np.sin(ph); Z = (1 - np.cos(ph)) / kc + z3 * np.cos(ph)
    m = dict(v=np.stack([X, y3, Z], -1).reshape(-1, 3), f=grid_faces(rows + 1, cols + 1), uv=uv.reshape(-1, 2), c=np.full(x.size, tint))
    if petiole:
        q = np.linspace(-.13, .02, 5); p = np.stack([q, 0 * q, -.25 * q ** 2 - .004], -1)
        pt = tube(p, np.linspace(.011, .007, 5), 4); u, w = LS.atlas_uv(np.full(len(pt['v']), .05), np.zeros(len(pt['v'])), cell)
        pt['uv'] = np.stack([u, w], -1); pt['c'][:] = tint; m = merge([m, pt])
    return m

def place_leaves(tpl, pos, ax, nr, size, tint, cell_shift=None):
    """Instance a template leaf (realised) with axis ax, normal nr. cell_shift: integer atlas cell per leaf (template must use cell 0)."""
    ax = norm(ax); nr = norm(nr - ax * (nr * ax).sum(-1, keepdims=True)); by = np.cross(nr, ax)
    v = tpl['v']; n, k = len(pos), len(v)
    V = pos[:, None] + size[:, None, None] * (v[None, :, 0:1] * ax[:, None] + v[None, :, 1:2] * by[:, None] + v[None, :, 2:3] * nr[:, None])
    F = (tpl['f'][None] + (np.arange(n) * k)[:, None, None]).reshape(-1, 4)
    uv = np.broadcast_to(tpl['uv'][None], (n, k, 2)).copy()
    if cell_shift is not None:
        uv[..., 0] += (cell_shift % LS.CELLS[0])[:, None] / LS.CELLS[0]; uv[..., 1] += (cell_shift // LS.CELLS[0])[:, None] / LS.CELLS[1]
    return dict(v=V.reshape(-1, 3), f=F, uv=uv.reshape(-1, 2), c=np.repeat(tint, k))

def rooted(V, R, p, axis, hold=.2, n=18):
    """Vertices V of a branch placed in the world as V @ R.T + p, whose first tube is its n-sided stem along local z: the foot of the stem below `hold` is led in an arc into a trunk.
    axis: the trunk's centre line, rows of world x, y, z and radius, rising."""
    V = np.array(V, float); k = int((V[:n * 40].reshape(-1, n, 3).mean(1)[:, 2] < hold).sum()); W = V[:n * (k + 2)].reshape(-1, n, 3) @ R.T + p; C = W.mean(1); tr = lambda z, c: np.interp(z, axis[:, 2], axis[:, c])
    E, te = C[k], norm(C[k + 1] - C[k]); z = E[2] - .10; A = np.array([tr(z, 0), tr(z, 1), z]); D = np.linalg.norm(E - A); ta = norm(norm((E - A) * [1, 1, 0]) + [0, 0, .45]); t = np.linspace(0, 1, k + 1)[:, None]
    H = (2 * t ** 3 - 3 * t * t + 1) * A + (t ** 3 - 2 * t * t + t) * D * ta + (3 * t * t - 2 * t ** 3) * E + (t ** 3 - t * t) * D * te; T0, T1 = norm(np.gradient(C, axis=0)), norm(np.gradient(H, axis=0)); out = []
    for j in range(k):
        a, c, o = np.cross(T0[j], T1[j]), T0[j] @ T1[j], W[j] - C[j]; o = o * c + np.cross(a, o) + a * (o @ a)[:, None] / (1 + c); d = np.hypot(H[j, 0] - tr(H[j, 2], 0), H[j, 1] - tr(H[j, 2], 1)) - tr(H[j, 2], 3); out.append(H[j] + o * (1 + .55 * np.exp(-max(d, 0) / .035)))   # collar where it leaves the trunk
    V[:n * k] = (np.concatenate(out) - p) @ np.linalg.inv(R).T; return V

def save(path, **parts):
    d = {}
    for k, m in parts.items():
        d[k + '_v'] = m['v'].astype(np.float32); d[k + '_f'] = m['f'].astype(np.int32); d[k + '_uv'] = m['uv'].astype(np.float32); d[k + '_c'] = m['c'].astype(np.float32)
        for e in m:
            if e not in 'v f uv c'.split(): d[k + '_x_' + e] = np.asarray(m[e], np.float32)
    np.savez(path, **d)
    print(path.split('/')[-1], {k: len(m['f']) for k, m in parts.items()}, flush=True)
