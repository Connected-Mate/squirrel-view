"""Inside the hollow: nest surface (height field over the cavity floor) and a cache of acorns dropped with rigid-body physics (x20 scale).
blender -b -P geo_pile.py -- SEED N   ->  build/geo/nest_SEED.npz"""
import bpy, numpy as np, sys, math, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Matrix, Vector, Euler
from mathutils.bvhtree import BVHTree
GEO = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/build/geo/'; seed, n = (int(a) for a in sys.argv[sys.argv.index('--') + 1:][:2]); K = 20.; Z0 = 6.45
bpy.ops.wm.read_factory_settings(use_empty=True); g = np.random.default_rng(seed)
cv = np.load(GEO + 'cavity.npz'); V, F = cv['m_v'].astype(float), cv['m_f']; bvh = BVHTree.FromPolygons([tuple(p) for p in V], [tuple(map(int, f)) for f in F])
# --- height field of floor + bedding
hx, hy = np.arange(-.045, .262, .003), np.arange(-.126, .1261, .003); H = np.full((len(hx), len(hy)), np.nan)
for i, x in enumerate(hx):
    for j, y in enumerate(hy):
        if bvh.ray_cast(Vector((x, 0, 6.535)), Vector((0, math.copysign(1, y) if y else 1, 0)), abs(y) + .002)[0] is None:
            h = bvh.ray_cast(Vector((x, y, 6.535)), Vector((0, 0, -1)), .12)[0]
            if h is not None: H[i, j] = h.z
X, Y = np.meshgrid(hx, hy, indexing='ij'); ok = np.isfinite(H)
for _ in range(40):                                              # extend under the walls so that the bedding closes against them
    nb = np.stack([np.roll(H, s, a) for a in (0, 1) for s in (1, -1)]); m = np.isfinite(nb); f = np.where(m, nb, 0).sum(0) / np.maximum(m.sum(0), 1); H = np.where(np.isfinite(H), H, np.where(m.any(0), f + .0015, np.nan))
B = H.copy()
for _ in range(14): B = .5 * B + .125 * sum(np.roll(B, s, a) for a in (0, 1) for s in (1, -1))
lum = .0022 * np.sin(X * 210 + 1.3 * np.sin(Y * 170)) * np.cos(Y * 190 + 1.1 * np.sin(X * 130 + 1))
berm = .017 * np.exp(-((Y + .022 + .008 * np.sin(X * 34)) / .014) ** 2) * np.clip((.165 - X) / .04, 0, 1) + .012 * np.exp(-((Y - .092) / .02) ** 2) + .014 * np.exp(-((X + .030) / .02) ** 2)
N_ = np.maximum(H, B) + .0035 + berm + lum * .7; N_ = np.where(X > .19, H - .004 + (N_ - H + .004) * np.clip((.235 - X) / .045, 0, 1), N_)
nv = np.stack([X, Y, N_], -1).reshape(-1, 3); nx, ny = X.shape; q = np.arange(nx * ny).reshape(nx, ny); nf = np.stack([q[:-1, :-1], q[1:, :-1], q[1:, 1:], q[:-1, 1:]], -1).reshape(-1, 4)
# --- physics: acorns fall into the corner behind a temporary screen, then the screen goes and they settle
sc = bpy.context.scene; bpy.ops.rigidbody.world_add(); w = sc.rigidbody_world; w.substeps_per_frame = 12; w.solver_iterations = 30; sc.frame_end = 200; w.point_cache.frame_end = 200
co = bpy.data.collections.new('rb'); w.collection = co
def add(me, name, kind, shape, M=None, **p):
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); co.objects.link(o)
    if M is not None: o.matrix_world = M
    r = o.rigid_body; r.type = kind; r.collision_shape = shape; r.use_margin = True; r.collision_margin = .004
    for k, v in p.items(): setattr(r, k, v)
    return o
def S(v): return (np.asarray(v, float) - [0, 0, Z0]) * K
def me(name, v, f): m = bpy.data.meshes.new(name); m.from_pydata([tuple(p) for p in v], [], [tuple(map(int, q)) for q in f]); m.update(); return m
def box(a, b): a, b = S(a), S(b); return me('box', [(x, y, z) for x in (a[0], b[0]) for y in (a[1], b[1]) for z in (a[2], b[2])], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
add(me('nest', S(np.stack([X, Y, N_ + np.where(ok, 0, .06)], -1).reshape(-1, 3)), nf), 'nest', 'PASSIVE', 'MESH', friction=1.0)
for k, bx in enumerate((box((-.06, -.034, 6.44), (.16, -.010, 6.70)), box((.128, -.14, 6.44), (.16, -.02, 6.70)))):
    o = add(bx, f'screen{k}', 'PASSIVE', 'CONVEX_HULL', kinematic=True, friction=.3); o.keyframe_insert('location', frame=110); o.location = (0, 0, 40); o.keyframe_insert('location', frame=112)
A = np.load(GEO + 'acorn.npz'); av = np.concatenate([A['nut_v'], A['cup_v']]); d_ = g.normal(size=(90, 3)); av = av[np.unique((av @ d_.T).argmax(0))] * K; am = bpy.data.meshes.new('ac'); am.from_pydata([tuple(p) for p in av], [], []); am.update(); obs = []
for i in range(n):
    last = i == n - 1; p = np.array([.092, -.066, 6.512 + .010 * i]) if last else np.array([[.02, .06, .10, .04, .08, .01, .05, .095, .03, .07, .105, .055][i % 12] + g.uniform(-.005, .005), g.uniform(-.080, -.050), 6.510 + .009 * i])
    obs.append(add(am, f'a{i}', 'ACTIVE', 'CONVEX_HULL', Matrix.Translation(S(p)) @ Euler(g.uniform(0, 6.28, 3)).to_matrix().to_4x4(), friction=.9, mass=1., linear_damping=.35, angular_damping=.7, restitution=0.))
def mats(): dg = bpy.context.evaluated_depsgraph_get(); M = np.array([np.array(o.evaluated_get(dg).matrix_world) for o in obs]); M[:, :3, 3] = M[:, :3, 3] / K + [0, 0, Z0]; return M
for f in range(1, 201):
    sc.frame_set(f)
    if f == 192: M0 = mats()
Ms = mats(); e = np.array([.158, 0, 6.539]); h = Ms[-1, :3, 3]; d = h - e; L = np.linalg.norm(d); d /= L; oc = [round(float(np.linalg.norm(np.cross(m[:3, 3] - e, d))) * 1000, 1) for m in Ms[:-1] if 0 < (m[:3, 3] - e) @ d < L]
print('SEED', seed, 'still moving mm', (np.abs(M0 - Ms)[:, :3, 3].max() * 1000).round(3), 'hero', h.round(4), 'axis', Ms[-1, :3, 2].round(2), 'clear line of sight mm', min(oc + [99]))
print('pos', ' '.join('(%.3f %.3f %.3f)' % tuple(m[:3, 3]) for m in Ms))
uv = np.stack([X, Y], -1).reshape(-1, 2) * 3; np.savez(GEO + f'nest_{seed}.npz', m_v=nv.astype(np.float32), m_f=nf.astype(np.int32), m_uv=uv.astype(np.float32), m_c=((N_ - H) / .02).reshape(-1).astype(np.float32), hx=hx, hy=hy, H=N_, ok=ok, M=Ms)
