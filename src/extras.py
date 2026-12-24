"""What lives on top of the set: nest, acorn cache and light of the hollow, the squirrel's own tail and shadow, the hawk."""
from scene import *
from meshlib import tube, merge, grid_faces
from geo_consts import HOLE

# ------------------------------------------------------------------ inside the hollow
def bedding():
    """Shredded bark, punk wood and dust."""
    m, t = material('bedding')
    if not t: return m
    ob = t.n('ShaderNodeTexCoord').outputs['Object']; a = t.noise(t.scl(ob, (110, 420, 300)), 1., 4, .6); b = t.noise(t.scl(ob, (430, 130, 300)), 1., 4, .6); w = t.rng(t.noise(ob, 90, 3), .42, .58, smooth=True); f = t.m('ADD', t.m('MULTIPLY', a, w), t.m('MULTIPLY', b, t.m('SUBTRACT', 1, w))); d = t.noise(ob, 900, 3, .6)
    col = t.mix(t.rng(f, .32, .68), (.020, .012, .007, 1), (.165, .100, .054, 1)); col = t.hsv(col, .5, .95, t.rng(d, .3, .7, .7, 1.25)); n = t.bump(f, .0035, 1.); n = t.bump(d, .0008, .8, n)
    p = t.n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': .9, 'Specular IOR Level': .2, 'Normal': n}); t.n('ShaderNodeOutputMaterial', {0: p}); return m
def strand_mat():
    m, t = material('strand')
    if not t: return m
    c = t.attr('c'); ob = t.n('ShaderNodeTexCoord').outputs['Object']; n = t.noise(ob, 700, 3, .6); col = t.ramp(c, [(0, (.050, .028, .015)), (.55, (.150, .088, .045)), (.85, (.30, .200, .110)), (1, (.40, .31, .19))]); col = t.hsv(col, .5, 1, t.rng(n, .3, .7, .65, 1.25)); b = t.bump(n, .0004, .8)
    p = t.n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': .7, 'Specular IOR Level': .3, 'Normal': b}); tl = t.n('ShaderNodeBsdfTranslucent', {0: col}); t.n('ShaderNodeOutputMaterial', {0: t.n('ShaderNodeMixShader', {0: .2, 1: p, 2: tl})}); return m
class Bed:
    """Height of the bedding, and the eye path that must stay clear."""
    def __init__(s): d = npz('nest'); s.hx, s.hy, s.H = d['hx'], d['hy'], d['H']; e = TR['eye'][:, 1]; s.eye = np.concatenate([e[:112:2], e[808::2]]); s.M = d['M'][:, :3, 3]
    def z(s, x, y):
        a = np.clip((np.asarray(x, float) - s.hx[0]) / .003, 0, len(s.hx) - 1.01); b = np.clip((np.asarray(y, float) - s.hy[0]) / .003, 0, len(s.hy) - 1.01); i, j = a.astype(int), b.astype(int); a, b = a - i, b - j; H = s.H; return (H[i, j] * (1 - a) + H[i + 1, j] * a) * (1 - b) + (H[i, j + 1] * (1 - a) + H[i + 1, j + 1] * a) * b
    def clear(s, P, r=.015): return np.linalg.norm(P[:, None] - s.eye[None], axis=2).min() > r
