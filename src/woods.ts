import * as T from 'three'
import {X, Z, type Frame} from './geo'
import {height, clearance} from './land'
import {route, lengths, places} from './director'
import {soil} from './topography'
import {woodland} from './wood-mask'
import {rampartClearing} from './ramparts'
import {campCover} from './folk-sites'

const TAU=Math.PI*2, {sin,cos,min,max,sqrt,floor}=Math
const mask=Float32Array.from(woodland,(v:string)=>parseInt(v,16)/15)
function coverage(x:number,z:number){
  const u=max(0,min(190.99,x/68+95.5)), v=max(0,min(126.99,(z/8.5+492)*128/985-.5))
  const i=floor(u),j=floor(v),k=i+j*192,s=u-i,t=v-j
  const mapped=((1-s)*mask[k]+s*mask[k+1])*(1-t)+((1-s)*mask[k+192]+s*mask[k+193])*t
  // On the low slopes behind the Pillarstone, the relief hatching is stronger
  // than the forest ink. Cluster supporting firs below the bare ridgeline.
  const west=x-X(1052),north=z-Z(477)
  const saddle=west*west/895000+north*north/484000
  return saddle>1?mapped:max(mapped,min(1,(1-saddle)*2.1)*max(.08,1.29*stand(x*.007,z*.007)-.03))
}
const clearings=[
  [1095,501,132],[910,442,16],[359,272,18],[1208,608,148],[1200,589,50],[1428,540,17],
  [1047,605,45],[617,316,166],[157,291,114],[147,263,58],
  [772,389,45],[193,460,99],[111,602,50],[544,525,90],
  [497,445,60],[587,908,50],[611,296,22]
].map(([u,v,r])=>({x:X(u),z:Z(v),r}))
function hash(a:number,b:number) {
  let n=Math.imul(a,0x354b3ed3)^Math.imul(b,0x731bfe75)^0x69da5123
  n=Math.imul(n^(n>>>16),0x3e512fb7);return ((n^(n>>>15))>>>0)/4294967296
}
function generator(seed:number) {
  return ()=>((seed=(Math.imul(1664525,seed)+1013904223)|0)>>>0)/4294967296
}
function stand(x:number,z:number) {
  const i=floor(x),j=floor(z),s=x-i,t=z-j
  return ((1-s)*hash(i,j)+s*hash(i+1,j))*(1-t)+((1-s)*hash(i,j+1)+s*hash(i+1,j+1))*t
}
type Stem={x:number,y:number,z:number,h:number,id:number,shade:number,phase:number,priority:number}
let near:Stem[]=[]
export function hitTree(p:T.Vector3,radius:number) {
  let hit=false
  for(const t of near){
    if(p.y<t.y-radius || p.y>t.y+t.h+radius) continue
    const dx=p.x-t.x,dz=p.z-t.z
    const r=radius+.0135*t.h*(1-.82*max(0,(p.y-t.y)/t.h))
    const d2=dx*dx+dz*dz
    if(d2>=r*r)continue
    const scale=r/sqrt(max(d2,1e-8))
    p.x=t.x+(d2?dx*scale:r);p.z=t.z+dz*scale;hit=true
  }
  return hit
}
const TILE=108
// A small windthrow clearing above the brook. Keep an irregular rim of
// small trees below the camera while leaving room for the lateral boughs.
const gapLine=[[1408,544],[1405,547.8],[1401,556.6],[1398,560],[1395,561.4],[1390,561.6],[1386,561.4],[1384,562],[1382.9,564.5],[1382.6,567.6],[1382.9,573]]
 .map(([u,v])=>[X(u),Z(v)])
function inGap(x:number,z:number,h:number,broad:boolean){
 const r=1.6+min(5.3,h*(broad?.222:.147))
 for(let i=1;i<gapLine.length;i++){
    const [a,b]=gapLine[i-1],[c,d]=gapLine[i],dx=c-a,dz=d-b
    const t=min(1,max(0,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)))
    if((a+t*dx-x)**2+(b+t*dz-z)**2<r*r)return true
 }
 return false
}
// Reserve the projection of the camera corridor on the ground, indexed
// by small cells. A low branch can brush the edge of frame, never the lens.
type Passage={x:number,y:number,z:number,span?:{dx:number,dy:number,dz:number,inv:number}}
let flyways:Map<number,Passage[]>|undefined
function flyway(x:number,z:number,y:number,h:number,broad:boolean){
  if(!flyways){
    const map=flyways=new Map<number,Passage[]>()
    function add(p:Passage){
      const a=floor(p.x/24),b=floor(p.z/24)
      for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++){
        const key=i+2048*j
        if(!map.has(key))map.set(key,[])
        map.get(key)!.push(p)
      }
    }
    const camera=new T.PerspectiveCamera(),prev=new T.Vector3()
    // The short flights sweep the same path with their own smoothing.
    for(const id of [0,1,2,5,7,12,13])for(let n=0;n<=lengths[id]*20;n++){
      route(camera,id,n*.05)
      const p=camera.position
      add(p.clone())
      // Above the canopy the compressed tour can cross several crowns
      // between two rail samples. Also test the chord, split so that each
      // midpoint's 24 m neighbourhood covers both ends and the crown.
      if(id===13&&n&&p.distanceToSquared(prev)>9){
        const cuts=Math.ceil(p.distanceTo(prev)/12)
        const dx=(p.x-prev.x)/cuts,dy=(p.y-prev.y)/cuts,dz=(p.z-prev.z)/cuts
        const span={dx,dy,dz,inv:1/max(.0001,dx*dx+dz*dz)}
        for(let k=.5;k<cuts;k++)add({x:prev.x+k*dx,y:prev.y+k*dy,z:prev.z+k*dz,span})
      }
      prev.copy(p)
    }
    // A sightline through the old orchard to the manor. Keep low shrubs
    // and trees along both edges of the approach.
    for(const [u,v] of [[504,450.8],[502,451.1]])for(let k=0;k<12;k++){
      const t=k/12
      add(new T.Vector3(X(u+(497-u)*t),197+t,Z(v+(445-v)*t)))
    }
    for(const [,,u,v,y] of places)add(new T.Vector3(X(u),y,Z(v)))
  }
  const points=flyways.get(floor(x/24)+2048*floor(z/24))
  if(!points)return false
  for(const p of points){
    const dx=p.x-x,dz=p.z-z
    if(p.span){
      const s=p.span
      const t=max(-.5,min(.5,-(dx*s.dx+dz*s.dz)*s.inv))
      const altitude=p.y+t*s.dy-y
      // Let the lens graze the tapering tips. Oak crowns spread above
      // their trunk height while a spruce terminates in one thin shoot.
      if(altitude< -2||altitude>h*(broad?1.14:1)+.72)continue
      const width=broad?.38:max(.053,.302-.4*max(0,altitude/h-.38))
      const reach=.96+width*h
      if((dx+t*s.dx)**2+(dz+t*s.dz)**2<reach*reach)return true
      continue
    }
    if(p.y<y-3||p.y>y+h*1.12+2||dx*dx+dz*dz>400)continue
    const level=(p.y-y)/h
    const width=h*(broad?.388:.27)*max(.23,1-max(0,level-.37))
    const r=1.6+width
    if(dx*dx+dz*dz<r*r)return true
  }
  return false
}
// Smaller cohorts recolonise openings outside the primary colour mask.
// Bands of willow and alder hug water, dense spruce shoulders line forest
// tracks, scattered birch follow abandoned agricultural plots.
function regrowth(tx:number,tz:number,exclude:typeof clearings,stems:Stem[]){
 const r=generator((hash(tx+1287,tz-864)*4294967296)|0)
 const sx=tx*TILE,sz=tz*TILE
 for(let i=0;i<12;i++)for(let j=0;j<12;j++){
    const x=sx+9*(i+.06+.88*r()),z=sz+9*(j+.06+.88*r())
    const field=stand(x*.007+22,z*.007+7),grove=stand(x*.046,z*.046)
    const density=field*.67+grove*.33
    const inWood=coverage(x,z)
    if(inWood>.57&&r()>.33)continue
    if(exclude.some(c=>(x-c.x)**2+(z-c.z)**2<(c.r+1)**2))continue
    const margin=clearance(x,z)
    if(margin<2.1)continue
    const wet=soil.stream<31,edge=soil.road<15
    const eastern=x>X(1213)&&z>Z(488)&&z<Z(730)
    const threshold=wet?.37:edge?.48:eastern?.41:.55
    const chance=max(.014,min(.89,.18+2.9*(density-threshold)))+inWood*.31
    if(r()>chance)continue
    const y=height(x,z)
    if(y<3||y>516+field*95)continue
    if(Math.abs(height(x+2,z)-y)+Math.abs(height(x,z+2)-y)>2.7)continue
    const broad=r()<(wet?.43:.19)+.2*grove
    const id=broad?(r()<.36?4:r()<.44?6:r()<.71?5:7):floor(r()*4)
    const h=(broad?16:23)*(.38+grove*.49+r()*.55)*(y>420?max(.22,(610-y)/190):1)
    if(flyway(x,z,y,h,broad))continue
    stems.push({x,y:y-.25,z,h,id,shade:.79+.54*r(),phase:r(),priority:r()})
 }
}

