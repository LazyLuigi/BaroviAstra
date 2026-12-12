import * as T from 'three'
import { X, Z, type Frame } from './geo'
import { surface } from './topography'

// Contact points on the southern shore, north bank and eastern shallows.
// The same points drive visibility, reflection, stereo pan and sound delay.
export const strikeTimes=[108.5,114.9,117.2] as const
const terminals=[[667,285],[752,198],[832,271]].map(([u,v])=>{
  const x=X(u),z=Z(v)
  return new T.Vector3(x,surface(x,z),z)
})
export function thunderDistance(id:number,eye:T.Vector3){
  return terminals[id-1]?.distanceTo(eye)??0
}
export function thunderPan(id:number,eye:T.Vector3,rx:number,ry:number,rz:number){
  const end=terminals[id-1]
  return end?((end.x-eye.x)*rx+(end.y-eye.y)*ry+(end.z-eye.z)*rz)/Math.max(1,end.distanceTo(eye)):0
}

// Main return stroke, followed by weaker discharges along the same channel.
// All timings use scene seconds so scrubbing never regenerates the bolt.
const strokes=[
  [[0,.66,16],[.162,.43,19]],
  [[0,.81,12],[.116,.38,24],[.278,.57,18]],
  [[0,.76,17],[.204,.53,14],[.338,.26,22]]
]
function discharge(id:number,age:number){
  if(age<0||age>=.56||!strokes[id-1])return 0
  let energy=0
  for(const [delay,gain,decay] of strokes[id-1]){
    if(age>=delay)energy+=gain*Math.exp(-(age-delay)*decay)
  }
  return energy*(1-T.MathUtils.smoothstep(age,.46,.56))
}
// Only part of a return stroke illuminates the entire overcast. Keep the
// rest local to the channel so the thin branches stand out against cloud.
export function strikePulse(id:number,age:number){
  return .41*discharge(id,age)
}

