"""LOD assets made from the original leaf, litter and woodland-floor code."""
import math

import cv2
import numpy as np
from PIL import Image, ImageDraw

from pov_assets import Pack, mesh, GEO, ROOT
from game_assets import TEX, BUILD, write, normals
import leafshape


def flora():
    bundle=Pack()
    def model(name, dataset, key, pick=None, faces=None):
        v=dataset[key+'_v']
        x,y,z=v.T
        points=np.stack([x,z,-y],axis=1)
        if pick is None:
            pick=slice(None)
            faces=dataset[key+'_f']
        mesh(bundle,name,points[pick],faces,dataset[key+'_uv'][pick],dataset[key+'_c'][pick])

    def sheets(rows,cols,step,across,total):
        part=np.arange((rows+1)*(cols+1)).reshape(rows+1,cols+1)[::step,::across].flatten()
        q=np.arange(len(part)).reshape(rows//step+1,cols//across+1)
        f=np.stack([q[:-1,:-1],q[:-1,1:],q[1:,1:],q[1:,:-1]],-1).reshape(-1,4)
        width=(rows+1)*(cols+1)+20
        return (part+np.arange(total)[:,None]*width).flatten(), (f+np.arange(total)[:,None,None]*len(part)).reshape(-1,4)
    litter=np.load(GEO/'litter.npz')
    for j,key in enumerate([1,3,6,9,13,16,19,24]):
        model('fallen'+str(j),litter,f'L{key:02}',*sheets(72,12,4,3,1))
    # Curled leaf fragments on bare soil, in between the larger shapes.
    for j,key in enumerate([5,8,11,15,21,26]):
        model('chips'+str(j),litter,f'L{key:02}',*sheets(72,12,12,6,1))
    fern=np.load(GEO/'fern.npz')
    for j,key in enumerate([1,3]):
        model('fern'+str(j),fern,'F'+str(key))
    clover=np.load(GEO/'sorrel.npz')
    for j in range(3):
        model('sorrel'+str(j),clover,'S'+str(j))
    # Small sprays retain individual curved and veined leaves.
    sprigs=np.load(GEO/'sprays.npz')
    for j in range(6):
        model('sprig'+str(j),sprigs,'w'+str(j))
        count=len(sprigs['l'+str(j)+'_v'])//461
        model('blades'+str(j),sprigs,'l'+str(j),*sheets(48,8,4,2,count))
    twigs=np.load(GEO/'twigs.npz')
    model('twig',twigs,'W0')
    moss=np.load(GEO/'moss.npz')
    model('moss',moss,'M0',np.arange(3600),moss['M0_f'][:900])
    from raptor import hawk_parts
    for name,p in zip(('hawk','wing','feathers'),hawk_parts()):
        x,y,z = np.concatenate(p.V).T
        vertices = np.stack([-y,z,-x],axis=1)
        uv=np.concatenate(p.U)
        barring=.64+.29*np.cos(uv[:,1]*np.pi*2)
        tone=barring*(.62+np.concatenate(p.C)*.65)*(1.-np.concatenate(p.K)*.86)
        mesh(bundle,name,vertices,np.concatenate(p.F),uv,tone)
    bundle.write('flora')
    # Match the generated RGB leaves. Keep the vein field linear.
    vein = Image.open(BUILD / 'tex' / 'leaf_vein.png')
    vein.thumbnail((2048, 2048), Image.Resampling.LANCZOS)
    vein.save(TEX / 'veins.webp', quality=91, method=5)


def shade_spray():
    # Project groupings of small side-lit leaves onto the distant crown.
    # Grey values encode occlusion, with brighter edges at the canopy tips.
    n=2560
    img=Image.new('RGBA',(n,n))
    draw=ImageDraw.Draw(img)
    rng=np.random.default_rng(53541)
    def xy(v):
        return tuple(np.rint(v*n).astype(int))
    def direction(a):
        return np.array([math.cos(a),math.sin(a)])
    def leaf(p,a,l,brightness):
        u=np.linspace(0,1,16)
        x,y=leafshape.planform(np.r_[u,u[::-1]],np.r_[np.ones_like(u),-np.ones_like(u)],rng.random()*4)
        along=direction(a)*l
        across=direction(a+math.pi/2)*l*rng.uniform(.31,1.05)
        pts=p+np.stack([x,y],-1)@np.stack([along,across])
        tone=brightness*rng.uniform(.46,1.27)
        c=np.array([rng.uniform(205,265),255,rng.uniform(168,230)])*tone
        draw.polygon([xy(q) for q in pts],tuple(np.uint8(np.clip(c,0,255))))
        draw.line([xy(p),xy(p+.94*along)],tuple(np.uint8(np.clip(c*1.35,0,255))),1)
    def shoot(pos,a,length,level):
        curve=rng.normal()*.23
        steps=5 if level else 6
        for k in range(steps):
            b=a+curve*k/steps+rng.normal()*.13
            q=pos+direction(b)*length/steps
            draw.line([xy(pos),xy(q)],(68,59,48),int(2.4+level**2*1.5-k*.22))
            if level and k>0:
                turn=(-1)**k*rng.uniform(.47,1.27)
                shoot(q,b+turn,length*rng.uniform(.4,.83),level-1)
            elif not level:
                for s in (-1,1):
                    turn=s*rng.uniform(.39,1.49)
                    leaf(q,b+turn,rng.uniform(.019,.052),.68+.46*k/steps)
            pos=q
        if not level:
            leaf(pos,b,rng.uniform(.027,.056),1.08)
    for k in range(8):
        a=k*math.pi/4+rng.uniform(-.28,.25)
        shoot(np.array([.5,.5]), a, rng.uniform(.14,.28),2)
    img.resize((1152,1152),Image.Resampling.LANCZOS).save(TEX/'canopy.webp',quality=91,method=5)
    # Margin dilation prevents dark edges on small mip levels.
    atlas=Image.open(BUILD/'tex'/'leaf_col.png')
    atlas.thumbnail((2048,2048),Image.Resampling.LANCZOS)
    atlas.save(TEX/'blades.webp',quality=94,method=5)
    plane=np.asarray(Image.open(BUILD/'tex'/'humus_h.png')).astype(float)/65535
    plane=cv2.resize(plane,(1024,1024),interpolation=cv2.INTER_AREA)
    write('earth-n',normals(plane,7.3),83)


def undergrowth():
    # Alpha-tested meadow patches for middle distances. Each strand curves
    # independently and is shaded from the dark root to a backlit tip.
    n=1024
    rng=np.random.default_rng(6567)
    img=Image.new('RGBA',(n,n))
    ink=ImageDraw.Draw(img)
    for j in range(134):
        x=rng.uniform(.12,.88)
        lean=(x-.5)*rng.uniform(.1,.45)+rng.normal()*.08
        h=rng.uniform(.28,.92)*(1.12-abs(x-.5))
        w=rng.uniform(.003,.012)
        tone=rng.uniform(.41,1.0)
        t=np.linspace(0,1,15)
        u=x+lean*t**1.74
        v=1.02-h*t+.45*abs(lean)*t**4
        for i in range(len(t)-1):
            p=np.array([[u[i]-w*(1-t[i]),v[i]],[u[i]+w*(1-t[i]),v[i]],
                        [u[i+1]+w*(1-t[i+1]),v[i+1]],[u[i+1]-w*(1-t[i+1]),v[i+1]]])
            c=np.array([244,253,198])*tone*(.28+1.12*t[i]**.66)
            ink.polygon([tuple(np.rint(q*n).astype(int)) for q in p],tuple(np.uint8(np.minimum(c,255))))
    img.resize((512,512),Image.Resampling.LANCZOS).save(TEX/'tufts.webp',quality=89,method=5)


def stone():
    rng=np.random.default_rng(8158)
    size=768
    x,y=np.meshgrid(np.arange(size,dtype='float32')/size,np.arange(size,dtype='float32')/size)
    def noise(n,m=None):
        m=m or n
        raw=rng.normal(size=(m,n)).astype('float32')
        return cv2.remap(raw,x*n,y*m,cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)
    grit=noise(335)*.32+noise(724)*.56
    strata=noise(5,16)*.36+noise(27,65)*.25+noise(112)*.17
    split=abs(noise(5,7)+.21*noise(17)+.105*noise(64)+.031*grit)
    crack=np.exp(-43*split)
    lichen=np.clip((noise(8)*.6+noise(34)*.27+grit*.11-.57)*4.7,0,1)
    albedo=np.array([139,139,135])+(strata*51+grit*26-crack*73)[...,None]
    albedo+=noise(6)[...,None]*[13,3,-4]
    albedo=albedo*(1-lichen[...,None]*.79)+lichen[...,None]*np.array([93,99,68])
    write('granite',albedo,88)
    write('granite-n',normals(strata+grit*.16-crack*1.1,.84),86)


def conifer():
    n=1792
    img=Image.new('RGBA',(n,n))
    ink=ImageDraw.Draw(img)
    rng=np.random.default_rng(287)
    def stem(a,b,tone,w):
        ink.line([tuple(a.astype(int)), tuple(b.astype(int))],tone,int(w))
    for j in range(1,63):
        t=j/63
        p=np.array([n*(.5+.019*np.sin(t*7)),n*(1.-t*.935)])
        stem(p,p+[0,n*.018],(96,66,33),17*(1-.82*t))
        for side in (-1,1):
            d=np.array([side*.36,-.23+.065*np.sin(8*t)])*n*(1.-t*.89)*rng.uniform(.62,1.22)
            end=p+d
            stem(p,end,(120,85,58),5)
            for i in range(34):
                frac=i/34
                a=p+frac*d
                c=np.array([121,158,108])*(.53+.53*t+.57*frac)
                length=rng.uniform(38,88)
                for k in (-1,1):
                    theta=math.atan2(d[1],d[0])+k*rng.uniform(.09,1.34)
                    b=a+np.array([np.cos(theta),np.sin(theta)])*length
                    col=tuple(np.uint8(np.clip(c*rng.uniform(.61,1.47),0,255)))
                    stem(a,b,col,5)
    img.resize((640,640),Image.Resampling.LANCZOS).save(TEX/'needles.webp',quality=90,method=5)


if __name__=='__main__':
    stone()
    conifer()
    flora()
    shade_spray()
    undergrowth()
