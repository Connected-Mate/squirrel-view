"""Sample the world and diffuse light entering the hollow in Blender.

All outputs are surface textures or radiance as a function of sky direction.
There is no view of the game or camera path here. The sun is deliberately
excluded so it can be shadowed in real time.
"""

from pathlib import Path
import math
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
import bl
import mats
import stage


OUT = Path(bl.TEX)


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    r = sc.render
    r.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    if sys.platform == "darwin":
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == "METAL"
        if any(d.use for d in prefs.devices):
            sc.cycles.device = "GPU"
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.use_denoising = False
    sc.cycles.diffuse_bounces = 3
    sc.cycles.max_bounces = 4
    sc.cycles.sample_clamp_indirect = 4
    sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False
    sc.cycles.volume_bounces = 0
    sc.cycles.use_light_tree = False
    sc.cycles.samples = 2
    stage.light(sun=0)
    return sc


def environment(sc):
    # The upper hemisphere of stage.light's multiple-scattering sky.
    cam = bpy.data.cameras.new("Skylight")
    cam.type = "PANO"
    cam.panorama_type = "EQUIRECTANGULAR"
    cam.latitude_min, cam.latitude_max = 0.0, math.pi / 2
    eye = bl.obj(cam)
    eye.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    sc.camera = eye
    r = sc.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = 2048, 512, 100
    r.image_settings.file_format = "OPEN_EXR"
    r.image_settings.color_depth = "16"
    r.filepath = str(OUT / "sky.exr")
    bpy.ops.render.render(write_still=True)


def mouth():
    # The sky portal in src/extras.py, without importing the film rig.
    lamp = bpy.data.lights.new("mouth", "AREA")
    lamp.shape = "ELLIPSE"
    lamp.size, lamp.size_y = 0.105, 0.085
    lamp.energy = 0.085
    lamp.color = (0.93, 0.97, 1.0)
    light = bl.obj(lamp)
    rot = Vector((1, 0, 0)).to_track_quat("Z", "Y")
    light.matrix_world = Matrix.Translation((0.272, 0, 6.56)) @ rot.to_matrix().to_4x4()
    for channel in ("camera", "glossy", "transmission", "volume_scatter"):
        setattr(light, "visible_" + channel, False)


def bedding():
    # Crossed fibres and splinters as in src/extras.py.
    mat, t = bl.material("Dry bedding")
    space = t.n("ShaderNodeTexCoord").outputs["Object"]
    a = t.noise(t.scl(space, (110, 420, 300)), 1.0, 4, 0.6)
    b = t.noise(t.scl(space, (430, 130, 300)), 1.0, 4, 0.6)
    amount = t.rng(t.noise(space, 90, 3), 0.42, 0.58, smooth=True)
    grain = t.m("ADD", t.m("MULTIPLY", a, amount), t.m("MULTIPLY", b, t.m("SUBTRACT", 1, amount)))
    dust = t.noise(space, 900, 3, 0.6)
    color = t.mix(t.rng(grain, 0.32, 0.68), (0.020, 0.012, 0.007, 1), (0.165, 0.100, 0.054, 1))
    color = t.hsv(color, 0.5, 0.95, t.rng(dust, 0.3, 0.7, 0.7, 1.25))
    normal = t.bump(dust, 0.0008, 0.8, t.bump(grain, 0.0035, 1.0))
    surface = t.n(
        "ShaderNodeBsdfPrincipled",
        {"Base Color": color, "Normal": normal, "Specular IOR Level": 0.2, "Roughness": 0.9},
    )
    t.n("ShaderNodeOutputMaterial", {0: surface})
    return mat


def bake(obj, mat, name, size):
    layers = obj.data.uv_layers.active.uv
    uv = np.empty((len(layers), 2), dtype=np.float32)
    layers.foreach_get("vector", uv.ravel())
    uv = (uv - uv.min(0)) / np.ptp(uv, axis=0)
    layers.foreach_set("vector", uv.ravel())
    image = bpy.data.images.new(name, size, size, float_buffer=True, is_data=True)
    image.colorspace_settings.name = "Non-Color"
    nodes = mat.node_tree.nodes
    dest = nodes.new("ShaderNodeTexImage")
    dest.image = image
    nodes.active = dest
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.bake(
        type="DIFFUSE",
        pass_filter={"COLOR", "DIRECT", "INDIRECT"},
        target="IMAGE_TEXTURES",
        margin=3,
        use_clear=True,
    )
    values = np.empty((size, size, 4), dtype=np.float32)
    image.pixels.foreach_get(values.ravel())
    assert np.isfinite(values).all() and values[:, :, 0].max() > 0.001
    np.save(OUT / (name + ".npy"), values[:, :, :3])


def illuminate(sc, size=1536, samples=320):
    start = time.monotonic()
    sc.cycles.samples = samples
    mouth()
    bark = mats.bark()
    bl.obj(bl.part("trunk", mat=bark, seam=True, zcut=(6.0, 7.1)))
    bl.obj(bl.part("limb", mat=bark, seam=True))
    wood, bed = mats.hollow(), bedding()
    floor = bl.obj(bl.part("nest", mat=bed))
    cavity = bl.obj(bl.part("cavity", mat=wood, seam=True))
    bake(cavity, wood, "wood", size)
    bake(floor, bed, "bedding", size // 2)
    print("Baked at", samples, "spp in", round(time.monotonic() - start, 2), "s", flush=True)


if __name__ == "__main__":
    scene = setup()
    environment(scene)
    illuminate(scene)
