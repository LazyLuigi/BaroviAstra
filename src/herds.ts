import * as T from 'three'
import { X, Z, type Frame } from './geo'
import { height, smooth } from './topography'
import { fadeBand } from './meadows'

const {sin,cos,hypot,max,min,abs,PI}=Math
const TAU=2*PI
type Kind='cattle'|'sheep'
type Pasture={u:number,v:number,kind:Kind,count:number,bearing:number}
export const herdSites:Pasture[]=[
  {u:1231.6,v:610.9,kind:'sheep',count:10,bearing:-1.85},
  {u:1223,v:603,kind:'cattle',count:8,bearing:-1.78},
  {u:1219,v:618,kind:'cattle',count:5,bearing:.7},
  {u:629,v:333,kind:'sheep',count:8,bearing:-.84},
  {u:162,v:300,kind:'sheep',count:6,bearing:.36},
  {u:205,v:449,kind:'cattle',count:7,bearing:-.28},
  {u:775.72,v:387.85,kind:'sheep',count:6,bearing:-.84},
  {u:1251,v:611,kind:'cattle',count:6,bearing:-2.17}
]

// Grazing plots in old paddocks, gaps in the woods and alongside the road.
// Each point has enough room for a full turn. The first is a lookout.
const offsets=[
  [0,0],[3.3,1.3],[-1.3,3.8],[5.4,-2.5],[-4.7,1.5],[-2.8,-3.3],
  [-5.8,4.7],[1.4,-4.7],[4.8,4.6],[-6.3,-1.7]
]
const hides=[0x956446,0x684933,0xb47349,0x55382b,0x9a512e,0x473b32,0xc0ad8e]
const fleece=[0xeddcbb,0xb3a188,0xe5d9c2,0xf2e5d2,0x5b4b3b,0xd7c8b3,0xdac7a8]
const random=(n:number)=>{const a=sin(n*112.821)*7163;return a-Math.floor(a)}
const feet=[[-.62,-.226],[-.62,.226],[.55,.222],[.55,-.222]]
export const herdAnimals=herdSites.flatMap(({u,v,kind,count,bearing},site)=>
  Array.from({length:count},(_,i)=>{
    const cow=kind==='cattle',seed=129+site*53+i*17
    const r=(j:number)=>random(seed+j)
    const phase=r(4)*TAU,jitter=i===0||i===2?0:cow?.42:.72
    const [dx,dz]=offsets[i],x=X(u)+dx+jitter*sin(phase),z=Z(v)+dz+jitter*cos(phase),y=height(x,z)
    const yaw=bearing+(i===0?0:(r(0)-.5)*1.8+(r(1)<.23?PI:0))
    const young=i===2||i===6
    const scale=(cow?1:.64)*(young?.73:1)*(.945+.132*r(2))
    const color=new T.Color((cow?hides:fleece)[(site+i*3)%7]).multiplyScalar(.92+r(3)*.17)
    const tone=new T.Vector4(color.r,color.g,color.b,seed*.115)
    const rise=(a:number,b:number)=>(height(x+scale*(a*cos(yaw)+b*sin(yaw)),z+scale*(b*cos(yaw)-a*sin(yaw)))-y)/scale
    const ground=feet.map(([a,b])=>rise(a,b))
    const muzzle=rise(1.07,0)
    return {site,x,y,z,kind,yaw,scale,tone,ground,muzzle,phase,tempo:.45+.32*r(5),
      walks:i===2,lookout:i===0,horned:!young&&(cow?i%3!==1:i===0||i===5)}
  }))
type Animal=typeof herdAnimals[number]

