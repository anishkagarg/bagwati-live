"""Makes the leather and suede texture maps for the 3D bags. No GPU needed.
The patterns are drawn by code to match the shop's photos (pebble size, scale size, colour). They wrap, so tiles have no seams.
Run: pip install numpy scipy opencv-python-headless pillow && python tools/textures.py"""
import json,pathlib
import numpy as np,cv2
from PIL import Image
OUT=pathlib.Path(__file__).resolve().parent.parent/'materials'; LEVELS={'low':512,'medium':1024,'high':2048}
r=np.random.default_rng(5); N=1024
def wb(a,sx,sy=None):   # blur that wraps, so the tile has no seams
    f=np.fft.fft2(a); y=np.fft.fftfreq(a.shape[0])[:,None]; x=np.fft.fftfreq(a.shape[1])[None]; sy=sx if sy is None else sy
    return np.real(np.fft.ifft2(f*np.exp(-2*np.pi**2*((x*sx)**2+(y*sy)**2))))
def nz(s): a=wb(r.normal(size=(N,N)),s); return a/a.std()
def cells(n,jit=.85,warp=0):
    yy,xx=np.mgrid[0:N,0:N].astype(np.float32); s=N/n
    if warp: xx=xx+warp*nz(s*1.6).astype(np.float32); yy=yy+warp*nz(s*1.6).astype(np.float32)
    pt=.5+(r.random((n,n,2))-.5)*jit; val=r.random((n,n)); gx,gy=np.floor(xx/s).astype(int),np.floor(yy/s).astype(int)
    f1=np.full((N,N),1e9);f2=f1.copy();v=np.zeros((N,N))
    for j in(-2,-1,0,1,2):
        for i in(-2,-1,0,1,2):
            c,q=gx+i,gy+j; p=pt[q%n,c%n]; d=np.hypot(xx/s-(c+p[...,0]),yy/s-(q+p[...,1])); m=d<f1
            f2=np.where(m,f1,np.minimum(f2,d)); v=np.where(m,val[q%n,c%n],v); f1=np.where(m,d,f1)
    return f1,f2,v
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def normal(h,k,wrap=True):
    if wrap: dx=(np.roll(h,-1,1)-np.roll(h,1,1))/2; dy=(np.roll(h,-1,0)-np.roll(h,1,0))/2
    else: dy,dx=np.gradient(h)
    n=np.dstack([-dx*k,dy*k,np.ones_like(h)]); n/=np.linalg.norm(n,axis=2,keepdims=True); return n
def resize(a,n): return a if a.shape[0]==n else cv2.resize(a.astype(np.float32),(n,n),interpolation=cv2.INTER_AREA)
def save(id,alb,n,ro):
    """Write aligned base colour, normal and roughness at every level. All three are resized the same way, so they stay lined up."""
    full=alb.shape[0]
    for level,size in LEVELS.items():
        if size>full: continue
        d=OUT/id/level; d.mkdir(parents=True,exist_ok=True)
        c=np.clip(resize(alb,size)*170,0,255).astype(np.uint8)                       # 170 = the bag's own colour, tinted in the browser
        m=resize(n,size); m=m/np.linalg.norm(m,axis=2,keepdims=True)                 # keep normals unit length after shrinking
        st=4 if level=='low' else 2; m=np.clip(np.round((m*127.5+127.5)/st)*st,0,255).astype(np.uint8);  # steps of 4 are under 2 degrees and halve the file
        q=np.clip(resize(ro,size)*255,0,255).astype(np.uint8)
        Image.fromarray(c).convert('RGB').save(d/'basecolor.webp',quality=88,method=6)
        Image.fromarray(m).save(d/'normal.webp',lossless=True,quality=60,method=6)   # exact values: lossy files smear the grain
        Image.fromarray(q).convert('RGB').save(d/'roughness.webp',quality=92,method=6)
