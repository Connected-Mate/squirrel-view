"""Compress the upstream geometry, oak relief and rig poses for the game.

Run after the geometry commands in tools/bake.sh. All vertex data is built
offline. The browser only interpolates poses requested by player input.
"""
from pathlib import Path
import json
import struct
import sys

import numpy as np
from scipy.spatial import cKDTree
import fast_simplification as simplify

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'src'))
from pawpose import Paw, flexes, frame, unit
from geo_consts import limb_axis, limb_r, land_axis

GEO = ROOT / 'build' / 'geo'
OUT = ROOT / 'docs' / 'models'
OUT.mkdir(exist_ok=True, parents=True)


class Pack:
    def __init__(self):
        self.body = bytearray()
        self.header = {}

    def add(self, name, array, dtype):
        array = np.ascontiguousarray(array, dtype=dtype)
        self.header[name] = [len(self.body), array.size, dtype]
        self.body.extend(array.tobytes())
        self.body.extend(bytes(-len(self.body) % 4))

    def write(self, name):
        head = json.dumps(self.header, separators=(',', ':')).encode()
        head += b' ' * (-len(head) % 4)
        path = OUT / (name + '.bin')
        path.write_bytes(struct.pack('<I', len(head)) + head + self.body)
        print(name, len(self.body), 'bytes')


def paws():
    p = Paw(GEO / 'paw.npz', 1)
    # Left forelimb, camera coordinates, millimetres. Use the same joint
    # rotations, nail attachment, flexors and combed hair roots as the rig.
    poses = [
        ('land',   [-28,-36,-57], [-40,-51,-11], [-19,-38,22], [.16,.05,-.98], [-.31,.95,.05]),
        ('reach',  [-32,-12,-94], [-37,-36,-51], [-23,-41,-13], [-.07,.39,-.91], [-.14,.91,.39]),
        ('grip',   [-16.1,-19.8,-53], [-37,-60,-37], [-24,-41,-3], [.18,.68,-.60], [-.93,.12,.30]),
        ('hook',   [-32, -4,-75], [-43,-46,-46], [-17,-38,-14], [-.12,.93,-.33], [-.08,.44,.98]),
    ]
    posed = []
    for key, wrist, elbow, shoulder, forward, up in poses:
        def mm(x):
            return np.array(x) / 1000
        pos = p.pose(mm(wrist), frame(np.array(forward), np.array(up)),
                     mm(elbow), *flexes(key), mm(shoulder))
        posed.append(pos)
    pack = Pack()
    # Decimate the skin once. Project the four poses through the same map.
    v, f = simplify.simplify(p.V*1000, p.F.astype('int32'), target_count=12500, agg=7)
    d, idx = cKDTree(p.V*1000).query(v, k=4)
    w = 1/(d+.001)**2
    w = (w / w.sum(1, keepdims=True))[..., None]
    cf = np.vstack([p.CF[:,[0,1,2]], p.CF[:,[0,2,3]]]) + len(v)
    pack.add('faces', np.vstack((f, cf)), '<u2')
    rest = v[:, 0]
    skin = np.array([.146, .055, .022]) * (1.-.56*np.clip((rest+12)/35,0,1))[:,None]
    claws = np.array([.139,.081,.047])*(1.9-p.CC[:,None]*1.3)
    pack.add('skin', np.sqrt(np.vstack((skin, claws)))*255, 'u1')
    rng = np.random.default_rng(108)
    # Finer sampling of the digits and silhouette. A tapered strip is built
    # at runtime for each lock, including the slate root and bright guard tip.
    prob = .17+.46*np.clip((p.hx+.028)/.04,0,1)+.18*(p.hue>1.2)
    prob *= np.where(p.hx<-.061,.08,1)
    chosen = rng.choice(len(prob), size=35200, replace=False, p=prob/prob.sum())
    x, h, z = p.hx[chosen], p.hue[chosen], p.hz[chosen]
    palm = np.clip((x+.021)/.037,0,1)[:,None]
    col = np.array([.032,.009,.003])+np.minimum(h,1)[:,None]**1.5*[.199,.091,.032]
    col = col*(1.-.68*palm)+np.array([.009,.004,.002])*palm
    col = np.where(((z<-.41)&(x<0))[:,None], [.32,.23,.15], col)
    col = np.where((h>1.2)[:,None],[.018,.009,.004],col)
    pack.add('hair', np.sqrt(col)*255, 'u1')
    for i, (vertices, nails, curves) in enumerate(posed):
        skin = (vertices[idx]*w).sum(axis=1)
        whole = np.vstack((skin, nails))
        fur = curves[chosen][:,[0,2,3]]
        def packed(name, points):
            data = np.rint(points*215000)
            assert np.abs(data).max()<32768
            pack.add(name+str(i),data,'<i2')
        # Skin normals give each lock the lighting of the underlying limb.
        tri = vertices[p.F[p.ti[chosen]]]
        normals = unit(np.cross(tri[:,1]-tri[:,0], tri[:,2]-tri[:,0]))
        pack.add('n'+str(i), np.rint((normals+1)*127.5), 'u1')
        packed('p', whole)
        packed('h', fur)
    pack.write('paws')