def nest(seed=5):
    g = np.random.default_rng(seed); B = Bed(); obj(part('nest', mat=bedding())); d = npz('litter'); L = []; n = 0; tr = 0
    ring = lambda: (lambda a, r: (.050 + r * math.cos(a), .036 + .92 * r * math.sin(a)))(g.uniform(0, 6.28), .092 * g.random() ** .42)
    while n < 120 and tr < 4000:                                                  # dry leaves round the sleeping place
        tr += 1; x, y = ring() if n < 92 else (g.uniform(.06, .19), g.uniform(-.03, .10)); k = f'L{g.integers(5, 27):02d}'; sc = g.uniform(.038, .066)
        if y < -.030 or not (-.04 < x < .20) or abs(y) > .118: continue
        E = frames_up(g, 1, .30)[0]; R = np.array(Euler(E).to_matrix()); v = (d[k + '_v'] - [.45, 0, 0]) * sc @ R.T + [x, y, 0]; low = (B.z(v[:, 0], v[:, 1]) - v[:, 2]); v[:, 2] += np.quantile(low, .80) + g.uniform(.0, .006) * (n > 40)
        if v[:, 2].max() > (6.480 if .075 < x < .165 and y < .055 else 6.492 if x > .09 else 6.500) or not B.clear(v[::3], .026) or (np.abs(v[:, 1]) > .126).any(): continue
        L.append(dict(v=v, f=d[k + '_f'], uv=d[k + '_uv'], c=d[k + '_c'] * 0 + g.random())); n += 1
    m = merge(L); obj(mesh('nestleaves', m['v'], m['f'], m['uv'], dict(c=m['c']), MT.leaf()))
    S = []; n = tr = 0
    while n < 420 and tr < 6000:                                                  # shredded bark strands
        tr += 1; x, y = ring() if g.random() < .72 else (g.uniform(-.03, .20), g.uniform(-.10, .10)); a = g.uniform(0, 6.28); ln = g.uniform(.022, .085); q = 11; u = np.linspace(-.5, .5, q); th = a + np.cumsum(g.normal(0, .17, q)) + g.normal(0, 1.1) * u; p = np.stack([x + np.cumsum(np.cos(th)) * ln / q, y + np.cumsum(np.sin(th)) * ln / q], 1)
        if (np.abs(p[:, 1]) > .115).any() or (p[:, 0] < -.04).any() or (p[:, 0] > .215).any(): continue
        z = B.z(p[:, 0], p[:, 1]); z = .5 * z + .5 * z.max() + g.uniform(.0004, .008) + .5 * ln * g.uniform(-.10, .22) * (1 - 4 * u * u) + g.uniform(-.12, .12) * ln * u; r = g.uniform(.00022, .00085) * (.55 + .45 * np.sqrt(np.clip(1 - 4 * u * u, 0, 1))); P = np.column_stack([p, np.maximum(z, B.z(p[:, 0], p[:, 1]) + .0002)])
        if P[:, 2].max() > (6.494 if x > .09 else 6.502) or not B.clear(P, .013): continue
        T = tube(P, r, 5, 1, 1, g.random() ** 1.6); fl = g.uniform(.25, .7); c = np.repeat(P, 5, 0); T['v'][:, 2] = c[:, 2] + (T['v'][:, 2] - c[:, 2]) * fl; T['v'][:, :2] = c[:, :2] + (T['v'][:, :2] - c[:, :2]) * (1.6 - fl); S.append(T); n += 1
    n = tr = 0
    while n < 330 and tr < 6000:                                                  # drift of shreds and crumbs against the sunny wall, below the cache
        tr += 1; x, y = g.uniform(.015, .185), -.118 + .075 * g.random() ** 1.5; a = g.uniform(0, 6.28); ln = g.uniform(.006, .034); q = 8; u = np.linspace(-.5, .5, q); th = a + np.cumsum(g.normal(0, .16, q)); p = np.stack([x + np.cumsum(np.cos(th)) * ln / q, y + np.cumsum(np.sin(th)) * ln / q], 1)
        if (p[:, 1] < -.122).any() or (p[:, 0] < -.03).any() or (p[:, 0] > .21).any(): continue
        z = B.z(p[:, 0], p[:, 1]); P = np.column_stack([p, np.maximum(.4 * z + .6 * z.max() + g.uniform(.0002, .0030) + g.uniform(-.10, .10) * ln * u, z + .0002)]); r = g.uniform(.00018, .0009) * (.6 + .4 * np.sqrt(np.clip(1 - 4 * u * u, 0, 1)))
        T = tube(P, r, 5, 1, 1, g.random() ** 1.4); fl = g.uniform(.25, .7); c = np.repeat(P, 5, 0); T['v'][:, 2] = c[:, 2] + (T['v'][:, 2] - c[:, 2]) * fl; T['v'][:, :2] = c[:, :2] + (T['v'][:, :2] - c[:, :2]) * (1.6 - fl); S.append(T); n += 1
    m = merge(S); obj(mesh('strands', m['v'], m['f'], m['uv'], dict(c=m['c']), strand_mat()))
    pos, idx = [], []; tr = 0                                                     # moss lining on the rims
    while len(pos) < 46 and tr < 3000:
        tr += 1; a = g.uniform(1.0, 5.2); x, y = .050 + .092 * math.cos(a) * g.uniform(.85, 1.1), .036 + .085 * math.sin(a) * g.uniform(.85, 1.1); p = np.array([[x, y, float(B.z(x, y))]])
        if y < -.026 or x < -.038 or not B.clear(p, .048): continue
        pos.append(p[0]); idx.append(g.integers(0, 5))
    n = len(pos); scatter('nestmoss', [part('moss', f'M{i}', MOSSM()) for i in range(5)], np.array(pos) - [0, 0, .001], frames_up(g, n, .3), g.uniform(.45, .85, n), idx)
    for i, M in enumerate(npz('nest')['M'][:-1]): acorn_at(Matrix(M.tolist()), f'cache{i}')
