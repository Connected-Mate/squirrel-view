"""Bake lightweight game assets from the original squirrel and forest generators.

The runtime needs only the baked files in docs. This offline script needs
build/geo/{acorn,shroom,fern}.npz plus the bark and soil texture outputs.
"""
from pathlib import Path
import json
import struct
import sys

import cv2
import fast_simplification as simplify
import numpy as np
from scipy.spatial import cKDTree
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'src'))
import leafshape

BUILD = ROOT / 'build'
TEX = ROOT / 'docs' / 'textures'
MODELS = ROOT / 'docs' / 'models'
TEX.mkdir(parents=True, exist_ok=True)
MODELS.mkdir(parents=True, exist_ok=True)


def meshes():
    data = bytearray()
    layout = {}

    def add(key, verts, faces, target, transform, weight=None):
        v = verts.astype(float)
        f = faces.astype(np.int32)
        if f.shape[1] == 4:
            f = np.concatenate((f[:, [0, 1, 2]], f[:, [0, 2, 3]]))
        if target and target < len(f):
            v, f = simplify.simplify(v * 1000, f, target_count=target, agg=7)
            v /= 1000
        if weight is not None:
            _, near = cKDTree(verts).query(v)
            values = np.uint8(np.clip(weight[near],0,1)*255)
        # The source is in metres with +Z up. The game has +Y up, -Z forward.
        v = np.stack(transform(*v.T), axis=1)
        if key != 'frond':
            a, b, c = v[f].transpose(1, 0, 2)
            if np.sum(a * np.cross(b, c)) < 0:
                f = f[:, ::-1]
        assert len(v) < 65535
        layout[key] = [len(data), len(v), len(f)]
        data.extend(v.astype('<f4').tobytes())
        data.extend(f.astype('<u2').tobytes())
        if weight is not None:
            layout[key].append(len(data))
            data.extend(values.tobytes())
        data.extend(bytes(-len(data) % 4))

    hand = lambda x, y, z: (-y, z, -x)
    acorn = np.load(BUILD / 'geo' / 'acorn.npz')
    for key, target in [('nut', 420), ('cup', 1000), ('stalk', 80)]:
        add(key, acorn[key+'_v'], acorn[key+'_f'], target, lambda x, y, z: (x, -z, y))
    for key, target in [('nut', 5200), ('cup', 34500), ('stalk', 350)]:
        add('full_'+key, acorn[key+'_v'], acorn[key+'_f'], target, hand, acorn[key+'_c'])
    mushroom = np.load(BUILD / 'geo' / 'shroom.npz')
    for key, target in [('acap', 370), ('agill', 180), ('astem', 160), ('awart', 610)]:
        add(key, mushroom[key+'_v'], mushroom[key+'_f'], target, lambda x, y, z: (x, z + .082, -y))
    fern = np.load(BUILD / 'geo' / 'fern.npz')
    add('frond', fern['F0_v'], fern['F0_f'], 0, hand)
    header = json.dumps(layout, separators=(',', ':')).encode()
    header += b' ' * (-len(header) % 4)
    (MODELS / 'forest.bin').write_bytes(struct.pack('<I', len(header)) + header + data)
    print('Mesh triangle counts', {k: v[2] for k, v in layout.items()})


def write(name, rgb, quality=88):
    Image.fromarray(np.uint8(np.clip(rgb, 0, 255))).save(TEX / (name + '.webp'), quality=quality, method=5)


def normals(height, scale):
    x = (np.roll(height, 1, 1) - np.roll(height, -1, 1))*scale
    y = (np.roll(height, -1, 0) - np.roll(height, 1, 0))*scale
    vec = np.dstack((x, y, np.ones_like(x)))
    return 127.5 + 127.5 * vec / np.linalg.norm(vec, axis=2, keepdims=True)


