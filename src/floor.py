"""Dressed forest floor along the squirrel's run (hero patch 4.9 x 4.4 m, everything instanced at real size)."""
from stage import *
U = (ACORN - PATH_A) / np.linalg.norm(ACORN - PATH_A); V = np.array([-U[1], U[0]]); LEN = float(np.linalg.norm(ACORN - PATH_A))
def pc(s, d): return PATH_A + U * s + V * d                       # path coordinates: along, left
_H = {}
def gz(x, y):
    """Height of the displaced near patch (bilinear)."""
    if not _H: v = npz('ground')['near_v']; _H['z'] = v[:, 2].reshape(len(np.arange(-.45, 4.45, .0055)), -1)
    z = _H['z']; fx = np.clip((np.asarray(x, float) + .45) / .0055, 0, z.shape[0] - 1.001); fy = np.clip((np.asarray(y, float) + .85) / .0055, 0, z.shape[1] - 1.001); i, j = fx.astype(int), fy.astype(int); a, b = fx - i, fy - j
    return (z[i, j] * (1 - a) + z[i + 1, j] * a) * (1 - b) + (z[i, j + 1] * (1 - a) + z[i + 1, j + 1] * a) * b
LIT, FINE = {}, {}                                                # placed leaves; the fine soil patch around the acorn
def gs(x, y):
    """Height of the visible soil: fine patch where there is one, else gz."""
    z = gz(x, y)
    if not FINE: return z
    S = FINE['S']; h = .00125; fx, fy = (np.asarray(x, float) - FINE['x0']) / h, (np.asarray(y, float) - FINE['y0']) / h; m = (fx > 0) & (fx < len(S) - 1) & (fy > 0) & (fy < len(S) - 1); return np.where(m, S[np.clip(fx, 0, len(S) - 1).astype(int), np.clip(fy, 0, len(S) - 1).astype(int)], z)
def nz2(x, y, s, seed=0):                                         # cheap smooth 2-D noise 0..1
    g = np.random.default_rng(seed); z = 0
    for k in range(7): a, f, p = g.uniform(0, 6.28), s * g.uniform(.6, 1.7), g.uniform(0, 6.28); z = z + np.sin((x * np.cos(a) + y * np.sin(a)) * f + p + 1.3 * np.sin((y * np.cos(a) - x * np.sin(a)) * f * .6 + p * 2))
    return .5 + z / 9
def patch(g, n): return g.uniform(-.44, 4.44, n), g.uniform(-.84, 3.54, n)
def off_trunk(x, y, r=.40): return np.hypot(x, y) > r
def frames_up(g, n, tilt): return euler_from(np.stack([np.cos(a := g.uniform(0, 6.28, n)), np.sin(a), g.normal(0, tilt, n)], 1), np.stack([g.normal(0, tilt, n), g.normal(0, tilt, n), np.ones(n)], 1))
MOSSM = lambda: MT.green('moss', (.020, .040, .006), (.172, .232, .040), .34, .6, 1.4, along=0)
FERNM = lambda: MT.green('fern', (.050, .115, .014), (.075, .150, .018), .42, .6, 1.45, spec=.15)

def litter(seed=21, n=9500):
    g = np.random.default_rng(seed); x, y = patch(g, n); m = off_trunk(x, y, .36); mo = nz2(x, y, 5.5, 3); m &= g.random(n) > ss(.60, .74, mo) * .82; m &= np.hypot(x - ACORN[0], y - ACORN[1]) > .062
    x, y = x[m], y[m]; n = len(x); names = [f'L{i:02d}' for i in range(27)]; w = np.array([.35] * 2 + [.5] * 3 + [1.3] * 6 + [1.5] * 7 + [1.0] * 5 + [.9] * 4); ix = g.choice(27, n, p=w / w.sum())
    LIT.update(pos=np.stack([x, y, gz(x, y) + g.uniform(.001, .016, n)], 1), eul=frames_up(g, n, .20), scl=g.uniform(.068, .125, n), ix=ix); return scatter('litter', [part('litter', k, MT.leaf()) for k in names], *[LIT[k] for k in ('pos', 'eul', 'scl', 'ix')])

