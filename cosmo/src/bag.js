import * as T from 'three';
let DET=1;                                              // 1 = full detail, lower = fewer triangles
const q_=(n,min=2)=>Math.max(min,Math.round(n*DET)),rd=n=>Math.max(6,Math.round(n*Math.sqrt(DET)));
const lerp=(a,b,k)=>a+(b-a)*k,cl=(v,a,b)=>Math.min(b,Math.max(a,v)),sst=(a,b,v)=>{v=cl((v-a)/(b-a),0,1);return v*v*(3-2*v)};
const table=(pts,x)=>{if(x<=pts[0][0])return pts[0][1];for(let i=1;i<pts.length;i++)if(x<=pts[i][0])return lerp(pts[i-1][1],pts[i][1],(x-pts[i-1][0])/(pts[i][0]-pts[i-1][0]));return pts.at(-1)[1]};
const CM=48.48; // one unit of texture space, in cm
const geo=(pos,uv,idx)=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g};

// One geometry per material, so the whole bag is about ten draw calls however many pieces it is made of.
const KEYS=['leather','leatherPlain','smooth','charm','base','lining','lining2','gold','goldDark','label'];
export function buildBag(S,size,{clip=1,fold=1,pull=0,detail=1}={}){
  DET=detail;const mat={};for(const k of KEYS){mat[k]=new T.Material();mat[k].name=k}
  const{G,dash,beads,info}=shape(S,size,mat,clip,fold,pull);G.updateMatrixWorld(true);const parts={},v=new T.Vector3(),nm=new T.Matrix3();
  G.traverse(o=>{if(o.isMesh)(parts[o.material.name]??=[]).push(o)});
  const geometry={};for(const k in parts){let nv=0,ni=0;for(const{geometry:g}of parts[k]){nv+=g.attributes.position.count;ni+=g.index?g.index.count:g.attributes.position.count}
    const P=new Float32Array(nv*3),N=new Float32Array(nv*3),U=new Float32Array(nv*2),C=new Float32Array(nv*3).fill(1),I=nv>65535?new Uint32Array(ni):new Uint16Array(ni);let a=0,b=0;
    for(const o of parts[k]){const g=o.geometry,p=g.attributes.position,n=g.attributes.normal,c=g.attributes.color,x=g.index;nm.getNormalMatrix(o.matrixWorld);
      for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).toArray(P,(a+i)*3);v.fromBufferAttribute(n,i).applyMatrix3(nm).normalize().toArray(N,(a+i)*3)}
      const f=/Extrude|Shape/.test(g.type)?1/CM:1,uv=g.attributes.uv.array;for(let i=0;i<uv.length;i++)U[a*2+i]=uv[i]*f; // flat-cut parts come in cm
      if(c)C.set(c.array,a*3);const m=x?x.count:p.count;for(let i=0;i<m;i++)I[b+i]=a+(x?x.getX(i):i);a+=p.count;b+=m;g.dispose()}
    const g=geometry[k]=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('normal',new T.BufferAttribute(N,3));g.setAttribute('uv',new T.BufferAttribute(U,2));g.setAttribute('color',new T.BufferAttribute(C,3));g.setIndex(new T.BufferAttribute(I,1))}
  return{geometry,stitches:dash,beads,info}}

