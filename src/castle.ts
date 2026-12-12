/**
 * Citadel of the Mists. Coordinates in metres relative to the inner ward.
 * Independent, static batches retain metre-scale UVs around the curtain,
 * avoiding stretched masonry and hundreds of individual draw calls.
 */
import * as T from 'three'
import { X, Z, solid, type Frame } from './geo'
import { height } from './land'

const PI = Math.PI, TAU = 2 * PI, sin = Math.sin, cos = Math.cos
type Point = T.Vector3
const point = (x:number,y:number,z:number) => new T.Vector3(x,y,z)
type Mason = {x:number,z:number,a:number}
const at = (x:number,z:number,a=0):Mason => ({x,z,a})
function step(s:Mason,x:number,z:number,a=0):Mason {
  return at(s.x + x*cos(s.a) + z*sin(s.a), s.z + z*cos(s.a) - x*sin(s.a), s.a+a)
}
const pt = (s:Mason,x:number,y:number,z:number) => {
  const d=step(s,x,z)
  return point(d.x,y,d.z)
}
const polar = (s:Mason,a:number,r:number) => step(at(s.x,s.z,s.a+a),0,r)

class Batch {
  v:number[]=[]
  uv:number[]=[]
  c:number[]=[]
  i:number[]=[]
  constructor(readonly pitch:number,readonly luminous=false) {}
  // Each face uses a local tangent for the horizontal texture axis and
  // a metric height axis. Extra darkening in the lower courses simulates
  // accumulated damp and ambient occlusion below the cornices.
  quad(a:Point,b:Point,c:Point,d:Point,g:number|T.Color,base=0){
    const first=this.v.length/3, w=a.distanceTo(b), w2=d.distanceTo(c)
    const h=(a.distanceTo(d)+b.distanceTo(c))*.5
    const u=((a.x+a.z)*.37)%this.pitch
    const v=a.y%this.pitch
    const bottom=typeof g==='number'? g*(1-base):1
    this.uv.push(u/this.pitch,v/this.pitch,(u+w)/this.pitch,v/this.pitch,
      (u+(w+w2)/2)/this.pitch,(v+h)/this.pitch,(u+(w-w2)/2)/this.pitch,(v+h)/this.pitch)
    this.v.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z,d.x,d.y,d.z)
    if(typeof g==='number'){
      this.c.push(bottom,bottom,bottom,bottom,bottom,bottom,g,g,g,g,g,g)
    }else{
      for(let j=0;j<4;j++)this.c.push(g.r,g.g,g.b)
    }
    this.i.push(first,first+1,first+2)
    if(w2>.0001)this.i.push(first+2,first+3,first)
  }
  finish(root:T.Group,material:T.Material,name:string){
    const geom=new T.BufferGeometry()
    geom.setAttribute('position',new T.Float32BufferAttribute(this.v,3))
    geom.setAttribute('color',new T.Float32BufferAttribute(this.c,3))
    geom.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    geom.setIndex(this.i)
    geom.computeVertexNormals()
    geom.computeBoundingSphere()
    const mesh=new T.Mesh(geom,material)
    mesh.castShadow=mesh.receiveShadow=!this.luminous
    mesh.name=name
    root.add(mesh)
    this.i=[];this.v=[];this.uv=[];this.c=[]
    return mesh
  }
}