def hollow_light(power=.085, col=(.93, .97, 1.0)):
    """The diffuse light of the wood that reaches in through the hole (the sky seen through it is too small a target for path tracing)."""
    L = bpy.data.lights.new('mouth', 'AREA'); L.shape = 'ELLIPSE'; L.size, L.size_y = .105, .085; L.energy = power; L.color = col; o = obj(L, 'mouth'); o.matrix_world = Matrix.Translation((.272, 0, 6.560)) @ Vector((1, 0, 0)).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    for k in ('camera', 'glossy', 'transmission', 'volume_scatter'): setattr(o, 'visible_' + k, False)
    return o

# ------------------------------------------------------------------ her own tail, curled round the nose while she sleeps
def tail_mat():
    m, t = material('tailfur')
    if not t: return m
    hue = t.attr('hue'); ic = t.n('ShaderNodeHairInfo').outputs['Intercept']; base = t.ramp(hue, [(0, (.030, .0105, .0045)), (.6, (.075, .0235, .0072)), (1, (.135, .050, .0160))]); c = t.ramp(ic, [(0, (.030, .022, .018)), (.25, (.045, .020, .010)), (1, (1, 1, 1))]); c = t.mix(t.rng(ic, .12, .42), c, base); c = t.mix(t.rng(ic, .55, .72), c, t.hsv(base, .5, .7, .34)); c = t.mix(t.rng(ic, .78, .92), c, (.42, .27, .150, 1))
    p = t.n('ShaderNodeBsdfHairPrincipled', model='CHIANG', parametrization='COLOR'); t.put(p.inputs['Color'], c); p.inputs['Roughness'].default_value = .32; p.inputs['Radial Roughness'].default_value = .45; p.inputs['IOR'].default_value = 1.4; p.inputs['Random Roughness'].default_value = .3; t.n('ShaderNodeOutputMaterial', {0: p}); return m
