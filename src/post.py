"""python post.py EXRDIR OUTDIR [first last step] [procs]
Linear EXR frames -> finished 8-bit pictures. In this order: temporal clean-up along the known camera path, sunlit dust in the hollow and in the
forest air, focus of waking eyes, glare, eyelids, AgX tone curve, vignette, colour fringe, grain. Frames behind closed eyes are drawn without a render."""
import sys, os, numpy as np, cv2, OpenEXR, numba as nb, scipy.fft as fft
HERE = os.path.dirname(os.path.abspath(__file__)); B = HERE + '/../build'
W, H, FPS = 1920, 1080, 30; K = 2 * 21. / 36. * W; PXR = K / 2                              # equisolid lens: r = K sin(theta / 2); pixels per radian on the axis
TR = dict(np.load(B + '/track.npz')); EYE, ROT, EV, LID = TR['eye'], TR['R'], TR['ev'][:, 1], TR['lid'][:, 1]
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def rays(w, h):
    k = W / w; y, x = np.mgrid[0:h, 0:w].astype(np.float32); X, Y = (x + .5) * k - W / 2, H / 2 - (y + .5) * k; r = np.hypot(X, Y) + 1e-6; s = r / K; c = np.sqrt(1 - s * s); return np.stack([2 * s * c * X / r, 2 * s * c * Y / r, 2 * s * s - 1], -1).astype(np.float32)
