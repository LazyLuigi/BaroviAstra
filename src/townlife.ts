import * as T from 'three'
import { X, Z, solid, type Frame } from './geo'
import { height, smooth } from './topography'
import { Fabric, farm, outfit, patina, rig } from './folk'
import { fadeBand } from './meadows'

const { PI, sin, cos, abs, min, max }=Math
const H=PI*.5
const town=[[1208,613],[617,316],[157,291]]
type SetPiece='stall'|'wash'|'cart'|'sacks'|'barrel'|'woodpile'
type Beat=[district:number,x:number,z:number,yaw:number,kind:SetPiece]
const beats:Beat[]=[
  [0,191,5.9,PI,'cart'],[0,188.4,6.6,1.3,'sacks'],
  [0,157,-5.7,.04,'stall'],[0,154.6,-5.65,.23,'barrel'],
  [0,149.5,5.71,PI,'wash'],[0,104,-4.05,.34,'woodpile'],
  [0,63.8,3.54,PI,'barrel'],[0,33.8,-3.93,0,'sacks'],
  [0,13.66,3.47,PI,'barrel'],[0,-31,-3.72,.22,'woodpile'],
  [0,-65,-41,-H,'barrel'],[0,-71.7,-87,H,'sacks'],
  [1,-36.95,42,-H,'stall'],[1,-36.87,44.78,1,'barrel'],
  [1,-48.12,26,H,'wash'],[1,-48,2,H,'stall'],[1,-48,-.77,2,'sacks'],
  [1,-37,-21,-H,'cart'],[1,-36.9,-46,-H,'wash'],
  [1,-15,118,PI,'cart'],[1,3,113.1,0,'stall'],
  [1,5.64,113.5,.34,'barrel'],[1,14,9,-H,'stall'],[1,14.4,6.35,.8,'sacks'],
  [2,6,36,-H,'cart'],[2,5.5,31,-H,'woodpile'],[2,-5.5,19,H,'wash'],
  [2,6,8.5,-H,'stall'],[2,5.9,11.22,.13,'barrel'],[2,-5,-33,H,'cart'],
  [2,5,-54,-H,'wash'],[2,-5,-50,H,'woodpile']
]
type Job='trader'|'caller'|'pilgrim'|'porter'|'keeper'|'washer'
type Person={district:number,x:number,z:number,yaw:number,job:Job,length:number,offset:number,shelter:boolean}
const crowd:Person[]=[]
function add(district:number,x:number,z:number,yaw:number,job:Job,length=0,offset=0,shelter=false){
  crowd.push({district,x,z,yaw,job,length,offset,shelter})
}
// Walkers travel in pairs with a slight stagger and pause at the ends of
// each walk. Each lane is in metres relative to the village or town square.
function lane(d:number,x:number,z:number,yaw:number,length:number,phase:number,pair=false){
  add(d,x,z,yaw,'pilgrim',length,phase)
  if(pair)add(d,x+cos(yaw)*1.02-.57*sin(yaw),z-sin(yaw)*1.02-.57*cos(yaw),yaw,'porter',length,phase)
}
lane(0,218,2.84,H,35,.47,true)
lane(0,175,-2.49,-H,18,.74)
lane(0,134,2.41,H,29,.28,true)
lane(0,98,-1.81,H,19,.78)
lane(0,73,2.17,-H,19,.23)
lane(0,27,-2.23,-H,19,.67)
lane(0,-3,2.94,H,20,.21,true)
lane(0,-45,-2.29,H,21,.58)
lane(0,-65.94,-68,0,29,.32)
lane(0,-69.42,-121,0,23,.97)
add(0,42.5,-2.91,PI,'keeper')
add(0,51.7,3.04,.32,'caller')
add(0,118.4,2.9,-.35,'keeper')
add(0,-17.9,2.94,.27,'keeper')
lane(1,-43.1,51,0,48,.67,true)
lane(1,-40.7,-3,0,36,.13,true)
lane(1,-44.3,-44,0,36,.15)
lane(1,9,119,H,29,.17,true)
lane(1,-19,121,H,23,.81)
lane(1,-6,-5,0,26,.67,true)
lane(1,9,-2,0,24,.23)
add(1,-7.7,1.92,-H,'caller')
add(1,-8.71,1.74,H,'keeper')
lane(2,1.2,38,0,47,.68,true)
lane(2,-2.5,-12,0,29,.24)
lane(2,2.8,-43,PI,29,.39,true)
lane(2,-1.7,-76,0,21,.28)
for(const [d,x,z,a,kind] of beats){
  const at=(u:number,v:number,rot:number,job:Job)=>add(d,x+cos(a)*u+sin(a)*v,z-sin(a)*u+cos(a)*v,a+rot,job,0,0,kind==='stall')
  if(kind==='stall'){
    at(-.32,-.87,-.08,'trader')
    at(-.59,1.35,PI-.17,'caller')
  }
  if(kind==='wash')at(.3,.73,PI-.12,'washer')
  if(kind==='cart')at(1.34,.1,-H,'keeper')
}
function position(d:number,x:number,z:number){
  return {x:X(town[d][0])+x,z:Z(town[d][1])+z}
}
export const townPeople=crowd.map(o=>({...o,...position(o.district,o.x,o.z)}))
export const townProps=beats.map(([district,x,z,yaw,kind])=>({district,...position(district,x,z),kind,yaw}))