// A section is [centre X,Y,Z, dorsal radius, lateral radius]. Parallel
// transport of the two axes keeps the profile coherent around bent limbs,
// the dewlap, the ram's horn, and the transition from forehead to muzzle.
type Section=[number,number,number,number,number]
type Point=[number,number,number]
const coat=0xffffff,claw=0x342c28,nose=0x695447,face=0x806954
class Loft {
  pos:number[]=[];rgb:number[]=[];indices:number[]=[];skin:number[]=[]
  sweep(path:Section[],n:number,color:number|number[],hide=0,rough=0){
    const from=this.pos.length/3,normal=new T.Vector3(),lateral=new T.Vector3(0,0,1)
    const dir=new T.Vector3(),col=new T.Color()
    for(let i=0;i<path.length;i++){
      const lo=path[max(0,i-1)],hi=path[min(path.length-1,i+1)]
      const [x,y,z,h,w]=path[i]
      dir.set(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2]).normalize()
      normal.crossVectors(lateral,dir)
      if(normal.lengthSq()<.0001)normal.set(0,1,0)
      normal.normalize()
      lateral.crossVectors(dir,normal).normalize()
      col.setHex(typeof color==='number'?color:color[min(i,color.length-1)])
      for(let j=0;j<n;j++){
        const angle=(j+(i%2)*.28)*TAU/n
        const variation=random(from+13*i+j*27)-.5
        const h1=h*cos(angle)*(1+rough*variation),w1=w*sin(angle)*(1+rough*variation)
        const py=y+h1*normal.y+w1*lateral.y
        this.pos.push(x+h1*normal.x+w1*lateral.x,py,z+h1*normal.z+w1*lateral.z)
        const shade=(.91+.45*(py-y)+.08*cos(angle))*(1+variation*(.052+1.3*rough))
        this.rgb.push(shade*col.r,shade*col.g,shade*col.b)
        this.skin.push(hide)
        const a=from+i*n+j,b=from+i*n+(j+1)%n
        if(i>0)this.indices.push(a-n,b-n,a,b-n,b,a)
      }
    }
    const last=from+n*(path.length-1)
    for(let j=1;j<n-1;j++)this.indices.push(from,from+j+1,from+j,last,last+j,last+j+1)
  }
  oval([x,y,z]:Point,[l,h,w]:Point,col:number,hide=0,n=9){
    const rings:Section[]=[]
    for(let i=-3;i<=3;i++){
      const f=i*.515
      rings.push([x+l*sin(f),y,z,h*cos(f),w*cos(f)])
    }
    this.sweep(rings,n,col,hide)
  }
  shape(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3))
    g.setAttribute('fur',new T.Float32BufferAttribute(this.skin,1))
    g.setIndex(this.indices);g.computeVertexNormals()
    return g
  }
}

function torso(cow:boolean){
  const g=new Loft()
  if(cow){
    g.sweep([
      [-.962,1.05,0,.065,.09],[-.91,1.02,0,.218,.221],[-.82,1,0,.335,.326],
      [-.705,.99,0,.389,.373],[-.59,.979,0,.391,.349],[-.455,.982,0,.363,.311],
      [-.31,.951,0,.375,.327],[-.15,.924,0,.404,.365],[.055,.928,0,.411,.386],
      [.252,.954,0,.391,.366],[.40,.979,0,.396,.32],[.56,1,0,.388,.332],
      [.69,.99,0,.33,.31],[.784,.941,0,.245,.224],[.838,.937,0,.134,.139],
      [.86,.915,0,.016,.02]
    ],24,coat,1,.022)
    g.oval([-.495,.617,0],[.22,.171,.179],0xbf8e75)
    for(const z of [-.082,.082])for(const x of [-.569,-.436])
      g.sweep([[x,.501,z,.035,.034],[x-.013,.382,z,.023,.022]],7,0xb5856e)
  }else{
    const wool:Section[]=[]
    for(let j=0;j<=32;j++){
      const t=(j/32-.5)*3.11
      // Heavy unshorn fleece, round haunches and a narrower shoulder.
      const k=Math.pow(cos(t),.67),x=.962*sin(t)-.049
      wool.push([x,.966+.045*sin(3*t),0,k*.485,k*.435*(1-.09*x)])
    }
    g.sweep(wool,36,coat,1,.114)
  }
  return g.shape()
}

