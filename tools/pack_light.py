"""Compress linear Cycles lighting as non-color WebGL textures."""

from pathlib import Path

import numpy as np
from PIL import Image
import OpenEXR


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "textures"
WORK = ROOT / "build" / "tex"


def store(data, name, scale, power):
    assert np.isfinite(data).all()
    value = np.clip(data.astype(np.float32) / scale, 0, 1) ** (1 / power)
    image = Image.fromarray((value * 255).round().astype(np.uint8))
    image.save(OUT / (name + ".webp"), method=6, quality=95)


if __name__ == "__main__":
    sky = OpenEXR.File(str(WORK / "sky.exr")).channels()["RGBA"].pixels
    store(sky[:, :, :3], "sky", 8.0, 2)
    store(np.load(WORK / "wood.npy")[::-1], "heartwood", 1.0, 4)
    store(np.load(WORK / "bedding.npy")[::-1], "bedding", 1.0, 4)