const oak=0x775134,wicker=0xaa8051,rust=0x372f29,sides=[-1,1]
type Point=[number,number,number]
function booth(g:Fabric,id:number){
  const cloth=[0x783323,0x515e3c,0x733231,0x756344,0x385454,0x7d5b31,0x4d3025][id%7]
  for(const s of sides){
    for(const z of [-1.17,.92]){
      g.beam(oak,[s*1.63,-.52,z],[s*1.61,2.58,z],.086,.066)
      g.beam(oak,[s*1.63,1.89,z],[s*1.03,2.44,z],.061,.052)
      for(let j=0;j<4;j++)g.beam(wicker,[s*1.63,2.32+.032*j,z],[s*1.63,2.35+.032*j,z],.092,.092,9)
      if(s===1)g.beam(0x513824,[-1.79,2.43,z],[1.79,2.43,z],.082)
      g.box(oak,s*1.31,.29,z*.233+.17,.128,1.07,.121)
    }
    g.beam(oak,[s*1.61,2.51,-1.18],[s*1.61,2.84,-.13],.067)
    g.beam(oak,[s*1.61,2.84,-.13],[s*1.61,2.51,.92],.067)
  }
  // Patchwork linen over a ridgepole, with scalloped hems.
  for(let n=0;n<9;n++){
    const c=new T.Color(n%2?0xa89472:cloth)
    for(let i=0;i<14;i++)for(let j=0;j<=4;j++){
      const u=(n+j/4)/9,v=min(1,i/12),x=(u-.5)*3.94
      const z=2.57*v-1.42+.024*sin(u*39)
      const y=2.86-.398*abs(z+.13)-.126*sin(u*PI)+.028*sin(u*63)-(i===13?.21+.064*sin(j*.785):0)
      const q=g.joint.length
      g.point(c,x,y,z,(.7+g.rand()*.32)*(i===13?.71:1))
      if(i&&j)g.link(q-6,q-5,q,q-1)
    }
  }
  for(let i=0;i<5;i++)g.box(0x805a3b,0,.802,i*.169-.171,3.27,.094,.164)
  for(let i=0;i<3;i++)g.box(oak,0,.712-i*.211,.514,3.29,.201,.068)
  // Three wicker baskets with produce or loaves.
  for(let i=-1;i<=1;i++){
    const x=i*.932
    g.loft(0x885d35,[[.824,.28,.21,x,.21],[1.063,.417,.311,x,.21],[1.072,.321,.24,x,.21],[.941,.01,.01,x,.21]])
    for(let j=0;j<4;j++){
      const r=.312+.031*j,y=.883+j*.056
      g.loft(wicker,[[y,r,.74*r,x,.21],[y+.021,r+.008,.74*r+.007,x,.21]])
    }
    const bread=(id+i)%3===0
    for(let k=0;k<(bread?5:12);k++){
      const a=k*2.39,r=.285*Math.sqrt(k/(bread?5:12))
      const c=bread?0xba7b42:[0x942d22,0x899048,0xc58b42,0x812d27][(id+i+4)%4]
      g.egg(c,x+r*cos(a),1.171-r*.36,.21+r*.74*sin(a),bread?.108:.079,.082,bread?.167:.078,6)
    }
  }
  // Garlic braids suspended from the front rail.
  for(let j=0;j<(id%2?1:2);j++){
    const x=-1.42+.24*j
    g.beam(wicker,[x,2.43,.93],[x,1.61+j*.16,.98],.017)
    for(let i=0;i<9-2*j;i++){
      const px=x+.053*sin(i*2.39),y=2.108-i*.061,z=.953+.048*cos(i*2.39)
      g.egg(i%2?0xa99274:0xd9c39d,px,y,z,.054,.058,.056,6)
      g.beam(wicker,[px,y-.08,z],[px,y-.04,z],.011,.029,5)
    }
  }
  // Lantern fixed to the overhanging rail.
  g.beam(rust,[1.34,2.44,.911],[1.34,1.981,.911],.018)
  for(const s of sides){
    g.box(rust,1.34,1.867+s*.16,.911,.283,.053,.294)
    for(const q of sides)g.box(rust,1.34+.111*s,1.867,.911+.111*q,.024,.329,.024)
  }
}
function washing(g:Fabric,id:number){
  for(const s of sides)g.beam(oak,[s*2.45,-.58,0],[s*2.51,2.91,0],.083,.062)
  const cord=(x:number):Point=>[x,2.2+x*x*.081,0]
  for(let j=0;j<20;j++)g.beam(wicker,cord(j*.25-2.5),cord((j+1)*.25-2.5),.016)
  for(let k=0;k<5;k++){
    const c=new T.Color([0xbbad97,0x71473d,0x76807e,0xb0a385,0x51534b][(k+id)%5])
    const x0=k*.87-2.11,h=.81+g.rand()*.73
    for(let i=0;i<=6;i++)for(let j=0;j<=10;j++){
      const x=x0+j*.076,f=i/6,q=g.joint.length
      g.point(c,x+.033*f*sin(j+k),cord(x)[1]-.01-f*h,.061*sin(j*2.12)+f*.152,.97+sin(j*3)*.14-.21*f)
      if(i&&j)g.link(q-12,q-11,q,q-1)
    }
    for(const x of [x0+.055,x0+.699])g.box(oak,x,cord(x)[1],.012,.03,.151,.091)
  }
}