// The neck rotates about the shoulder, so the muzzle can reach the ground
// without the legs sliding. The jaw, dark tear ducts, ears and nose have
// their own silhouettes even when the head is foreshortened.
function head(cow:boolean){
  const g=new Loft()
  const c=cow?coat:face,skin=2
  g.sweep([[-.17,-.033,0,.218,.221],[.041,-.052,0,.31,.29],[.18,-.034,0,.332,.289],
    [.36,.043,0,.262,.245],[.553,.121,0,.217,.193],[.691,.169,0,.18,.156],[.77,.185,0,.078,.099]],
    cow?16:22,coat,1,cow?.02:.097)
  if(cow)g.sweep([[.085,-.191,0,.095,.044],[.151,-.349,0,.092,.057],
    [.338,-.265,0,.117,.038],[.519,-.143,0,.073,.043],[.609,.035,0,.05,.023]],8,0xb2a29a,1)
  else g.oval([.666,.241,0],[.235,.237,.229],coat,1,14)
  g.sweep([[.529,.154,0,.085,.12],[.626,.176,0,.22,.21],[.762,.164,0,.245,.208],
    [.873,.098,0,.198,.166],[.91,.039,0,.157,.148],[.952,-.019,0,.134,.135],
    [1.046,-.091,0,.102,.136],[1.059,-.119,0,.03,.096]],16,c,skin)
  g.oval([.91,-.071,0],[.142,.112,.128],c,skin)
  g.oval([1.019,-.116,0],[.082,.075,.121],nose)
  g.oval([1.053,-.08,0],[.085,.076,.148],cow?0x97756a:0x5f4b3b)
  for(const s of [-1,1]){
    const ear:Section[]=[[.638,.235,s*.149,.023,.036],[.604,.274,s*.227,.069,.056],
      [.577,.299,s*.327,.074,.037],[.528,.27,s*.429,.015,.013]]
    g.sweep(ear,9,c,skin)
    g.sweep([[.657,.27,s*.219,.014,.026],[.628,.288,s*.319,.036,.027],
      [.555,.279,s*.399,.005,.006]],7,0x995f52)
    g.oval([.835,.175,s*.182],[.063,.047,.028],0x3a2a1f)
    g.oval([.842,.178,s*.203],[.033,.026,.018],0x130f0a)
    g.oval([.847,.189,s*.22],[.009,.008,.004],0xd0cdc2,0,6)
    g.oval([1.108,-.07,s*.083],[.023,.024,.024],0x191310,0,6)
  }
  return g.shape()
}

function horns(cow:boolean){
  const g=new Loft()
  for(const s of [-1,1]){
    if(cow)g.sweep([[.698,.327,s*.121,.064,.071],[.674,.41,s*.212,.054,.049],
      [.684,.457,s*.302,.044,.039],[.721,.519,s*.407,.032,.029],
      [.774,.633,s*.469,.003,.003]],9,[0x796455,0xc9ac83,0xc8b38f,0x7d6953,0x2b2219])
    else{
      const path:Section[]=[],colors:number[]=[]
      for(let i=0;i<24;i++){
        const t=i/23,a=t*PI*1.63-.43,r=.253-t*.11,d=.09*Math.pow(1-t,.56)+.004
        path.push([.655-r*sin(a),.149+r*cos(a),s*(.164+.24*t),d,d])
        colors.push(i%2?0xa28769:0x776551)
      }
      g.sweep(path,10,colors)
    }
  }
  return g.shape()
}

function limb(cow:boolean,rear:boolean){
  const g=new Loft()
  const knee=rear?-.091:.034
  const leg:Section[]=[[0,1.254,0,.057,.058],[.015,1.071,0,rear?.231:.149,.114],
      [.009,.932,0,rear?.274:.184,.154],[.021,.74,0,rear?.201:.15,.127],
      [rear?.071:.021,.576,0,rear?.131:.095,.086],[knee,.383,0,.077,.073],
      [knee*.77,.307,0,.051,.049],[-.042,.174,0,.055,.05],[0,.068,0,.061,.056]]
  if(cow)g.sweep(leg,11,coat,1,.014)
  else{
    g.sweep([...leg.slice(0,6),[knee*.89,.349,0,.068,.064]],11,coat,1,.052)
    g.sweep([[knee,.385,0,.061,.056],...leg.slice(6)],9,face)
  }
  for(const s of [-1,1])g.sweep([[-.046,.097,s*.031,.035,.032],[.034,.095,s*.034,.048,.036],
    [.121,.057,s*.041,.043,.037],[.139,.027,s*.046,.021,.032]],8,claw)
  return g.shape()
}