def meta(id,name,cm,has,**k):
    lv={}
    for level in LEVELS:
        use=level if level in has else has[-1]
        lv[level]={m:f'{use}/{f}.webp' for m,f in(('baseColor','basecolor'),('normal','normal'),('roughness','roughness'))}
    (OUT/id/'metadata.json').write_text(json.dumps(dict(id=id,name=name,type='leather',tileWidthMeters=cm[0]/100,tileHeightMeters=cm[1]/100,normalConvention='OpenGL',metalness=0,neutralBaseColor=170,**k,qualityLevels=lv),indent=1))
# The approved suede was drawn with random numbers that followed an earlier pebble pattern. These draws keep it identical.
for n,k in((52,2),(150,2)):
    for _ in range(k): r.normal(size=(N,N))
    r.random((n,n,2)); r.random((n,n))
for _ in range(5): r.normal(size=(N,N))
# suede: short fibres brushed in changing directions, soft light and dark patches
W=[];b=r.normal(size=(N,N)).astype(np.float32)
for th in np.linspace(0,np.pi,8,endpoint=False):
    y=np.fft.fftfreq(N)[:,None];x=np.fft.fftfreq(N)[None];u=x*np.cos(th)+y*np.sin(th);w=-x*np.sin(th)+y*np.cos(th)
    a=np.real(np.fft.ifft2(np.fft.fft2(b)*np.exp(-2*np.pi**2*((u*2.1)**2+(w*.7)**2)))); W.append(a/a.std())
ang=(1.1+.55*nz(75))%np.pi; k=ang/np.pi*8; i0=np.floor(k).astype(int)%8; t=k%1; W=np.array(W); ii=np.arange(N)
Y,X=np.mgrid[0:N,0:N]; fib=W[i0,Y,X]*(1-t)+W[(i0+1)%8,Y,X]*t
brush=np.tanh(nz(55)*.9)+.35*nz(22); pile=nz(1.0)
save('suede',1+.032*brush+.045*fib+.04*pile,normal(fib*.5+.35*pile+.25*nz(9),.42),np.full((N,N),.95))
def voronoi(pts,M,ax=1.,ay=1.,wx=0,wy=0,k=12):
    """Cells around points on a wrapping M x M tile. ax, ay stretch distance (ay>1 makes flat, wide cells).
    Returns the nearest point, the second nearest, and the true distance in px to the edge between them."""
    from scipy.spatial import cKDTree
    n=len(pts); al=np.concatenate([pts+[i*M,j*M] for j in(-1,0,1) for i in(-1,0,1)]); S=np.array([ax,ay]); t=cKDTree(al*S)
    yy,xx=np.mgrid[0:M,0:M].astype(np.float64); q=np.stack([xx+wx,yy+wy],-1).reshape(-1,2)*S; q0=q
    d,i=t.query(q,k=k,workers=-1); A=al[i[:,0]]*S; best=np.full(len(q),1e9); sec=i[:,1].copy()
    for j in range(1,k):                       # the closest edge is not always the one to the second nearest point
        B=al[i[:,j]]*S; e=B-A; l=np.linalg.norm(e,axis=1); g=(d[:,j]**2-d[:,0]**2)/(2*l)
        g=g/np.hypot(e[:,0]/l*ax,e[:,1]/l*ay)  # back from stretched to real pixels
        m=g<best; best[m]=g[m]; sec[m]=i[m,j]
    f=lambda v:v.reshape(M,M)
    return f(i[:,0]%n),f(sec%n),f(best),f(np.abs(al[sec]-al[i[:,0]])[:,1]/(np.linalg.norm(al[sec]-al[i[:,0]],axis=1)+1e-9))
# Pebbled leather. Measured on the shop's close-ups of Toffee, Rouge and Twilight: tightly packed rounded pebbles, about 2.5 mm wide
# and 1.8 mm high with sizes from 1.5 to 3.5 mm, fine creases that run together sideways, and one even colour without patches.
r=np.random.default_rng(21); TW,TH=12.,12.; AY=1.3
P=r.random((2750,2))*N                         # random places, then evened out a little: a grid would show as dotted rows on the bag
for _ in range(3):
    i_,_,_,_=voronoi(P,N,1.,AY,k=2); yy,xx=np.mgrid[0:N,0:N]; dx=(xx-P[i_][...,0]+N/2)%N-N/2; dy=(yy-P[i_][...,1]+N/2)%N-N/2
    c=np.maximum(np.bincount(i_.ravel(),minlength=len(P)),1); P=(P+.7*np.stack([np.bincount(i_.ravel(),d.ravel(),len(P))/c for d in(dx,dy)],-1))%N