def tris(f):
    return np.concatenate([f[:,[0,1,2]], f[:,[0,2,3]]]) if f.shape[1]==4 else f


def mesh(pack, name, positions, quads, uv, colors):
    # Quantisation relative to each local bounding box keeps sub-millimetre
    # precision around the entrance, even on a large continuous trunk.
    idx = tris(quads)
    points = np.column_stack((positions, uv, colors))
    mn = points.min(0)
    size = np.maximum(1e-8, points.max(0)-mn)
    assert len(points)<65536 and idx.max()<len(points)
    pack.add(name+'box', np.vstack([mn, size]), '<f4')
    pack.add(name+'v', np.rint((points-mn)/size*65535), '<u2')
    pack.add(name+'i', idx, '<u2')


def oak():
    pack=Pack()
    # Preserve the physical aperture, then shorten the run and jump to match
    # the distance a player can cover without scripted camera movement.
    def distance(x):
        return 8*np.minimum(x,.46)+3.36*np.maximum(0,x-.46)
    def world(v, part):
        x,y,z = v.T
        if part=='trunk':
            a=z-6.56
            h=np.interp(a,[-6.68,-5.7,-.38,.38,8.44],[-13.65,-11.25,-3.04,3.04,19.5])
            return np.column_stack((-y*8,13.4+h,-x*8))
        if part=='land':
            return np.column_stack((-y*8+.71*np.clip((9.95-x)/3,0,1),18.02+(z-6.56)*7.2,-20.56-(x-6.55)*3.64))
        return np.column_stack((-y*8,13.4+(z-6.56)*8,-distance(x)))
    def rings(part, cols, rows, angles):
        d = np.load(GEO/(part+'.npz'))
        sample = np.r_[angles,angles[0]]
        which=(rows[:,None]*cols+sample[None,:]).ravel()
        v=d['m_v'][which].astype(float)
        uv=d['m_uv'][which].copy()
        uv[len(angles)::len(sample),0]+=2 if part=='trunk' else 1
        color=d['m_c'][which]
        grid=np.arange(len(v)).reshape(len(rows),-1)
        f=np.stack([grid[:-1,:-1],grid[:-1,1:],grid[1:,1:],grid[1:,:-1]],-1).reshape(-1,4)
        if part=='trunk':
            a=v[f].mean(axis=1)
            hole=(a[:,1]/.051)**2+((a[:,2]-6.56)/.062)**2
            f=f[(a[:,0]<0)|(hole>.99)]
        mesh(pack,part,world(v,part),f,uv,color)
    def sampled(length,n):
        return np.unique(np.round(np.linspace(0,length-1,n)).astype(int))
    rings('cavity',420,sampled(420,151),np.arange(0,420,3))
    rings('limb',330,sampled(2700,401),np.arange(0,330,5))
    rings('land',180,sampled(1417,137),np.arange(0,180,5))
    z=np.load(GEO/'trunk.npz')['m_v'][::480,2]
    base=np.unique(np.r_[sampled(len(z),118),np.nonzero(abs(z-6.56)<.153)[0][::2],
                         np.nonzero(z<.6)[0][::7]])
    angles=np.unique(np.r_[np.arange(0,480,4),np.arange(63,132)])
    rings('trunk',480,base,angles)
    bed=np.load(GEO/'nest.npz')
    mesh(pack,'nest',world(bed['m_v'],'nest'),bed['m_f'],bed['m_uv'],bed['m_c'])
    # Transfer the upstream nest cache, including rigid-body orientations.
    new_basis=np.array([[0,-1,0],[0,0,1],[-1,0,0]])
    matrices=bed['M'].copy()
    for m in matrices:
        m[:3,:3]=new_basis@m[:3,:3]@new_basis.T*8
        m[:3,3]=world(m[None,:3,3],'nest')[0]
    pack.add('pile',matrices,'<f4')

    # A sampled collision spine keeps the player on the actual bark.
    data={}
    for name in ('limb','land'):
        v=np.load(GEO/(name+'.npz'))['m_v']
        v=v.reshape((-1,330 if name=='limb' else 180,3))
        rows=sampled(len(v),113 if name=='limb' else 65)
        if name=='limb':
            s=.16+.0017*rows
            path=limb_axis(s)
            radius=limb_r(s)*8
        else:
            s=.0024*rows
            path=land_axis(s)
            radius=(.010+.050*(s/3.4)**.7)*7.6
        points=world(path,name)
        points[:,1]=world(v[rows].max(axis=1),name)[:,1]-radius
        data[name]=np.column_stack([points,radius]).round(4).tolist()
    f=ROOT/'game'/'oak.js'
    f.write_text('// Collision samples from the upstream meshes. Generated by tools/pov_assets.py.\n'+
                 ''.join('export const '+k+'='+json.dumps(v,separators=(',',':'))+';\n' for k,v in data.items()))
    pack.write('oak')


if __name__ == '__main__':
    paws()
    oak()