def surfaces():
    tex = BUILD / 'tex'
    bark = np.asarray(Image.open(tex / 'bark_col.png').resize((1024, 2048), Image.Resampling.LANCZOS))
    write('bark', bark)
    relief = np.asarray(Image.open(tex / 'bark_full.png'), dtype=float) / 65535
    relief = cv2.resize(relief, (1024, 2048), interpolation=cv2.INTER_AREA)
    write('bark-n', normals(relief, 10), 90)
    soil = np.asarray(Image.open(tex / 'humus_col.png').resize((1024, 1024), Image.Resampling.LANCZOS))
    write('earth', soil * 1.32, 86)
    rng = np.random.default_rng(1281)
    n = 1024
    def noise(k):
        a = rng.normal(0, 1, (k, k)).astype('float32')
        x, y = np.meshgrid(np.arange(n, dtype='float32') * k/n, np.arange(n, dtype='float32') * k/n)
        return cv2.remap(a, x, y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_WRAP)
    # A seamless cushion of moss. The small octaves describe individual stems.
    fine = noise(346) * .52 + noise(790) * .26
    patch = noise(12)*.28 + noise(33)*.24 + noise(92)*.26
    moss = (patch + fine)*.20 + .56
    rgb = np.array([43, 61, 20]) + moss[..., None] * [119, 111, 53]
    rgb[..., 0] += noise(7)*6
    write('moss', rgb, 89)
    write('moss-n', normals(patch + fine, .42), 83)


def foliage():
    """Grow cutout twig sprays from the same oak planform as src/tex_leaf.py."""
    rng = np.random.default_rng(416)
    t = np.linspace(0, 1, 45)
    x, y = leafshape.planform(np.r_[t, t[::-1]], np.r_[np.ones_like(t), -np.ones_like(t)])
    leaf = np.stack([x, y], axis=1)
    sz = 1536
    canvas = Image.new('RGBA', (sz, sz))
    ink = ImageDraw.Draw(canvas)

    def xy(p):
        return tuple(np.round(p * sz).astype(int))

    def blade(start, angle, length, width, light):
        a = np.array([np.cos(angle), np.sin(angle)]) * length
        b = np.array([-a[1], a[0]]) * width
        coords = start + leaf @ np.stack((a, b))
        col = np.array([230, 245, 180]) * light
        ink.polygon([xy(p) for p in coords], tuple(np.uint8(np.minimum(255, col))))
        ink.line([xy(start), xy(start + .93*a)], tuple(np.uint8(np.minimum(255, 1.14*col))), 2)

    center = np.array([.50, .51])
    for n in range(13):
        angle = rng.uniform(-.13, .13) + 2*np.pi*n/13
        length = rng.uniform(.26, .40)
        direction = np.array([np.cos(angle), np.sin(angle)])
        stem = [center + direction * u * length + rng.uniform(-.022, .022, 2) for u in np.linspace(.10, 1, 8)]
        ink.line([xy(center)] + [xy(q) for q in stem], (95, 78, 42), 5)
        for k, pos in enumerate(stem):
            for side in (-1, 1):
                turn = angle + side * rng.uniform(.4, 1.57) * (1.-.04*k)
                length2 = rng.uniform(.07, .15) * (1.-.025*k)
                blade(pos, turn, length2, rng.uniform(.44, 1.05), rng.uniform(.46, .82) + .023*k)
        blade(stem[-1], angle, rng.uniform(.06, .105), .82, rng.uniform(.8, 1.09))
    canvas.resize((768, 768), Image.Resampling.LANCZOS).save(TEX / 'canopy.webp', quality=89, method=5)
    # Make the leaf atlas cutout match the original veins.
    tex = np.asarray(Image.open(BUILD / 'tex' / 'leaf_col.png'))
    Y, X = np.mgrid[0:256, 0:512]
    u, v = leafshape.atlas_uv(X/465-.04, .5-Y/256, 1)
    color = cv2.remap(tex, (u * tex.shape[1]).astype('float32'), ((1-v) * tex.shape[0]).astype('float32'), cv2.INTER_LINEAR)
    alpha = np.zeros((256,512),dtype='uint8')
    cv2.fillPoly(alpha, [np.int32((leaf + [.04, -.5]) * [465,-256])], 255)
    lum = np.clip(color[..., 1].astype(float) * 1.8, 0, 253)
    write('oak-leaf', np.dstack((lum, lum, lum, alpha)), 92)


if __name__ == '__main__':
    meshes()
    surfaces()
    foliage()
