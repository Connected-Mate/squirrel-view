"""blender -b -P sunmap.py
Depth of the first surface the sun meets around the entrance hole, seen from the sun (orthographic). post.py uses it to light the dusty air inside the hollow."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render as RR
from scene import *
C0, SPAN, RES, FAR = (.29, 0., 6.56), .24, 1500, 60.                     # aim point, width (m), pixels, camera distance (m)
if __name__ == '__main__':
    F = Film(24, hawk=False); sc = F.sc; RR.passes(sc); F.set(72); s = np.array(sun_vec()); cd = bpy.data.cameras.new('sunview'); cd.type = 'ORTHO'; cd.ortho_scale = SPAN; cd.clip_start = .01; cd.clip_end = 200; o = obj(cd, 'sunview'); q = Vector(s).to_track_quat('Z', 'Y'); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = q; o.location = Vector(C0) + Vector(s) * FAR
    r = sc.render; sc.camera = o; r.resolution_x = r.resolution_y = RES; r.use_motion_blur = False; r.use_file_extension = False; sc.cycles.use_denoising = False; r.filepath = ROOT + '/build/sunmap.exr'; bpy.ops.render.render(write_still=True)
    M = np.array(q.to_matrix()); np.savez(ROOT + '/build/sunmap_axes.npz', c0=np.array(C0), x=M[:, 0], y=M[:, 1], s=s, span=SPAN, res=RES, far=FAR); print('@@ sunmap', M.round(3).tolist())