// size = {w: base length, h: body height up to the handle joints, d: depth, drop: handle top to mouth}, all in cm
// clip: 1 = side snaps closed and the sides tucked in, 0 = sides open
function shape(S,size,mat,clip,fold,pull){
  const {w:BW,h:BH,d:BD,drop}=size,G=new T.Group(),nW=S.W.length-1,wl=S.W.map((v,i)=>[i/nW,v]),kz=BD/12,ks=BW/36;
  const rimT=[[S.dip-.012,0],[S.dip-.010,.03],[S.dip-.006,.07],...S.rim.map(([x,t])=>[t,x])];
  const half=t=>table(wl,t)*BW,inner=t=>table(rimT,t)*BW,SNAP=.68,near=t=>Math.exp(-(((t-SNAP)/.1)**2)),deep=t=>BD/2*lerp(1,lerp(.62,.34,clip),sst(.05,1.05,t));
  const face=(x,t)=>deep(t)+.45*kz*Math.cos(Math.PI/2*cl(x/half(t),0,1))*Math.sin(Math.PI*cl(t*1.1,0,1));
  // drape, read off the shop photos: a full belly, folds that fan down from the handle joints, a pinch where the strap pulls the edge in.
  // The two halves and the back differ slightly, as on a real bag.
  const fold3=(x,y,z)=>{const t=y/BH,k=sst(S.trim,S.trim+.3,t)*(1-sst(.84,1.03,t))*cl(z/(BD*.2),-1,1);if(!k)return 0;
    const b=z<0?1:0,W=half(cl(t,0,1)),u=x/W,o=Math.abs(u),edge=1-sst(.72,.98,o);if(!edge)return 0;
    const lean=.07*Math.sin(t*5+b*2)+.05*b,v=Math.hypot(u-lean,.05),amp=sst(.12,.5,t)*(1-.35*sst(.6,.95,t));
    const fan=.95*Math.cos(v*(9.4+1.2*Math.sin(t*4+b)))+.28*Math.sin(u*13+t*7+b*2.2);
    const below=Math.max(0,S.dip-t),vee=Math.exp(-(((Math.abs(x/BW)-.03-.42*below)/.045)**2))*sst(0,.05,below)*(1-sst(.12,.34,below));
    const pinch=-.9*Math.exp(-((x/BW/.085)**2))*sst(.38,.62,t);
    // pull: the soft hollow behind the strap and hook, which gives the smooth leathers their glow in the middle
    return k*edge*kz*(-pull*Math.exp(-((x/BW/.17)**2))*sst(.28,.6,t)+fold*(amp*fan+.55*vee+pinch)+(1-fold)*-.55*Math.exp(-((x/BW/.12)**2))*sst(.35,.62,t)+.9*Math.cos(u*1.45)*Math.sin(Math.PI*cl((t-S.trim)/.62,0,1))*(b?.6:1))};
  // one quarter of the body at height t: mouth edge -> front face -> corner -> side seam
  const NF=q_(44,10),NC=q_(10,4),NS=q_(20,8);
  const section=(t,out=0)=>{const w=half(t)+out,z=deep(t)+out,i=inner(t),fold=Math.min(lerp(.5*sst(.3,.7,t),w*.4*sst(.38,.6,t),clip),Math.max(.1,w-i-.25)),r=Math.min(lerp(3.1,1.5,sst(.1,.6,t))*ks,w*.3),p=[];
    for(let k=0;k<=NF;k++){const x=lerp(i,w-r,k/NF);p.push([x,face(x,t)+out])}
    const z1=(face(w-r,t)+out);for(let k=1;k<=NC;k++){const a=k/NC*Math.PI/2;p.push([w-r+r*Math.sin(a),z1-r+r*Math.cos(a)])}
    const zs=z1-r;for(let k=1;k<=NS;k++){const q=k/NS;const pinch=1-clip*.9*near(t)*Math.exp(-(((q-.45)/.3)**2));p.push([w-fold*Math.sin(q*Math.PI/2),zs*(1-q)*pinch])}
    return p};
  const rows=(t0,t1,n)=>Array.from({length:n+1},(_,i)=>lerp(t0,t1,i/n));
  const quarter=(ts,sx,sz,opt={})=>{const pos=[],uv=[],idx=[],col=[],n=NF+NC+NS+1;
    ts.forEach((t,j)=>{const p=section(t,(opt.out??0)-(opt.round&&j===0?.45:0));const i0=p[0][0];let arc=p[0][0];p.forEach(([x,z],k)=>{if(k)arc+=Math.hypot(x-p[k-1][0],z-p[k-1][1]);
      pos.push(sx*x,t*BH,sz*z);uv.push(.5+sx*sz*arc/CM,(t-S.trim)*BH/CM);
      const q=cl((k-NF-NC)/NS,0,1),ao=opt.weld?(1-.42*Math.exp(-Math.max(0,t-S.trim)*BH/.7))*(1-lerp(.25,.62,clip)*sst(.05,1,q))*(1-.25*Math.exp(-(x-i0)/.35)*(i0>0?1:0)):1;const st=opt.weld&&sz>0?1-.45*Math.exp(-((x/(1.25*BW/36))**4))*sst(S.dip-.17,S.dip-.12,t)*(1-sst(S.dip+.01,S.dip+.03,t)):1;const un=opt.weld&&sx*sz>0&&sz>0?1-.5*(1-sst(1.7*ks,3.5*ks,Math.hypot(x-.383*BW-.1,t*BH-.545*BH+.45))):1,sh=ao*st*un;col.push(sh,sh,sh)})});
    for(let j=0;j<ts.length-1;j++)for(let k=0;k<n-1;k++){const a=j*n+k,b=a+1,c=a+n,d=c+1;sx*sz>0?idx.push(a,b,c,b,d,c):idx.push(a,c,b,b,c,d)}
    const g=geo(pos,uv,idx);g.setAttribute('color',new T.Float32BufferAttribute(col,3));
    if(opt.weld){const N=g.attributes.normal;for(let j=0;j<ts.length;j++){if(inner(ts[j])===0){const a=j*n;const v=new T.Vector3(0,N.getY(a),N.getZ(a)).normalize();N.setXYZ(a,v.x,v.y,v.z)}}}
    return g};
  const body=[...rows(S.trim,S.dip-.012,q_(46,12)),...rows(S.dip-.0119,S.dip+.03,q_(22,9)),...rows(S.dip+.035,1,q_(30,9))];
  for(const sx of[1,-1])for(const sz of[1,-1]){
    G.add(new T.Mesh(quarter(body,sx,sz,{weld:1}),mat.leather));
    const lin=new T.Mesh(quarter(body,sx,sz,{out:-.14}),mat.lining);G.add(lin);
    G.add(new T.Mesh(quarter([0,.012,...rows(.02,S.trim+.004,6)],sx,sz,{out:.12,round:1,weld:1}),mat.smooth));
    // piping where the smooth base meets the croc leather
    const pp=section(S.trim+.004,.14).map(([x,z])=>new T.Vector3(sx*x,(S.trim+.004)*BH,sz*z));G.add(tube(pp,.13,mat.smooth,90,6));
    // side seam
    G.add(tube(rows(S.trim,1,30).map(t=>{const p=section(t).at(-1);return new T.Vector3(sx*(p[0]+.02),t*BH,0)}),.07,mat.smooth,60,5));
  }
  // side snaps: a socket on the front half of each side and a stud on the back half, meeting when clipped
  for(const sx of[1,-1])for(const sz of[1,-1]){const k0=NF+NC+Math.round(NS*.45),a=section(SNAP),p=a[k0],u=a[k0-1],v=a[k0+1];
    const n=new T.Vector3(-(v[1]-u[1]),0,v[0]-u[0]).normalize();if(n.x<0&&clip<.5)n.negate();if(clip>=.5&&n.z>0)n.negate();n.set(sx*n.x,0,sz*n.z);
    const g=new T.Group(),cyl=(r,h,y,m)=>{const c=new T.Mesh(new T.CylinderGeometry(r,r*1.06,h,rd(28)),m);c.position.y=y;g.add(c)};
    cyl(.72*ks,.16,.08,mat.gold);if(sz>0){const t=new T.Mesh(new T.TorusGeometry(.42*ks,.1,rd(10),rd(28)),mat.gold);t.rotation.x=Math.PI/2;t.position.y=.17;g.add(t);cyl(.32*ks,.02,.17,mat.goldDark)}else cyl(.3*ks,.3,.28,mat.gold);
    g.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),n);g.scale.y=lerp(1,.5,clip);g.position.set(sx*p[0],SNAP*BH,sz*p[1]).addScaledVector(n,.06);g.name='snap';G.add(g)}
  const dash=[],stitches=(pts,gap=.42)=>{const c=new T.CatmullRomCurve3(pts,false,'centripetal'),n=Math.floor(c.getLength()/gap);for(let i=0;i<n;i++)dash.push([c.getPointAt((i+.5)/n),c.getTangentAt((i+.5)/n)])};
  for(const sx of[1,-1])for(const sz of[1,-1])for(const[t,o]of[[S.trim-.011,.15]])stitches(section(t,o).map(([x,z])=>new T.Vector3(sx*x,t*BH,sz*z)));
  // flat base, stitch line and feet
  const ring=o=>{const p=section(0,o),r=[];for(const[x,z]of p)r.push([x,z]);for(const[x,z]of[...p].reverse())r.push([x,-z]);for(const[x,z]of p)r.push([-x,-z]);for(const[x,z]of[...p].reverse())r.push([-x,z]);return r};
  const sh=new T.Shape(ring(-.32).map(([x,z])=>new T.Vector2(x,z))),bg=new T.ShapeGeometry(sh);bg.rotateX(Math.PI/2);G.add(new T.Mesh(bg,mat.base));
  G.add(tube(ring(-.95).map(([x,z])=>new T.Vector3(x,-.02,z)),.05,mat.smooth,200,4,true));
  const floor=new T.Mesh(bg.clone().translate(0,.4,0),mat.lining2);G.add(floor);
  for(const x of[-.385,.385])for(const z of[-.3,.3]){const f=new T.Mesh(new T.CylinderGeometry(.5,.5,.8,rd(28)),mat.gold);f.position.set(x*BW,-.4,z*BD);G.add(f)}
  // mouth edging, handles
  const mouth=[...S.rim].reverse().map(([x,t])=>[-x,t]).concat([[-.07,S.dip-.006],[0,S.dip-.012],[.07,S.dip-.006]],S.rim);
  const dipY=(S.dip-.012)*BH,apex=dipY+drop,photoTop=(330-41)/900,R=.44*ks,hy=(apex+R-BH)/(photoTop+.44/36);
  const hb=S.handle.filter(p=>p[1]<.262),[ex,ey]=hb.at(-1),eT=photoTop+.44/36,cxx=ex-.72*(eT-ey);for(const k of[.25,.5,.75])hb.push([(1-k)**2*ex+2*k*(1-k)*cxx,(1-k)**2*ey+(1-(1-k)**2)*eT]);
  const hp=hb.map(([x,y])=>[x*BW,BH+y*hy]);const arc=[...hp.map(([x,y])=>[-x,y]),[0,apex+R],...[...hp].reverse()];
  for(const sz of[1,-1]){
    G.add(tube(mouth.map(([x,t])=>new T.Vector3(x*BW,t*BH,sz*(face(Math.abs(x*BW),t)-.05))),.17,mat.smooth,160,8));
    for(const s of[1,-1]){const m=S.rim.map(([x,t])=>[x*BW,t*BH]);stitches(m.slice(1,-1).map(([x,y],i)=>{const a=m[i],b=m[i+2],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1,X=x+dy/l*.42,Y=y-dx/l*.42;return new T.Vector3(s*X,Y,sz*(face(X,Y/BH)+.03))}))}
    const hz=y=>sz*lerp(face(half(1)*.9,1)-.1,.75,sst(BH,apex,y));
    const j=hp[0][0],down=[[j+.75*ks,BH-3.2],[j+.3*ks,BH-1.4]],zz=y=>y<BH?sz*(face(j,y/BH)+.02):hz(y);
    const path=[...down.map(([x,y])=>[-x,y]),...arc,...[...down].reverse()].map(([x,y])=>new T.Vector3(x,y,zz(y)));
    G.add(tube(path,R,mat.smooth,260,14));
    {const v=path.slice(3,-3);for(const e of[.72])stitches(v.slice(1,-1).map((p,i)=>{const dx=v[i+2].x-v[i].x,dy=v[i+2].y-v[i].y,l=Math.hypot(dx,dy)||1;return new T.Vector3(p.x+dy/l*R*e,p.y-dx/l*R*e,p.z+sz*R*.73)}))}
    for(const s of[1,-1]){const e=[...down,...hp.slice(0,5)].map(([x,y])=>new T.Vector3(s*x,y,zz(y)));const c=new T.CatmullRomCurve3(e),nl=q_(30,12),nr=rd(14),g=new T.TubeGeometry(c,nl,.72*ks,nr),P=g.attributes.position,q=new T.Vector3(),U=g.attributes.uv,len=c.getLength()/CM;
      for(let a=0;a<=nl;a++){c.getPointAt(a/nl,q);const m=Math.sin(Math.PI*cl(a/nl*.93+.06,0,1))**.6*.98+.05;for(let b=0;b<=nr;b++){const i=a*(nr+1)+b;U.setXY(i,U.getX(i)*len,U.getY(i)*2*Math.PI*.72*ks/CM);P.setXYZ(i,q.x+(P.getX(i)-q.x)*m,q.y+(P.getY(i)-q.y)*m,q.z+(P.getZ(i)-q.z)*m)}}g.computeVertexNormals();G.add(new T.Mesh(g,mat.leatherPlain))}
  }
  // closing strap: sewn to the outside of the back, over the back edge, across the opening and down the front to the hook (see the shop's inside photos)
  const cy=S.clasp.map(p=>p[1]),cTop=Math.max(...cy),cBot=Math.min(...cy),cm=(cTop+cBot)/2;
  const zf=t=>face(0,t)+.22,ze=zf(S.dip),sp=[],from=S.dip-6.5*ks/BH;
  for(let k=0;k<6;k++){const t=lerp(from,S.dip-.02,k/5);sp.push([t*BH,-zf(t)-.05])}
  sp.push([dipY+.12,-ze-.1],[dipY+.45,-ze+.25],[dipY+.8,0],[dipY+.45,ze-.25],[dipY+.12,ze+.1]);
  for(let k=1;k<=10;k++){const t=lerp(S.dip-.02,cTop-.02,k/10);sp.push([t*BH,zf(t)+.05])}
  const sc=new T.CatmullRomCurve3(sp.map(([y,z])=>new T.Vector3(0,y,z)),false,'centripetal');G.add(new T.Mesh(ribbon(sc,1.0*ks,.17,q_(110,44)),mat.smooth));
  for(const s of[1,-1])stitches(Array.from({length:49},(_,i)=>{const p=sc.getPointAt(i/48),t=sc.getTangentAt(i/48);return new T.Vector3(s*.74*ks,p.y+t.z*.19,p.z-t.y*.19)}),.36);
  {const e=new T.Shape();e.moveTo(ks,.02);e.absarc(0,0,ks,0,-Math.PI,true);e.lineTo(-ks,.02);const m=new T.Mesh(new T.ExtrudeGeometry(e,{depth:.3,bevelEnabled:false,curveSegments:rd(14)}),mat.smooth);m.position.set(0,from*BH,-zf(from)-.2);G.add(m);   // rounded sewn end
    stitches(Array.from({length:9},(_,i)=>{const a=-Math.PI*i/8;return new T.Vector3(Math.cos(a)*.74*ks,from*BH+Math.sin(a)*.74*ks,-zf(from)-.24)}),.36)}
  // gold clasp, traced from the photo
  const U=37.44*ks,cg2=new T.Group();for(const b of S.bars){const g=new T.ExtrudeGeometry(new T.Shape(b.map(([x,t])=>new T.Vector2(x*BW,(t-cm)*U))),{depth:.18,bevelEnabled:true,bevelThickness:.2,bevelSize:.13,bevelOffset:-.13,bevelSegments:q_(6,2),curveSegments:rd(12)});cg2.add(new T.Mesh(g,mat.gold))}
  const lean=Math.atan2(face(0,cBot)-face(0,cTop),(cTop-cBot)*BH);
  const gr=new T.Mesh(new T.BoxGeometry(.14,(cTop-cBot)*U*.84,.12),mat.gold);gr.position.set(0,0,.12);cg2.add(gr);
  cg2.position.set(0,cm*BH,zf(cm)+.12);cg2.rotation.x=-lean;G.add(cg2);
  // snap tab inside the back panel
  const tab=new T.Shape();tab.moveTo(-1.4,0);tab.lineTo(1.4,0);tab.lineTo(1.4,-2.8);tab.absarc(0,-2.8,1.4,0,-Math.PI,true);tab.lineTo(-1.4,0);
  for(const s of[1,-1]){const m=new T.Mesh(new T.ExtrudeGeometry(tab,{depth:.15,bevelEnabled:false}),mat.smooth);m.position.set(0,dipY-.3,s>0?-face(0,S.dip)+.22:face(0,S.dip)-.42);G.add(m);
    const d=new T.Mesh(new T.CylinderGeometry(.75,.75,.14,rd(28)),mat.smooth);d.rotation.x=Math.PI/2;d.position.set(0,dipY-2.9,s>0?-face(0,S.dip)+.42:face(0,S.dip)-.5);G.add(d)}
  // four-leaf charm on two ball chains, hung from a gold stud and link pressed onto the front corner
  const corner=t=>{const w=half(t),r=Math.min(lerp(3.1,1.5,sst(.1,.6,t))*ks,w*.3);return{w,r}};
  const skin=(x,y)=>{const t=y/BH,{w,r}=corner(t),q=cl((x-w+r)/r,0,1),z=face(Math.min(x,w-r),t)-r+r*Math.sqrt(1-q*q);return z+fold3(x,y,z)};
  const ct=.757,cw=corner(ct),turn=.85,ax=cw.w-cw.r+cw.r*Math.sin(turn),ay=ct*BH,az=face(cw.w-cw.r,ct)-cw.r+cw.r*Math.cos(turn);
  const dx=.383*BW,dyy=.545*BH,dz=face(dx,.545)+.4,ch=new T.Group();
  const leaf=new T.Shape(),tip=2.45*ks;
  for(let q=0;q<4;q++){const a=q*Math.PI/2,rot=(x,y)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)],L=(m,...v)=>{const o=[];for(let i=0;i<v.length;i+=2)o.push(...rot(v[i]*tip,v[i+1]*tip));leaf[m](...o)};
    if(!q)L('moveTo',.19,-.19);L('lineTo',.6,-.4);L('quadraticCurveTo',.72,-.47,.8,-.37);L('lineTo',1,-.12);L('quadraticCurveTo',1.05,0,1,.12);L('lineTo',.8,.37);L('quadraticCurveTo',.72,.47,.6,.4);L('lineTo',.19,.19)}
  const lg=new T.ExtrudeGeometry(leaf,{depth:.22,bevelEnabled:true,bevelThickness:.16,bevelSize:.14,bevelOffset:-.1,bevelSegments:q_(4,2),curveSegments:rd(12)});ch.add(new T.Mesh(lg,mat.charm));
  {const g=new T.ExtrudeGeometry(leaf,{depth:.1,bevelEnabled:true,bevelThickness:.07,bevelSize:.06,bevelOffset:-.06,bevelSegments:1,curveSegments:rd(8)});g.scale(.8,.8,1);g.translate(0,0,.33);ch.add(new T.Mesh(g,mat.charm))}   // raised middle, leaving the pressed line around the edge
 
  if(mat.label){const l=new T.Mesh(new T.PlaneGeometry(2.1*ks,.6*ks),mat.label);l.position.z=.53;ch.add(l)}
  const lie=Math.atan((skin(dx,dyy+1.5)-skin(dx,dyy-1.5))/3);ch.position.set(dx,dyy,dz);ch.rotation.set(lie,.2,-.2);G.add(ch);
  // the stud and link, built flat and then turned to face out of the corner
  const hw=new T.Group(),link=new T.Shape(),stadium=(o,r,h)=>{o.moveTo(r,h);o.absarc(0,h,r,0,Math.PI,false);o.lineTo(-r,-h);o.absarc(0,-h,r,Math.PI,2*Math.PI,false);o.lineTo(r,h);return o};
  stadium(link,.66*ks,.3*ks);link.holes.push(stadium(new T.Path(),.4*ks,.3*ks));
  const lk=new T.Mesh(new T.ExtrudeGeometry(link,{depth:.26,bevelEnabled:true,bevelThickness:.06,bevelSize:.05,bevelOffset:-.05,bevelSegments:1,curveSegments:rd(10)}),mat.gold);lk.position.set(0,-.3*ks,.02);hw.add(lk);
  const stud=new T.Mesh(new T.CylinderGeometry(.4*ks,.38*ks,.62,rd(28)),mat.gold);stud.rotation.x=Math.PI/2;stud.position.set(0,.12*ks,.28);hw.add(stud);
  const loop=new T.Mesh(new T.TorusGeometry(.27*ks,.08,rd(8),rd(20)),mat.gold);loop.rotation.y=Math.PI/2;loop.position.set(0,-1.2*ks,.17);hw.add(loop);
  hw.rotation.set(0,turn,0);hw.position.set(ax,ay,az);G.add(hw);
  // two strands from the loop to the hole in the top leaf, resting on the leather
  G.updateMatrixWorld(true);const lift=o=>o.z+fold3(o.x,o.y,o.z),beads=[],a0=new T.Vector3(0,-1.42*ks,.17).applyMatrix4(hw.matrixWorld),a1=new T.Vector3(0,tip*.86,.5).applyMatrix4(ch.matrixWorld);a0.z+=lift(hw.position)-hw.position.z;a1.z+=lift(ch.position)-ch.position.z;
  for(const s of[-1,1]){const n=Math.round(a0.distanceTo(a1)/.27);for(let i=0;i<=n;i++){const k=i/n,p=a0.clone().lerp(a1,k);p.x+=s*.3*Math.sin(Math.PI*k)**.7;p.z=Math.max(p.z,skin(p.x,p.y)+.16);beads.push(p)}}
  dash.forEach(([p])=>p.z+=fold3(p.x,p.y,p.z));
  // bend every part with the folds; normals follow the slope of the fold so there is no visible join
  const e=.05;for(const o of G.children){
    if(o.position.lengthSq()||o.quaternion.w<.9999){o.position.z+=fold3(o.position.x,o.position.y,o.position.z);continue}
    if(!o.isMesh)continue;const p=o.geometry.attributes.position,n=o.geometry.attributes.normal;
    for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),d=fold3(x,y,z);if(!d)continue;const a=(fold3(x+e,y,z)-fold3(x-e,y,z))/2/e,b=(fold3(x,y+e,z)-fold3(x,y-e,z))/2/e,nz=n.getZ(i);
      p.setZ(i,z+d);const X=n.getX(i)-a*nz,Y=n.getY(i)-b*nz,l=Math.hypot(X,Y,nz);n.setXYZ(i,X/l,Y/l,nz/l)}}
  return{G,dash,beads,info:{dipY,apex,top:apex+2*R}}}
