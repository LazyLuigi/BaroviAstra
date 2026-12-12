import * as T from 'three'
import { fadeBand } from './meadows'
import {X,Z,collide,type Frame} from './geo'
import {height,noise,soil} from './topography'

type P = T.Vector3
type Tint = [number,number,number]
const {sin,cos,abs,min,max}=Math
const TAU=Math.PI*2
const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)
const turn=(p:P,a:number,r:number,h:number)=>v(p.x+r*cos(a),p.y+h,p.z+r*sin(a))
const mix=(p:P,q:P,t:number)=>p.clone().lerp(q,t)
const tone=(c:Tint,k:number):Tint=>[c[0]*k,c[1]*k,c[2]*k]
const bark:Tint=[1.06,1.04,.85], moss:Tint=[.57,.82,.39]
const level=94.46

// Each district uses three static batches. The same bough atlas is used by
// Svalich, with the branch axis bent down along the willow's pendulous shoots.
class Layer{
  xyz:number[]=[]; normal:number[]=[]; shade:number[]=[]; tex:number[]=[]
  wind:number[]=[]; idx:number[]=[]
  add(p:P,n:P,c:Tint,u:number,t:number,w=0){
    this.xyz.push(p.x,p.y,p.z);this.normal.push(n.x,n.y,n.z)
    this.shade.push(...c);this.tex.push(u,t);this.wind.push(w)
  }
  pair(){
    const b=this.wind.length-4
    this.idx.push(b,b+2,b+1,b+1,b+2,b+3)
  }
  stem(p:P,q:P,r:number,s:number,c:Tint=bark,k=5){
    const dir=q.clone().sub(p),length=dir.length()
    if(length<.015)return
    dir.normalize()
    const right=dir.clone().cross(abs(dir.y)>.96?v(1,0,0):v(0,1,0)).normalize()
    const up=dir.clone().cross(right)
    for(let i=0;i<=k;i++){
      const a=i*TAU/k,n=right.clone().multiplyScalar(cos(a)).addScaledVector(up,sin(a))
      const weight=.88+.16*sin(a*3+q.x)
      const u=i/k*min(1.7,r*5+.07)
      this.add(p.clone().addScaledVector(n,r*weight),n,tone(c,.77),u,0)
      this.add(q.clone().addScaledVector(n,s*weight),n,c,u,length*.51)
      if(i)this.pair()
    }
  }
  frond(p:P,q:P,angle:number,width:number,id:number,c:Tint,drape=0){
    const across=v(cos(angle),.13*sin(angle*2),sin(angle))
    const n=v(-sin(angle)*.58,.81,cos(angle)*.58)
    const knots=drape?3:1
    for(let i=0;i<=knots;i++){
      const t=i/knots,pt=mix(p,q,t)
      pt.y+=drape*t*(1-t)
      for(const side of [0,1]){
        const a=pt.clone().addScaledVector(across,width*(side-.5))
        this.add(a,n,tone(c,.63+.48*t),(id%4+.004+t*.992)*.25,
          (1-Math.floor(id/4)+.007+side*.986)*.2,t*(drape?.95:.53))
      }
      if(i)this.pair()
    }
  }
  compile(parent:T.Group,mat:T.Material,cast:boolean){
    if(!this.idx.length)return
    const g=new T.BufferGeometry()
    for(const [key,data,size] of [
      ['position',this.xyz,3],['normal',this.normal,3],['color',this.shade,3],
      ['uv',this.tex,2],['flex',this.wind,1]
    ] as const)g.setAttribute(key,new T.Float32BufferAttribute(data,size))
    g.setIndex(this.idx);g.computeBoundingSphere()
    const m=new T.Mesh(g,mat)
    m.receiveShadow=true;m.castShadow=cast;parent.add(m)
  }
}