def tail(n=15000, seed=9, R0=.054):
    """Local frame: x ahead of the nose, z up, origin at the eye. The spine runs on an arc in front of the face."""
    g = np.random.default_rng(seed); u = g.random(n); ph = np.radians(-118 + 205 * u); R = R0 + .012 * np.cos(ph * 1.3); dz = -.0262 + .006 * np.sin(ph * 1.7 + .6); c = np.stack([R * np.cos(ph), R * np.sin(ph), dz], 1); e = 1e-3; ph2 = ph + e; c2 = np.stack([(R0 + .012 * np.cos(ph2 * 1.3)) * np.cos(ph2), (R0 + .012 * np.cos(ph2 * 1.3)) * np.sin(ph2), -.0262 + .006 * np.sin(ph2 * 1.7 + .6)], 1); T = c2 - c; T /= np.linalg.norm(T, axis=1, keepdims=True)
    a = g.uniform(0, 6.28, n); O = np.stack([np.cos(ph), np.sin(ph), 0 * ph], 1); O -= T * (O * T).sum(1, keepdims=True); O /= np.linalg.norm(O, axis=1, keepdims=True); B = np.cross(T, O); rad = O * np.cos(a)[:, None] + B * np.sin(a)[:, None]; ln = g.uniform(.72, 1.1, n) * (.029 - .009 * np.abs(np.cos(a))) * np.sin(np.pi * np.clip(u * .9 + .08, 0, 1)) ** .35
    clump = np.random.default_rng(3).normal(0, .30, (240, 3))[(u * 60).astype(int) * 4 + (a / 1.571).astype(int)]; d0 = rad + .75 * T + clump * .5 + g.normal(0, .10, (n, 3)); d0 /= np.linalg.norm(d0, axis=1, keepdims=True); d1 = rad * .55 + 1.05 * T + clump + g.normal(0, .16, (n, 3)) - [0, 0, .25]; d1 /= np.linalg.norm(d1, axis=1, keepdims=True); K = 6; P = np.zeros((n, K, 3)); P[:, 0] = c + rad * .0032
    for k in range(1, K): w = (k - .5) / (K - 1); P[:, k] = P[:, k - 1] + ((1 - w) * d0 + w * d1) * (ln / (K - 1))[:, None]
    r = np.array([1, .95, .85, .7, .45, .10])[None] * g.uniform(.000032, .000050, n)[:, None]; o = curves_obj('tail', n, K, r, dict(hue=g.random(n)), tail_mat()); o.data.attributes['position'].data.foreach_set('vector', P.astype(np.float32).ravel()); o.data.update_tag()
    t = F3 / FPS; e = TR['eye'].reshape(-1, 3); w = ss(1.05, 2.15, t); b = ss(28.86, 29.45, t); k = np.where(t < 14, w, 1 - b)[:, None]; br = .0011 * np.sin(2 * np.pi * .85 * t) * (1 - k[:, 0]); loc = e + np.stack([0 * t, 0 * t, br - .030 * np.sin(np.pi * k[:, 0]) - .012 * k[:, 0]], 1); yaw = np.where(t < 14, math.radians(-6) - math.radians(170) * k[:, 0], math.radians(-4) - math.radians(150) * k[:, 0]); loc[(t > 2.3) & (t < 28.7)] = (0, 0, -20)
    drive(o, F3, loc, quats([rz(a) for a in yaw])); o.cycles.use_motion_blur = True; return o


# ------------------------------------------------------------------ her body, which exists only as a shadow
def dark_mat():
    m, t = material('shadowbody')
    if not t: return m
    t.n('ShaderNodeOutputMaterial', {0: t.n('ShaderNodeBsdfDiffuse', {0: (.03, .015, .008, 1)})}); return m
def shadow_only(o):
    for k in ('camera', 'diffuse', 'glossy', 'transmission', 'volume_scatter'): setattr(o, 'visible_' + k, False)