// One ribbon mesh per channel. Displace a chord in two horizontal axes at
// successively shorter wavelengths, then start forks at its actual nodes.
function channel(id:number){
  let seed=id*5963+8557
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  const between=(a:number,b:number)=>a+(b-a)*rand()
  const pos:number[]=[],tangent:number[]=[],sizes:number[]=[],indices:number[]=[]
  const end=terminals[id-1].clone()
  end.y-=1
  const top=end.clone().add(new T.Vector3(...[
    [-75,692,116],[69,745,-97],[-29,802,-186]
  ][id-1]))
  function fracture(a:T.Vector3,b:T.Vector3,levels:number,width:number){
    const chain=[a,b]
    for(let i=0;i<levels;i++){
      for(let j=chain.length-1;j>0;j--){
        const node=chain[j-1].clone().lerp(chain[j],between(.36,.64))
        node.x+=width*between(-1,1)
        node.z+=width*between(-1,1)
        if(i>1)node.y+=width*between(-.34,.34)
        chain.splice(j,0,node)
      }
      width*=.535
    }
    return chain
  }
  const along=new T.Vector3()
  function emit(line:T.Vector3[],power:number,order:number){
    for(let i=0;i<line.length;i++){
      const p=line[i],q=i/(line.length-1),k=pos.length/3
      along.subVectors(line[Math.min(line.length-1,i+1)],line[Math.max(0,i-1)]).normalize()
      const taper=order===0?1-.19*q:Math.pow(1-q,.78)
      const glow=power*taper*between(.78,1.14)
      for(const side of [-1,1]){
        pos.push(p.x,p.y,p.z)
        tangent.push(along.x,along.y,along.z)
        sizes.push(side,glow,order,q)
      }
      if(i)indices.push(k-2,k-1,k,k,k-1,k+1)
    }
  }
  const spine=fracture(top,end,7,82)
  emit(spine,1,0)
  for(let i=0;i<12;i++){
    const index=16+Math.floor((i+rand())*8.15)
    const p=spine[index],sign=i%2?1:-1
    const length=Math.min((p.y-end.y)*.87,between(63,206))
    const branchEnd=p.clone().add(new T.Vector3(length*between(-.5,.5),-length*between(.44,.94),length*sign*between(.39,.92)))
    const branch=fracture(p,branchEnd,5,length*.19)
    emit(branch,between(.19,.42),1)
    for(let j=0;j<2;j++){
      const stem=branch[6+Math.floor(rand()*16)]
      const l=length*between(.12,.43)
      const tip=stem.clone().add(new T.Vector3(l*between(-.65,.65),-l*between(.28,.92),l*sign*between(-.6,.7)))
      emit(fracture(stem,tip,3,l*.23),between(.07,.22),2)
    }
  }

  // Diffusion inside the cloud and a small corona where the channel lands.
  // Keep the anchors in world space so the lake's planar mirror sees them.
  for(const [index,radius,brightness] of [[15,205,.36],[34,155,.16],[127,37,.44]]){
    const p=spine[index],k=pos.length/3
    for(const dy of [-1,1])for(const dx of [-1,1]){
      pos.push(p.x,p.y,p.z)
      tangent.push(dx,dy,0)
      sizes.push(radius,brightness,-1,0)
    }
    indices.push(k,k+1,k+2,k+1,k+2,k+3)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('along',new T.Float32BufferAttribute(tangent,3))
  geo.setAttribute('sizeAndLight',new T.Float32BufferAttribute(sizes,4))
  geo.setIndex(indices)
  return geo
}

export function strikes(scene:T.Scene){
  const energy={value:0},elapsed={value:0}
  const material=new T.ShaderMaterial({
    uniforms:{energy,elapsed},transparent:true,blending:T.AdditiveBlending,
    side:T.DoubleSide,depthTest:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      attribute vec3 along;
      attribute vec4 sizeAndLight;
      varying vec2 uvBolt;
      varying vec2 powerAndOrder;
      void main(){
        vec4 v=modelViewMatrix*vec4(position,1.);
        powerAndOrder=sizeAndLight.yz;
        if(sizeAndLight.z<-.5){
          uvBolt=along.xy;
          v.xy+=along.xy*sizeAndLight.x*vec2(1.37,.87);
        }else{
          vec3 a=mat3(modelViewMatrix)*along;
          vec2 dir=a.xy-a.z*v.xy/min(-.1,v.z);
          vec2 railNormal=vec2(-dir.y,dir.x)*inversesqrt(max(1.e-7,dot(dir,dir)));
          float radius=sizeAndLight.z<.5?17.5:6.5;
          uvBolt=vec2(sizeAndLight.x*radius,sizeAndLight.w);
          v.xy+=railNormal*uvBolt.x;
        }
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      uniform float energy,elapsed;
      varying vec2 uvBolt;
      varying vec2 powerAndOrder;
      void main(){
        float power=powerAndOrder.x,order=powerAndOrder.y;
        vec3 color=vec3(.62,.77,1.);
        if(order<-.5){
          color*=power*exp(-5.3*dot(uvBolt,uvBolt));
        }else{
          float width=order<.5?.8:order<1.5?.52:.28;
          float d=abs(uvBolt.x);
          float footprint=clamp(fwidth(uvBolt.x),.08,4.);
          float sigma=width+footprint*.41;
          float core=width/sigma*exp(-d*d/(sigma*sigma));
          float halo=order<.5?.76*exp(-d*.26):.41*exp(-d*.67);
          // The faint outer leaders disappear first between strokes.
          float persistence=order<.5?1.:.49+1.18*exp(-elapsed*9.);
          color=(vec3(.84,.9,1.)*core*12.+color*halo)*power*persistence;
        }
        gl_FragColor=vec4(color*energy,1.);
      }`
  })
  material.forceSinglePass=true
  const meshes=strikeTimes.map((_,index)=>{
    const mesh=new T.Mesh(channel(index+1),material)
    mesh.name='Zarovich · lightning strike '+(index+1)
    mesh.visible=false
    mesh.frustumCulled=false
    mesh.renderOrder=10
    scene.add(mesh)
    return mesh
  })
  return (f:Frame)=>{
    const id=f.bolt||0
    const age=f.time-(strikeTimes[id-1]??f.time)
    const pulse=discharge(id,age)
    energy.value=Math.pow(pulse,.79)*1.43
    elapsed.value=age
    for(let i=0;i<meshes.length;i++)meshes[i].visible=i===id-1&&pulse>.004
  }
}
