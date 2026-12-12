import * as T from 'three'
import { X, Z, solid, type Frame } from './geo'
import { height, noise } from './topography'
import { fadeBand } from './meadows'

const { abs, sin, cos, PI, min, max, hypot, atan2 } = Math
const gx=X(1428), gz=Z(540)
type Station = { x:number, z:number }
type Course = Station & { top:number, bottom:number }
type Point = T.Vector3
const point=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)

// Distances in metres from the existing gate. Changes in alignment coincide
// with flanking towers. The southern end stands on the near bank of the Ivlis.
function run(sign:number, bends:number[][]):Station[]{
  return bends.map(([along,east])=>({x:gx+east,z:gz+sign*along}))
}
export const rampartRuns=[
  run(-1,[[9.28,0],[48,0],[170,18],[292,-8],[428,-21],[586,11],[733,0],[837,-18],[1000,9]]),
  run( 1,[[9.28,0],[48,0],[132,9],[265,-10],[407,-13],[565,20],[704,-5],[868,24],[978,41]])
]
export function rampartClearing(x:number,z:number,treeHeight=Infinity){
  if(abs(x-gx)>69 || abs(z-gz)>1021)return false
  // The gates open on a short, fan-shaped forecourt. Retain the scrub and
  // young growth, but leave the sight lines from the two guard towers open.
  const east=x-gx,along=abs(z-gz)
  if(treeHeight>9 && east>0 && along<66 && east<61-.77*along+noise(x*.11,z*.073)*6)return true
  const side=z<gz?0:1, path=rampartRuns[side]
  // Keep the slopes legible between the high canopy and the battlements.
  // Uneven borders preserve groups of mature trees instead of a straight cut.
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i]
    if(abs(z-b.z)<20 && (x-b.x)**2+(z-b.z)**2<18**2)return true
    if(z<min(a.z,b.z)||z>max(a.z,b.z))continue
    const u=(z-a.z)/(b.z-a.z)
    const span=11+(i===1?4:0)+noise(x*.15,z*.052)*3.1+noise(x*.5,z*.28)*1.6
    if(abs(x-a.x-(b.x-a.x)*u)<span)return true
  }
  return false
}

// Shared material batches for each section, retaining distance and frustum
// culling. UVs follow real dimensions. Long walls use level stone courses
// independent of the slope of the hillside underneath the foundations.
class Stonework {
  p:number[]=[]; n:number[]=[]; uv:number[]=[]; rgb:number[]=[]; idx:number[]=[]
  readonly scale:number
  constructor(scale:number){this.scale=scale}
  quad(a:Point,b:Point,c:Point,d:Point,tint:T.Color,low=1,high=1,level=false){
    const u=b.clone().sub(a),v=d.clone().sub(a)
    const n=u.clone().cross(v).normalize(),k=this.p.length/3
    const width=u.length(),h=v.length(),s=this.scale
    const u0=level?(a.z-gz)/s:0, v0=level?0:(a.x+a.z)*.061
    const dw=level?(b.z-a.z)/s:width/s
    this.p.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z,d.x,d.y,d.z)
    this.uv.push(u0,level?a.y/s:v0, u0+dw,level?b.y/s:v0,
                 u0+dw,level?c.y/s:v0+h/s, u0,level?d.y/s:v0+h/s)
    for(let i=0;i<4;i++){
      const l=i<2?low:high
      this.n.push(n.x,n.y,n.z)
      this.rgb.push(min(255,Math.round(tint.r*l*255)),min(255,Math.round(tint.g*l*255)),min(255,Math.round(tint.b*l*255)))
    }
    this.idx.push(k,k+1,k+2,k,k+2,k+3)
  }
  // Procedurally dressed wedge. Width can taper and the top can be
  // displaced, allowing inclinations, eroded blocks, corbels and buttresses.
  block(x:number,y:number,z:number,w:number,h:number,l:number,angle:number,tint:T.Color,lo=.74,scale=1,offset=0){
    const dx=cos(angle),dz=sin(angle)
    const at=(u:number,v:number,t:number)=>{
      const s=v?scale:1,du=u*w*s*.5+offset*v,dt=t*l*s*.5
      return point(x+dx*du+dz*dt,y+v*h,z+dx*dt-dz*du)
    }
    const a=at(-1,0,1),b=at(1,0,1),c=at(1,1,1),d=at(-1,1,1)
    const e=at(-1,0,-1),f=at(1,0,-1),g=at(1,1,-1),j=at(-1,1,-1)
    this.quad(a,b,c,d,tint,lo);this.quad(f,e,j,g,tint,lo)
    this.quad(b,f,g,c,tint,lo);this.quad(e,a,d,j,tint,lo)
    this.quad(d,c,g,j,tint);this.quad(e,f,b,a,tint,.45,.45)
  }
  mesh(mat:T.Material){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('normal',new T.Int8BufferAttribute(this.n.map(x=>Math.round(x*127)),3,true))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setAttribute('color',new T.Uint8BufferAttribute(this.rgb,3,true))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    return new T.Mesh(g,mat)
  }
}