function tail(cow:boolean){
  const g=new Loft()
  if(cow){
    g.sweep([[.048,-.008,0,.054,.048],[-.071,-.145,0,.045,.04],[-.11,-.397,0,.027,.026],
      [-.13,-.609,0,.025,.023],[-.19,-.794,0,.025,.023]],8,coat,1)
    g.sweep([[-.14,-.656,0,.03,.028],[-.159,-.771,0,.062,.054],[-.207,-.872,0,.071,.068],
      [-.254,-.993,0,.007,.006]],9,0x32271f)
  }else g.sweep([[0,0,0,.069,.083],[-.117,-.147,0,.088,.104],[-.124,-.297,0,.081,.067],[-.106,-.368,0,.012,.02]],11,coat,1,.09)
  return g.shape()
}

function coatMaterial(cow:boolean){
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.96})
  m.customProgramCacheKey=()=>cow?'piebald':'fleece'
  m.onBeforeCompile=shader=>{
    const vary='varying vec3 hairPoint; varying vec4 markings; varying float coverage;\n'
    shader.vertexShader=vary+'attribute vec4 animalTint; attribute float fur;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
        hairPoint=position; markings=animalTint; coverage=fur;`)
    shader.fragmentShader=vary+`
      vec4 coatGrain(vec4 n){
        n=fract(n*.1031); n*=n+33.33;
        return fract(n*(n+n));
      }
      float tuft(vec3 p){
        vec3 a=fract(p);
        a=a*a*(3.-2.*a);
        vec4 n=dot(floor(p),vec3(1.,157.,113.))+vec4(0.,1.,157.,158.);
        vec4 b=mix(coatGrain(n),coatGrain(n+113.),a.z);
        return mix(mix(b.x,b.y,a.x),mix(b.z,b.w,a.x),a.y)-.5;
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',
      `#include <color_fragment>
      float footprint=length(fwidth(hairPoint));
      if(coverage>.001){
        vec3 p=hairPoint;
        float seed=markings.a;
        float streak=tuft(p*14.+seed);
        float curls=tuft(p*45.+seed)*(1.-smoothstep(.012,.06,footprint));
        vec3 tone=markings.rgb;`+(cow?`
        float folds=sin(p.x*7.4+seed*.5+sin(11.*p.z))+cos(p.y*8.6+seed+p.x*4.);
        float pattern=folds+.6*streak+.26*curls+.53*sin(p.z*14.+p.y*9.+seed);
        float spot=smoothstep(1.09,1.27,pattern);
        if(coverage>1.5){
          float width=.055+.19*p.y+streak*.028;
          float blaze=1.-smoothstep(width-.013,width+.013,abs(p.z+.021*sin(13.*p.y+seed)));
          spot=max(spot,blaze*smoothstep(-.075,.095,p.y));
        }
        tone=mix(tone,vec3(.69,.60,.46),spot*smoothstep(.2,.52,fract(seed)));
        tone*=1.+.13*streak+.10*curls;
        `:`
        if(coverage>1.5){
          tone=vec3(1.06+.3*sin(seed)+streak*.12+.24*p.y);
        }else{
          tone*=.97+.19*streak+.48*curls;
        }
        `)+`
        diffuseColor.rgb*=tone;
      }`)
  }
  fadeBand(m,234,345)
  return m
}

// A lamb or calf periodically walks to a new bite. The orbit and hoof
// phases repeat together, so seeking to any time also restores the contacts.
const orbit=1.05
const lag=[0,.5,.75,.25]
function progress(a:Animal,t:number){
  const u=(t/(21+11*a.tempo)+a.phase/TAU)%1
  return smooth(.02,.69,u)
}