function grow(tx:number,tz:number) {
  const stems:Stem[]=[], sx=tx*TILE,sz=tz*TILE
  const exclude=clearings.filter(c=>Math.abs(c.x-sx-TILE/2)<c.r+TILE/2 && Math.abs(c.z-sz-TILE/2)<c.r+TILE/2)
  const rand=generator(hash(tx,tz)*4294967296)
  // 18 x 18 jittered seed sites. A shared low frequency field produces cohorts of
  // the same age and related species. No two patches share a random sequence.
  for(let i=0;i<18;i++)for(let j=0;j<18;j++){
    const x=sx+6*(i+.099+.805*rand()),z=sz+6*(j+.099+.805*rand())
    const patch=stand(x*.018,z*.018), map=coverage(x,z)
    if(rand()>.016+map*(.39+.94*patch)+(patch>.7?.09:0)) continue
    if(exclude.some(c=>(x-c.x)**2+(z-c.z)**2<c.r*c.r))continue
    const y=height(x,z)
    if(y>500+patch*62 || y<-18)continue
    const road=clearance(x,z)
    if(road<1.6)continue
    if(Math.abs(height(x+2,z)-y)+Math.abs(height(x,z+2)-y)>((x-X(1052))**2+(z-Z(477))**2<490000?4.5:3.15))continue
    const grove=stand((x+1430)*.009,z*.009)
    const broadleaf=(grove+rand()*.41>.91+(y>365?.42:0))||rand()<.032
    const kind=broadleaf?(rand()<.43?6:rand()<.42?4:rand()<.74?5:7):(rand()<.63?floor(grove*4):floor(rand()*4))
    const age=stand(z*.026,x*.026)
    const h=(broadleaf?17:24)*(.54+age*.63+rand()*.53)*(rand()<.09?.41:1)*min(1,(642-y)/183)
    stems.push({x,y:y-.26,z,h,id:kind,shade:.71+.47*rand(),phase:rand(),priority:rand()})
    // Leave space for the flight between Svalich trunks. Prune after sampling
    // all traits so that trees farther along the route keep the same seeds.
    if(flyway(x,z,y,h,broadleaf)||tx>=48&&tx<=51&&(
      inGap(x,z,h,broadleaf) ||
      (x-X(1404.4))**2+(z-Z(549.6))**2<25 ||
      (x-X(1403.9))**2+(z-Z(550.7))**2<25 ||
      (x-X(1402.0))**2+(z-Z(554.4))**2<9 ||
      (x-X(1388.3))**2+(z-Z(560.9))**2<9
    ))stems.pop()
  }
  regrowth(tx,tz,exclude,stems)
  // Wind-stunted birch and pine along the exposed north-west shore.
  // Leave the far bank tall behind the old watchtower on Lake Baratok.
  if(Math.abs(sx-X(359))<230&&Math.abs(sz-Z(272))<230){
    for(const tree of stems){
      const dx=tree.x-X(359),dz=tree.z-Z(272)
      const exposure=1-T.MathUtils.smoothstep(Math.hypot(dx+19,dz+27),46,95)
      const shelter=T.MathUtils.smoothstep(.72*dx+.69*dz,-13,28)
      tree.h*=1-exposure*(1-shelter)*(.68+.19*stand(tree.x*.03,tree.z*.03))
    }
  }
  // Small wet alder copses following the cut banks in the meadow stretch.
  // Cluster seeds vary both distance to the brook and size of each family.
  if(sx>X(1180)&&sz>Z(509)&&sz<Z(737)){
    const gen=generator(hash(tx-853,tz+1852)*4294967296)
    for(let i=0;i<26;i++){
      const a=sx+gen()*TILE,b=sz+gen()*TILE
      if(coverage(a,b)>.5)continue
      clearance(a,b)
      if(soil.stream>36||soil.road<.5||soil.stream<1.)continue
      const stock=gen(),n=2+floor(6*gen())
      for(let j=0;j<n;j++){
        const angle=gen()*TAU,d=gen()*10.5
        const x=a+cos(angle)*d,z=b+sin(angle)*d
        if(clearance(x,z)<1.9||soil.stream>34)continue
        if(exclude.some(c=>(x-c.x)**2+(z-c.z)**2<(c.r+6)**2))continue
        const y=height(x,z)
        if(y>420||y<3)continue
        const id=stock>.54?(gen()<.6?4:6):(gen()<.51?1:3)
        const h=6+gen()*10
        if(flyway(x,z,y,h,id>3))continue
        stems.push({x,y:y-.21,z,h,id,shade:.63+.42*gen(),phase:gen(),priority:gen()})
      }
    }
  }
  if(Math.abs(sx-X(1428))<190&&Math.abs(sz-Z(540))<1180)return stems.filter(t=>!rampartClearing(t.x,t.z,t.h))
  return stems
}