def body(seed=4):
    """Head, tufted ears, trunk, haunches and tail in the frame (ahead, left, up) with the eye at the origin. Never seen, only its shadow is."""
    g = np.random.default_rng(seed); E = [((-.012, 0, -.004), (.024, .0165, .017), 0), ((.008, 0, -.010), (.013, .009, .009), 0), ((-.085, 0, -.030), (.070, .027, .030), 0), ((-.135, 0, -.034), (.040, .034, .034), 0), ((-.225, 0, -.020), (.085, .016, .018), 0)] + [((-.028, .0125 * s, .024), (.0050, .0062, .0145), s * .22) for s in (1, -1)]
    a = np.linspace(0, 2 * np.pi, 22, endpoint=False); b = np.linspace(1e-3, np.pi - 1e-3, 13); M = []; H = []
    for (c, r, tl), hl, nh in zip(E, (.0045, .002, .009, .010, .034, .0022, .0022), (900, 200, 2600, 1600, 5200, 260, 260)):
        S = np.stack([np.cos(b)[:, None] * np.ones_like(a)[None], np.sin(b)[:, None] * np.cos(a)[None], np.sin(b)[:, None] * np.sin(a)[None]], -1).reshape(-1, 3); T = rx(-tl); M.append(dict(v=(S * r) @ T.T + c, f=grid_faces(13, 22, True), uv=S[:, :2], c=S[:, 0] * 0))
        d = g.normal(size=(nh, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); p = (d * r) @ T.T + c; q = d / np.array(r); q /= np.linalg.norm(q, axis=1, keepdims=True); q = q @ T.T + [-.95, 0, .05] + g.normal(0, .22, (nh, 3)); q /= np.linalg.norm(q, axis=1, keepdims=True); H.append((p, q, hl * g.uniform(.6, 1.15, nh)))
    for s in (1, -1): n = 150; p = np.array([-.028, .0125 * s + .0030 * s, .036]) + g.normal(0, (.0014, .0018, .0016), (n, 3)); q = np.array([-.25, .16 * s, 1.]) + g.normal(0, .13, (n, 3)); q /= np.linalg.norm(q, axis=1, keepdims=True); H.append((p, q, g.uniform(.010, .019, n)))
    m = merge(M); o = obj(mesh('body', m['v'], m['f'], None, None, dark_mat())); p, q, ln = (np.concatenate([h[j] for h in H]) for j in range(3)); n = len(p); K = 4; w = np.linspace(0, 1, K); X = p[:, None] + q[:, None] * (w[None] * ln[:, None])[..., None]; X[..., 2] -= .18 * ln[:, None] * w[None] ** 2
    h = curves_obj('bodyfur', n, K, np.array([1, .9, .6, .12])[None] * np.full((n, 1), .000045), dict(hue=g.random(n)), dark_mat()); h.data.attributes['position'].data.foreach_set('vector', X.astype(np.float32).ravel()); h.data.update_tag()
    t = F3 / FPS; f, u, e = (TR[k].reshape(-1, 3) for k in ('fb', 'ub', 'eye')); l = np.cross(u, f); l /= np.linalg.norm(l, axis=1, keepdims=True); u = np.cross(f, l); Q = quats(np.stack([f, l, u], -1)); loc = e.copy(); loc[~(((t > 12.79) & (t < 16.75)) | ((t > 23.44) & (t < 26.55)))] = (0, 0, -20)
    for x in (o, h): shadow_only(x); drive(x, F3, loc, Q); x.cycles.use_motion_blur = True
    return o, h

# ------------------------------------------------------------------ the goshawk
def feather_mat():
    """uv.y counts dark bars along the vane, c is the feather's own tone, k darkens tips and flight feathers."""
    m, t = material('feather')
    if not t: return m
    uv = t.n('ShaderNodeSeparateXYZ', {0: t.n('ShaderNodeUVMap').outputs[0]}).outputs; ob = t.n('ShaderNodeTexCoord').outputs['Object']; w = t.noise(ob, 60, 3, .6); c, k = t.attr('c'), t.attr('k'); b = t.m('FRACT', t.m('ADD', uv[1], t.m('MULTIPLY', t.m('SUBTRACT', w, .5), .55)))
    bar = t.m('MULTIPLY', t.rng(b, .04, .16, 0, 1, True), t.rng(b, .42, .56, 1, 0, True)); pale = t.mix(c, (.40, .36, .30, 1), (.58, .54, .48, 1)); dark = t.mix(c, (.100, .080, .064, 1), (.150, .124, .102, 1)); col = t.mix(t.m('MULTIPLY', bar, .92), pale, dark); col = t.mix(k, col, (.060, .050, .044, 1))
    sh = t.m('ABSOLUTE', t.m('SUBTRACT', uv[0], .5)); col = t.mix(t.rng(sh, .05, .012), col, t.hsv(col, .5, .9, 1.35)); fine = t.noise(t.n('ShaderNodeCombineXYZ', {0: t.m('MULTIPLY', uv[0], 40), 1: t.m('MULTIPLY', uv[1], 60), 2: t.m('MULTIPLY', c, 9)}), 1., 2); col = t.hsv(col, .5, 1, t.rng(fine, .3, .7, .88, 1.12))
    p = t.n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': .62, 'Specular IOR Level': .25}); t.n('ShaderNodeOutputMaterial', {0: t.n('ShaderNodeMixShader', {0: .30, 1: p, 2: t.n('ShaderNodeBsdfTranslucent', {0: t.hsv(col, .5, 1.1, .9)})})}); return m
from raptor import hawk_parts, SH, WR
HAWK = dict(t0=22.99, v=5.8, h=5.0, d=np.array([.8184, .5747, 0.]))                 # overhead at t0, gliding in from the sun; its shadow crosses the acorn at 21.30 s
def hawk_path(t):
    """Position and body axes (columns ahead, left, up) of the bird."""
    k = HAWK; e = TR['eye'][645, 1]; d = k['d']; sd = np.array([-d[1], d[0], 0.]); q = t - k['t0']; tb = np.clip(t - 22.70, 0, None); beat = np.exp(-((t - 22.28) / .20) ** 2); p = e + d * (-k['v'] * q)[:, None] + np.array([0, 0, 1.]) * (k['h'] + .05 * np.sin(1.7 * t) + .07 * beat)[:, None] + sd * (.10 * np.sin(1.1 * (t - 21.0)) - .42 * ss(21.35, 21.95, t) - 1.9 * tb ** 2)[:, None]
    f = np.gradient(p, t, axis=0); f /= np.linalg.norm(f, axis=1, keepdims=True); bank = np.radians(3 * np.sin(2.1 * t) + 30 * ss(22.62, 23.05, t)); l0 = np.cross([0, 0, 1.], f); l0 /= np.linalg.norm(l0, axis=1, keepdims=True); u0 = np.cross(f, l0); l = l0 * np.cos(bank)[:, None] + u0 * np.sin(bank)[:, None]; return p, np.stack([f, l, np.cross(f, l)], -1)
def hawk():
    B, A, H = hawk_parts(); parts = dict(b=B.build('hawk_body'), aL=A.build('hawk_armL'), hL=H.build('hawk_handL'), aR=A.build('hawk_armR', True), hR=H.build('hawk_handR', True)); t = F3 / FPS; p, R = hawk_path(t); on = (t > 20.95) & (t < 23.46); env = ss(21.98, 22.06, t) * (1 - ss(22.42, 22.56, t)); w = 2 * np.pi * 4.7 * (t - 22.02)
    fl = .9 * np.sin(2 * np.pi * 7.3 * t) + .6 * np.sin(2 * np.pi * 11.9 * t + 1); a1 = np.radians(6 + 27 * env * np.sin(w) + .4 * fl); a2 = np.radians(-2 + 24 * env * np.sin(w - 1.25) + .9 * fl); sw = np.radians(13 * env * np.clip(np.cos(w), 0, 1)); out = {k: ([], []) for k in parts}
    for i in range(len(t)):
        T0 = np.eye(4); T0[:3, :3] = R[i]; T0[:3, 3] = p[i] if on[i] else (0, 0, -60)
        for sd, n in ((1, 'L'), (-1, 'R')):
            m = np.diag([1, sd, 1.]); S_, W_ = m @ SH, m @ WR; J = lambda c, Q: np.block([[Q, (c - Q @ c)[:, None]], [np.zeros((1, 3)), np.ones((1, 1))]]); Ta = T0 @ J(S_, rx(sd * a1[i]) @ rz(-sd * sw[i] * .5)); Th = Ta @ J(W_, rx(sd * a2[i]) @ rz(-sd * sw[i])); out['a' + n][0].append(Ta[:3, 3]); out['a' + n][1].append(Ta[:3, :3]); out['h' + n][0].append(Th[:3, 3]); out['h' + n][1].append(Th[:3, :3])
        out['b'][0].append(T0[:3, 3]); out['b'][1].append(T0[:3, :3])
    for k, o in parts.items(): drive(o, F3, np.array(out[k][0]), quats(out[k][1]))
    return list(parts.values())

# ------------------------------------------------------------------ sun on her white chest, thrown back on whatever she holds
class belly:
    """Sitting up she faces the sun: the lit bib is a soft reflector just below the eye. Radiosity = sun x cos x albedo of white fur."""
    def __init__(s, power=.036, col=(1.0, .85, .66)):
        L = bpy.data.lights.new('bib', 'AREA'); L.shape = 'ELLIPSE'; L.size, L.size_y = .070, .092; L.energy = 0; L.color = col; s.p = power; s.o = obj(L, 'bib'); s.o.visible_camera = False; s.o.cycles.use_motion_blur = False
    def at(s, i):
        t = i / FPS; k = float(ss(18.55, 19.15, t) * (1 - ss(21.70, 21.95, t))); s.o.data.energy = s.p * k; f = TR['fb'][i, 1] if k > 0 else np.array([1., 0, 0]); f = np.array([f[0], f[1], 0]); f /= np.linalg.norm(f) + 1e-9; p = TR['eye'][i, 1] - f * .016 - np.array([0, 0, .058]) - (0 if k > 0 else np.array([0, 0, 30.])); s.o.matrix_world = Matrix.Translation(p) @ Vector((-f[0], -f[1], -.22)).to_track_quat('Z', 'Y').to_matrix().to_4x4()