function tube(p,r,m,n=80,s=8,closed=false){n=q_(n,8);s=Math.max(4,Math.round(s*Math.sqrt(DET)));const c=new T.CatmullRomCurve3(p,closed,'centripetal'),g=new T.TubeGeometry(c,n,r,s,closed),u=g.attributes.uv,L=c.getLength()/CM,W=2*Math.PI*r/CM;for(let i=0;i<u.count;i++)u.setXY(i,u.getX(i)*L,u.getY(i)*W);return new T.Mesh(g,m)}
function ribbon(c,hw,th,n){const pos=[],uv=[],idx=[],sec=[[-hw,-th],[-hw*1,th*.3],[-hw*.86,th],[hw*.86,th],[hw,th*.3],[hw,-th]],k=sec.length,L=c.getLength();
  for(let i=0;i<=n;i++){const p=c.getPointAt(i/n),t=c.getTangentAt(i/n),nx=[0,-t.z,t.y];for(const[x,h]of sec){pos.push(p.x+x,p.y+nx[1]*h*-1,p.z+nx[2]*h*-1);uv.push(x/CM,i/n*L/CM)}}
  for(let i=0;i<n;i++)for(let j=0;j<k;j++){const a=i*k+j,b=i*k+(j+1)%k,d=a+k,e=b+k;idx.push(a,b,d,b,e,d)}
  const g=geo(pos,uv,idx).toNonIndexed();g.computeVertexNormals();return g}