// All tree dimensions below use a unit-height stem. The same bough stations
// are used for wind flexion, exposed branch stubs and crown placement.
type Pt=[number,number,number]
class MeshData{
  p:number[]=[]; n:number[]=[]; rgb:number[]=[]; uv:number[]=[]; idx:number[]=[]
  add(p:Pt,n:Pt,u:number,v:number,tint:Pt){
    this.p.push(...p);this.n.push(...n);this.uv.push(u,v);this.rgb.push(...tint)
  }
  mesh(){
    const g=new T.BufferGeometry()
    for(const [name,arr,k] of [['position',this.p,3],['normal',this.n,3],['color',this.rgb,3],['uv',this.uv,2]] as const)g.setAttribute(name,new T.Float32BufferAttribute(arr,k))
    g.setIndex(this.idx)
    return g
  }
  bole(a:Pt,b:Pt,r0:number,r1:number,k:number,tint:Pt,ut=1){
    const base=this.p.length/3,dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2]
    const len=Math.hypot(dx,dy,dz), theta=Math.atan2(dz,dx),h=Math.hypot(dx,dz)/len
    const c=cos(theta),s=sin(theta)
    for(let i=0;i<=k;i++){
      const u=i/k,w=cos(u*TAU),v=sin(u*TAU)
      const n:Pt=[v*c*dy/len-w*s,-v*h,w*c+v*s*dy/len]
      this.add([a[0]+n[0]*r0,a[1]+n[1]*r0,a[2]+n[2]*r0],n,u*ut,a[1]*11,tint)
      this.add([b[0]+n[0]*r1,b[1]+n[1]*r1,b[2]+n[2]*r1],n,u*ut,a[1]*11+len*11,tint)
      const l=base+2*i
      if(i<k)this.idx.push(l,l+2,l+1,l+1,l+2,l+3)
    }
  }
  // Two intersecting sprays with a different roll and density. The latter is
  // deliberately flatter to give the bough volume when flying overhead.
  spray(p:Pt,q:Pt,rot:number,id:number,width:number,light:number){
    const base=this.p.length/3,angle=Math.atan2(q[2]-p[2],q[0]-p[0])
    const incline=Math.atan2(q[1]-p[1],Math.hypot(q[0]-p[0],q[2]-p[2]))
    const dx=(sin(angle)*sin(rot)-cos(angle)*cos(rot)*sin(incline))*width
    const dy=cos(rot)*cos(incline)*width
    const dz=(-cos(angle)*sin(rot)-sin(angle)*cos(rot)*sin(incline))*width
    for(let i=0;i<2;i++)for(let j=0;j<2;j++) {
      const o=i?q:p, k=j-.5, n:Pt=[cos(angle)*.49,.89,sin(angle)*.49]
      const tint=light*(i?.97:.62)*(j?1.18:.82)
      this.add([o[0]+dx*k,o[1]+dy*k,o[2]+dz*k],n,(id%4+.002+.996*i)*.25,(1-floor(id/4)+.003+.994*j)*.2,[tint,tint,tint])
    }
    this.idx.push(base,base+2,base+1,base+1,base+2,base+3)
  }
}
function tree(id:number) {
  const r=generator(845+id*127), wood=new MeshData(),leaves=new MeshData()
  const oak=id>3,dx=(r()-.5)*.043,dz=(r()-.5)*.043
  function center(t:number):Pt {return [t*t*dx+.004*t*sin(12*t),t,dz*t*t]}
  const tint:Pt=id===4?[2.91,2.84,2.64]:[1.24,1.19,1.04]
  // Same centreline and branch stations at both geometric levels. The outer
  // model coalesces the fine sprays and drops only the subpixel twig geometry.
  const spar=new MeshData(),sprigs=new MeshData()
  let prev:Pt=[0,-.045,0],rad=.024
  let joint:Pt=prev,jointRadius=.017

  for(const f of [.006,.044,.18,.33,.51,.69,.79,.9,.988]){
    const p=center(f),R=(oak?.015:.012)*(1-.99*f)+.004*max(0,1-f*19)
    const base=wood.p.length/3
    wood.bole(prev,p,rad,R,10,tint)
    if(f===.18||f===.51||f===.79||f===.988){
      spar.bole(joint,p,jointRadius,R,4,tint)
      joint=p;jointRadius=R
    }
    for(let i=base;i<wood.p.length/3;i++){
      const k=i*3, t=wood.p[k+1]
      const moss=min(1,max(0,1-t*6+.14*sin(i*2)))
      wood.rgb[k]*=1-.5*moss;wood.rgb[k+1]*=1-.25*moss;wood.rgb[k+2]*=1-.61*moss
    }
    rad=R;prev=p
  }
  for(let i=0;i<8;i++){
    const a=TAU*(i+r())/8,b=.023+.028*r()
    const point:Pt=[.56*b*cos(a),.007+.005*r(),.56*b*sin(a)]
    wood.bole([0,.015+.018*r(),0],point,.0078,.0048,4,[.53,.61,.41],.3)
    wood.bole(point,[b*cos(a),-.009,b*sin(a)],.0048,.001,4,[.51,.64,.43],.2)
  }
  const low=[.17,.23,.365,.14,.23,.21,.17,.22][id]
  for(let i=0;i<17;i++){
    const t=.044+low*r(),a=r()*TAU,L=r()*.039+.014,p=center(t)
    wood.bole(p,[p[0]+cos(a)*L,t+(r()-.6)*.035,p[2]+sin(a)*L],.0025,.0006,3,tint,.2)
  }
  // Dry lateral whorls near the ground, with secondary forks and
  // diverging needles near the tips of the surviving branches.
  if(!oak){
    const rr=generator(239*id+657)
    for(let i=0;i<12;i++){
      const t=.047+rr()*low,a=i*2.399+rr(),p=center(t),L=.038+.076*rr()
      const c=cos(a),s=sin(a)
      const b:Pt=[p[0]+c*L*.47,t-L*.156,p[2]+s*L*.47]
      const q:Pt=[p[0]+c*L,b[1]+(rr()-.61)*L*.5,p[2]+s*L]
      wood.bole(p,b,.0019,.001,4,tint,.18)
      wood.bole(b,q,.001,.00033,3,tint,.14)
      const a2=a+(rr()>.5?.77:-.55)
      wood.bole(b,[b[0]+cos(a2)*L*.37,b[1]-rr()*L*.27,b[2]+sin(a2)*L*.37],.00086,.00011,3,tint,.13)
      if(t>low*.9)leaves.spray(b,q,rr(),i%3,L*.34,.62)
    }
    for(let i=0;i<106;i++){
      const f=i/106,t=low+f*(.987-low),p=center(t)
      const a=i*2.39996+r()*.78,L=(id===3?.16:.20)*(.48+.77*r())*Math.pow(1-f,id===2?.55:.78)+.009
      const end:Pt=[p[0]+cos(a)*L,t+L*(.51*t-.23-.41*r()),p[2]+sin(a)*L]
      const light=(.65+.54*t)*(.68+.55*r())
      leaves.spray(p,end,(r()-.5)*.55,id%3,L*.56,light)
      leaves.spray(p,end,1.27+.54*r(),(i+id)%3,L*.62,light)
      if(i<34)wood.bole(p,[.67*end[0]+.33*p[0],.67*end[1]+.33*t,.67*end[2]+.33*p[2]],.0024,.0008,3,tint,.25)
    }
  }else{
    for(let i=0;i<25;i++){
      const t=low+i*.025,p=center(t),a=i*2.39996+.53*r(),L=.164+.164*r()-.11*t
      const b:Pt=[p[0]+cos(a)*L*.59,t+.084+.078*r(),p[2]+sin(a)*L*.59]
      wood.bole(p,b,.006*(1-t*.76),.0011,4,tint,.4)
      // Broad crowns need their primary forks to connect to the bole.
      const k=spar.p.length/3,rr=.006*(1-t*.76)
      const normal:Pt=[cos(a)*.5,.87,sin(a)*.5]
      spar.add([p[0],p[1]-rr,p[2]],normal,.1,0,tint)
      spar.add([p[0],p[1]+rr,p[2]],normal,.1,.4,tint)
      spar.add(b,normal,1,.2,tint)
      spar.idx.push(k,k+1,k+2)
      for(let j=0;j<5;j++){
        const d=a+(r()-.5)*2.9,h=.05+.084*r(),l=L*(.34+.42*r())
        const q:Pt=[b[0]+cos(d)*l,b[1]+h,b[2]+sin(d)*l]
        const col=.71+.53*r()
        leaves.spray(b,q,-.51+1.02*r(),id,L*.75,col)
        leaves.spray(b,q,.99+r(),id,L*.70,col)
      }
    }
  }
  // Reuse every sampled mature whorl's actual endpoint, texture, colour,
  // roll and orientation. Keep both upright and flat sprays in each crown.
  const pairs=oak?125:106,first=leaves.p.length/3-pairs*8
  for(let i=0;i<pairs;i++){
    if(oak?i%5===1||i%5===3:i%3===1)continue
    const base=first+8*i+4*(i%2),k=sprigs.p.length/3
    for(let n=0;n<4;n++){
      const j=base+n,p=j*3,q=(base+(n^1))*3
      for(let a=0;a<3;a++){
        sprigs.p.push(leaves.p[p+a]+(leaves.p[p+a]-leaves.p[q+a])*.24)
        sprigs.n.push(leaves.n[p+a])
        sprigs.rgb.push(leaves.rgb[p+a])
      }
      sprigs.uv.push(leaves.uv[2*j],leaves.uv[2*j+1])
    }
    sprigs.idx.push(k,k+2,k+1,k+1,k+2,k+3)
  }
  return [wood.mesh(),leaves.mesh(),spar.mesh(),sprigs.mesh()]
}