export function wetland(scene:T.Scene){
  let seed=127
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  const range=(a:number,b:number)=>a+(b-a)*rnd()
  const loader=new T.TextureLoader()
  const atlas=loader.load('./needles.webp'),wood=loader.load('./willow.jpg')
  atlas.colorSpace=wood.colorSpace=T.SRGBColorSpace
  wood.wrapS=wood.wrapT=T.RepeatWrapping
  const timber=new T.MeshLambertMaterial({map:wood,vertexColors:true,side:T.DoubleSide})
  const foliage=new T.MeshLambertMaterial({map:atlas,alphaTest:.32,side:T.DoubleSide,vertexColors:true})
  const reeds=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})
  const wind={value:new T.Vector2()}
  for(const mat of [foliage,reeds]){
    mat.onBeforeCompile=shader=>{
      shader.uniforms.rustle=wind
      shader.vertexShader='attribute float flex; uniform vec2 rustle;\n'+shader.vertexShader
        .replace('#include <begin_vertex>',`#include <begin_vertex>
          float phase=dot(position.xz,vec2(.34,.17))+rustle.x*2.7;
          transformed.xz+=flex*rustle.y*vec2(.17*sin(phase)+.06*sin(phase*1.77),.082*cos(phase));
        `)
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal*=faceDirection;')
    }
    mat.customProgramCacheKey=()=>mat===foliage?'willow-fronds':'sedge'
  }
  // At the furthest edge of a district all leaves must have faded before
  // its CPU-side switch. The larger orchard extends 145 m from the centre.
  for(const mat of [timber,foliage,reeds])fadeBand(mat,635,965)
  const bx=X(544),bz=Z(525),kx=X(157),kz=Z(291)
  let bog:T.Group|undefined,grove:T.Group|undefined
  function marsh(){
    seed=4187359
    const group=new T.Group(),trunks=new Layer(),leaves=new Layer(),sedge=new Layer()
    group.name='Berez · flooded willow grove'
    const wave:Tint=[.46,.267,.165],dead:Tint=[.42,.23,.118]
    // Read the endpoints of the existing fallen timber. Thin trunks and
    // exposed roots must stay registered to the original obstacle volumes.
    const transform=new T.Matrix4()
    const standing:P[]=[]
    for(const obj of scene.children){
      if(!(obj instanceof T.InstancedMesh)||!(obj.geometry instanceof T.CylinderGeometry))continue
      const shape=obj.geometry.parameters
      if(shape.radiusTop!==.43||shape.radiusBottom!==1)continue
      let vigour=0
      for(let i=0;i<obj.count;i++){
        obj.getMatrixAt(i,transform)
        const m=transform.elements
        if(abs(m[12]-bx)>90||abs(m[14]-bz)>90)continue
        const base=v(0,-.5,0).applyMatrix4(transform),end=v(0,.5,0).applyMatrix4(transform)
        const r=Math.hypot(m[0],m[1],m[2])
        if(r>.3){
          vigour=range(.13,.60)
          const root=mix(base,end,(max(level,height(base.x,base.z))-base.y)/(end.y-base.y))
          standing.push(root)
          for(let j=0;j<10;j++){
            const angle=rnd()*TAU
            const top=turn(root,angle,.18,range(.52,1.8))
            const knot=turn(root,angle,r*1.8,range(.23,.68))
            const toe=turn(knot,angle+range(-.34,.34),range(.84,1.77),-.73)
            toe.y=min(knot.y-.45,height(toe.x,toe.z)-.23)
            trunks.stem(top,knot,.31,.173,moss)
            trunks.stem(knot,toe,.18,.041,tone(moss,.78))
          }
        }
        // Build an irregular bark sleeve over each straight primary limb.
        if(r>.094){
          const elbow=turn(mix(base,end,.58),i*2.4,r*.27,0)
          trunks.stem(base,elbow,r*1.25,r*.96,bark,8)
          trunks.stem(elbow,end,r*.98,r*.55,moss,8)
          for(let j=0;j<3;j++){
            const a=rnd()*TAU,p=turn(mix(base,end,range(.35,.91)),a,r*.63,0)
            leaves.frond(p,turn(p,a,range(.16,.54),-range(.52,1.38)),a+1.57,.49,2,[.42,.35,.215],.22)
          }
        }else{
          // Preserve some dead crowns among hanging veils of old leaves.
          const phase=rnd()*TAU,live=rnd()<vigour+.12
          for(let j=0;j<(live?4:2);j++){
            const a=phase+j*2.399
            const fork=turn(end,a,range(.48,1.6),range(-.15,.82))
            trunks.stem(end,fork,.034,.011,bark,3)
            leaves.frond(end,turn(fork,a,.49,.5),a+1.05,live?.71:.36,live?4:6,live?wave:dead)
            if(!live)continue
            const hang=min(fork.y-level-.42,range(.98,3.55))
            const tip=turn(fork,a,range(.28,1.14),-hang)
            leaves.frond(fork,tip,a+1.48,range(.28,.65),j===2?6:4,
              tone(wave,range(.55,1.17)),.94)
            if(j%2===0)leaves.frond(fork,turn(tip,a,.47,.21),a,.37,5,[.38,.26,.12],.48)
          }
        }
      }
    }
    // Cattails follow the shallows, sedge hummocks cover the peat islands.
    function rush(x:number,z:number,y:number,h:number){
      const hue:Tint=rnd()<.48?[.26,.24,.091]:[.16,.19,.076]
      const a=rnd()*TAU
      for(let j=0;j<15;j++){
        const theta=a+2.4*j,c=cos(theta),s=sin(theta)
        const l=h*range(.48,1.2),d=h*range(.15,.55),w=range(.013,.038)
        const n=v(c*.27,.95,s*.27)
        for(let i=0;i<=2;i++){
          const t=.5*i,bend=d*(t*t+.14)
          const light=tone(hue,.26+t*.82)
          for(const k of [-1,1]){
            const off=k*w*(1.025-t*t)
            sedge.add(v(x+c*bend+s*off,y+l*t*(1.-.33*t),z+s*bend-c*off),n,light,0,0,t*.73)
          }
          if(i)sedge.pair()
        }
      }
      if(h>1.17&&rnd()>.64){
        const p=v(x,y,z),q=turn(p,a,.15,h*.91)
        trunks.stem(p,q,.017,.012,[2.,1.66,.53],3)
        trunks.stem(q,turn(q,a,.026,.29),.056,.047,[.72,.45,.21],4)
      }
    }
    for(let i=0;i<3250;i++){
      const a=rnd()*TAU,d=84*sqrtRand()
      const x=bx+d*cos(a),z=bz+d*sin(a),h=height(x,z)
      if(h<level-.72||noise(x*.149,z*.149)<-.26)continue
      if(h>level-.24&&rnd()<.41){
        const p=v(x,h-.087,z)
        for(let j=0;j<8;j++){
          const a=j*2.4,top=turn(p,a,range(.37,1.12),range(.3,.72))
          leaves.frond(p,top,a+1.3,.51,j%2?3:2,[.64,.52,.33],.54)
        }
      }else rush(x,z,max(h-.07,level-.16),h>level?.79:range(.84,1.92))
    }
    function sqrtRand(){return Math.sqrt(rnd())}
    for(const root of standing)for(let k=0;k<8;k++){
      const p=turn(root,k*2.4,range(.45,2.38),0)
      rush(p.x,p.z,max(height(p.x,p.z),level)-.14,range(.76,1.48))
    }
    // Broken rings of curled pads and floating leaf litter.
    for(let i=0;i<95;i++){
      const p=turn(v(bx,level+.029,bz),TAU*rnd(),81*sqrtRand(),0)
      if(height(p.x,p.z)>level-.13)continue
      for(let j=0;j<13;j++){
        const q=turn(p,TAU*rnd(),range(.08,2.7),0),a=TAU*rnd(),r=range(.074,.36)
        const tint:Tint=rnd()<.78?[.082,.114,.036]:[.133,.075,.031]
        const base=sedge.wind.length,n=v(0,1,0)
        sedge.add(q,n,tone(tint,.44),0,0)
        for(let k=0;k<9;k++){
          sedge.add(turn(q,a+.73*k,r*range(.87,1.),range(.004,.036)),n,tint,0,0)
          if(k)sedge.idx.push(base,base+k,base+k+1)
        }
      }
    }
    trunks.compile(group,timber,true);leaves.compile(group,foliage,true);sedge.compile(group,reeds,false)
    scene.add(group)
    return group
  }
  function orchard(){
    seed=5519566
    const group=new T.Group(),trunks=new Layer(),leaves=new Layer()
    group.name='Krezk · terraced orchards'
    function anchor(dx:number,dz:number,space:number){
      const x=kx+dx,z=kz+dz,y=height(x,z)
      if(soil.road<space+1.5||soil.stream<space||abs(dx)<6+space)return
      if(collide(v(x,y+1,z),space))return
      return v(x,y-.27,z)
    }
    function apple(root:P,h:number){
      const kink=turn(root,rnd()*TAU,.29,h*.31)
      trunks.stem(root,kink,.3,.2,bark,7)
      const phase=rnd()*TAU
      const id=rnd()<.42?4:rnd()<.78?5:6
      for(let j=0;j<7;j++){
        const a=phase+j*2.4
        const base=turn(kink,a,h*range(.13,.25),h*range(.15,.35))
        trunks.stem(kink,base,.12,.078,bark)
        for(let i=0;i<5;i++){
          const angle=a+range(-1.54,1.54)
          const b=turn(base,angle,h*range(.11,.23),h*range(.12,.29))
          trunks.stem(base,b,.055,.016,moss,4)
          for(let k=0;k<4;k++){
            const t=angle+range(-1.78,1.78)
            const c=turn(b,t,h*range(.14,.26),h*range(.11,.24))
            const tint:Tint=[.93,1.19,.78]
            leaves.frond(b,c,t+1.36,h*.33,id,tone(tint,range(.64,1.17)))
          }
        }
      }
    }
    function spruce(root:P,h:number){
      const top=turn(root,rnd()*TAU,h*.071,h)
      trunks.stem(root,top,h*.019,.018,bark,8)
      for(let j=0;j<74;j++){
        const a=j*2.399+root.x,t=j/74
        const p=mix(root,top,.14+t*.86)
        const d=h*(.028+.224*(1-t))*range(.68,1.14)
        const q=turn(p,a,d,d*(.51*t-.39))
        const tint=tone([.94,1.13,.97],.65+.65*t)
        leaves.frond(p,q,a+1.56,d*.84,j%3,tint)
        leaves.frond(p,turn(q,a,.24,-d*.29),a+.7,d*.65,j%3,tint)
      }
    }
    // Narrow crofts between the houses follow the irregular old street grid.
    for(const side of [-1,1])for(let row=-3;row<=3;row++){
      const dz=row*26.3+12.6
      for(let j=0;j<10;j++){
        const dx=side*(11+8.05*j)
        if(Math.hypot(dx,dz)>96)continue
        const p=anchor(dx+range(-.63,.63),dz+range(-1.23,1.23),2.68)
        if(!p||abs(height(p.x+2,p.z)-p.y)>1.52)continue
        if(j%3===0&&rnd()<.17)spruce(p,range(8.7,14.4))
        else if(rnd()<.56)apple(p,range(4.3,7.79))
      }
      const offset=11+rnd()*24,reach=range(16,54)
      let last:P|undefined
      for(let k=0;k<reach;k+=2.25){
        const dx=side*(offset+k),z=dz+3.46
        if(Math.hypot(dx,z)>99)break
        const p=anchor(dx,z,.61)
        if(!p){last=undefined;continue}
        const top=turn(p,TAU*rnd(),.12,range(1.47,1.87))
        trunks.stem(p,top,.104,.09)
        if(last&&abs(last.y-top.y)<1.02){
          for(let j=0;j<2;j++)trunks.stem(turn(last,0,0,-.21-j*.39),turn(top,0,0,-.27-j*.39),.057,.05)
        }
        last=top
        const h=range(1.15,2.52)
        for(let j=0;j<12;j++){
          const a=j*2.399
          leaves.frond(p,turn(p,a,h*range(.34,.81),h*range(.54,1.18)),a+1.48,h*.56,
            j%3===0?4:2,[.87,1.12,.62])
        }
      }
    }
    // Fir thickets along the ramp and at the foot of the abbey escarpment.
    for(let i=0;i<118;i++){
      const a=i*2.4,d=range(80,137)
      const x=cos(a)*d,z=sin(a)*d
      if(abs(d-105)<6||d>112&&z>65)continue
      const p=anchor(x,z,2.7)
      if(p)spruce(p,range(7.,19.))
    }
    for(let i=0;i<59;i++){
      const x=range(4,98),z=-x+range(4.2,15.)*(i%2?-1:1)
      const p=anchor(x,z,1.23)
      if(p)spruce(p,range(6.6,15.2))
    }
    trunks.compile(group,timber,true);leaves.compile(group,foliage,true)
    scene.add(group)
    return group
  }
  return (f:Frame)=>{
    const p=f.camera.position
    wind.value.set(f.windTime??f.time,f.wind)
    const swamp=(p.x-bx)**2+(p.z-bz)**2<1080**2
    const trees=(p.x-kx)**2+(p.z-kz)**2<1125**2
    if(swamp&&!bog)bog=marsh()
    if(trees&&!grove)grove=orchard()
    if(bog)bog.visible=swamp
    if(grove)grove.visible=trees
  }
}
