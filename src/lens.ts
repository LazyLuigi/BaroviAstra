import {MathUtils,PerspectiveCamera,Vector3,Vector4} from 'three'
import {surface,soil} from './topography'
import {route,lengths} from './director'
import {X,Z,type Frame} from './geo'

const {smoothstep}=MathUtils
const {min,max,abs,exp}=Math
// Water, damp ground cover and rutted tracks have different reach. A wet
// lens needs proximity AND relative air speed. A hover cannot create spray.
export function pickup(out:Vector4,p:Vector3,speed:number){
  const y=surface(p.x,p.z)
  const h=max(0,p.y-y),rate=smoothstep(speed,3,26)
  if(!rate)return out.set(0,0,0,0)
  // Two plumes around the impact pools at Tser can hit the lens even as
  // the drone pitches up and climbs directly through the spray.
  const dx=p.x-X(935),dz=p.z-Z(548)
  let plume=0
  if(abs(dx)<60&&abs(dz)<60&&p.y<73){
    const along=.669*dx+.743*dz,across=.743*dx-.669*dz
    const cloud=(d:number,level:number)=>1-smoothstep(Math.hypot((along-d)*.75,p.y-level),3,13)
    plume=(1-smoothstep(abs(across),7,17))*max(cloud(22.3,52),cloud(47.3,44))
  }
  if(h>5.5&&!plume)return out.set(0,0,0,0)
  const water=soil.stream<.3&&abs(y-soil.water)<.56
  const road=!water&&soil.id>=0?1-smoothstep(soil.road,-.27,.64):0
  const grass=water?0:(1-plume)*(1-road)*(1-smoothstep(y,440,620))
  return out.set(road*rate*(1-smoothstep(h,1.14,2.38)),
    grass*rate*(1-smoothstep(h,1.8,4.35)),
    rate*max(plume,water?1-smoothstep(h,1.18,4.95):0),0)
}
export function cameraGlass(){
  const output=new Vector4(),sample=new Vector4(),previous=new Vector4()
  const tracks=new Map<number,Float32Array>()
  const probe=new PerspectiveCamera(),last=new Vector3()
  let mode=-1,lastTime=-1
  // Offline capture, scrubbing and live flight must agree. Cache a compact
  // deterministic history of all pickups and evaporation on the rails.
  function events(id:number){
    const count=lengths[id]*30,track=new Float32Array((count+1)*3)
    const v=new Vector4()
    for(let i=0;i<=count;i++){
      route(probe,id,i/30)
      const speed=i?last.distanceTo(probe.position)*30:0
      last.copy(probe.position)
      pickup(sample,last,speed)
      follow(v,sample,1/30)
      track.set([v.x,v.y,v.z],3*i)
    }
    tracks.set(id,track);return track
  }
  function follow(v:Vector4,input:Vector4,dt:number){
    const a=1-exp(-dt*13)
    v.x=max(v.x*exp(-dt*.63),v.x+(input.x-v.x)*a)
    v.y=max(v.y*exp(-dt*1.04),v.y+(input.y-v.y)*a)
    v.z=max(v.z*exp(-dt*.85),v.z+(input.z-v.z)*a)
  }
  return (f:Frame,enabled:boolean)=>{
    if(!enabled)return output.set(0,0,0,0)
    const id=f.flight??-1
    if(id===0||id===13){
      const samples=tracks.get(id)??events(id)
      const t=MathUtils.clamp(f.time*30,0,lengths[id]*30)
      const k=Math.floor(t),a=k*3,b=Math.min(a+3,samples.length-3)
      output.set(samples[a],samples[a+1],samples[a+2],0)
      sample.set(samples[b],samples[b+1],samples[b+2],0)
      output.lerp(sample,t-k)
      previous.copy(output)
    }else{
      if(f.time<lastTime||f.time-lastTime>.75||id!==mode&&id!==-1)previous.set(0,0,0,0)
      pickup(sample,f.camera.position,f.speed)
      if(f.time!==lastTime)follow(previous,sample,Math.min(.1,f.dt))
      output.copy(previous)
    }
    mode=id;lastTime=f.time
    output.x*=1-smoothstep(f.rain,.18,.72)
    output.w=f.rain*(1-f.snow)
    return output
  }
}