export function townlife(scene:T.Scene){
  const fabric=new T.MeshLambertMaterial({vertexColors:true,map:patina(),side:T.DoubleSide})
  fadeBand(fabric,162,243)
  const glow=new T.MeshBasicMaterial({color:0xffae51})
  fadeBand(glow,150,224)
  const lantern=new T.BoxGeometry(.202,.28,.2)
  const light=new T.PointLight(0xff9641,0,6.8,2)
  scene.add(light)
  const goods=townProps.map(({kind,x,z,yaw},id)=>{
    const g=new Fabric()
    g.seed=9431+id*4187
    const stall=kind==='stall',line=kind==='wash'
    if(stall)booth(g,id)
    else if(line)washing(g,id)
    else farm(g,kind,id)
    const m=new T.Mesh(g.build(id+116),fabric)
    m.name='Market / '+kind
    const y=height(x,z)
    m.position.set(x,y,z);m.rotation.y=yaw
    m.receiveShadow=true
    scene.add(m)
    const flame=stall?new T.Mesh(lantern,glow):null
    if(flame){
      flame.position.set(x+1.34*cos(yaw)+.911*sin(yaw),y+1.867,z+.911*cos(yaw)-1.34*sin(yaw))
      flame.rotation.y=yaw
      scene.add(flame)
      solid(x,z,1.66,.47,y-.21,y+1.14,yaw)
      solid(x,z,1.92,1.31,y+2.01,y+2.85,yaw)
    }
    if(kind==='cart')solid(x,z,.83,1.27,y+.23,y+1.47,yaw)
    if(kind==='barrel')solid(x,z,.286,.286,y-.18,y+.91)
    const buf=line?m.geometry.getAttribute('position') as T.BufferAttribute:null
    const rest=buf?.array.slice()
    if(buf)buf.setUsage(T.DynamicDrawUsage)
    return {m,flame,buf,rest}
  })
  const clip=new T.Matrix4(),view=new T.Frustum(),bounds=new T.Sphere(new T.Vector3(),1.7)
  const actors=townPeople.map(({x,z,yaw,length,offset,job,shelter,district},id)=>{
    const g=new Fabric(),seed=id+141
    const apron=job==='washer'||job==='trader'&&id%2===0||job==='caller'&&id%3===0
    const hood=apron||job==='caller'&&district===0
    const kind=hood?'watchman':job==='pilgrim'||job==='caller'&&district===2?'traveller':id%3?'villager':'watchman'
    g.seed=seed*4433
    outfit(g,kind,seed,apron)
    if(apron){
      g.bone=0
      g.loft(id%2?0x68423a:0x5d5c4d,[[.114,.353,.29],[.5,.311,.251],[1.013,.191,.143]],23,.081,.043)
      g.loft(0xa58a69,[[.394,.387,.284],[.88,.254,.19],[1.032,.216,.164]],23,.034)
    }
    const mesh=new T.Mesh(g.build(seed),fabric)
    mesh.scale.setScalar((apron?.917:.957)+g.rand()*.097)
    mesh.name='Town / '+job
    mesh.receiveShadow=true
    mesh.position.set(x,height(x,z)-.022,z)
    mesh.rotation.y=yaw
    scene.add(mesh)
    const body={stride:0,gait:0,bow:0,reach:0}
    const step=rig(g,mesh,kind,seed,body)
    const duration=length/1.125+3
    return (f:Frame)=>{
      const p=f.camera.position,d=Math.hypot(p.x-x,p.y-mesh.position.y,p.z-z)
      mesh.visible=d<249+length*.5
      mesh.castShadow=d<75
      if(!mesh.visible)return
      const t=f.time,cycle=t+id*3.017
      if(length){
        const leg=t/duration+offset*2
        const part=(leg%1)*duration,reverse=Math.floor(leg)%2
        const u=min(length,1.125*part)
        const travel=(u-length*.5)*(reverse?-1:1)
        const px=x+sin(yaw)*travel,pz=z+cos(yaw)*travel
        mesh.position.set(px,height(px,pz)-.02,pz)
        mesh.rotation.y=yaw+PI*(reverse+smooth(duration-1.6,duration-.21,part))
        body.stride=smooth(0,.27,part)*(1-smooth(duration-3.19,duration-2.89,part))
        body.gait=(u+Math.floor(leg)*length)*4.74+id*1.783
        body.bow=f.rain*.201
      }else{
        if(shelter&&job==='caller'){
          const retreat=.457*smooth(.08,.84,f.rain)
          const px=x+retreat*sin(yaw),pz=z+retreat*cos(yaw)
          mesh.position.set(px,height(px,pz)-.022,pz)
        }
        const work=.5+.5*sin(cycle*1.914)
        body.bow=(job==='keeper'?.238:job==='trader'?.136:.055)*work+f.rain*.077
        body.reach=job==='washer'?1.89+.31*work:job==='caller'?.31*work:.39+.56*work
      }
      // Keep every path continuous. Save the expensive vertex animation
      // behind the camera, retaining nearby people who cast visible shadows.
      bounds.center.copy(mesh.position);bounds.center.y+=.9
      if(d<34||view.intersectsSphere(bounds))step(t,min(d,147))
    }
  })
  return (f:Frame)=>{
    const t=f.time,p=f.camera.position
    f.camera.updateMatrixWorld()
    view.setFromProjectionMatrix(clip.multiplyMatrices(f.camera.projectionMatrix,f.camera.matrixWorldInverse))
    let nearest=22
    const dusk=.34+.66*smooth(3.1,6.9,abs(f.hour-12))
    glow.color.setRGB(1.7*dusk,.69*dusk,.153*dusk)
    for(const {m,flame,buf,rest} of goods){
      const d=p.distanceTo(m.position)
      m.visible=d<249;m.castShadow=d<100
      if(flame){
        flame.visible=m.visible
        if(d<nearest){
          nearest=d
          light.position.copy(flame.position)
        }
      }
      if(buf&&rest&&d<105){
        for(let i=0;i<buf.count;i++){
          const x=rest[i*3],v=rest[i*3+1],z=rest[i*3+2]
          if(abs(x)>2.24)continue
          const a=max(0,2.2+x*x*.081-v)
          buf.setZ(i,z+a*(.086+.12*f.wind)*sin(t*2.7+x*3.1+a))
        }
        buf.needsUpdate=true
      }
    }
    light.intensity=(1-smooth(11,22,nearest))*dusk*(5.2+.49*sin(t*12.81))
    for(const tick of actors)tick(f)
  }
}