function forestFloor(){
  const m=new MeshData(),r=generator(7466)
  // Fronds have a dark crown and paler, dry leaflets. Taller brown clumps
  // are mixed with shorter mossy clumps by the per-instance tint.
  for(let i=0;i<8;i++){
    const a=2.4*i+r(),c=cos(a),s=sin(a),h=.14+.31*r(),d=.28+.38*r()
    const foot:Pt=[.08*c,-.1,.08*s],w=.014
    for(let j=0;j<5;j++){
      const l=j*.2,u=l+.2
      const L=d*l*l,U=d*u*u
      const lo=.15+l*.39
      const p:Pt=[foot[0]+L*c,h*(2.5*l-1.6*l*l)-.03,foot[2]+L*s]
      const q:Pt=[foot[0]+U*c,h*(2.5*u-1.6*u*u)-.03,foot[2]+U*s]
      const base=m.p.length/3,bright:Pt=[lo*.74,lo,lo*.51]
      const size=w*(1-.63*l)
      m.add([p[0]+s*size,p[1],p[2]-c*size],[0,1,0],0,0,bright)
      m.add([p[0]-s*size,p[1],p[2]+c*size],[0,1,0],0,0,bright)
      m.add([q[0],q[1],q[2]],[0,1,0],0,0,bright)
      m.idx.push(base,base+1,base+2)
      if(!j)continue
      for(const side of [-1,1]){
        const gap=.125*(1-.68*l)*side
        const tip:Pt=[p[0]+c*.07+gap*s,p[1]+.025,p[2]+s*.07-gap*c]
        const off=m.p.length/3
        m.add(p,[c,.8,s],0,0,bright)
        m.add([(p[0]*2+q[0])/3,(p[1]*2+q[1])/3,(p[2]*2+q[2])/3],[c,.8,s],0,0,bright)
        m.add(tip,[.21*c,.92,.21*s],0,0,[.4,.51,.28]);m.idx.push(off,off+1,off+2)
      }
    }
  }
  return m.mesh()
}