export function castle(scene:T.Scene) {
  const ox=X(1095),oz=Z(501),oy=height(ox,oz)
  const root=new T.Group()
  root.name='Ravenloft citadel'
  root.position.set(ox,oy,oz)
  scene.add(root)

  const rough=new Batch(4.5), trim=new Batch(3.2), details=new Batch(3.5)
  const tiles=new Batch(5.5), glass=new Batch(1,true), light=new Batch(1,true)
  const dark=new T.Color(0x171b1d)
  const blood=new T.Color(0x291e1d)
  let seed=227366
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const warm=()=>new T.Color().setRGB(1.7+random()*.8,.58+random()*.23,.105+random()*.08)
  const block=(s:Mason,w:number,d:number,lo:number,hi:number)=>{
    solid(ox+s.x,oz+s.z,w/2,d/2,oy+lo,oy+hi,s.a)
  }
  function box(s:Mason,w:number,d:number,l:number,h:number,g=.7,m=rough,hit=false,ao=.08){
    const p0=pt(s,-w/2,l,d/2),p1=pt(s,w/2,l,d/2),p2=pt(s,w/2,l,-d/2),p3=pt(s,-w/2,l,-d/2)
    const q0=point(p0.x,h,p0.z),q1=point(p1.x,h,p1.z),q2=point(p2.x,h,p2.z),q3=point(p3.x,h,p3.z)
    m.quad(p0,p1,q1,q0,g,ao)
    m.quad(p1,p2,q2,q1,g,ao)
    m.quad(p2,p3,q3,q2,g,ao)
    m.quad(p3,p0,q0,q3,g,ao)
    m.quad(q0,q1,q2,q3,g)
    if(l>.08)m.quad(p3,p2,p1,p0,g*.36)
    if(hit)block(s,w,d,l,h)
  }
  function ring(s:Mason,r:number,t:number,l:number,h:number,n:number,g:number,m=rough,ao=.1,cap=false){
    for(let i=0;i<n;i++){
      const a=TAU*(i-.5)/n,b=TAU*(i+.5)/n
      const A=pt(s,sin(a)*r,l,cos(a)*r), B=pt(s,sin(b)*r,l,cos(b)*r)
      const C=pt(s,sin(b)*t,h,cos(b)*t), D=pt(s,sin(a)*t,h,cos(a)*t)
      m.quad(A,B,C,D,g,ao)
      if(cap){
        const Q=point(s.x,h,s.z)
        m.quad(D,C,Q,Q,g)
      }
    }
  }
  function beam(a:Point,b:Point,r:number,g:number,m=trim,n=4){
    const dir=b.clone().sub(a).normalize()
    const x=point(0,0,1)
    if(Math.abs(x.dot(dir))>.9)x.set(0,1,0)
    x.cross(dir).normalize().multiplyScalar(r)
    const y=dir.clone().cross(x)
    const corner=(p:Point,i:number)=>p.clone().addScaledVector(x,cos(TAU*i/n)).addScaledVector(y,sin(TAU*i/n))
    for(let j=0;j<n;j++)m.quad(corner(a,j),corner(a,j+1),corner(b,j+1),corner(b,j),g)
  }
  function inset(s:Mason,w:number,lo:number,hi:number,tint:T.Color,mat:Batch=glass){
    const p=(x:number,y:number)=>pt(s,x,y,0)
    const r=w*.5, spring=hi-r*1.35
    mat.quad(p(-r,lo),p(r,lo),p(r,spring),p(-r,spring),tint)
    mat.quad(p(-r,spring),p(r,spring),p(.74*r,spring+.68*r),p(-.74*r,spring+.68*r),tint)
    mat.quad(p(-.74*r,spring+.68*r),p(.74*r,spring+.68*r),p(0,hi),p(0,hi),tint)
  }
  const coronas:Point[]=[]
  function windowAt(s:Mason,w:number,lo:number,h:number,isLit=false,ornate=false){
    const hi=lo+h
    inset(step(s,0,.033),w+.16,lo-.11,hi+.14,dark)
    if(isLit || ornate)inset(step(s,0,.065),w*.82,lo+.18,hi-.22,isLit?warm():new T.Color(0x262b30),isLit?light:glass)
    box(step(s,0,.08),w+.6,.49,lo-.32,lo-.12,.94,details)
    if(isLit){
      coronas.push(pt(s,0,lo+h*.57,.53))
      // Muntins silhouette against candlelight. A recessed strip of
      // coloured glass under each sill catches light from inside.
      for(let y=lo+1.24;y<hi-w*.54;y+=1.36)box(step(s,0,.13),w*.85,.09,y,y+.074,.16,details)
      if(w>1&&w<1.6)box(step(s,0,.144),.069,.107,lo,hi-.22,.21,details)
      const flame=new T.Color().setRGB(.49,.118,.023)
      light.quad(pt(s,-w*.49,lo-.11,.28),pt(s,w*.49,lo-.11,.28),
       pt(s,w*.42,lo+.21,.066),pt(s,-w*.42,lo+.21,.066),flame)
    }
    if(w<1.6&&!ornate)return
    const r=w*.5, spring=hi-1.35*r
    box(step(s,0,.104),.11,.16,lo,spring+.62*r,.48,details)
    for(const sign of [-1,1]){
      const x=sign*(r+.18)
      box(step(s,x,.075),.21,.32,lo,spring,.91,details)
      const a=pt(s,x,spring,.14),b=pt(s,.74*x,spring+.76*r,.14)
      beam(a,b,.17,.97,details)
      beam(b,pt(s,0,hi+.27,.14),.17,.97,details)
    }
    if(ornate){
      for(let y=lo+1.6;y<spring;y+=1.9)box(step(s,0,.1),w,.16,y,y+.09,.38,details)
      for(const sign of [-1,1])box(step(s,sign*w*.27,.12),.09,.2,lo,spring,.38,details)
    }
  }

  // Polygonal arch intrados. Negative space remains traversable all the
  // way through, including the bridge arches high above the ravine.
  function arch(s:Mason,w:number,d:number,base:number,crown:number,top:number,g=.82,m=rough){
    const side=(x:number,y:number,z:number)=>pt(s,x,y,z*d/2)
    const n=14
    const under=(x:number)=>base+(crown-base)*Math.sqrt(Math.max(0,1-Math.pow(Math.abs(x)*2/w,1.58)))
    for(let i=0;i<n;i++){
      const a=w*(i/n-.5), b=w*((i+1)/n-.5)
      const y0=under(a), y1=under(b)
      for(const sign of [-1,1]){
        const A=side(a,y0,sign),B=side(b,y1,sign),C=side(b,top,sign),D=side(a,top,sign)
        if(sign>0)m.quad(A,B,C,D,g,.37)
        else m.quad(B,A,D,C,g,.37)
        const rib=(x:number,y:number)=>side(x,y,sign*(1+.18/d))
        const rise=.22+w*.027
        details.quad(rib(a,y0),rib(b,y1),rib(b,y1+rise),rib(a,y0+rise),g*(i%2?.94:1.28))
      }
      m.quad(side(a,y0,-1),side(b,y1,-1),side(b,y1,1),side(a,y0,1),g*.38)
    }
    m.quad(side(-w/2,top,1),side(w/2,top,1),side(w/2,top,-1),side(-w/2,top,-1),g)
    const strips=w>14?8:4
    for(let i=0;i<strips;i++){
      const x=w*((i+.5)/strips-.5)
      block(step(s,x,0),w/strips,d,under(x),top)
    }
  }
  function entryWall(s:Mason,w:number,d:number,h:number,aperture:number,crown:number){
    for(const sign of [-1,1])box(step(s,sign*(w+aperture)/4,0),(w-aperture)/2,d,.02,h,.77,rough,true,.4)
    arch(s,aperture,d,crown-aperture*.61,crown,h)
    box(s,w+.5,d+.7,h,h+.5,.98,trim)
    for(const sign of [-1,1]){
      const pillar=step(s,sign*(aperture/2+.63),d/2+.24)
      box(pillar,1.2,1.2,0,crown-aperture*.61,.91,trim)
      box(pillar,1.7,1.6,crown-aperture*.61-.39,crown-aperture*.61+.11,1.12,trim)
    }
  }
  function flag(s:Mason,h:number,l:number){
    beam(pt(s,0,h,0),pt(s,0,h+l,0),.156,.26)
    const o=step(s,0,0,-.35)
    for(let j=0;j<5;j++){
      const tail=(n:number,v:number)=>pt(o,n*l*.26,h+l*(.94-v*.236+.026*sin(n*2)-.024*n),.34*sin(n))
      glass.quad(tail(j,1),tail(j+1,j===4?.5:1),tail(j+1,0),tail(j,0),blood)
    }
  }

  function spire(s:Mason,r:number,h:number,rise:number,n:number,finial=true){
    ring(s,r*.88,r,h-.62,h,n,.25,trim)
    ring(s,r,r*.79,h,h+rise*.112,n,.56,tiles)
    ring(s,r*.79,r*.145,h+rise*.112,h+rise*.85,n,.66,tiles,.22)
    ring(s,r*.145,r*.163,h+rise*.85,h+rise*.87,n,.38,trim)
    ring(s,r*.163,.046,h+rise*.87,h+rise,n,.58,tiles)
    if(finial){
      ring(s,.16,.075,h+rise-.3,h+rise+3.4,6,.29,trim)
      ring(s,.025,.51,h+rise+.12,h+rise+.85,6,.76,trim)
      ring(s,.51,.015,h+rise+.85,h+rise+1.46,6,.75,trim)
      if(r>4)block(s,2*r*.76,2*r*.76,h,h+rise*.43)
    }
  }
  function turret(s:Mason,lo:number,top:number,r:number,rise:number) {
    ring(s,r*.12,r,lo-r*1.43,lo,8,.74,rough,.44)
    ring(s,r,r,lo,top,8,.82,rough,.28)
    ring(s,r,r*1.19,top-.9,top,8,1,trim)
    for(let j=0;j<8;j+=2)windowAt(polar(s,j*PI/4,r*cos(PI/8)),r*.39,top-4,2.38,random()<.11)
    spire(s,r*1.28,top,rise,8,false)
  }
  // Hewn raven waterspouts project past the eaves; the upper wings support
  // the channel, with a notched beak over the drop.
  function spout(s:Mason,y:number){
    const bill=step(s,0,2.52)
    beam(pt(s,0,y-.74,-.31),pt(s,0,y-.11,2.61),.38,.54,details,5)
    ring(bill,.36,.48,y-.33,y+.35,6,.83,details)
    ring(bill,.49,.11,y+.35,y+.65,6,.72,details)
    const a=pt(bill,-.33,y+.31,.28),b=pt(bill,.33,y+.31,.28)
    const nib=pt(bill,0,y+.04,1.08)
    details.quad(a,b,nib,nib,.71)
    for(const k of [-1,1]){
      const elbow=pt(s,.65*k,y+1.23,.43),neck=pt(s,.35*k,y+.08,2.52)
      details.quad(pt(s,.18*k,y-.38,.05),pt(s,.46*k,y-.29,1.5),neck,elbow,.67)
      beam(neck,elbow,.088,.93,details)
      beam(pt(s,.27*k,y+.21,2.7),nib,.13,.48,details)
      beam(pt(s,.31*k,y+.19,2.58),pt(s,.41*k,y+.79,2.22),.138,.65,details)
    }
  }
  function balcony(s:Mason,y:number,w:number){
    box(step(s,0,.91),w,2.22,y-.52,y,.84,trim,true)
    box(step(s,0,2.02),w+.18,.31,y+1.05,y+1.29,.99,trim)
    for(const k of [-1,1]){
      beam(pt(s,.35*k*w,y-2.7,-.12),pt(s,.35*k*w,y-.38,1.92),.48,.78,trim)
      box(step(s,.49*k*w,1.01),.31,2.14,y+1.05,y+1.29,.95,trim)
      for(let j=0;j<4;j++)box(step(s,.49*k*w,j*.53),.14,.14,y,y+1.11,.48,details)
    }
    const n=Math.ceil(w/.46)
    for(let i=0;i<=n;i++)box(step(s,(i/n-.5)*w,2.02),.154,.154,y,y+1.11,.66,details)
  }
  // The Lantern and the eastern watchtower: a two-level octagonal belfry,
  // articulated masonry drum, louvred lancets and individual lead seams.
  // Smaller spires are supported by projecting corbels below the eaves.
  function pinnacle(s:Mason,lo:number,top:number,r:number,rise:number){
    ring(s,.13*r,r*1.05,lo-r*1.9,lo,8,.74,rough,.24)
    ring(s,r,r,lo,top,8,.82,rough,.42)
    ring(s,r*1.16,r*1.16,lo-.25,lo+.44,8,1.37,trim)
    ring(s,r*1.04,r*1.35,top-.73,top,8,1.04,trim)
    const wh=Math.min((top-lo)*.76,6.1)
    for(let i=0;i<8;i+=2){
      const o=polar(s,i*PI/4,r*cos(PI/8))
      inset(step(o,0,.082),r*.56,top-.91-wh,top-.91,dark)
    }
    ring(s,r*1.4,r*.96,top,top+rise*.14,8,.58,tiles)
    ring(s,r*.96,r*.116,top+rise*.14,top+rise,8,.88,tiles,.39)
    ring(s,.31,.019,top+rise-.28,top+rise+2.67,5,.44,trim)
    ring(s,.36,.19,top+rise+.4,top+rise+.92,5,1.21,trim)
    if(r>1.3)block(s,1.69*r,1.69*r,lo,top+rise*.31)
  }
  function steeple(s:Mason,r:number,h:number,rise:number,high:boolean){
    const shoulder=h+rise*.077
    const cap=h+rise*(high?.31:.28)
    const width=r*(high?.716:.65)
    const eave=width*1.19
    const head=h+rise
    const lantern=step(s,0,0,PI/8)
    ring(s,r*1.19,width*.9,h-.19,shoulder,12,.54,tiles,.64)
    ring(lantern,width*1.12,width,shoulder-1.6,shoulder,8,.99,rough,.39)
    ring(lantern,width,width,shoulder,cap,8,1.28,rough,.46)
    ring(lantern,width*1.12,width*1.125,shoulder-.37,shoulder+.31,8,1.22,trim)
    ring(lantern,width*1.04,width*1.13,cap-1.56,cap-.27,8,1.12,trim,.42)
    ring(lantern,width*1.12,eave,cap-.36,cap,8,.42,trim)
    ring(lantern,eave,eave*.72,cap,cap+rise*.091,8,.71,tiles,.37)
    ring(lantern,eave*.72,eave*.19,cap+rise*.091,head-5.8,8,.89,tiles,.38)
    ring(lantern,eave*.19,eave*.227,head-5.8,head-5.12,8,.89,rough)
    ring(lantern,eave*.227,.09,head-5.12,head+1,8,.65,tiles)
    ring(s,.46,.075,head-.46,head+6.6,6,.47,trim)
    ring(s,.71,.24,head+.3,head+1.53,6,1.32,trim)
    for(let i=0;i<8;i++){
      const a=i*PI/4
      const w=polar(lantern,a,width*cos(PI/8))
      for(const sign of [-1,1]){
        const lancet=step(w,sign*.15*width,0)
        windowAt(lancet,width*.206,shoulder+.71,cap-shoulder-2.27,i===0&&sign===1&&high)
      }
      const rib=polar(lantern,a+PI/8,width)
      box(rib,.84,1.27,shoulder-1.1,cap+1.71,1.27,trim)
      const u=polar(lantern,a+PI/8,eave)
      const mid=polar(lantern,a+PI/8,eave*.72)
      const highRib=polar(lantern,a+PI/8,eave*.19)
      beam(pt(u,0,cap,0),pt(mid,0,cap+rise*.091,0),.32,1.26,trim)
      beam(pt(mid,0,cap+rise*.091,0),pt(highRib,0,head-5.8,0),.245,1.24,trim)
      if(i%2===0){
        const p=polar(lantern,a+PI/8,r*.995)
        pinnacle(p,h-5.72,cap-.54,r*.155,rise*.309)
        beam(pt(p,0,cap-2,0),pt(rib,0,cap+1,0),.71,1.22,trim)
        if(high){
          const q=polar(lantern,a+PI/8,eave*.64)
          pinnacle(q,cap+rise*.176,cap+rise*.262,r*.071,rise*.163)
        }
      } else {
        const q=polar(lantern,a+PI/8,r*1.064)
        pinnacle(q,h-4.9,shoulder+1.87,r*.114,rise*.241)
      }
    }
    block(s,r*1.62,r*1.62,h,cap+.64)
    block(s,r,r,cap+.5,cap+rise*.25)
    block(s,r*.47,r*.47,cap+rise*.25,head-3.1)
  }

  // Stone-gabled louvres on the simpler bartizan roofs. Each projection
  // extends into the roof slope rather than floating off its surface.
  function louvers(s:Mason,r:number,h:number,rise:number,n:number){
    for(let i=0;i<n;i++){
      const angle=TAU*i/n
      const p=polar(s,angle+PI/n,r*1.237)
      const b=pt(p,0,h,0)
      const half=pt(p,0,h+rise*.112,-.21*r*1.237)
      const peak=pt(p,0,h+rise*.85,-.855*r*1.237)
      beam(b,half,.219,1.05,trim)
      beam(half,peak,.171,1.11,trim)
      if(i%2!==0)continue
      const width=r*.312,lo=h+rise*.093,hi=h+rise*.325
      const m=polar(s,angle,r*1.005)
      const base=step(m,0,-r*.188)
      box(base,width,r*.376,lo,hi,.72,trim,false,.54)
      windowAt(m,width*.53,lo+.37,hi-lo-.95,false)
      const k=pt(m,0,hi+rise*.145,.29)
      const t=pt(m,0,hi+rise*.145,-r*.59)
      const a=pt(m,-width*.59,hi,.29),d=pt(m,width*.59,hi,.29)
      trim.quad(a,d,k,k,.94)
      tiles.quad(a,k,t,pt(m,-width*.59,hi,-r*.59),.74)
      tiles.quad(d,k,t,pt(m,width*.59,hi,-r*.59),.74)
      beam(a,k,.18,1.33,trim)
      beam(d,k,.18,1.33,trim)
      ring(m,.22,.022,hi+rise*.145-.45,hi+rise*.145+2.8,5,.59,trim)
    }
  }
  function tower(s:Mason,r:number,h:number,rise:number,n=12,crown=false,base=-5){
    const R=r*cos(PI/n),scale=.69+random()*.28
    const lantern=h>100||s.x===86||s.x===-40
    const shoe=Math.min(9,h*.19)
    ring(s,r*1.19,r,base,shoe,n,scale,rough,.59)
    ring(s,r,r,shoe,h-4,n,scale,rough,.28)
    ring(s,r*1.06,r*1.02,shoe-.3,shoe+.56,n,.91,trim)
    ring(s,r,r*1.133,h-4,h-2,n,1,rough,.64)
    ring(s,r*1.133,r*1.133,h-2,h-.52,n,.75)
    ring(s,r*1.16,r*1.16,h-.52,h,n,1,rough,.2,true)
    for(let i=0;i<n;i++){
      const a=i*TAU/n
      const side=polar(s,a,R)
      if(i%2===0||crown){
        const top=h-6
        const w=Math.min(r*.205,2.65),wh=Math.min(8,h*.14)
        windowAt(side,w,top-wh,wh,random()<(crown?.44:.21))
        for(let l=top-wh-11;l>9.6;l-=11.5)windowAt(side,Math.min(w*.71,1.46),l,4.7,random()<.113)
      } else {
        for(let l=h-10;l>10;l-=14)inset(step(side,0,.152),.54,l-3,l,dark)
      }
      for(const j of [-.25,.25]){
        const corbel=polar(s,a+j*TAU/n,R*1.064)
        box(corbel,.46,.88,h-4.1,h-1.8,.8,details)
      }
      if(!rise){
        for(const j of [-.32,.19])box(polar(s,a+j*TAU/n,R*1.085),TAU*r/n*.32,1,h,h+1.86,.8,trim)
      }
      if(crown || (r>9 && i%4===0)) spout(side,h-3.34)
      if(r>=10 && i%4===0 && h>38 && rise>0)balcony(side,h-6-Math.min(8,h*.14)-.17,4.14)
      if(crown){
        const rib=polar(s,a+PI/n,r-.12)
        box(rib,.92,1.12,shoe,h-3,.93,trim,false,.49)
        if(!lantern&&i%3===0)turret(polar(s,a,r*1.09),h-10,h+6.7,1.64,12.4)
      } else if(rise>0 && r>=8 && i%2===0){
        const shaft=polar(s,a+PI/n,r+.18)
        box(shaft,1.09,1.61,shoe,h-2.21,1.07,trim,false,.49)
        box(shaft,1.42,1.88,h-5.24,h-4.76,1.35,trim)
        if(!lantern && i%4===0){
          const p=polar(s,a+PI/n,r*1.112)
          pinnacle(p,h-7,h+rise*.142,r*.15,rise*.41)
        }
      }
    }
    for(let l=h-(crown?16:13);l>shoe+6;l-=22){
      ring(s,r*1.042,r*1.02,l,l+.7,n,.99,trim)
    }
    if(rise>0){
      if(lantern)steeple(s,r,h,rise,h>100)
      else{
        spire(s,r*1.24,h,rise,n)
        louvers(s,r,h,rise,n)
      }
      if(h>100 || s.x===-27)flag(s,h+rise+1,7)
    }else flag(s,h,8)
    block(s,r*1.73,r*1.73,base,h)
    block(at(s.x,s.z,s.a+PI/4),r*1.73,r*1.73,base,h)
  }

  function rose(s:Mason,h:number,r:number){
    const c=pt(s,0,h,.08)
    const jewel=(a:number,len:number,depth:number)=>pt(s,cos(a)*len*r,h+sin(a)*len*r,depth)
    const hues=[0x772921,0x76513a,0x533536,0x875626,0x283e51,0x9d5429]
    for(let i=0;i<24;i++){
      const a=i*TAU/24,b=(i+1)*TAU/24
      const color=new T.Color(hues[i%hues.length]).multiplyScalar(1.7)
      light.quad(jewel(a,1,.08),jewel(b,1,.08),c,c,color)
      beam(jewel(a,1.04,.23),jewel(b,1.04,.23),.21,1.2,details)
      beam(jewel(a,.247,.17),jewel(b,.247,.17),.092,.7,details)
      if(i%2===0)beam(jewel(a,.247,.17),jewel(a,1,.17),.095,.69,details)
      beam(jewel(a,.65+(i%2)*.34,.16),jewel(b,.65+((i+1)%2)*.34,.16),.071,.55,details)
    }
  }

  // Gable roofs, dormers, woodwork and buttress arches.
  function pitched(s:Mason,length:number,depth:number,h:number,rise:number){
    const half=depth*.5, end=length*.5, v=h+rise
    for(const sign of [-1,1]){
      const wall=step(s,end*sign,0,sign*PI/2)
      const ridge=pt(wall,0,v,0)
      rough.quad(pt(wall,-half,h,0),pt(wall,half,h,0),ridge,ridge,.65,.3)
      const d=half+.98
      const rk=step(s,0,0,sign<0?PI:0)
      const A=pt(rk,-end-.55,h-.55,d),B=pt(rk,end+.55,h-.55,d)
      const C=pt(rk,end+.55,v,0),D=pt(rk,-end-.55,v,0)
      tiles.quad(A,B,C,D,.62,.32)
      beam(A,B,.52,.33)
      beam(B,C,.48,.46)
      beam(D,A,.48,.46)
      for(let x=-end+4;x<end-2;x+=5.5)beam(pt(rk,x,h-.55,d),pt(rk,x,v,0),.14,.42,details)
      for(let x=-end+6;x<end-4;x+=9.1){
        const dormer=step(rk,x,d*.8)
        box(dormer,1.95,1.2,h+rise*.11,h+rise*.26,.56,trim)
        inset(step(dormer,0,.62),.82,h+rise*.16,h+rise*.252,dark)
        const P=pt(dormer,0,h+rise*.35,.72)
        tiles.quad(pt(dormer,-1.16,h+rise*.26,.72),pt(dormer,1.16,h+rise*.26,.72),P,P,.45)
        for(const side of [-1,1]){
          const A=pt(dormer,0,h+rise*.35,-d*.38)
          tiles.quad(pt(dormer,side*1.16,h+rise*.26,.72),pt(dormer,side*1.16,h+rise*.26,-d*.38),A,P,.75)
        }
      }
    }
    beam(pt(s,-end-.83,v,0),pt(s,end+.83,v,0),.4,.51)
    for(const sign of [-1,1]){
      const lead=step(s,sign*end,0)
      ring(lead,.56,.14,v-2,v+3.45,6,.74,trim)
      ring(lead,.61,.05,v+2.31,v+5.73,6,.55,trim)
    }
    if(rise>13)for(let x=-end+3;x<end-2;x+=4.71){
      const seam=step(s,x,0)
      ring(seam,.29,.035,v-.47,v+1.88,5,.56,trim)
    }
    for(let j=0;j<7;j++){
      const d=depth*(1-j/7)
      block(s,length,d,h+rise*j/7,h+rise*(j+1)/7)
    }
  }
  function buttress(s:Mason,h:number){
    const p=step(s,0,5)
    box(p,1.88,2.1,0,h*.54,.76,rough,true,.55)
    box(p,2.3,2.56,h*.54,h*.54+.78,1.02,trim)
    box(p,1.22,1.43,h*.53,h*.73,.82,trim)
    spire(step(p,0,0,PI/4),1.27,h*.73,5.4,4,false)
    const a=pt(s,0,h*.77,0),b=pt(s,0,h*.72,2.8),c=pt(s,0,h*.57,4.87)
    beam(a,b,.98,.93)
    beam(b,c,.98,.88)
    beam(pt(s,0,h*.79,0),pt(p,0,h*.61,0),.37,1.11)
    box(s,1.42,1.52,0,h+.5,.89,rough,false,.47)
    box(s,2.1,1.86,h+.5,h+1,.98,trim)
    spire(step(s,0,0,PI/4),1.38,h+1,7.16,4,false)
  }

  const torches:Point[]=[]
  function lantern(s:Mason,y:number,h=.92){
    const fire=step(s,0,.4)
    for(let j=0;j<4;j++){
      const p=polar(fire,j*PI/2,.27)
      light.quad(pt(p,-.258,y,0),pt(p,.258,y,0),pt(p,.258,y+h,0),pt(p,-.258,y+h,0),new T.Color().setRGB(4,1.13,.14))
      box(step(p,-.255,0),.055,.052,y,y+h,.05,details)
    }
    ring(fire,.38,.08,y+h,y+h+.46,6,.22,details)
    ring(fire,.11,.4,y-.37,y,6,.2,details)
    beam(pt(s,0,y-.45,-.14),pt(s,0,y-.26,.41),.064,.24,details)
    torches.push(pt(s,0,y+h*.38,1.04))
  }

  // A pair of independently accessible, east-west oriented vaulted rooms.
  function nave(s:Mason,length:number,d:number,h:number,rise:number,chapel=false){
    const end=length/2, half=d/2, bays=chapel?7:5, dx=length/bays
    box(s,length,d,-1,.27,.39,rough,true)
    for(const sign of [-1,1]){
      const side=step(s,0,sign*half,sign<0?PI:0)
      box(side,length,1.44,.05,h,.77,rough,true,.44)
      for(const y of [2.4,h*.3,h-1])box(side,length+.45,1.94,y,y+.53,1.12,trim)
      for(let i=0;i<bays;i++){
        const win=step(side,-end+(i+.5)*dx,.723)
        windowAt(win,3.8,h*.36,h*.5,chapel?i%3!==1:i%4===0,true)
        windowAt(step(win,0,-1.45,PI),3.7,h*.36,h*.5,i%3===0,true)
        if( !chapel )windowAt(win,1.69,3.72,4.25,i%3===2)
        const strut=step(side,-end+i*dx,.83)
        if( chapel )buttress(strut,h)
        else box(strut,1.12,.98,.18,h+.3,.89,trim,false,.45)
      }
      const front=step(s,sign*end,0,sign*PI/2)
      if(!chapel||sign===-1){
        entryWall(front,d,1.62,h,chapel?7.2:10.8,chapel?13.5:15.5)
        for(const j of [-1,1])lantern(step(front,j*(chapel?5.36:7.09),.93),4.4)
      }else{
        box(front,d,1.64,.12,h,.7,rough,true)
        for(const j of [-1,0,1]){
          windowAt(step(front,j*4.8,.85),2.88,4,11,true,true)
          windowAt(step(front,j*4.8,-.85,PI),2.88,4,11,true,true)
        }
      }
      rose(step(front,0,.84),h-6.64,4.72)
      rose(step(front,0,-.84,PI),h-6.64,4.72)
      for(const j of [-1,1])turret(step(front,j*(half-.24),.83),h-5.8,h+3.45,1.72,9.3)
    }
    pitched(s,length+1.58,d+1.45,h,rise)
    const spireBase=step(s,6,0)
    ring(spireBase,1.89,1.66,h+rise-4,h+rise+3.4,8,.74,trim)
    spire(spireBase,2.36,h+rise+3.38,chapel?13.58:7.73,8)
    // Interior rib vaults. Stone ribs give way to a dark oak ceiling.
    for(let i=0;i<=bays;i++){
      const p=step(s,-end+i*dx,0)
      for(const sign of [-1,1]){
        const col=step(p,0,sign*(half-1.42),sign<0?0:PI)
        ring(col,.88,.69,.26,h*.57,8,.46,trim)
        ring(col,1.18,.88,.26,2.3,8,.63,trim)
        ring(col,.79,1.32,h*.56,h*.585,8,.8,trim)
        if(i>0&&i<bays)lantern(step(col,0,.83),4.62,.65)
        for(const j of [-1,1]){
          if((i===0&&j<0)||(i===bays&&j>0))continue
          const a=pt(p,0,h*.57,sign*(half-1.42)),b=pt(p,j*dx*.24,h*.818,sign*half*.67)
          beam(a,b,.54,.67)
          beam(b,pt(p,j*dx*.5,h-.72,0),.54,.66)
          const seat=step(p,j*dx*.5,sign*half*.58)
          if( chapel && i>0 ){
            box(seat,1.12,half*.48,.86,1.08,.24,trim)
            box(step(seat,-.52,0),.19,half*.48,.4,1.72,.23,trim)
          }
        }
      }
    }
    box(s,length,d-.4,h-.61,h-.16,.16,trim,true)
    if(chapel) {
      const altar=step(s,end-5,0)
      box(altar,6.6,13,.27,.89,.76,trim,true)
      box(altar,2.6,6,.89,2.45,.82,trim,true)
      box(altar,3.2,6.58,2.4,2.82,1.13,trim)
      for(const j of [-1,1])lantern(step(altar,0,j*2.99),3.13)
    }
  }

  // Perimeter masonry. Sections follow the irregular contour of the bluff.
  const bastions:[number,number,number,number,number][]=[
    [-85,-14.5,8.52,35,23],[-68,-54,11.4,45,22],[-19,-84,13,39,0],
    [52,-69,11.1,53,24],[86,-25,12.9,62.2,37.5],[81,29,10.5,37,0],
    [48,70,10.2,44,32],[-12,84,11,30,0],[-66,53,12.66,47.5,25],[-85,14.5,8.52,35,23]
  ]
  function curtain(a:Mason,b:Mason,h:number){
    const w=Math.hypot(a.x-b.x,a.z-b.z),d=4.8
    const s=at((a.x+b.x)/2,(a.z+b.z)/2,Math.atan2(a.z-b.z,b.x-a.x))
    box(s,w,d,-5,h,.79,rough,true,.68)
    box(s,w,d+.82,h-2.67,h-2.24,1.07,trim)
    // Outer faces lie to the left of the polygon's clockwise traversal.
    const e=step(s,0,-2.16,PI)
    box(e,w,1.43,h-.42,h+1.31,.88,rough)
    const n=Math.floor(w/3.3)
    for(let i=0;i<n;i++){
      const p=step(e,w*((i+.5)/n-.5),0)
      box(p,1.94,1.39,h+1.29,h+2.99-.38*random(),.97,trim)
      for(const j of [-.67,.67])box(step(p,j,.56),.48,.93,h-2.37,h-.24,.84,details)
      if(i%3===0){
        box(step(p,0,1.27),1.91,2.5,-8,h-3.68,.74,trim,false,.55)
        box(step(p,0,1.27),2.29,2.76,h-4,h-3.39,.9,trim)
      }
      if(i%3===1)inset(step(p,0,.346),.63,h-8,h-4.9,dark)
    }
  }
  for(let i=0;i<bastions.length;i++){
    const [x,z,r,h,rise]=bastions[i]
    const b=at(x,z)
    tower(b,r,h,rise,12,false,-10)
    if(i>0){
      const [x0,z0]=bastions[i-1]
      curtain(at(x0,z0),b,[0,16,19,21,23,17,14,13,13,15][i])
    }
  }
  const gate=at(-85,0,-PI/2)
  entryWall(gate,25.8,9.6,24,10.5,14.8)
  for(const sign of [-1,1]){
    lantern(step(gate,sign*6.09,5.61),5.9)
    windowAt(step(gate,sign*2.6,4.81),1.5,18,4,true)
  }
  pitched(step(gate,0,0),25.85,11,24.3,10.93)
  // Portcullis teeth just below the gatehouse vault.
  for(let j=-4;j<=4;j++)ring(step(gate,j,4.7),.018,.22,12.7-.18*j*j,14.99,4,.13,details)
  // Courtyard paving and the small monastic well.
  // Shared UV basis across paving triangles prevents seams at the centre.
  for(let i=0;i<18;i++){
    const a=pt(at(0,0,TAU*i/18),0,.1,84.4), b=pt(at(0,0,TAU*(i+1)/18),0,.1,84.4)
    const q=point(0,.1,0)
    rough.quad(a,b,q,q,.51)
    rough.uv.splice(-8,8,a.x/3,-a.z/3,b.x/3,-b.z/3,0,0,0,0)
  }
  const well=at(-5,17)
  ring(well,2.1,1.9,.1,1.54,16,.91,trim)
  ring(well,2.19,2.19,1.49,1.86,16,1.14,trim)
  for(const sign of [-1,1])box(step(well,sign*1.8,0),.32,.37,1.7,4.87,.23,trim)
  box(well,4.87,.43,4.63,4.98,.24,trim)
  block(well,4.1,4.1,.1,1.86)
  nave(at(-53.5,0),36,23,27,17)
  nave(at(36,25),49,20,29.3,18.3,true)

  // The north range forms a dense, uneven silhouette around the keep.
  function range(s:Mason,w:number,d:number,h:number,rise:number){
    box(s,w,d,-.5,h,.83,rough,true,.57)
    for(const sign of [-1,1]){
      const facade=step(s,0,d*.5*sign,sign<0?PI:0)
      const n=Math.floor(w/6)
      for(let i=0;i<n;i++){
        const p=step(facade,w*((i+.5)/n-.5),0)
        for(let l=h-10;l>=3;l-=10)windowAt(p,l>h-15?2.54:1.55,l,l>h-15?7:4.7,random()<.147)
        box(step(p,w*.5/n,0),.9,1.31,-.5,h,.88,trim,false,.51)
      }
      for(let j=h-11;j>3;j-=20)box(step(facade,0,.2),w,.91,j,j+.5,1.07,trim)
      box(facade,w,1.33,h-1.6,h-.37,.76,rough,false,.47)
      box(facade,w+.4,1.8,h-.37,h+.32,1.14,trim)
      for(let x=-w/2+6;x<w/2;x+=16){
        const vent=step(facade,x,-d*.34)
        const top=h+rise*(.83+random()*.39)
        box(vent,1.92,1.47,h+rise*.53,top,.64,trim)
        box(vent,2.52,1.89,top-.63,top,.37,trim)
      }
    }
    pitched(s,w,d,h,rise)
  }
  range(at(12,-34),56,29,71.4,28.6)
  range(at(-39,-42),29.5,23,39.3,18.3)
  range(at(55,-22,PI/2),52,17.4,32.1,14.61)
  tower(at(6,-41,PI/16),15.67,111.1,55.55,16,true)
  tower(at(39,-45),9.2,85.45,35,12,true)
  tower(at(37,-20),6.31,73.64,26.88,10)
  tower(at(-17,-20),7.3,61,24,10)
  tower(at(-27,-44),10.18,65.7,29.8,12)
  tower(at(-40,25),11.45,56.84,33.96,12,true)
  turret(at(-20,-38),51,71,3.8,13.3)

  // South walk. Broken vaults at the eastern end leave an open view of the
  // sky, while retaining a continuous path through the lower colonnade.
  for(let i=0;i<11;i++){
    const x=-42+8*i
    for(const z of [43,54]){
      const p=at(x,z)
      const h=i>=7?11.2:19.2
      box(p,1.72,1.62,0,h,.83,rough,true,.45)
      for(const y of [.15,5.94,10.52,h])box(p,2.26,2.12,y,y+.53,1.03,trim)
      if(i<10)arch(step(p,4,0),6.44,1.52,6.42,10.17,11.22)
      if(i<7)arch(step(p,4,0),6.39,1.46,14.54,18.47,19.65)
      if(i>=7){
        const remain=random()*3+.1
        box(step(p,0,.19),1.03,1.1,11.52,11.78+remain,.71,trim)
        for(let j=0;j<5;j++)box(step(p,1+random()*2,random()*2-1,random()*PI),.9,.61,.12,.19+random()*.68,.83,details)
      }
    }
  }
  box(at(-14,48.5),57.7,12.41,10.67,11.22,.71,rough,true)
  pitched(at(-14,48.5),57.7,13,19.6,6.94)
  // Stone viaduct and slatted drawbridge. Deck centreline follows the final
  // straight segment of Old Svalich Road.
  for(let i=0;i<4;i++){
    const x=-178+i*22,p=at(x,0)
    box(p,4.2,10.72,-244,-1,.81,rough,true,.63)
    for(const sign of [-1,1]){
      box(step(p,0,sign*4.85),5.4,2.24,-244,-10.07,.67,rough)
      box(step(p,0,sign*4.85),5.7,2.5,-11,-10.23,1.13,trim)
      const baluster=step(p,0,sign*4.53)
      box(baluster,1.69,1.74,0,2.65,.83,trim)
      box(baluster,2.03,2,2.61,2.92,1.12,trim)
      if(i===1||i===3)lantern(step(baluster,0,0),6.49)
    }
    if(i<3)arch(step(p,11,0),18.1,9.3,-17,-3.1,-.38)
  }
  box(at(-144.4,0),71.6,10.42,-1,.53,.88,rough,true)
  for(const sign of [-1,1]){
    box(at(-144.4,4.7*sign),71.65,1.03,.44,1.67,.82,rough,true)
    box(at(-144.4,4.7*sign),71.72,1.16,1.55,1.82,.94,trim)
    const z=4.48*sign
    beam(point(-109,1.13,z),point(-89,15,z),.183,.13)
    beam(point(-109,.19,z),point(-89,.19,z),.49,.21)
    for(let i=0;i<17;i++){
      const n=i/17
      const a=point(-109+n*20,1.13+n*13.87,z)
      beam(a,point(a.x+.58,a.y+.41,z),.24,.17,details)
    }
  }
  for(let i=0;i<50;i++)box(at(-108.5+i*.38,0),.369,9.16,.06,.47,.21+random()*.16,details)
  block(at(-99,0),20,9,0,.44)

  // Remnants of the older enclosure run up to the brink. The later curtain
  // is set back from this wall. Broken masonry and roots now fill the strip
  // of exposed ground between them.
  const ward=[
    [-109,-9],[-106,-40],[-76,-78],[-36,-100],[8,-111],[42,-102],
    [78,-79],[106,-45],[111,-14],[110,8],[98,54],[62,90],[22,108],
    [-19,111],[-56,91],[-79,72],[-100,43],[-109,9]
  ]
  for(let i=1;i<ward.length;i++){
    const [x0,z0]=ward[i-1],[x1,z1]=ward[i]
    const len=Math.hypot(x1-x0,z1-z0), hi=2.2+random()*2.9
    const s=at((x1+x0)*.5,(z1+z0)*.5,Math.atan2(z0-z1,x1-x0))
    box(s,len+.4,2.77,-11,hi,.72,rough,true,.72)
    box(s,len+.8,3.05,hi-.41,hi+.09,.95,trim)
    for(let k=0;k<len;k+=9.3){
      const shoe=step(s,k-len/2,-1.45)
      box(shoe,2.42,3.97,-14,hi-.73,.71,trim,false,.6)
      box(shoe,2.72,4.27,hi-1,hi-.5,.78,trim)
      for(let j=0;j<4;j++){
        const slab=step(shoe,3.51+random()*3,4.56+random()*4,random()*2)
        box(slab,.31+random()*1.7,.52+random(),-.19,.06+random()*.69,.32+random()*.38,details)
      }
    }
    if(i===7||i===11||i===15||i===3){
      const watch=at(x1,z1)
      ring(watch,5.3,4.31,-8,8.48,10,.79,rough,.57)
      ring(watch,4.63,4.66,8.37,9.24,10,.87,trim,.4,true)
      block(watch,8.64,8.64,-8,9.24)
      for(let k=0;k<12;k++)box(polar(watch,k*TAU/12,4),1.27,.92,9.23,10.8,.78,trim)
    }
  }
  function snag(s:Mason,h:number){
    const bend=step(s,-.6,.29), tip=step(bend,.71,-.26)
    beam(pt(s,0,-.17,0),pt(bend,0,.49*h,0),h*.045,.19,trim,5)
    beam(pt(bend,0,.49*h,0),pt(tip,0,.91*h,0),h*.031,.13,trim,5)
    for(let j=0;j<7;j++){
      const y=h*(.4+j*.071)
      const t=T.MathUtils.clamp((y/h-.49)/.42,0,1)
      const branch=step(bend,.71*t,-.26*t,j*2.35),claw=step(branch,.37,h*.141)
      const a=pt(claw,0,y+.97,0),b=pt(claw,.08,y+h*.28,h*.118)
      beam(pt(branch,0,y,0),a,.116,.13,details)
      beam(a,b,.074,.11,details)
      for(let k=0;k<4;k++){
        const twig=step(claw,(random()-.5)*h*.38,h*.25*random())
        beam(k%2===0?a:b,pt(twig,0,y+h*(.25+.29*random()),0),.043,.16,details,3)
      }
    }
    block(s,.57,.57,0,h*.75)
  }
  for(const [x,z,h] of [[-71,66,8],[-59,77,11],[-54,83,7],[21,91,12],[12,92,8],[58,69,9],[72,56,6],[97,-7,11],[95,-39,8],[61,-77,14],[57,-80,9],[13,-89,7],[-52,-75,11],[-96,-31,10]])snag(at(x,z,random()*PI),h)

  // Flood-battered buttress piers support the eastern curtain. The
  // vaulted openings face the valley rather than the enclosed courtyard.
  for(let i=3;i<9;i++){
    const [xa,za]=bastions[i],[xb,zb]=bastions[i-1]
    const len=Math.hypot(xa-xb,za-zb)
    const s=at((xa+xb)*.5,(za+zb)*.5,Math.atan2(za-zb,xb-xa))
    const count=Math.max(2,Math.floor((len-8)/12)),span=(len-8)/count
    for(let k=0;k<=count;k++){
      const pier=step(s,k*span-(len-8)*.5,11)
      box(pier,3.8,5.2,-17,9.3,.83,rough,true,.57)
      box(pier,4.23,5.72,8.94,9.66,1.08,trim)
      box(pier,2.52,3.51,9.64,13.21,1.15,rough)
      if(k%2===0)pinnacle(pier,12.77,15.57,1.29,5.6)
      beam(pt(pier,0,11.63,.69),pt(pier,0,16.9,-8.7),1.31,.91,trim)
      if(k<count)arch(step(pier,span*.5,0),span-3.59,2.5,2.41,7.44,8.92)
    }
  }
  // High vertical counterpoints, each growing out of an older bartizan.
  for(const [x,z,r,top,rise] of [[-60,47,3.16,62,27],[63,-48,3.8,78,32],[50,64,3.4,58,27],[-7,-55,4.18,102,39]]){
    const t=at(x,z)
    turret(t,22,top,r,rise)
    for(let j=25;j<top-12;j+=12){
      ring(t,r*1.08,r*1.08,j,j+.55,8,.95,trim)
      for(let i=0;i<8;i+=2)windowAt(polar(t,PI/4*i,r*cos(PI/8)),1.44,j+2,3.87,random()<.13)
    }
    block(t,r*1.69,r*1.69,23,top)
  }
  // Layers of weather-faded velvet hang from rods, split into long
  // streamers at the hem. A stitched pale chevron crosses each banner.
  const cloth=new Batch(1,true),lengths:number[]=[]
  function colours(s:Mason,w:number,top:number,len:number){
    const count=16
    beam(pt(s,-w*.68,top,.09),pt(s,w*.68,top,.09),.13,.34)
    for(const sign of [-1,1])beam(pt(s,sign*w*.56,top,.1),pt(s,sign*w*.56,top,-1.96),.11,.26)
    const thread=new T.Color(0x92653a),silk=new T.Color(0x591e23)
    for(let j=0;j<count;j++)for(let i=0;i<count;i++){
      const hem=j===count-1
      const stitch=i===1||i===count-2||j===1||j===6+Math.floor(Math.abs(i-7.5)*.51)
      const p=(u:number,v:number)=>{
        const x=u/count,h=v/count,y=top-h*len
        const reach=.17+.17*cos(x*23+h*2)+h*(.512+.23*sin(x*9+h*6))
        const drape=.58*x*x-.48*x
        lengths.push(h)
        return pt(s,(x-.5)*w+.37*h*h,y+drape+(hem&&v===count?(Math.abs(u-8)<2?1.9:random()*.72):0),reach)
      }
      const color=(stitch?thread:silk).clone().multiplyScalar((.76+.4*random())*(1.-.4*j/count)*(.86+.21*sin(i*.955)))
      cloth.quad(p(i,j+1),p(i+1,j+1),p(i+1,j),p(i,j),color)
    }
  }
  for(const side of [-1,1]){
    colours(at(-94.1,14.5*side,-PI/2),3.51,25,16)
    colours(at(-111.5,11.45*side,-PI/2),2.6,6.6,8.1)
    const stave=at(-111.5,side*11.45,-PI/2)
    for(const k of [-1,1])beam(pt(stave,k*1.51,-2,.23),pt(stave,k*1.51,7.42,.23),.14,.19)
    for(let j=0;j<4;j++){
      const p=at(-112-22*j,side*4.74)
      block(p,1.79,1.79,1.81,6.45)
      ring(p,.41,.27,2.6,5.41,6,.49,trim)
      ring(p,.68,.49,5.41,5.76,6,.88,trim)
      ring(p,.51,.01,5.76,6.44,6,.92,trim)
      if(j<3)for(let k=0;k<14;k++)box(step(p,-2.16-k*1.365,0),.68,1.21,.51,1.86,.94,details)
    }
  }
  for(const [x,z,a,r,h] of [[48,70,.52,10.2,38],[81,29,1.05,10.5,31],[86,-25,1.57,12.9,54],[-66,53,-.52,12.66,41]]){
    colours(polar(at(x,z),a,r+.97),4.4,h,24)
  }
  const breeze={value:new T.Vector2()}
  const banner=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  banner.onBeforeCompile=program=>{
    program.uniforms.breeze=breeze
    program.vertexShader='attribute float looseness; uniform vec2 breeze;\n'+program.vertexShader.replace('#include <begin_vertex>',`
       #include <begin_vertex>
       float r=breeze.x*2.7-position.y*.61+position.z*.48;
       transformed+=vec3(.69,.17,.48)*looseness*looseness*(.19+breeze.y)*(sin(r)+.38*sin(r*2.3+position.x*.8));
    `)
  }
  const curtains=cloth.finish(root,banner,'Banners')
  curtains.geometry.setAttribute('looseness',new T.Float32BufferAttribute(lengths,1))
  const tex=new T.TextureLoader()
  function load(name:string,norm=false){
    const t=tex.load('./castle/'+name+(norm?'-n':'')+'.webp')
    t.wrapS=t.wrapT=T.RepeatWrapping
    t.anisotropy=4
    if(!norm)t.colorSpace=T.SRGBColorSpace
    return t
  }
  function masonry(roof=false){
    const name=roof?'roof_slates_03':'castle_wall_slates'
    const mat=new T.MeshStandardMaterial({
      map:load(name), normalMap:load(name,true), normalScale:new T.Vector2(.75,.75),
      roughness:roof?.75:.94,metalness:roof?.09:.015,vertexColors:true,
      color:roof?0x8c9fb4:0xcbd1d7,side:T.DoubleSide
    })
    // Rain streaks, mineral deposits and soot break up the repeating stone
    // courses. These UVs are deliberately independent of the masonry tiling.
    mat.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 castlePos;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\n castlePos=position;')
      shader.fragmentShader='varying vec3 castlePos;\n'+shader.fragmentShader.replace(
        '#include <map_fragment>',`#include <map_fragment>
          vec2 weatherUV=vec2(dot(castlePos.xz,vec2(.242,.163)),castlePos.y*.022);
          float runoff=texture2D(map,weatherUV).g;
          float deposits=texture2D(map,weatherUV*.215+castlePos.yz*.015).r;
          diffuseColor.rgb*=clamp(.65+.67*runoff+.48*deposits,.62,1.23);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.06,.069,.043),.25*(1.-smoothstep(0.,11.,castlePos.y)));
        `)
    }
    return mat
  }
  const wall=masonry(),slate=masonry(true)
  const windows=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetUnits:-2,polygonOffsetFactor:-.6})
  const flames=windows.clone()
  flames.polygonOffsetUnits=-4
  rough.finish(root,wall,'Curtain walls')
  tiles.finish(root,slate,'Roofs')
  const mid=trim.finish(root,wall,'Defensive balconies and arcades')
  const near=details.finish(root,wall,'Moldings')
  const panes=glass.finish(root,windows,'Windows and standards')
  const burning=light.finish(root,flames,'Glows')
  // Soft falloff in damp air, rendered as depth-tested point sprites.
  // Lamp halos are mostly lost against the high overcast at midday.
  const mistGlow=new T.BufferGeometry().setFromPoints([...coronas,...torches])
  const glow=new T.Points(mistGlow,new T.ShaderMaterial({
    depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
      varying float strength;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(6100./max(4.,-p.z),1.,221.);
        strength=.9*(1.-smoothstep(302.,750.,-p.z));
      }`,
    fragmentShader:`
      varying float strength;
      void main(){
        float d=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(vec3(.71,.232,.057),strength*.47*exp(-d*5.)*(1.-smoothstep(.66,1.,d)));
      }`
  }))
  root.add(glow)
  const castleCenter=point(ox,oy+62,oz)
  // A single movable fire light serves all lanterns, with a smooth fade at
  // Voronoi boundaries and zero intensity outside the inner ward.
  const lamp=new T.PointLight(0xff9a41,0,13,2)
  root.add(lamp)
  return (f:Frame)=>{
    const dist=f.camera.position.distanceTo(castleCenter)
    breeze.value.set(f.time,f.wind)
    curtains.visible=dist<1000
    glow.visible=dist<810
    near.visible=dist<510+f.quality*85
    mid.visible=dist<1440+f.quality*180
    panes.visible=dist<1810+f.quality*180
    burning.visible=dist<3300
    wall.roughness=.92-.26*f.rain
    slate.roughness=.77-.36*f.rain
    const snow=f.snow
    slate.color.setRGB(.39+.55*snow,.47+.51*snow,.57+.42*snow)
    flames.color.setScalar(1+.045*Math.sin(f.time*4.7)+.032*Math.sin(f.time*14.3))
    lamp.intensity=0
    if(dist<260){
      const p=f.camera.position.clone().sub(root.position)
      let best=24,next=25
      for(const t of torches){
        const d=p.distanceTo(t)
        if(d<best){next=best;best=d;lamp.position.copy(t)}
        else if(d<next)next=d
      }
      lamp.intensity=47*flames.color.r*(1-T.MathUtils.smoothstep(best,8,24))*T.MathUtils.smoothstep(next-best,0,2)
    }
  }
}