def ground_moss(seed=31, n=15000):
    g = np.random.default_rng(seed); x, y = patch(g, n * 5); mo = nz2(x, y, 5.5, 3); m = off_trunk(x, y, .37) & (g.random(len(x)) < ss(.60, .72, mo)); x, y = x[m][:n], y[m][:n]; n = len(x)
    return scatter('gmoss', [part('moss', f'M{i}', MOSSM()) for i in range(5)], np.stack([x, y, gs(x, y) + .0015], 1), frames_up(g, n, .16), g.uniform(.8, 1.55, n), g.integers(0, 5, n))

def sorrel(seed=41):
    g = np.random.default_rng(seed); X = []
    for s, d, r, k in [(LEN - .30, .30, .20, 120), (LEN + .30, -.26, .24, 130), (1.32, -.34, .20, 90), (.72, .34, .18, 80), (2.0, .62, .3, 110), (LEN + .55, .42, .3, 110), (.10, -.42, .22, 70), (1.7, -.72, .3, 110)]:
        q = pc(s, d) + g.normal(0, r * .55, (k, 2)); X.append(q)
    X = np.concatenate(X); m = (path_dist(X[:, 0], X[:, 1]) > .085) & (np.hypot(X[:, 0] - ACORN[0], X[:, 1] - ACORN[1]) > .15) & off_trunk(X[:, 0], X[:, 1], .5); X = X[m]; n = len(X)
    return scatter('sorrel', [part('sorrel', f'S{i}', MT.green('sorrel', (.050, .125, .016), (.115, .225, .030), .46, .42, 1.55)) for i in range(5)], np.stack([X[:, 0], X[:, 1], gs(*X.T) - .002], 1), frames_up(g, n, .10), g.uniform(.8, 1.35, n), g.integers(0, 5, n))

def fern_clumps(seed=51):
    """(s, d, scale, fronds) hero clumps next to the run; fronds arch over it."""
    g = np.random.default_rng(seed); pos, eu, sc, ix = [], [], [], []
    for s, d, k, m in [(.98, .30, .46, 9), (1.75, .50, .50, 9), (LEN + .52, .16, .44, 10), (LEN + .75, -.40, .50, 9), (1.55, -.55, .50, 9), (.30, .62, .52, 9), (.25, -.62, .44, 8), (2.45, -.62, .50, 9), (2.35, .72, .5, 8), (LEN + 1.0, .35, .55, 10), (-.55, .55, .45, 8), (.95, -.95, .55, 9)]:
        c = pc(s, d); t0 = g.uniform(0, 6.28)
        for j in range(m): t = t0 + j * 2.39996 + g.uniform(-.2, .2); le = g.uniform(-.30, .28); X = np.array([[math.cos(t) * math.cos(le), math.sin(t) * math.cos(le), -math.sin(le)]]); p = c + .018 * np.array([math.cos(t), math.sin(t)]); pos.append((*p, float(gz(*p)) - .01)); eu.append(euler_from(X, np.array([[0, 0, 1.]]))[0]); sc.append(k * g.uniform(.72, 1.1)); ix.append(g.integers(0, 4))
    return scatter('hfern', [part('fern', f'F{i}', FERNM()) for i in range(4)], pos, eu, sc, ix)

def sticks(seed=61, n=150):
    g = np.random.default_rng(seed); x, y = patch(g, n); m = off_trunk(x, y, .5) & (path_dist(x, y) > .05); x, y = x[m], y[m]; n = len(x); scatter('sticks', [part('twigs', f'W{i}', MT.bark(False)) for i in range(8)], np.stack([x, y, gs(x, y) + g.uniform(.006, .020, n)], 1), frames_up(g, n, .07), g.uniform(.6, 1.2, n), g.integers(0, 8, n))
    n = 150; x, y = patch(g, n); m = (path_dist(x, y) > .16) & off_trunk(x, y, .5) & (nz2(x, y, 3., 8) > .46); x, y = x[m], y[m]; n = len(x)
    scatter('grass', [part('twigs', f'G{i}', MT.green('grass', (.045, .085, .014), (.150, .185, .040), .36, .42, 1.5)) for i in range(3)], np.stack([x, y, gs(x, y) - .004], 1), frames_up(g, n, .08), g.uniform(.6, 1.35, n), g.integers(0, 3, n))