// Terrain-conforming soft occlusion outside the moving shadow camera.
// Only the single moving animal in each field needs a new contact patch.
function bedding(site:number){
  const rgb:number[]=[],idx:number[]=[]
  const members=herdAnimals.filter(a=>a.site===site)
  const pos=new T.BufferAttribute(new Float32Array(members.length*9*13*3),3)
  let previous=Infinity
  function update(time:number,init=false){
    const t=progress(members[2],time)
    if(t===previous&&!init)return
    previous=t
    for(let n=0;n<members.length;n++){
      const a=members[n]
      if(!a.walks&&!init)continue
      const yaw=a.yaw+(a.walks?TAU*t:0),cs=cos(yaw),sn=sin(yaw)
      const base=n*117
      for(let i=0;i<9;i++)for(let j=0;j<13;j++){
        const u=(j-6)/6,v=(i-4)/4,k=base+i*13+j
        const localX=1.46*u*a.scale,localZ=.8*v*a.scale+(a.walks?orbit:0)
        const x=a.x+localX*cs+localZ*sn,z=a.z+localZ*cs-localX*sn
        pos.setXYZ(k,x,height(x,z)+.043,z)
        if(init){
          rgb.push(.014,.011,.008,.53*Math.pow(max(0,1-u*u-v*v),2))
          if(i*j)idx.push(k-14,k-1,k,k-14,k,k-13)
        }
      }
    }
    pos.needsUpdate=true
  }
  update(0,true)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',pos)
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,4))
  geo.setIndex(idx)
  return {geo,update}
}