export function ramparts(scene:T.Scene):(f:Frame)=>void{
  const c=(n:number)=>new T.Color(n)
  const stone=c(0xc0bcae),cap=c(0xb1ada4),damp=c(0x706f61),mortar=c(0x888781)
  const lichen=c(0x82815a),creeper=c(0x667143),dark=c(0x25231e),ember=c(0xff9a41)
  const slate=c(0x848786),slateEdge=c(0x585653)
  let seed=81437
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  const range=(a:number,b:number)=>a+(b-a)*rnd()
  const tints=[stone,cap,mortar,damp,lichen]
  const grey=()=>tints[Math.floor(rnd()*3)]
  const tex=new T.TextureLoader()
  function material(name:string){
    function load(normal:boolean){
      const t=tex.load('./village/'+name+(normal?'-n':'')+'.webp')
      if(!normal)t.colorSpace=T.SRGBColorSpace
      t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4
      return t
    }
    return new T.MeshStandardMaterial({map:load(false),normalMap:load(true),vertexColors:true,
      normalScale:new T.Vector2(1.05,1.05),roughness:.88,side:T.DoubleSide})
  }
  const main=material('old_stone_wall'),fine=main.clone(),tiles=material('roof_slates_02')
  const glow=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
  fadeBand(main,1380,1760);fadeBand(fine,240,425);fadeBand(tiles,1380,1760);fadeBand(glow,390,590)
  const groups:{mesh:T.Mesh,center:T.Vector3,cut:number}[]=[]
  function append(batch:Stonework,mat:T.Material,reach:number){
    if(!batch.p.length)return
    const m=batch.mesh(mat)
    m.name='Barovia • Eastern ramparts'
    const s=m.geometry.boundingSphere!
    m.castShadow=mat===main||mat===tiles;m.receiveShadow=mat!==glow
    scene.add(m)
    groups.push({mesh:m,center:s.center,cut:(reach+s.radius+1)**2})
  }
  const lamps=new Stonework(1)
  for(const [side,path] of rampartRuns.entries()){
    const roofs=new Stonework(3.63)
    for(let i=1;i<path.length;i++){
      const walls=new Stonework(3.6),details=new Stonework(3.6)
      const tower=path[i],a=side?path[i-1]:tower,b=side?tower:path[i-1]
      const dx=b.x-a.x,dz=b.z-a.z,angle=atan2(dx,dz),length=hypot(dx,dz)
      const ca=cos(angle),sa=sin(angle)
      const spans=Math.round(length/2.54),step=length/spans
      const courses:Course[]=[]
      for(let j=0;j<=spans;j++){
        const f=j/spans,x=a.x+f*dx,z=a.z+f*dz,fromGate=abs(z-gz)
        const grade=height(x,z)
        // The wing stones at the gate are 9.6 m tall. Outside their shadow,
        // occasional short collapses expose the darker core masonry.
        const wear=i>1?max(0,noise(z*.056,29+side)-.38)*6.8:0
        const rise=8.12+min(1,(fromGate-9)/60)*(2.62+noise(x*.03,z*.046)*1.3)
        courses.push({x,z,top:grade+rise-wear,bottom:grade-3.1})
      }
      const p=(s:Course,w:number,y:number)=>point(s.x+w*ca,y,s.z-w*sa)
      for(let j=0;j<spans;j++){
        const l=courses[j],r=courses[j+1]
        const x=(l.x+r.x)*.5,z=(l.z+r.z)*.5,top=(l.top+r.top)*.5,ground=height(x,z)
        const shelter=.78+noise(x*.057,z*.082)*.15+rnd()*.06
        const weathered=stone.clone().multiplyScalar(shelter)
        // Solid parapet and internal sentry walk, open to the sky.
        walls.quad(p(l,-1.92,l.top),p(l,1.92,l.top),p(r,1.92,r.top),p(r,-1.92,r.top),mortar)
        for(const s of [-1,1]){
          const u=s>0?r:l,v=s>0?l:r
          const wallFace=(w0:number,w1:number,y0:number,y1:number,col:T.Color,lo:number,hi:number,foundation=false)=>{
            walls.quad(p(u,s*w0,(foundation?u.bottom:u.top)+y0),p(v,s*w0,(foundation?v.bottom:v.top)+y0),
                       p(v,s*w1,v.top+y1),p(u,s*w1,u.top+y1),col,lo,hi,true)
          }
          wallFace(1.99,1.72,0,-.66,weathered,.12,1,true)
          wallFace(1.72,1.98,-.66,-.32,mortar,.56,.81)
          wallFace(1.98,1.92,-.32,0,cap,.82,1)
          wallFace(1.92,1.89,0,.79,stone,.63,.94)
          wallFace(1.27,1.27,.79,0,cap,.96,.58)
          walls.quad(p(u,s*1.89,u.top+.79),p(v,s*1.89,v.top+.79),
                     p(v,s*1.27,v.top+.79),p(u,s*1.27,u.top+.79),cap)
          const bx=x+s*1.57*ca,bz=z-s*1.57*sa
          if(rnd()>(i===1?.06:.21)){
            const h=range(.63,1.49),w=range(1.09,1.64)
            const low=min(l.top,r.top)+.72
            walls.block(bx,low,bz,.67,h+abs(l.top-r.top)*.5,w,angle,grey(),.79,.93)
            if(rnd()>.25)details.block(bx,top+.69+h,bz,.75,.19,w+.11,angle,rnd()<.48?lichen:mortar)
            solid(bx,bz,.34,w*.5,low,top+.7+h,angle)
          }
          solid(bx,bz,.33,step*.5,top-.2,top+.79,angle)
          // Splayed buttresses with water tables and projecting coping.
          if(j%5==1 && abs(z-gz)>13 && hypot(x-tower.x,z-tower.z)>6){
            const xx=x+s*2.18*ca,zz=z-s*2.18*sa
            const base=min(ground,height(xx,zz))-2.3
            walls.block(xx,base,zz,2.4,top-base-1.82,1.88,angle,grey(),.19,.56,-s*.44)
            walls.block(xx,top-2.1,zz,1.12,.51,1.34,angle,damp,.78,.9)
            walls.block(xx,top-1.6,zz,1.02,.52,1.17,angle,cap,.89,.64,-s*.29)
            solid(xx,zz,.95,.8,base,top-1.12,angle)
            details.block(xx,top-4.1,zz,1.36,.22,1.54,angle,rnd()<.36?lichen:cap,.64)
          }
          if(j%5===3){
            // Narrow embrasures sit inside an ashlar reveal.
            const xx=x+s*1.845*ca,zz=z-s*1.845*sa
            details.block(xx,top-4.3,zz,.12,1.88,.41,angle,dark)
            for(const sign of [-1,1])details.block(xx+sa*.29*sign,top-4.45,zz+ca*.29*sign,.28,2.18,.19,angle,cap)
            details.block(xx,top-4.48,zz,.42,.18,.88,angle,cap)
            details.block(xx,top-2.43,zz,.3,.28,.8,angle,cap)
          }
          if(rnd()<.28){
            // Old water tracks below leaking coping and occasional vines.
            const drift=range(-.55,.55),len=range(.53,3.54)
            const pos=(along:number,y:number,w:number)=>point(x+s*w*ca+along*sa,top+y,z-s*w*sa+along*ca)
            details.quad(pos(drift,-len-.49,1.87),pos(drift+.12,-len-.28,1.88),
                         pos(.52,-.55,1.79),pos(-.47,-.55,1.79),rnd()>.4?lichen:damp,1.6,.59)
            for(let k=0;k<8;k++){
              const u=rnd(),h=-.68-u*len,d=drift*u+range(-.26,.26),w=1.84+.11*u
              details.quad(pos(d,h-.22,w+.13),pos(d+.15,h,w+.05),pos(d,h+.13,w),pos(d-.12,h,w+.06),creeper,.5,1.2)
            }
          }
        }
        // Divide the collision volume on slopes so flight along the coping
        // tracks the actual stone rather than a staircase of coarse bounds.
        const parts=Math.ceil(abs(l.top-r.top)/.26)+1
        for(let k=0;k<parts;k++){
          const u=(k+.5)/parts
          solid(l.x+u*(r.x-l.x),l.z+u*(r.z-l.z),1.9,step*.5/parts+.016,min(l.bottom,r.bottom),l.top+u*(r.top-l.top),angle)
        }
        if(rnd()<.27){
          const sign=rnd()<.5?1:-1
          for(let k=0;k<4;k++){
            const along=range(-1.35,1.35),width=range(1.92,5.25)*sign
            const xx=x+width*ca+along*sa,zz=z-width*sa+along*ca
            details.block(xx,height(xx,zz)-.22,zz,range(.36,1.18),range(.23,.71),range(.28,.92),angle+rnd(),grey(),.4,.74)
          }
        }
      }
      // A watchtower masks every change of bearing, with a stone fan of
      // corbels supporting the gallery. Several upper storeys have collapsed.
      const x=tower.x,z=tower.z,base=height(x,z)
      const ruined=side?i===3||i===6||i===8:i===2||i===5||i===7
      const rad=i===1?4.98:range(4.44,5.32)
      const crown=base+(i===1?16.8:ruined?15.6:range(17.25,22.64))
      const n=16,turn=2*PI/n
      const round=(r:number,y:number,t:number)=>point(x+sin(t)*r,y,z+cos(t)*r)
      function ring(batch:Stonework,lo:number,hi:number,r0:number,r1:number,col:T.Color,bottom=.78){
        for(let j=0;j<n;j++){
          const t=j*turn
          batch.quad(round(r0,lo,t),round(r0,lo,t+turn),round(r1,hi,t+turn),round(r1,hi,t),col,bottom,1)
        }
      }
      function obstruction(r:number,lo:number,hi:number){
        const half=r/9
        for(let j=-4;j<=4;j++){
          const h=2*j*half,w=Math.sqrt(r*r-h*h)
          solid(x+h,z,half,w,lo,hi)
        }
      }
      ring(walls,base-5,base+4.5,rad+1.24,rad,stone,.23)
      ring(walls,base+4.44,crown-1.72,rad,rad-.21,cap,.79)
      ring(walls,base+4.19,base+4.75,rad+.24,rad+.16,mortar)
      ring(walls,crown-1.76,crown-.65,rad-.2,rad+1,mortar,.41)
      ring(walls,crown-.69,crown+.65,rad+1.07,rad+.92,stone,.65)
      ring(walls,crown+.65,crown+.71,rad+.92,0.001,mortar)
      obstruction(rad+.43,base-5,base+4.65)
      obstruction(rad,base+4.65,crown-1.67)
      obstruction(rad+.97,crown-1.67,crown+.69)
      for(let j=0;j<n;j++){
        const t=(j+.5)*turn
        const block=(batch:Stonework,r:number,y:number,w:number,h:number,d:number,col:T.Color,s=1)=>{
          batch.block(x+sin(t)*r,y,z+cos(t)*r,w,h,d,t,col,.68,s)
        }
        block(details,rad+.26,crown-2.37,.68,1.61,.91,grey(),1.44)
        if(ruined){
          if(rnd()<.32)continue
          const h=range(.38,2.42)
          block(walls,rad+.38,crown+.6,1.35,h,1.04,grey(),.83)
          solid(x+sin(t)*(rad+.38),z+cos(t)*(rad+.38),.68,.52,crown+.6,crown+.6+h,t)
        }else{
          block(walls,rad+.44,crown+.5,1.63,1.55,1.01,grey(),.97)
          solid(x+sin(t)*(rad+.44),z+cos(t)*(rad+.44),.82,.5,crown+.5,crown+2.05,t)
        }
        if(!(j%2))continue
        const y=crown-5.98,wall=rad-.17
        block(walls,wall-.02,y,.84,2.62,.17,dark)
        for(const k of [-1,1]){
          details.block(x+sin(t)*wall+cos(t)*k*.47,y-.13,z+cos(t)*wall-sin(t)*k*.47,.21,2.85,.42,t,cap)
        }
        block(details,wall,y-.17,1.27,.22,.59,mortar)
        block(details,wall,y+2.59,1.22,.42,.45,cap,.67)
        if(!ruined&&rnd()<.15){
          block(lamps,wall+.084,y+.08,.43,2.24,.05,ember)
          block(details,wall+.12,y,.07,2.41,.06,dark)
          block(details,wall+.12,y+1.6,.54,.08,.08,dark)
        }
      }
      if(!ruined){
        const apex=crown+range(10.2,13.8)
        ring(roofs,crown+.56,crown+2.21,rad+.35,rad-.8,slateEdge,.39)
        ring(roofs,crown+2.19,crown+3.01,rad-.67,rad-1.52,slate)
        ring(roofs,crown+2.97,apex,rad-1.5,.15,slate)
        ring(roofs,apex-.36,apex+1.73,.23,.015,slateEdge)
        for(let k=0;k<9;k++){
          const lo=crown+.68+(apex-crown-.68)*k/9
          obstruction((rad+.34)*(1-(k+.5)/9),lo,lo+(apex-crown-.68)/9)
        }
        solid(x,z,.15,.15,apex-.5,apex+1.64)
      }
      append(walls,main,1760);append(details,fine,425)
    }
    append(roofs,tiles,1760)
  }
  append(lamps,glow,590)
  return (f:Frame)=>{
    const eye=f.camera.position
    for(const g of groups)g.mesh.visible=eye.distanceToSquared(g.center)<g.cut
    main.roughness=fine.roughness=.91-.36*f.rain
    tiles.roughness=.81-.42*f.rain
    const warmth=.85+.07*sin(f.time*3.1)+.07*sin(f.time*7.7)
    glow.color.setRGB(1.69*warmth,1.21*warmth,warmth)
  }
}