// Shrubs live in fixed small patches. Each patch has a different ecology
// but shares one geometry per species and stays anchored when flying fast.
type Shrub={x:number,y:number,z:number,h:number,tone:number,yaw:number,kind:number}
function shrubPatch(a:number,b:number){
 const result:Shrub[]=[],r=generator(hash(a-41,b+297)*4294967296)
 const edge=clearings.filter(o=>Math.abs(a*48+24-o.x)<o.r+36&&Math.abs(b*48+24-o.z)<o.r+36)
 for(let i=0;i<14;i++)for(let j=0;j<14;j++){
   const x=(a+(i+.06+.88*r())/14)*48,z=(b+(j+.06+.88*r())/14)*48
   const wood=coverage(x,z)
   const damp=stand(x*.058,z*.058)
   const shade=stand(x*.021+13,z*.021+33)
   const margin=clearance(x,z)
   if(margin<.25)continue
   const wet=soil.stream<12,verge=soil.road<8
   const woody=wood*.76+(wet?.77:verge?.51:.06)
   const chance=max(.06,woody)*max(wet?.42:0,(damp-.21)*1.59)
   if(r()>chance)continue
   // Leave the central part of hamlets clear, let the fringe grow in.
   if(edge.some(e=>(e.x-x)**2+(e.z-z)**2<(e.r*.88)**2))continue
   const y=height(x,z)
   if(y>534||y<3)continue
   if(Math.abs(y-height(x+1.5,z))>1.3||Math.abs(y-height(x,z+1.5))>1.3)continue
   const young=r()<.17+.24*shade && !wet && margin>1.2
   const kind=young?0:r()<(wet?.67:.35)?1:r()<.57?2:3
   const h=young?1.32+r()*3.32:(.51+damp*1.52)*(.63+r()*.94)
   if(flyway(x,z,y,h,true)||rampartClearing(x,z,h))continue
   const tone=.57+.58*r()+.32*shade,yaw=r()*TAU
   if(campCover(x,z)<.97)continue
   result.push({x,y:y-.06,z,h,tone,yaw,kind})
 }
 return result
}
function shrubCrown(id:number){
 const m=new MeshData(),r=generator(2475+id*173)
 // A tangled hazel, an old juniper and a skeletal blackthorn with
 // last season's ochre leaves still attached at the ends of its stems.
 for(let j=0;j<16;j++){
   const a=j*2.399+r()*.43,k=j/16
   const d=(.86-.48*k)*(.74+.52*r())
   const top=(.27+.63*k)*(.8+.34*r())
   const leaf=id===1?(r()<.32?4:5):id===2?j%3:(r()<.64?6:7)
   const base:Pt=[.08*cos(a),-.13,.08*sin(a)]
   const end:Pt=[d*cos(a),top,d*sin(a)]
   m.spray(base,end,(r()-.5)*2.87,leaf,.39+r()*.31,.53+top*.57)
   if(j%2)m.spray(base,end,1.51+r(),leaf,.41,.62+top*.55)
 }
 return m.mesh()
}

