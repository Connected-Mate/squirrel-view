"""Convert the original Blender view transform into a WebGL 3D texture."""

from pathlib import Path
import runpy
import sys
import tempfile

import numpy as np


def export():
    root = Path(__file__).resolve().parents[1]
    # Keep src/lut.py as the single source of the film's exact OCIO settings.
    with tempfile.TemporaryDirectory() as work:
        source = Path(work) / "agx.npz"
        sys.argv = [str(root / "src/lut.py"), "--", str(source)]
        runpy.run_path(sys.argv[0], run_name="__main__")
        with np.load(source) as lut:
            colors = lut["mhc"]
            assert colors.shape == (65, 65, 65, 3)
            assert float(lut["lo"]) == -14 and float(lut["hi"]) == 8
            # OpenGL expects the red axis to advance first.
            raw = (np.clip(colors, 0, 1) * 255).round().astype(np.uint8)
            raw.transpose(2, 1, 0, 3).tofile(root / "docs/models/agx.bin")


if __name__ == "__main__":
    export()
