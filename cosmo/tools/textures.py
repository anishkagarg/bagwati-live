"""Makes the leather and suede texture maps for the 3D bags. No GPU needed.
The patterns are drawn by code to match the shop's photos (pebble size, scale size, colour). They wrap, so tiles have no seams.
Run: pip install numpy opencv-python-headless pillow && python tools/textures.py"""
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
# pebbled leather, 12 cm tile, grains about 2 mm
f1,f2,v=cells(52,1.,5.5); g=wb(ss(0,.5,f2-f1)**.7*(.75+.25*v),2.2); f1b,f2b,_=cells(150,.9,1.5); fine=ss(0,.3,f2b-f1b)
h=g+.16*wb(fine,.8)+.05*nz(1.2)+.10*nz(40); alb=.80+.24*g+.04*(v-.5)+.012*nz(60)+.012*nz(1)
save('pebbled',alb,normal(h,4.2),.62-.14*g+.02*nz(2))
# suede: short fibres brushed in changing directions, soft light and dark patches
W=[];b=r.normal(size=(N,N)).astype(np.float32)
for th in np.linspace(0,np.pi,8,endpoint=False):
    y=np.fft.fftfreq(N)[:,None];x=np.fft.fftfreq(N)[None];u=x*np.cos(th)+y*np.sin(th);w=-x*np.sin(th)+y*np.cos(th)
    a=np.real(np.fft.ifft2(np.fft.fft2(b)*np.exp(-2*np.pi**2*((u*2.1)**2+(w*.7)**2)))); W.append(a/a.std())
ang=(1.1+.55*nz(75))%np.pi; k=ang/np.pi*8; i0=np.floor(k).astype(int)%8; t=k%1; W=np.array(W); ii=np.arange(N)
Y,X=np.mgrid[0:N,0:N]; fib=W[i0,Y,X]*(1-t)+W[(i0+1)%8,Y,X]*t
brush=np.tanh(nz(55)*.9)+.35*nz(22); pile=nz(1.0)
save('suede',1+.032*brush+.045*fib+.04*pile,normal(fib*.5+.35*pile+.25*nz(9),.42),np.full((N,N),.95))
# croc: uneven rows of raised scales with thin grooves, 24 cm tile, sizes measured on the real Cosmo Plum photo (rows 1.4 cm)
M=2048; r=np.random.default_rng(11)
def nm(s): a=wb(r.normal(size=(M,M)),s); return a/a.std()
yy,xx=np.mgrid[0:M,0:M].astype(np.float32); NR=17; NCell=21; rh=M/NR; cw=M/NCell
def split(p,n,jit,seed):          # wrapped strips with uneven widths: index, distance to the nearest edge in px
    e=(np.arange(n)+.5*jit*(np.random.default_rng(seed).random(n)-.5)*2)*M/n; e=np.sort(e%M); q=p%M; i=np.searchsorted(e,q.ravel()).reshape(q.shape)-1
    lo=e[i%n]-(i<0)*M; hi=e[(i+1)%n]+(i==n-1)*M; return i%n,np.minimum(q-lo,hi-q)
w1,w2,w3,w4=nm(150),nm(60),nm(26),nm(9)
row,dy=split(yy+22*w1+8*w2+3.5*w3+1.2*w4,NR,.42,1)
dx=np.zeros((M,M)); col=np.zeros((M,M),int); px=xx+26*nm(170)+9*nm(45)+3.5*w3+1.2*nm(9)
for k in range(NR):
    m=row==k; n=int(NCell+np.random.default_rng(k).integers(-4,6)); c,d=split(px[m]+k*47.,n,.5,100+k); dx[m]=d; col[m]=c
val=r.random((NR,40))[row,col]; strong=.35+.65*r.random((NR,40))[row,col]      # some cross grooves are shallower, as on the real bag
gy=1-np.exp(-(dy/5.)**1.6); gx=1-strong*np.exp(-(dx/3.8)**1.6)
groove=gy*gx; round_=1-np.exp(-np.minimum(dy,dx*1.15)/17)
crease=nm(3.2); h=wb(groove,1.2)*4.+wb(round_,3.)*5.5+.16*crease+.10*nm(1.4)+1.2*nm(70)
g=wb(groove,1.1)
save('croc',.66+.34*g+.08*(val-.5)*g+.012*crease,normal(h,.62),.62-.27*g+.06*(val-.5)+.018*crease)
meta('pebbled','Pebbled vegan leather',(13.2,11.5),['low','medium'],normalScale=1.1,roughness=1,clearcoat=0)
meta('suede','Vegan suede',(12,12),['low','medium'],normalScale=1.3,roughness=1,clearcoat=0,sheen=1)
meta('croc','Croc-embossed vegan leather',(24,24),['low','medium','high'],normalScale=.8,roughness=.62,clearcoat=.45)