// Metres from the nearest point of the trunk, including overhead passes.
// Each pair denotes the beginning and end of an overlap. Small variations
// per tree prevent an obvious moving ring when cresting the canopy.
export const treeBands=[
  [23,44,77,142],
  [34,62,115,195],
  [50,84,155,268],
  [64,105,190,320],
  [76,122,218,360]
] as const
export const woodlandInfo={tiles:0,stems:0,close:0,intermediate:0,distant:0}
export function woods(scene:T.Scene){
  const loader=new T.TextureLoader(),atlas=loader.load('./needles.webp'),bark=loader.load('./willow.jpg')
  atlas.colorSpace=bark.colorSpace=T.SRGBColorSpace
  bark.wrapS=bark.wrapT=T.RepeatWrapping
  bark.anisotropy=4
  const breeze={value:new T.Vector4()}
  // Do not use cameraPosition to determine the representation. Three.js
  // also visits the forest from the mirror and directional light cameras.
  const lodEye={value:new T.Vector3()},bands={value:new T.Vector4()},underRanges={value:new T.Vector2()}
  const transition=`
      uniform vec4 leafAir, treeRange;
      uniform vec3 treeEye;
      uniform vec2 underRanges;
      varying vec3 treeMix;
      vec3 treeDistance(vec3 root,float size){
        vec3 delta=treeEye-root;
        delta.y-=clamp(delta.y,0.,size);
        float seed=fract(dot(root.xz,vec2(.4291,.3623)));
        float d=length(delta)*(.945+.11*seed);
        return vec3(smoothstep(treeRange.x,treeRange.y,d),
                    smoothstep(treeRange.z,treeRange.w,d),seed);
      }
  `
  // A fixed interleaved gradient partitions samples between the two adjacent
  // levels. Identical noise at the same pixel for each part of the same stem
  // prevents both representations writing there, including on steep banks.
  const lod=`
      uniform vec4 leafAir;
      varying vec3 treeMix;
      float treeRank(){
        vec2 p=floor(gl_FragCoord.xy);
        return fract(52.982*fract(dot(p,vec2(.06711056,.00583715)))+treeMix.z);
      }
  `
  const twig=new T.MeshLambertMaterial({map:atlas,alphaTest:.31,vertexColors:true,side:T.DoubleSide})
  const bole=new T.MeshStandardMaterial({map:bark,bumpMap:bark,bumpScale:.044,roughness:.89,vertexColors:true,side:T.DoubleSide})
  const trunk=new T.MeshLambertMaterial({map:bark,vertexColors:true,side:T.DoubleSide})
  const frond=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const leaves=twig.clone(),sprigs=twig.clone()
  sprigs.alphaTest=.225
  const depthTrunk=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  const depthLeaves=depthTrunk.clone()
  function attachLOD(mat:T.Material,kind:'near'|'middle'|'ground'|'under',leaf:boolean,depth=false){
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{leafAir:breeze,treeEye:lodEye,treeRange:bands,underRanges})
      shader.vertexShader=transition+shader.vertexShader.replace('#include <begin_vertex>',`
        vec3 transformed=position;
        ${kind==='ground'||kind==='under'?`
           vec3 terrainDelta=treeEye-instanceMatrix[3].xyz;
           float reach=${kind==='ground'?'underRanges.x':'underRanges.y'};
           float d=length(terrainDelta);
           treeMix=vec3(smoothstep(reach-${kind==='ground'?'7.':'26.'},reach-1.6,d),
             0.,fract(dot(instanceMatrix[3].xz,vec2(.4291,.3623))));
        `:'treeMix=treeDistance(instanceMatrix[3].xyz,instanceMatrix[1].y);'}
        ${leaf?`
          vec2 anchor = instanceMatrix[3].xz;
          float phase = dot(anchor,vec2(.18,.15))+leafAir.x*1.35;
          float gust = sin(phase+.77*sin(phase*.26))+sin(leafAir.x*2.9+position.y*11.+phase*.83)*.34;
          transformed.x += gust*leafAir.y*max(position.y,0.)*${mat===frond?'.082':'.008'};
          transformed.z += .004*sin(phase+2.)*leafAir.y*max(0.,position.y);
        `:''}
      `)
      const gate=kind==='middle'?
        'float rankOnTree=treeRank(); if(rankOnTree>=treeMix.x || rankOnTree<treeMix.y)discard;':
        'if(treeRank()<treeMix.x)discard;'
      shader.fragmentShader=lod+shader.fragmentShader
        .replace('#include <alphatest_fragment>','#include <alphatest_fragment>\n'+gate)
      if(leaf&&!depth)shader.fragmentShader=shader.fragmentShader
        .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal*=faceDirection;')
        .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb+=leafAir.z*vec3(.132,.151,.157)*diffuseColor.a;')
    }
    mat.customProgramCacheKey=()=>`svalich-${kind}-${mat===frond?'fern':leaf?'spray':'wood'}-${depth?'depth':'lit'}`
  }
  attachLOD(leaves,'near',true)
  attachLOD(bole,'near',false)
  attachLOD(depthTrunk,'near',false,true)
  attachLOD(depthLeaves,'near',true,true)
  attachLOD(trunk,'middle',false)
  attachLOD(sprigs,'middle',true)
  attachLOD(frond,'ground',true)
  attachLOD(twig,'ground',true)
  const bushes=twig.clone()
  attachLOD(bushes,'under',true)
  const youngDepth=depthTrunk.clone(),propDepth=depthTrunk.clone()
  attachLOD(youngDepth,'ground',true,true)
  attachLOD(propDepth,'ground',false,true)
  const batches:T.InstancedMesh[]=[]
  function batch(g:T.BufferGeometry,mat:T.Material,capacity:number,cast=false){
    const m=new T.InstancedMesh(g,mat,capacity)
    m.count=0;m.frustumCulled=false;m.castShadow=cast;m.receiveShadow=true
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(m);batches.push(m);return m
  }
  const models=Array.from({length:8},(_,id)=>{
    const [wood,leaf,middleWood,middleLeaf]=tree(id)
    const stem=batch(wood,bole,1024,true),crown=batch(leaf,leaves,1024,true)
    stem.customDepthMaterial=depthTrunk
    crown.customDepthMaterial=depthLeaves
    return [stem,crown,batch(middleWood,trunk,4096),batch(middleLeaf,sprigs,4096)]
  })
  const fronds=batch(forestFloor(),frond,2550)
  const shoots=new MeshData(),spent=new MeshData(),rng=generator(384)
  for(let i=0;i<24;i++){
    const a=2.4*i,r=(1-i*.035)*(.32+rng()*.18),t=i/25
    shoots.spray([0,t,0],[r*cos(a),t+.075*rng(),r*sin(a)],(rng()-.5)*1.75,i%3,r*.94,.73+.56*t)
  }
  for(let i=0;i<14;i++){
    const a=2.4*i,r=.31+rng()*.25,p:Pt=[0,-.093,0]
    spent.spray(p,[r*cos(a),rng()*.47+.23,r*sin(a)],(rng()-.5)*2.1,3,r*.73,.79+.33*rng())
  }
  const young=batch(shoots.mesh(),twig,640,true), bracken=batch(spent.mesh(),twig,1550)
  young.customDepthMaterial=youngDepth
  const underwood=[batch(shoots.mesh(),bushes,3600),...[1,2,3].map(id=>batch(shrubCrown(id),bushes,2700))]
  const shrubCache=new Map<number,Shrub[]>()
  function shrubs(x:number,z:number,y:number,q:number){
    const dist=underRanges.value.y
    if(y-height(x,z)>dist+90)return
    const a=floor(x/48),b=floor(z/48),n=Math.ceil(dist/48)
    if(shrubCache.size>175){
      for(const k of shrubCache.keys()){
        const dz=Math.round(k/2048)
        if(Math.abs(k-dz*2048-a)>n+2||Math.abs(dz-b)>n+2)shrubCache.delete(k)
      }
    }
    for(let i=a-n;i<=a+n;i++)for(let j=b-n;j<=b+n;j++){
      if((x-48*i-24)**2+(z-48*j-24)**2>(dist+35)**2)continue
      const key=i+2048*j
      let patch=shrubCache.get(key)
      if(!patch){patch=shrubPatch(i,j);shrubCache.set(key,patch)}
      for(const t of patch){
        const d2=(t.x-x)**2+(t.z-z)**2+(t.y-y)**2
        if(d2>=dist*dist)continue
        const h=t.h
        const tint=t.tone
        obj.position.set(t.x,t.y,t.z)
        obj.rotation.set(.08*cos(t.yaw*1.21),t.yaw,.06*sin(t.yaw*6))
        obj.scale.set(h*(.84+.27*tint),h,h*(.78+.24*tint))
        if(t.kind===0)c.setRGB(.86*tint,1.08*tint,.83*tint)
        if(t.kind===1)c.setRGB(.47*tint,.71*tint,.64*tint)
        if(t.kind===2)c.setRGB(1.04*tint,1.18*tint,.91*tint)
        if(t.kind===3)c.setRGB(.59*tint,.72*tint,.77*tint)
        place(underwood[t.kind])
      }
    }
  }
  const litterGeo=new MeshData()
  for(let i=0;i<17;i++){
    const u=rng()-.5,v=rng()-.5
    const a=rng()*TAU,l=.046+.082*rng(),dx=cos(a)*l,dz=sin(a)*l
    const shade=.24+rng()*.52
    const base=i*4,tint:Pt=[shade*.44,shade*.215,shade*.099]
    litterGeo.add([u,0,v],[0,1,0],0,0,tint)
    litterGeo.add([u+dx*.44-dz*.28,.016,v+dz*.44+dx*.28],[0,1,0],0,0,tint)
    litterGeo.add([u+dx*.57+dz*.21,.014,v+dz*.57-dx*.21],[0,1,0],0,0,tint)
    litterGeo.add([u+dx,.024,v+dz],[0,1,0],0,0,tint)
    litterGeo.idx.push(base,base+1,base+2,base+1,base+2,base+3)
  }
  const litter=batch(litterGeo.mesh(),frond,1100)
  const log=batch(new T.CylinderGeometry(.78,1,1,8,2).rotateZ(-Math.PI/2),new T.MeshStandardMaterial({map:bark,roughness:.96}),80,true)
  const stone=batch(new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({map:bark,roughness:.95,flatShading:true}),300,true)

  for(const prop of [log,stone]){
    attachLOD(prop.material as T.Material,'ground',false)
    prop.customDepthMaterial=propDepth
  }
  // Distant crowns face the azimuth of the viewer, gradually shortening and
  // changing over to the plan-view atlas as the drone climbs above the forest.
  const limit=124000
  const far=new T.InstancedBufferGeometry()
  const plane=new T.PlaneGeometry()
  far.setIndex(plane.index)
  for(const key of ['position','normal','uv'])far.setAttribute(key,plane.getAttribute(key))
  const roots=new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage)
  const sizes=new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage)
  far.setAttribute('originH',roots);far.setAttribute('kindShade',sizes);far.instanceCount=0
  const farMat=new T.MeshLambertMaterial({map:atlas,alphaTest:.265})
  farMat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{leafAir:breeze,treeEye:lodEye,treeRange:bands})
    shader.vertexShader=transition+`
      attribute vec4 originH, kindShade;
      varying vec3 crownLight;
      varying vec3 crownTop;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      treeMix=treeDistance(originH.xyz,originH.w);
      treeMix.y*=kindShade.w;
      vec3 center = originH.xyz+vec3(0.,originH.w*.584,0.);
      vec3 eye=normalize(cameraPosition-center);
      vec3 right=normalize(vec3(eye.z,0.,-eye.x)+vec3(.000001,0.,0.));
      float overhead=smoothstep(.35,.8,eye.y);
      float id=kindShade.x;
      float width=(id<3.5?.5:.79)*(.91+.18*kindShade.z);
      vec3 up=mix(vec3(0.,1.,0.),cross(eye,right),overhead);
      float wave=sin(dot(originH.xz,vec2(.18,.15))+leafAir.x*1.35);
      vec3 transformed=center+originH.w*(right*width*position.x+up*mix(position.y*1.04-.105,width*position.y,overhead));
      transformed.x+=wave*leafAir.y*uv.y*originH.w*.008;
      transformed.xz+=(1.-overhead)*uv.y*originH.w*.048*vec2(cos(kindShade.z*6.28),sin(kindShade.z*6.28));
      vec2 texcoord=uv;
      if(kindShade.z>.5)texcoord.x=1.-texcoord.x;
      vMapUv=vec2((id+.009+texcoord.x*.982)/8.,.602+texcoord.y*.396);
      // Rotate top UVs back to world north so the crowns stay anchored
      // when the camera travels over the vertical axis of a tree.
      vec2 worldTop=mat2(right.x,-right.z,right.z,right.x)*position.xy;
      crownTop=vec3(worldTop,overhead);
      float l=kindShade.y*mix((.55+.81*texcoord.y)*(.89+.41*position.x),1.04+worldTop.y*.42,overhead);
      crownLight=vec3(l*(1.15-.21*kindShade.z),l,l*(.89+.24*kindShade.z));
    `).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);')
    shader.fragmentShader=lod+'varying vec3 crownLight;varying vec3 crownTop;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      if(treeRank()>=treeMix.y)discard;
      vec4 texel=texture2D(map,vMapUv);
      vec2 topUV=vec2((floor(vMapUv.x*8.)+.5)*.125,.5)+clamp(crownTop.xy,vec2(-.49),vec2(.49))*vec2(.125,.2);
      vec4 plan=texture2D(map,topUV);
      plan.a*=1.-smoothstep(.46,.51,max(abs(crownTop.x),abs(crownTop.y)));
      texel=mix(texel,plan,crownTop.z);
      texel.rgb=mix(texel.rgb,vec3(.029,.049,.039),smoothstep(80.,290.,gl_FragCoord.w>.00001?1./gl_FragCoord.w:1.)*.27);
      diffuseColor*=texel;
      diffuseColor.rgb=diffuseColor.rgb*crownLight+leafAir.z*vec3(.132,.151,.157)*diffuseColor.a;
    `)
  }
  const canopy=new T.Mesh(far,farMat)
  canopy.frustumCulled=false;canopy.renderOrder=2;scene.add(canopy)
  const obj=new T.Object3D(),c=new T.Color()
  function place(m:T.InstancedMesh){
    if(m.count>=m.instanceMatrix.count)return
    obj.updateMatrix();m.setMatrixAt(m.count,obj.matrix);m.setColorAt(m.count++,c)
  }
  function details(x:number,z:number,y:number,quality:number){
    const radius=Math.ceil(underRanges.value.x)
    if(y-height(x,z)>radius*1.6)return
    const exclude=clearings.filter(o=>Math.abs(x-o.x)<o.r+radius&&Math.abs(z-o.z)<o.r+radius)
    const ix=floor(x),iz=floor(z)
    for(let i=ix-radius;i<=ix+radius;i++)for(let j=iz-radius;j<=iz+radius;j++){
      if((x-i)**2+(z-j)**2>radius*radius)continue
      const u=i+hash(i,j+1),v=j+hash(j,i-1),k=hash(i+3,j-1)
      const map=coverage(u,v)
      if(k>map*.72+.105)continue
      if(exclude.some(o=>(u-o.x)**2+(v-o.z)**2<(o.r-3)**2))continue
      const edge=clearance(u,v)
      if(edge<.12 && k>.14)continue
      const h=height(u,v)
      if(h>565)continue
      if((x-u)**2+(z-v)**2+(y-h)**2>radius*radius)continue
      if(k<.29&&edge>.05&&quality>0){
        obj.rotation.set(0,0,0);obj.position.set(u,h+.015,v);obj.scale.setScalar(.85+hash(i+6,j)*.62)
        c.setRGB(.37,.47,.49);place(litter)
      }
      if(edge<.12||campCover(u,v)<.9)continue
      const f=hash(j,i+3)
      obj.position.set(u,h-.05,v)
      obj.rotation.set(0,TAU*f,0)
      if(k<.031){
        obj.scale.set(.18+f*.42,.10+f*.41,.16+f*.55)
        c.setRGB(.63,.74,.57);place(stone)
      } else if(k<.036&&edge>3.7&&map>.29){
        const yaw=TAU*f,L=1+u-i
        const slope=(height(u+L*cos(yaw),v-L*sin(yaw))-height(u-L*cos(yaw),v+L*sin(yaw)))/(L*2)
        obj.rotation.z=Math.atan(slope);obj.scale.set(L*2,.21,.23)
        obj.position.y+=.11;c.setRGB(.63,.66,.48);place(log)
      } else {
        const s=.89+f*1.22
        if(k>.54&&map>.48&&edge>1.3 && hash(i-7,j)>.7&&!flyway(u,v,h,4,true)){
          c.setRGB(.69,.75,.66);obj.scale.setScalar(min(4,(.76+f*1.81)*s))
          place(young);continue
        }else if(k>.31&&map>.38){
          c.setRGB(.86+.41*hash(j,i),.83,.77);obj.scale.setScalar(s*(.47+f*.59));place(bracken);continue
        }
        obj.position.y+=.038
        obj.scale.set(s,s*(.77+hash(i,j)),s)
        const tint=stand(u*.28,v*.28)
        c.setRGB(.37+tint*.67,.51-.09*tint,.29-.16*tint);place(fronds)
      }
    }
  }

  type Chunk={stems:Stem[],x:number,z:number}
  let chunks=new Map<number,Chunk>(),active:Chunk[]=[]
  const anchor=new T.Vector3(Infinity,0,0)
  let lastQ=-1,lastBand=-1,lastQuality=-1,lastLayers=-1,lastTx=Infinity,lastTz=Infinity,lastLens=0
  const lastFacing=new T.Quaternion()
  let projX=0,projY=0
  const clip=new T.Matrix4(),frustum=new T.Frustum(),sphere=new T.Sphere()
  return (f:Frame)=>{
    const p=f.camera.position,q=f.quality
    const lens=min(1.16,max(1,.65/Math.tan(f.camera.fov*Math.PI/360)))
    const quality=f.woodQuality??q
    const band=f.treeRange ? f.treeRange-1 : quality
    const sample=(values:number[])=>{
      const i=floor(quality)
      return values[i]+(values[Math.ceil(quality)]-values[i])*(quality-i)
    }
    const lo=floor(band),hi=Math.ceil(band),progress=band-lo
    const [a,b,c0,d]=lo===hi?treeBands[lo]:
      treeBands[lo].map((v,index)=>v+(treeBands[hi][index]-v)*progress)
    bands.value.set(a*lens,b*lens,c0*lens,d*lens)
    underRanges.value.set(sample([14,20,25,29,33]),sample([55,76,108,140,164]))
    lodEye.value.copy(p)
    breeze.value.set(f.time,f.wind,f.snow,0)
    bole.roughness=.91-.43*f.rain
    const proj=f.camera.projectionMatrix.elements
    const facing=f.camera.quaternion
    if(anchor.distanceToSquared(p)<.98&&q===lastQ&&quality===lastQuality&&band===lastBand&&Math.abs(lens-lastLens)<.004&&
        Math.abs(lastFacing.dot(facing))>.9998&&
        Math.abs(projX-proj[0])<.009&&Math.abs(projY-proj[5])<.009)return
    projX=proj[0];projY=proj[5]
    f.camera.updateMatrixWorld()
    lastFacing.copy(facing);lastBand=band;lastQuality=quality;lastLens=lens;anchor.copy(p)
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(f.camera.projectionMatrix,f.camera.matrixWorldInverse))
    // Buffer the shader windows for their per-stem offsets, the visibility
    // update stride, and the fractional change in zoom between two updates.
    const fullEnd=(b*lens*1.065+2)**2,fullStart=(a*lens*.94-2)**2
    const middleEnd=(d*lens*1.065+3)**2,farStart=(c0*lens*.94-3)**2
    const tx=floor(p.x/TILE),tz=floor(p.z/TILE)
    const radius=sample([565,932,1280,1720,1950])
    const density=sample([365,365,460,460,460])
    const layers=Math.ceil(radius/TILE)+1
    if(lastTx!==tx||lastTz!==tz||lastQ!==q||lastLayers!==layers){
      lastLayers=layers
      const next=new Map<number,Chunk>()
      for(let a=tx-layers;a<=tx+layers;a++)for(let b=tz-layers;b<=tz+layers;b++){
        if((a-tx)**2+(b-tz)**2>(layers+.2)**2)continue
        const key=a+2048*b
        next.set(key,chunks.get(key)??{x:(a+.5)*TILE,z:(b+.5)*TILE,stems:grow(a,b)})
      }
      active=Array.from(next.values()).sort((a,b)=>(a.x-p.x)**2+(a.z-p.z)**2-((b.x-p.x)**2+(b.z-p.z)**2))
      chunks=next;lastTx=tx;lastTz=tz;lastQ=q
    }
    for(const m of batches)m.count=0
    near=[]
    let count=0,overlap=0,full=0,middle=0
    for(const chunk of active)for(const t of chunk.stems){
      const dx=t.x-p.x,dz=t.z-p.z,dist2=dx*dx+dz*dz
      const gap=max(0,p.y-t.y-t.h,t.y-p.y)
      const d2=dist2+gap*gap
      if(d2<21*21)near.push(t)
      if(d2<=farStart)overlap++
      if(d2<=middleEnd){
        const fullTree=d2<=fullEnd
        let outer=d2>=fullStart
        // Keep the entire close shadow apron and the strips that may be
        // visible in the lake mirror. Cull distant branches out of view.
        if(outer){
          sphere.center.set(t.x,t.y+.51*t.h,t.z)
          sphere.radius=.69*t.h+6+sqrt(d2)*.08
          outer=frustum.intersectsSphere(sphere)
          if(!outer&&q>=2){
            sphere.center.y=2*p.y-sphere.center.y
            sphere.radius+=13
            outer=frustum.intersectsSphere(sphere)
          }
        }
        if(fullTree||outer){
          const group=models[t.id]
          obj.position.set(t.x,t.y,t.z)
          obj.rotation.set(0,t.phase*TAU,0)
          obj.scale.set(t.h*(.85+.28*t.phase),t.h,t.h*(1.12-.27*t.phase))
          c.setRGB(t.shade*(1.15-.21*t.phase),t.shade,t.shade*(.89+.24*t.phase))
          if(fullTree){place(group[0]);place(group[1]);full++}
          if(outer){place(group[2]);place(group[3]);middle++}
        }
      }
      if(d2>farStart){
        if(count>=limit||dist2>radius*radius)continue
        // Even with an independent extended tree range, never thin a crown
        // while its 3D counterpart is still making the transition.
        const reach=Math.min(radius,Math.max(d*lens*1.065+115,
          Math.min(density/(t.priority+.001),radius*(.76+.24*t.phase))))
        const dist=sqrt(dist2)
        if(dist>reach)continue
        // Ease the secondary ranks into the cloud veil. Keep full stem
        // height while changing density to avoid trees sprouting on screen.
        const fade=min(1,(reach-dist)*.009)
        roots.setXYZW(count,t.x,t.y,t.z,t.h)
        sizes.setXYZW(count,t.id,t.shade,t.phase,fade*fade*(3-2*fade))
        count++
      }
    }
    far.instanceCount=count
    for(const attr of [roots,sizes]){
      attr.clearUpdateRanges();attr.addUpdateRange(0,count*4);attr.needsUpdate=true
    }
    woodlandInfo.stems=count+overlap;woodlandInfo.close=full;woodlandInfo.tiles=active.length
    woodlandInfo.intermediate=middle;woodlandInfo.distant=count
    details(p.x,p.z,p.y,q)
    shrubs(p.x,p.z,p.y,q)
    for(const m of batches){
      m.visible=!!m.count
      if(m.visible){
        for(const attr of [m.instanceMatrix,m.instanceColor])if(attr){
          attr.clearUpdateRanges();attr.addUpdateRange(0,m.count*attr.itemSize);attr.needsUpdate=true
        }
      }
    }
  }
}

// Offline route test. Regenerates only contiguous tiles around the probe.
export function routeProbes(){
 let last=Infinity
 let list:Stem[]=[]
 const cache=new Map<number,Stem[]>()
 return (p:T.Vector3,r:number)=>{
   const a=floor(p.x/TILE),b=floor(p.z/TILE),id=a+2048*b
   if(last!==id){
     last=id;list=[]
     for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++){
       const k=i+2048*j
       if(!cache.has(k))cache.set(k,grow(i,j))
       list.push(...cache.get(k)!)
     }
   }
   const old=near; near=list
   const hit=hitTree(p,r);near=old
   return hit
 }
}