CAM = rays(W, H); CAM2 = rays(W // 2, H // 2)

# ------------------------------------------------------------------ frames
STORE = {}
def load(d, i):
    """Beauty (linear) and distance in metres."""
    if i not in STORE:
        p = f'{d}/f{i:04d}.exr'; q = None
        if os.path.exists(p):
            q = {}
            for part in OpenEXR.File(p).parts:
                n = part.name()
                if 'Combined' in n: q['c'] = np.nan_to_num(np.asarray(next(iter(part.channels.values())).pixels, np.float32)[..., :3], posinf=1200).clip(0, 4000)
                elif 'Mist' in n: q['m'] = np.asarray(next(iter(part.channels.values())).pixels, np.float32) * 250.
            q = (q['c'], q['m'])
        STORE[i] = q
        for k in [k for k in STORE if abs(k - i) > 4]: del STORE[k]
    return STORE[i]

# ------------------------------------------------------------------ temporal clean-up: neighbours are looked up through the known camera
@nb.njit(fastmath=True)
def warp(cam, m, e, Ri, ej, Rj, mx, my, dd):
    h, w = m.shape; M = Rj.T.astype(np.float32) @ Ri.astype(np.float32); o = (Rj.T @ (e - ej)).astype(np.float32); k = np.float32(K)
    for y in range(h):
        for x in range(w):
            a, b, c = cam[y, x]; z = m[y, x]; X = (M[0, 0] * a + M[0, 1] * b + M[0, 2] * c) * z + o[0]; Y = (M[1, 0] * a + M[1, 1] * b + M[1, 2] * c) * z + o[1]; Z = (M[2, 0] * a + M[2, 1] * b + M[2, 2] * c) * z + o[2]
            d = np.sqrt(X * X + Y * Y + Z * Z) + 1e-9; q = k * np.sqrt(max(0., .5 * (1 + Z / d))) / (np.sqrt(X * X + Y * Y) + 1e-12); mx[y, x] = 960 + q * X - .5; my[y, x] = 540 - q * Y - .5; dd[y, x] = d
def squash(c): return cv2.GaussianBlur(c / (c + .25), (0, 0), 1.4)
def turn(i, j): return np.degrees(np.arccos(np.clip((np.trace(ROT[i, 1].T @ ROT[j, 1]) - 1) / 2, -1, 1))), np.linalg.norm(EYE[i, 1] - EYE[j, 1])
def temporal(d, i, reach=3):
    c, m = load(d, i); near = [j for n in range(1, reach + 1) for j in (i - n, i + n) if 0 <= j < len(EV)]; todo = []
    for j in near:
        a, s = turn(i, j)
        if a < 1.4 * abs(i - j) and s < .035 * abs(i - j) and a < 3 and load(d, j) is not None: todo.append(j)
    if not todo: return c, m, 0
    acc = c.copy(); wt = np.ones((H, W), np.float32); ref = squash(c); mx, my, dd = (np.empty((H, W), np.float32) for _ in range(3))
    for j in todo:
        cj, mj = load(d, j); warp(CAM, m, EYE[i, 1], ROT[i, 1], EYE[j, 1], ROT[j, 1], mx, my, dd); g = np.float32(2. ** (EV[i] - EV[j])); q = np.maximum(cv2.remap(cj, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=(-9, -9, -9)), -1); z = cv2.remap(mj, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=-9)
        bad = (q.min(-1) < -.05) | (z < 0) | (mx < 1) | (my < 1) | (mx >= W - 2) | (my >= H - 2); q = np.maximum(q * g, 0); w = np.exp(-((z - dd) / (.05 * dd + .004)) ** 2 - (np.abs(squash(q) - ref).max(-1) / .035) ** 2) * (.9 - .08 * abs(i - j)); w[bad] = 0; acc += q * w[..., None]; wt += w
    return acc / wt[..., None], m, float(wt.mean())

# ------------------------------------------------------------------ light and dust in the air
SUN = np.load(B + '/sunmap_axes.npz') if os.path.exists(B + '/sunmap_axes.npz') else None
def sunmap():
    for part in OpenEXR.File(B + '/sunmap.exr').parts:
        if 'Mist' in part.name(): return np.asarray(next(iter(part.channels.values())).pixels, np.float32) * 250.
SMAP = sunmap() if SUN is not None else np.zeros((2, 2), np.float32); AX = np.stack([SUN['x'], SUN['y'], SUN['s']]).astype(np.float64) if SUN is not None else np.eye(3); C0 = SUN['c0'].astype(np.float64) if SUN is not None else np.zeros(3); SPAN, FAR = (float(SUN['span']), float(SUN['far'])) if SUN is not None else (1., 1.); SV = AX[2]
HOLLOW = ((-.055, -.135, 6.445), (.284, .135, 6.775))
_g = np.random.default_rng(3); _n = _g.normal(size=(48, 48, 48)); _f = np.fft.fftfreq(48) * 48; _r = np.sqrt(_f[:, None, None] ** 2 + _f[None, :, None] ** 2 + _f[None, None, :] ** 2); NOI = np.real(np.fft.ifftn(np.fft.fftn(_n) * (_r > 0) / np.maximum(_r, 1) ** 1.9 * (_r < 16))).astype(np.float32); NOI /= NOI.std()
@nb.njit(fastmath=True)
def lit(x, y, z, smap, ax, c0, span, far):
    """1 where the sun reaches the point through the hole."""
    n = smap.shape[0]; a, b, c = x - c0[0], y - c0[1], z - c0[2]; u = int(((ax[0, 0] * a + ax[0, 1] * b + ax[0, 2] * c) / span + .5) * n); v = int((.5 - (ax[1, 0] * a + ax[1, 1] * b + ax[1, 2] * c) / span) * n)
    if u < 0 or v < 0 or u >= n or v >= n: return 0.
    return 1. if far - (ax[2, 0] * a + ax[2, 1] * b + ax[2, 2] * c) < smap[v, u] + .0015 else 0.
@nb.njit(fastmath=True)
def shaft(cam, m, e, R, smap, ax, c0, span, far, noi, drift, seed, steps=36):
    """Path length (m) of each view ray through sunlit air inside the hollow, weighted with a slowly stirring dust density."""
    h, w = m.shape; out = np.zeros((h, w), np.float32); np.random.seed(seed); lo, hi = HOLLOW; k = noi.shape[0]
    for y in range(h):
        for x in range(w):
            c = cam[y, x]; d0 = R[0, 0] * c[0] + R[0, 1] * c[1] + R[0, 2] * c[2]; d1 = R[1, 0] * c[0] + R[1, 1] * c[1] + R[1, 2] * c[2]; d2 = R[2, 0] * c[0] + R[2, 1] * c[1] + R[2, 2] * c[2]; t0 = .003; t1 = float(m[y, x]); D = (d0, d1, d2)
            for q in range(3):                                                                    # where the ray enters and leaves the hollow
                g = D[q] if abs(D[q]) > 1e-6 else 1e-6; ta, tb = (lo[q] - e[q]) / g, (hi[q] - e[q]) / g; t0 = max(t0, min(ta, tb)); t1 = min(t1, max(ta, tb))
            if t1 <= t0 + .001: continue
            dt = (t1 - t0) / steps; s = 0.; j = np.random.random()
            for n in range(steps):
                t = t0 + (n + j) * dt; X, Y, Z = e[0] + d0 * t, e[1] + d1 * t, e[2] + d2 * t; f = .0055 * max(0., (c0[0] - X) / .73); X2, Y2, Z2 = X, Y + (np.random.random() - .5) * f, Z + (np.random.random() - .5) * f
                if lit(X2, Y2, Z2, smap, ax, c0, span, far) > 0: s += max(.15, 1 + .42 * noi[int((X * 9 + drift[0]) * k) % k, int((Y * 9 + drift[1]) * k) % k, int((Z * 9 + drift[2]) * k) % k])
            out[y, x] = s * dt
    return out
HC = np.mean(HOLLOW, 0); BY = np.linalg.norm(EYE[:, 1] - HC, axis=1) < .75                       # by the hollow: its dust can be seen from here
IN = (np.abs(EYE[:, 1] - HC) < (np.array(HOLLOW[1]) - HOLLOW[0]) / 2 + (.02, .02, .02)).all(1)     # in it
def hg(c, g): return (1 - g * g) / (4 * np.pi * (1 + g * g - 2 * g * c) ** 1.5)
SUNC = np.array([1.0, .83, .62]) * 9.5
def beam(i, m, dens=.36):
    """In-scattered sunlight in the hollow, averaged over the shutter."""
    if not BY[i]: return None
    m2 = cv2.resize(m, (W // 2, H // 2), interpolation=cv2.INTER_NEAREST); t = i / FPS; dr = np.array([.011 * t, .004 * t + .02 * np.sin(.7 * t), .007 * t]); s = sum(shaft(CAM2, m2, EYE[i, k].astype(np.float64), ROT[i, k].astype(np.float64), SMAP, AX, C0, SPAN, FAR, NOI, dr, i * 3 + k) for k in range(3)) / 3; s = cv2.GaussianBlur(s, (0, 0), 1.6)
    cs = np.einsum('ijk,k->ij', CAM2 @ ROT[i, 1].T.astype(np.float32), SV.astype(np.float32)); L = cv2.resize((s * dens * (.72 * hg(cs, .62) + .28 * hg(cs, -.15))).astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR); return L[..., None] * (SUNC * 2. ** EV[i]).astype(np.float32)
@nb.njit(fastmath=True)
def lits(P, smap, ax, c0, span, far):
    o = np.zeros(len(P))
    for n in range(len(P)): o[n] = lit(P[n, 0], P[n, 1], P[n, 2], smap, ax, c0, span, far)
    return o
@nb.njit(fastmath=True)
def dab(img, m, x, y, d, r, I, col):
    """Light I spread as the eye would see a grain out of focus by r px: a soft point when sharp, a disc with a melting rim when not; hidden by anything nearer."""
    h, w = m.shape; s2 = .42 + r * r / 4; g0 = 1 / (6.28319 * s2); b = min(1., max(0., (r - 1.2) / 1.8)); b = b * b * (3 - 2 * b); s = 1. + .24 * r; d0 = 1 / (3.14159 * (r * r + s * s / 5)); q = max(3.2 * np.sqrt(s2) * (b < 1), (r + s) * (b > 0))
    for v in range(max(0, int(y - q)), min(h - 1, int(y + q) + 1) + 1):
        for u in range(max(0, int(x - q)), min(w - 1, int(x + q) + 1) + 1):
            a2 = (u + .5 - x) ** 2 + (v + .5 - y) ** 2
            if a2 > q * q: continue
            k = 0.
            if b < 1: k += (1 - b) * g0 * np.exp(-a2 / (2 * s2))
            if b > 0: e = min(1., max(0., (r + s - np.sqrt(a2)) / (2 * s))); k += b * d0 * e * e * (3 - 2 * e) * (.84 + .32 * min(1.3, a2 / (r * r)))
            z = m[v, u]
            if z < d: k *= max(0., 1 - (d - z) / (.12 * d + .002))
            for c in range(3): img[v, u, c] += I * k * col[c]
@nb.njit(fastmath=True)
def grains(img, m, X, Y, D, R, L, col):
    """Every grain drawn out along its way through the open shutter (X Y D R L: [moment, grain]) without gaps, fading at both ends."""
    h, w = m.shape; ns, n = X.shape
    for i in range(n):
        if L[:, i].max() <= 0: continue
        r = R[:, i].max() + 4
        if X[:, i].max() < -r or X[:, i].min() > w + r or Y[:, i].max() < -r or Y[:, i].min() > h + r: continue
        for k in range(ns - 1):
            dx, dy = X[k + 1, i] - X[k, i], Y[k + 1, i] - Y[k, i]; q = max(1, int(np.ceil(np.sqrt(dx * dx + dy * dy) / max(.5, .22 * R[k, i]))))
            for j in range(q):
                f = (j + .5) / q; u = (k + f) / (ns - 1); t = min(1., min(u, 1 - u) / .25); I = (L[k, i] * (1 - f) + L[k + 1, i] * f) * t * t * (3 - 2 * t) / .75 / (ns - 1) / q
                if I > 0: dab(img, m, X[k, i] + dx * f, Y[k, i] + dy * f, D[k, i] * (1 - f) + D[k + 1, i] * f, R[k, i] * (1 - f) + R[k + 1, i] * f, I, col)
GLINT = {1: 3., 2: .45}                                                                           # brightest a grain can look: in the den, in the forest
class Dust:
    """Grains inside the hollow, and sparse pollen, spores and gnats in the forest."""
    def __init__(s, n=4200, m=5200, seed=21):
        g = np.random.default_rng(seed); s.p = np.stack([g.uniform(-.05, .28, n), g.uniform(-.105, .105, n), g.uniform(6.46, 6.75, n)], 1); s.v = np.stack([g.normal(-.0015, .0035, n), g.normal(0, .0035, n), g.normal(-.0012, .0030, n)], 1); s.a = g.uniform(0, 6.283, (n, 4)); s.f = g.uniform(.15, .55, (n, 3)); s.w = g.uniform(1.5, 7, n); s.I = 10 ** g.normal(0, .42, n); s.I[g.random(n) < .7] *= .22
        i = np.sort(g.integers(100, 806, m)); f = -ROT[i, 1, :, 2]; r = g.uniform(.10, 1., m) ** .8 * 2.6; q = g.normal(size=(m, 3)); s.q = EYE[i, 1] + f * r[:, None] + q * (.42 * r)[:, None]; s.qt = TR['tau'][i, 1]; s.qv = np.stack([g.normal(.05, .05, m), g.normal(.02, .05, m), g.normal(-.012, .03, m)], 1); s.qa = g.uniform(0, 6.283, (m, 3)); s.qI = 10 ** g.normal(0, .40, m); s.qw = g.uniform(1, 9, m)
    def add(s, img, m, i, k_in=1., k_out=1., moments=9):
        t0 = i / FPS; inside = BY[i]; ex = 2. ** EV[i]; A = .050 / TR['fst'][i, 1]; foc = TR['foc'][i, 1]; way = {}
        for b in range(moments):
            u = b / (moments - 1) * 2 - 1; j, w = (0, -u) if u < 0 else (2, u); e = EYE[i, 1] * (1 - w) + EYE[i, j] * w; R = ROT[i, 1] * (1 - w) + ROT[i, j] * w; R = R / np.linalg.norm(R, axis=0); t = t0 + u * .21 / FPS
            for P, I, tw, on in s.sets(t, TR['tau'][i, 1], e, inside, i):
                c = (P - e) @ R; d = np.linalg.norm(c, axis=1); cz = c[:, 2] / d; q = K * np.sqrt(np.clip((1 + cz) / 2, 0, 1)) / (np.hypot(c[:, 0], c[:, 1]) + 1e-9); r = .5 * A * np.abs(1 / d - 1 / foc) * PXR; cs = (P - e) @ SV / d; ph = .72 * hg(cs, .62) + .28 * hg(cs, -.15); r1 = np.maximum(r, .55)
                L = I * np.maximum(tw, 0) * ph * (k_in if on == 1 else k_out) * ex / d ** 2 * r1 ** 2 / (r1 + .35) ** 2 * (lits(P, SMAP, AX, C0, SPAN, FAR) if on == 1 else 1.); way.setdefault(on, []).append((W / 2 + q * c[:, 0], H / 2 - q * c[:, 1], d, r, L, (cz < -.05) & (d > .012) & (r < 120)))
        for on, a in way.items():
            X, Y, D, R, L, ok = (np.array([k[n] for k in a]) for n in range(6)); g = ok.all(0) & (L.max(0) > 0); lay = np.zeros_like(img); grains(lay, m, X[:, g], Y[:, g], D[:, g], R[:, g], L[:, g], SUNC); img = img + lay / (1 + lay.max(-1, keepdims=True) / GLINT[on])
        return img
    def sets(s, t, tau, e, inside, i):
        if inside: P = s.p + s.v * t + .006 * np.sin(s.f * t * 2 + s.a[:, :3]); yield P, s.I * 7.5e-2, 1 + .75 * np.sin(s.w * t + s.a[:, 3]), 1
        near = np.abs(s.qt - tau) < 1.6
        if near.any(): d = (tau - s.qt[near])[:, None]; P = s.q[near] + s.qv[near] * d + .02 * np.sin(1.3 * d + s.qa[near]); yield P, s.qI[near] * 7.0e-1, (1 + .6 * np.sin(s.qw[near] * tau + s.qa[near][:, 0])) * (.5 + .5 * np.sin(P[:, 0] * 5.1 + 1.3) * np.sin(P[:, 1] * 6.3 + P[:, 2] * 4.)) ** 2 * (P[:, 0] > .36), 2

# ------------------------------------------------------------------ optics of the eye
def psf(h, w, seed=8):
    """Glare of a very bright point: 1 / r^2 skirt with the fine uneven rays an eye draws round the sun."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); y -= h // 2; x -= w // 2; r2 = x * x + y * y; a = np.arctan2(y, x); g = np.random.default_rng(seed); ray = np.zeros_like(a)
    for n in (7, 11, 17, 26, 41, 63, 90): ray += np.cos(n * a + g.uniform(0, 6.28)) * g.uniform(.5, 1.)
    ray = np.exp(.55 * ray / ray.std() * np.clip(np.sqrt(r2) / 14, 0, 1)); return np.fft.ifftshift(.030 / (r2 + 60.) * ray / ray.mean() * np.exp(-np.sqrt(r2) / 420))
PSF = None
def glare(c):
    global PSF; h2, w2 = H // 2, W // 2; s = cv2.resize(c, (w2, h2), interpolation=cv2.INTER_AREA); hot = np.clip(s - 22, 0, 900); out = np.zeros_like(s)
    if hot.max() > 0:
        fh, fw = fft.next_fast_len(h2 + 700), fft.next_fast_len(w2 + 700)
        if PSF is None: PSF = fft.rfft2(psf(fh, fw))
        for k in range(3): out[..., k] = np.maximum(fft.irfft2(fft.rfft2(hot[..., k], (fh, fw)) * PSF, (fh, fw))[:h2, :w2], 0)
        out *= np.array([1.0, .86, .68], np.float32)
    q = np.minimum(s, 60); lo = cv2.resize(q, (W // 8, H // 8), interpolation=cv2.INTER_AREA); b = .016 * cv2.GaussianBlur(q, (0, 0), 1.6) + .012 * cv2.GaussianBlur(q, (0, 0), 6) + cv2.resize(.011 * cv2.GaussianBlur(lo, (0, 0), 6.5) + .011 * cv2.GaussianBlur(lo, (0, 0), 24, borderType=cv2.BORDER_REPLICATE), (w2, h2), interpolation=cv2.INTER_LINEAR)
    return c * (1 - .05) + cv2.resize(out + b, (W, H), interpolation=cv2.INTER_LINEAR)
def disc(c, r):
    if r < .6: return c
    n = int(np.ceil(r)) + 1; y, x = np.mgrid[-n:n + 1, -n:n + 1]; k = np.clip(r + .5 - np.hypot(x, y), 0, 1).astype(np.float32); return cv2.filter2D(np.minimum(c, 60), -1, k / k.sum(), borderType=cv2.BORDER_REPLICATE)
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32); XN = (XX - W / 2) / (W / 2)
def lids(c, k, warm):
    """k: 0 open .. 1 shut. Both lids are far too close to be in focus; the upper one does most of the travelling."""
    if k <= 0: return c
    s = 105.; o = (1 - k) ** .85; mid = H * (.50 + .17 * k); h = -s + o * (H * .80 + s); arch = 1 - .30 * XN ** 2 * o; up = mid - h * arch * 1.06; lo = mid + h * arch * .86
    M = ss(up - s, up + s, YY) * (1 - ss(lo - s, lo + s, YY)); M = (M ** 1.5)[..., None].astype(np.float32); return c * M + (1 - M) * M * 0 + (1 - M) * np.array([.020, .0042, .0016], np.float32) * warm

# ------------------------------------------------------------------ tone and print
_L = np.load(B + '/agx.npz'); LUT = _L['mhc'].astype(np.float32); LO, HI = -14., 8.
@nb.njit(fastmath=True)
def agx(c, lut, lo, hi, gain):
    h, w, _ = c.shape; out = np.empty_like(c); n = lut.shape[0] - 1; f0 = np.float32(n / (hi - lo)); mn = np.float32(2. ** lo)
    for y in range(h):
        for x in range(w):
            p = [0., 0., 0.]; q = [0, 0, 0]
            for k in range(3): v = (np.log2(max(c[y, x, k] * gain, mn)) - lo) * f0; v = min(max(v, 0.), n - 1e-3); q[k] = int(v); p[k] = v - q[k]
            i, j, k = q; a, b, d = p
            for z in range(3):
                e = (lut[i, j, k, z] * (1 - a) + lut[i + 1, j, k, z] * a) * (1 - b) + (lut[i, j + 1, k, z] * (1 - a) + lut[i + 1, j + 1, k, z] * a) * b; g = (lut[i, j, k + 1, z] * (1 - a) + lut[i + 1, j, k + 1, z] * a) * (1 - b) + (lut[i, j + 1, k + 1, z] * (1 - a) + lut[i + 1, j + 1, k + 1, z] * a) * b; out[y, x, z] = e * (1 - d) + g * d
    return out
RR = np.sqrt(((XX - W / 2) ** 2 + (YY - H / 2) ** 2)) / np.hypot(W / 2, H / 2); VIG = (1 - .30 * ss(.35, 1.12, RR) ** 1.2)[..., None].astype(np.float32); GR = [cv2.GaussianBlur(np.random.default_rng(90 + k).normal(size=(H, W, 3)).astype(np.float32), (0, 0), .62) for k in range(6)]; GR = [.72 * g.mean(-1, keepdims=True) * 1.7 + .28 * g for g in GR]; GR = [g / g.std() for g in GR]
def fringe(c, a=.00055):
    out = c.copy()
    for k, s in ((0, 1 - a), (2, 1 + a)): out[..., k] = cv2.warpAffine(c[..., k], np.float32([[s, 0, (1 - s) * W / 2], [0, s, (1 - s) * H / 2]]), (W, H), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    return np.maximum(out, 0)
def grade(x):
    """x: display values 0..1. A breath of warmth in the lights, cool in the depths, slightly richer colour."""
    l = (x @ np.array([.2627, .678, .0593], np.float32))[..., None]; x = l + (x - l) * 1.07; return x + (np.array([.010, .002, -.012], np.float32) * ss(.35, .95, l) + np.array([-.003, .000, .006], np.float32) * (1 - ss(.0, .40, l))).astype(np.float32)
WAKE = lambda t: 15 * (1 - ss(.55, 1.55, t)) + 13 * ss(28.75, 29.6, t)
LIFT = lambda t: .3 * ss(9.9, 10.9, t) + .35 * ss(14.2, 15.4, t) - .25 * ss(18.0, 19.1, t) - .4 * ss(21.9, 22.5, t)   # in stops: the pupil opens under the canopy, wider still on the forest floor, and closes when the eye meets the sky
DUST = None
def finish(d, i, parts=('tf', 'beam', 'dust', 'glare')):
    global DUST; k = float(LID[i]); t = i / FPS
    if k >= .999: x = np.zeros((H, W, 3), np.float32); c = lids(x, 1., (.3 if IN[i] else 1.) * (t < 29)); info = 0
    else:
        if 'tf' in parts: c, m, info = temporal(d, i)
        else: (c, m), info = load(d, i), 0
        if 'beam' in parts:
            b = beam(i, m)
            if b is not None: c = c + b
        if 'dust' in parts: DUST = DUST or Dust(); c = DUST.add(c.astype(np.float32), m, i)
        c = disc(c, WAKE(t))
        if 'glare' in parts: c = glare(c)
        c = lids(c, k, .3 if IN[i] else 1.)
    x = agx(np.ascontiguousarray(fringe((c * VIG).astype(np.float32))), LUT, LO, HI, np.float32(2 ** (.35 + LIFT(t)))); x = grade(x); g = np.random.default_rng(i); n = GR[i % 6][::g.choice([1, -1]), ::g.choice([1, -1])]; n = np.roll(n, (int(g.integers(H)), int(g.integers(W))), (0, 1)); l = x.mean(-1, keepdims=True); x = x + n * (.0035 + .0125 * np.sqrt(np.clip(l, 0, 1)) * (1 - .75 * np.clip(l, 0, 1))) * (1 if k < .999 else .4); x = x * float(1 - ss(29.72, 29.86, t)); return (np.clip(x, 0, 1) * 255 + .5).astype(np.uint8), info
def job(a):
    d, out, i = a; cv2.setNumThreads(1); p = f'{out}/p{i:04d}.png'
    if LID[i] < .999 and not os.path.exists(f'{d}/f{i:04d}.exr'): return i, None
    x, n = finish(d, i); cv2.imwrite(p, x[..., ::-1], [cv2.IMWRITE_PNG_COMPRESSION, 2]); return i, n
if __name__ == '__main__':
    from multiprocessing import get_context
    a = sys.argv[1:]; d, out = a[0], a[1]; lo, hi, st = (map(int, a[2:5]) if len(a) > 4 else (0, len(EV) - 1, 1)); pr = int(a[5]) if len(a) > 5 else 5; os.makedirs(out, exist_ok=True); ids = list(range(lo, hi + 1, st)); size = max(1, min(12, len(ids) // pr + 1)); miss = []
    with get_context('spawn').Pool(pr) as P:
        for n, (i, w) in enumerate(P.imap(job, [(d, out, i) for i in ids], chunksize=size)):
            if w is None: miss.append(i)
            if n % 50 == 49: print(f'{n + 1}/{len(ids)}', flush=True)
    print('done', len(ids) - len(miss), 'missing', miss[:40], len(miss))
