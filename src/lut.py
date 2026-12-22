# exports Blender's own "AgX Medium High Contrast" as a lattice so that the grade can be done outside Blender
import bpy, os, sys, numpy as np, PyOpenColorIO as O
out=sys.argv[sys.argv.index('--')+1]
c=O.Config.CreateFromFile(os.path.join(bpy.utils.system_resource('DATAFILES'),'colormanagement','config.ocio'))
src=c.getRoleColorSpace('scene_linear') if hasattr(c,'getRoleColorSpace') else 'Linear Rec.709'
print('scene_linear =',src)
N=65; lo,hi=-14.,8.
g=np.linspace(0,1,N); L=2.**(lo+(hi-lo)*g); L[0]=0.
res={}
for name,look in dict(mhc='AgX - Medium High Contrast',base='AgX - Base Contrast').items():
    t=O.LegacyViewingPipeline() if 0 else None
    grp=O.GroupTransform()
    vt=O.DisplayViewTransform(src=src,display='sRGB',view='AgX')
    p=O.LegacyViewingPipeline(); p.setDisplayViewTransform(vt); p.setLooksOverrideEnabled(True); p.setLooksOverride(look)
    proc=p.getProcessor(c,c.getCurrentContext()); cpu=proc.getDefaultCPUProcessor()
    R,G,B=np.meshgrid(L,L,L,indexing='ij'); a=np.stack([R,G,B],-1).astype(np.float32).reshape(-1,3).copy(order='C')
    cpu.applyRGB(a); res[name]=a.reshape(N,N,N,3).astype(np.float32)
    for v in (.001,.01,.05,.18,.5,1,4,16):
        b=np.array([[v,v,v]],np.float32); cpu.applyRGB(b); print(name,v,b)
np.savez_compressed(out,**res,lo=lo,hi=hi)