id1,id2,e,flat=voronoi(P,N,1.,AY,3.2*nz(14)+1.1*nz(4),2.6*nz(14)+1.1*nz(4))
v=r.random(len(P)); depth=(.72+.28*flat)*(.7+.3*(v[id1]+v[id2]))    # creases that run sideways are a little deeper
dome=1-np.exp(-(np.maximum(e,0)/2.7)**1.2); h=1-depth*(1-dome); h=wb(h,.8)+.10*v[id1]*dome
crease=wb(np.exp(-(np.maximum(e,0)/1.7)**2)*depth,.7)
save('pebbled',1.02-.20*crease+.035*(v[id1]-.5)*dome,normal(h+.012*nz(1.1),8),.50+.06*crease+.03*(v[id1]-.5))
# Croc. Measured on the shop's close-ups of Plum: flat scales in level rows 1.2 cm high and 0.7 to 1.2 cm wide. Every 9.7 cm the rows step
# by half a row, and there they meet in a column of small six-sided scales. Row grooves are strong, cross grooves are hairlines,
# and the skin of each scale has a fine crinkle. The tile is two panels wide, with a panel in the middle of the bag.
M=2048; r=np.random.default_rng(31); TILE=19.4; px=M/TILE; NR=16; rh=M/NR
def nm(s): a=wb(r.normal(size=(M,M)),s); return a/a.std()
pts=[];rows=[]
for p,(x0,x1) in enumerate(((-.25,.25),(.25,.75))):             # panel 0 is centred on the edge of the tile, which sits mid-bag
    for k in range(NR):
        a=x0*M+rh*(.25+.5*r.random()); b=x1*M-rh*(.25+.5*r.random()); y=(k+.5+.5*p)*rh+(r.random()-.5)*rh*.34
        n=int(round((b-a)/(rh*(.74+.14*r.random())))); w=.75+.5*r.random(n); w=np.cumsum(w)/w.sum()*(b-a)+a-.5*w/w.sum()*(b-a)
        for x in w: pts.append((x%M,(y+(r.random()-.5)*rh*.05)%M)); rows.append(p*100+k)
rows=np.array(rows); xx=np.mgrid[0:M,0:M][1]
bow=rh*.09*np.cos(xx/M*4*np.pi)                                  # rows arch a little between the junction columns
wy=bow+.085*rh*nm(120)+.035*rh*nm(38)+1.1*nm(9); wx=.10*rh*nm(90)+.05*rh*nm(26)+1.2*nm(8)
a,b,e,flat=voronoi(np.array(pts),M,1.,1.75,wx,wy); same=(rows[a]==rows[b]); e=np.maximum(e,0); v=r.random(len(pts))
s=np.where(same,.42+.42*np.abs(np.sin((v[a]+v[b])*9)),1.); s=wb(s,2.)            # cross grooves vary, some nearly vanish
w=np.where(same,3.0,5.2); groove=s*np.exp(-(e/w)**2)
pillow=s*np.exp(-e/(rh*.10)); crinkle=nm(2.0)+.6*np.abs(nm(4.5))-.5*nm(1.1)
h=-wb(groove,.9)*7.5-pillow*2.6+.55*crinkle*(1-groove)+.9*nm(60)
save('croc',1.0-.10*wb(groove,1.)+.05*(v[a]-.5)+.012*crinkle,normal(h,.55),np.clip(.31+.04*groove+.022*crinkle+.05*(v[a]-.5),0,1))
meta('pebbled','Pebbled vegan leather',(12,12),['low','medium'],normalScale=1.0,roughness=1,clearcoat=0)
meta('suede','Vegan suede',(12,12),['low','medium'],normalScale=1.3,roughness=1,clearcoat=0,sheen=1)
meta('croc','Croc-embossed vegan leather',(19.4,19.4),['low','medium','high'],normalScale=1.0,roughness=1,clearcoat=.35,centred=True)
