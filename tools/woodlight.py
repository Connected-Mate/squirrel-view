"""Bake static light transport on the game oak with Blender's BVH.

All values live on 3D vertices. The player, airborne dust, leaf shadows,
sun visibility and exposure are evaluated independently at run time.
Run after pov_assets.py with Blender --background --python woodlight.py.
"""

from pathlib import Path
import json
import math
import struct
import time

from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np


PATH = Path(__file__).resolve().parents[1] / "docs" / "models" / "oak.bin"
PARTS = {"cavity": 192, "nest": 128, "limb": 64, "land": 48, "trunk": 32}
SUN = Vector((-0.511, 0.454, -0.73)).normalized()


def load():
    raw = PATH.read_bytes()
    (size,) = struct.unpack_from("<I", raw)
    spec = json.loads(raw[4 : 4 + size])
    begin = size + 4
    length = min([spec[k][0] for k in spec if k.endswith("Light")] or [len(raw) - begin])
    spec = {k: v for k, v in spec.items() if not k.endswith("Light")}
    payload = bytearray(raw[begin : begin + length])

    def data(k):
        start, n, t = spec[k]
        return np.frombuffer(raw, t, n, begin + start)

    parts = {}
    points, faces, albedo = [], [], []
    offset = 0
    for part in PARTS:
        box = data(part + "box").astype(float).reshape(2, 6)
        attrs = box[0] + data(part + "v").reshape(-1, 6) * box[1] / 65535
        f = data(part + "i").astype(np.int32).reshape(-1, 3) + offset
        points.append(attrs[:, :3])
        faces.append(f)
        # A diffuse transfer coefficient, independent of the current
        # direct shadow. Pale newly exposed wood returns more light.
        rho = np.full(len(attrs), 0.14)
        if part == "cavity":
            rho = np.interp(attrs[:, 5], [0, 0.23, 0.6, 1], [0.124, 0.34, 0.27, 0.075])
        elif part == "nest":
            rho[:] = 0.155
        albedo.append(rho)
        parts[part] = slice(offset, offset + len(attrs))
        offset += len(attrs)
    return (
        spec,
        payload,
        parts,
        np.concatenate(points),
        np.concatenate(faces),
        np.concatenate(albedo),
    )


def unit(x):
    return x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-14)


def transport(parts, pos, faces, albedo):
    start = time.monotonic()
    tree = BVHTree.FromPolygons(pos.tolist(), faces.tolist(), all_triangles=True)
    a, b, c = pos[faces].transpose(1, 0, 2)
    face_normal = np.cross(b - a, c - a)
    vertex_normal = np.zeros_like(pos)
    for indices in faces.T:
        np.add.at(vertex_normal, indices, face_normal)
    normals = unit(vertex_normal)
    front = unit(face_normal) @ np.asarray(SUN)
    centers = (a + b + c) / 3
    # Cosine and visibility of the sun on the first reflecting surface.
    flux = np.maximum(0.0, front) * albedo[faces].mean(1)
    for i in np.flatnonzero(flux > 0):
        origin = Vector(centers[i]) + SUN * 0.002
        if tree.ray_cast(origin, SUN, 49.0)[0] is not None:
            flux[i] = 0.0
    radiance = flux.tolist()
    result = np.zeros_like(pos)
    golden = 2.399963229728653
    for part, count in PARTS.items():
        sample = [
            (
                math.sqrt((i + 0.5) / count),
                math.sqrt(1.0 - (i + 0.5) / count),
                math.cos(i * golden),
                math.sin(i * golden),
            )
            for i in range(count)
        ]
        for idx in range(parts[part].start, parts[part].stop):
            n = Vector(normals[idx])
            if n.length_squared < 0.5:
                continue
            root = Vector(pos[idx]) + n * 0.0025
            tangent = n.orthogonal().normalized()
            bitangent = n.cross(tangent)
            turn = (idx * golden) % (2 * math.pi)
            x = tangent * math.cos(turn) + bitangent * math.sin(turn)
            y = n.cross(x)
            ao = sky = bounce = 0.0
            for r, h, ca, sa in sample:
                direction = x * (ca * r) + y * (sa * r) + n * h
                hit, normal, face, distance = tree.ray_cast(root, direction, 49.0)
                if hit is None:
                    sky += 0.24 + 0.76 * max(0.0, direction.y)
                    ao += 1.0
                else:
                    ao += distance / (distance + 0.103)
                    if normal.dot(direction) < 0:
                        bounce += radiance[face]
            result[idx] = (sky / count, bounce / count, ao / count)
        print(
            part, count, "samples per vertex", round(time.monotonic() - start, 1), "s", flush=True
        )

    # Smooth the indirect estimates within a surface. Stop at creases.
    ends = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    i, j = np.concatenate([ends, ends[:, ::-1]]).T
    weights = np.maximum(0, (normals[i] * normals[j]).sum(1)) ** 2
    den = np.bincount(i, weights, minlength=len(pos))
    for _ in range(2):
        accum = np.zeros_like(result)
        np.add.at(accum, i, result[j] * weights[:, None])
        result = (result * 5 + accum) / (den[:, None] + 5)
    assert np.isfinite(result).all()
    return np.rint(255 * np.sqrt(np.clip(result, 0, 1))).astype("u1")


def export():
    spec, body, parts, pos, faces, albedo = load()
    illumination = transport(parts, pos, faces, albedo)
    for k, selection in parts.items():
        data = illumination[selection]
        spec[k + "Light"] = [len(body), data.size, "u1"]
        body.extend(data.tobytes())
        body.extend(bytes(-len(body) % 4))
    header = json.dumps(spec, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    PATH.write_bytes(struct.pack("<I", len(header)) + header + body)


if __name__ == "__main__":
    export()