function stock(scene:T.Scene,kind:Kind,view:T.Frustum){
  const animals=herdAnimals.filter(a=>a.kind===kind)
  const cow=kind==='cattle', m=coatMaterial(cow)
  const matrices:T.InstancedMesh[]=[]
  function part(geometry:T.BufferGeometry,name:string,capacity=animals.length){
    const mesh=new T.InstancedMesh(geometry,m,capacity)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    const tint=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4)
    tint.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('animalTint',tint)
    mesh.name=(cow?'Cattle':'Sheep')+' · '+name
    mesh.frustumCulled=false;mesh.visible=false
    mesh.receiveShadow=mesh.castShadow=true
    scene.add(mesh);matrices.push(mesh)
    return (a:Animal,mat:T.Matrix4)=>{
      const index=mesh.count++,c=a.tone
      mesh.setMatrixAt(index,mat)
      tint.setXYZW(index,c.x,c.y,c.z,c.w)
    }
  }
  const body=part(torso(cow),'flanks'),neck=part(head(cow),'heads'),hornsUp=part(horns(cow),'horns')
  const hind=part(limb(cow,true),'hind legs',animals.length*2)
  const fore=part(limb(cow,false),'forelegs',animals.length*2)
  const swish=part(tail(cow),'tails')
  const root=new T.Matrix4(),local=new T.Matrix4(),pose=new T.Matrix4(),euler=new T.Euler()
  const origin=new T.Vector3(),q=new T.Quaternion(),size=new T.Vector3()
  const margin=new T.Sphere(new T.Vector3(),12) // includes orbit and long cast shadows
  function joint(x:number,y:number,z:number,roll=0,yaw=0,pitch=0,stretch=1){
    q.setFromEuler(euler.set(roll,yaw,pitch,'YXZ'))
    local.compose(origin.set(x,y,z),q,size.set(1,stretch,1))
    return pose.multiplyMatrices(root,local)
  }
  return (f:Frame)=>{
    for(const mesh of matrices)mesh.count=0
    const p=f.camera.position
    for(const a of animals){
      const dist=hypot(a.x-p.x,a.z-p.z,a.y-p.y)
      if(dist>349)continue
      margin.center.set(a.x,a.y+1,a.z)
      if(!view.intersectsSphere(margin))continue
      const t=f.time*a.tempo,phase=t+a.phase
      const track=a.walks?progress(a,f.time):0,scale=a.scale
      const yaw=a.yaw+track*TAU,cs=cos(yaw),sn=sin(yaw)
      const r=a.walks?orbit:0
      const px=a.x+sn*r,pz=a.z+cs*r,ground=a.walks?height(px,pz):a.y
      const walking=smooth(0,.026,min(track,1.-track))
      const strides=Math.round(TAU*r/(scale*.8)),cycle=track*strides
      const alert=max(walking*.8,a.lookout?.84:0,smooth(.53,.96,cos(phase)),.76*(1-smooth(5,16,dist)))
      const breathing=.011*sin(phase*3.1)+.009*abs(sin(TAU*cycle))
      const sway=sin(phase*.66)*.019+.013*sin(TAU*cycle)
      const step=smooth(.963,.998,cos(phase*.4))
      root.makeRotationY(yaw).scale(size.setScalar(scale)).setPosition(px,ground,pz)
      body(a,joint(0,breathing,sway,0,0,.012*sin(phase*.81),1+.003*sin(phase*3.1)))
      for(let j=0;j<4;j++){
        const [x,z]=feet[j]
        let lift=j===2?step*.115:0,dx=lift*.42,dz=0,rise=a.ground[j]
        if(a.walks){
          // First 60% of the stride is stance, the hoof planted at the
          // mid-stance point. Only the swing advances to the next footprint.
          const phase=(cycle+lag[j])%1,swing=smooth(.6,1,phase)
          const moving=smooth(0,.63,min(cycle,strides-cycle))
          const angle=(swing+.3-phase)*TAU/strides*moving
          dx=x*(cos(angle)-1)+(z+r/scale)*sin(angle)
          dz=(z+r/scale)*(cos(angle)-1)-x*sin(angle)
          lift=.114*4*swing*(1-swing)*moving
          rise=(height(px+scale*((x+dx)*cs+(z+dz)*sn),pz+scale*((z+dz)*cs-(x+dx)*sn))-ground)/scale
        }
        rise+=lift-.026
        const vertical=1.-rise+.5*breathing
        const draw=j<2?hind:fore
        draw(a,joint(x+dx,rise,z+dz,Math.atan2(sway-dz,vertical),0,
          Math.atan2(dx,hypot(vertical,sway-dz)),hypot(vertical,dx,sway-dz)))
      }
      swish(a,joint(cow?-.873:-.919,1.25+breathing,sway,
        (.065+.56*smooth(.28,.92,sin(phase*1.26)))*sin(phase*4.68)))
      const low=-1.108+.046*cos(phase*4.2)+min(.28,max(-.14,a.muzzle*1.82))
      const turn=(.13+.36*alert)*sin(phase*1.4)
      neck(a,joint(.464,1.093+breathing,sway,.035*sin(phase),turn,
        low+alert*(.03-low+.065*sin(phase*1.92))))
      if(a.horned)hornsUp(a,pose)
    }
    for(const mesh of matrices){
      mesh.visible=mesh.count>0
      if(!mesh.visible)continue
      mesh.instanceMatrix.needsUpdate=true
      mesh.geometry.getAttribute('animalTint').needsUpdate=true
    }
  }
}

export function herds(scene:T.Scene){
  const view=new T.Frustum(),clip=new T.Matrix4()
  const sheep=stock(scene,'sheep',view),cattle=stock(scene,'cattle',view)
  const mat=new T.MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
  fadeBand(mat,78,132)
  const pads=herdSites.map((_,i)=>{
    const {geo,update}=bedding(i)
    const mesh=new T.Mesh(geo,mat)
    mesh.name='Pasture · '+(i+1)
    scene.add(mesh)
    return {mesh,update}
  })
  return (f:Frame)=>{
    f.camera.updateMatrixWorld()
    view.setFromProjectionMatrix(clip.multiplyMatrices(f.camera.projectionMatrix,f.camera.matrixWorldInverse))
    sheep(f);cattle(f)
    for(let i=0;i<pads.length;i++){
      const a=herdSites[i],p=f.camera.position
      const pad=pads[i]
      pad.mesh.visible=hypot(X(a.u)-p.x,Z(a.v)-p.z)<147
      if(pad.mesh.visible)pad.update(f.time)
    }
  }
}