// Beads have a refracting interior, a soft meniscus and a small reflected
// highlight. Use sensor units, so a phone and a widescreen get round drops.
// Accumulated mud scatters light directly and has small satellite splashes.
export const glassShader=`
uniform vec4 glass;
vec4 lensLayer(vec2 p,float scale,float seed,float level,float kind){
  if(level<.015)return vec4(0.);
  vec2 q=p*scale+seed;
  vec2 cellId=floor(q);
  vec4 rnd=vec4(hash(cellId+seed),hash(cellId.yx+.1*seed),
                hash(cellId+vec2(seed,.17)),hash(cellId.yx-3.1*seed));
  float mud=1.-step(.5,kind);
  float life=time*mix(.32,.68,rnd.y)+rnd.z*7.;
  float phase=fract(life);
  float grow=smoothstep(.0,.08,phase)*(1.-smoothstep(.59,1.,phase));
  float run=(1.-mud)*smoothstep(.28,1.,phase)*rnd.x*.2;
  float show=smoothstep(.0,.18,level-rnd.w*.88)*grow;
  vec2 v=fract(q)-.5+(rnd.xy-.5)*.51+vec2(0.,run-.04);
  v.x+=v.y*.1*(rnd.y-.4);
  v.y*=1.-run*1.8;
  float r=mix(.035,.186,pow(rnd.z,1.57))*mix(.69,1.,level);
  if(dot(v,v)>r*r*5.7||show<.001)return vec4(0.);
  vec2 g=v/r;
  float len=length(g);
  float rim=1.-smoothstep(.67,1.21,len);
  if(mud>.5){
    float edge=texture2D(noiseMap,(g*2.9+cellId*16.)/256.).g;
    float flecks=texture2D(noiseMap,(g*6.6+cellId*27.)/256.).r;
    float spatter=1.-smoothstep(.49,1.31,len-.66*(edge-.5)-.38*(flecks-.5));
    spatter+=smoothstep(.73,.97,flecks)*.69*(1.-smoothstep(1.,2.2,len));
    return vec4(0.,0.,0.,show*min(1.,spatter)*(.58+.42*edge));
  }
  float shine=exp(-19.*dot(g-vec2(-.26,.41),g-vec2(-.26,.41)));
  float band=exp(-21.*(len-.77)*(len-.77))*(.28-.7*g.y);
  vec2 bend=g*(1.6-.42*len)*r/scale;
  return vec4(bend,shine*.57+band*.37,0.)*rim*show;
}
vec4 lensField(vec2 at){
  if(drops<.5||dot(glass,glass)<.001)return vec4(0.);
  vec2 p=(at-.5)*size/min(size.x,size.y);
  float mask=mix(.035,1.,smoothstep(.18,.61,length(p)));
  vec4 result=lensLayer(p,6.9,27.28,.73*glass.x,0.)+lensLayer(p,17.1,13.71,.51*glass.x,0.);
  result+=lensLayer(p,21.1,31.25,.84*glass.y,1.);
  result+=lensLayer(p,7.23,1.753,max(.78*glass.z,glass.w*.45),2.);
  result+=lensLayer(p,14.76,3.951,max(glass.y*.53,max(glass.z*.58,.69*glass.w)),2.);
  result+=lensLayer(p,27.21,7.517,.36*max(glass.w,glass.z),2.);
  result.xy*=min(size.x,size.y)/size;
  // The lens hood shelters the upper edge from wheel-rut splashes.
  result.w*=1.-.57*smoothstep(.12,.58,p.y);
  return result*mask;
}
`