def shrooms(seed=71):
    g = np.random.default_rng(seed); my = [MT.flesh('mycap', (.34, .235, .150), (.62, .54, .43), .52, .35, .45, .45), MT.flesh('mygill', (.62, .55, .46), (.62, .55, .46), .5, .6), MT.flesh('mystem', (.42, .33, .25), (.42, .33, .25), .35, .4)]
    def put(files, mats, x, y, z, s, a, tilt=(0, 0)):
        M = Matrix.Translation((x, y, z)) @ Euler((tilt[0], tilt[1], a)).to_matrix().to_4x4() @ Matrix.Scale(s, 4); [obj(part('shroom', f, k), f'{f}_{x:.3f}', M) for f, k in zip(files, mats)]
    def troop(s, d, n, r):
        c = pc(s, d); P = []
        for i in range(400):
            q = c + g.normal(0, r, 2)
            if all(np.hypot(*(q - p)) > .017 for p in P) and path_dist(q[0], q[1]) > .055: P.append(q)
            if len(P) == n: break
        for q in P: k = int(g.integers(0, 4)); put([f'mycap{k}', f'mygill{k}', f'mystem{k}'], my, *q, float(gs(*q)) - .002, g.uniform(.75, 1.35), g.uniform(0, 6.28), g.normal(0, .10, 2))
    troop(.56, -.135, 13, .038); troop(1.40, .20, 7, .03); troop(LEN + .20, .17, 9, .032)
    bo = [MT.flesh('bcap', (.235, .105, .040), (.36, .20, .09), .10, .38, .45), MT.flesh('bstem', (.52, .42, .29), (.52, .42, .29), .12, .7)]
    for s, d, k in ((LEN + .34, -.10, .92), (LEN + .40, -.165, .62), (LEN + .285, -.18, .45)): q = pc(s, d); put(['bcap', 'bstem'], bo, *q, float(gs(*q)) + .070 * k, k, g.uniform(0, 6), g.normal(0, .08, 2))
    am = [MT.flesh('acap', (.60, .030, .012), (.66, .085, .018), .16, .22, .5), MT.flesh('agill', (.74, .70, .60), (.74, .70, .60), .4, .6), MT.flesh('astem', (.70, .66, .55), (.70, .66, .55), .2, .6), MT.flesh('awart', (.78, .72, .58), (.78, .72, .58), .15, .8)]
    for s, d, k in ((1.98, -.20, 1.05), (2.13, -.30, .70)): q = pc(s, d); put(['acap', 'agill', 'astem', 'awart'], am, *q, float(gs(*q)) + .076 * k, k, g.uniform(0, 6), (g.normal(0, .06), g.normal(0, .06)))

def acorn_at(M, name='acorn'):
    """Hero acorn; returns its three objects so that the paws can carry it."""
    return [obj(part('acorn', 'nut', MT.acorn_nut()), name + '_n', M), obj(part('acorn', 'cup', MT.acorn_cup()), name + '_c', M), obj(part('acorn', 'stalk', MT.acorn_cup()), name + '_s', M)]
def acorn_rest():
    q = ACORN; return Matrix.Translation((q[0], q[1], float(gz(*q)) + .0125)) @ Matrix.Rotation(math.radians(35 + 118), 4, 'Z') @ Matrix.Rotation(math.radians(78), 4, 'Y')

def log(s=1.34, r_at=2.55):
    """Mossy fallen branch across the run (the landing limb geometry reused at .72)."""
    from geo_consts import land_axis
    k = .72; p = land_axis(np.array([r_at]))[0]; c = pc(s, 0); a = math.atan2(U[1], U[0]) + math.radians(78); M = Matrix.Translation((c[0], c[1], float(gz(*c)) + .022)) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(math.radians(4.5), 4, 'Y') @ Matrix.Rotation(2.4, 4, 'X') @ Matrix.Scale(k, 4) @ Matrix.Translation(-Vector(p)); return obj(bpy.data.meshes.get('land_m') or part('land', mat=MT.bark(), seam=True), 'log', M)

def build():
    import soil
    litter(); soil.build(); ground_moss(); sorrel(); fern_clumps(); sticks(); shrooms(); herbs(); A = acorn_at(acorn_rest()); L = log(); return A, L
def outside(x, y, e=.42): return ~((x > -.45 + e) & (x < 4.45 - e) & (y > -.85 + e) & (y < 3.55 - e))
