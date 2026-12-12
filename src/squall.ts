import * as T from 'three'
import type {Frame} from './geo'

// Each moving parcel has its own period. Recenter the nearest periodic
// copy of its world coordinate on the eye, with a spherical falloff that
// reaches zero before wrapping. Camera turns never scramble the samples.
const vertex=`
attribute vec4 parcel;
attribute vec4 variation;
uniform float time,windTime,wind,energy,strength,daylight,snowing,exposure;
uniform vec3 travel;
varying vec2 sheet;
varying vec4 light;
varying vec3 profile;
const float TAU=6.28318530718;
void main(){
  float weight=variation.x;
  float roll=parcel.w;
  float s=variation.z;
  float billow=step(.992,variation.w);
  float nearBand=1.-smoothstep(.15,.55,s);
  float cell=mix(13.+15.*s+94.*s*s,87.+65.*s,billow);
  float phase=variation.y*TAU;
  float swirl=phase+time*(.8+1.23*roll);
  float wobble=sin(swirl);
  float eddy=sin(phase*3.+windTime*.79+time*.14);
  float fall=mix(14.5+11.*weight,1.05+2.35*weight,snowing);
  fall=mix(fall,1.32,billow);
  vec3 down=vec3(0.,-fall,0.);
  vec3 air=vec3(10.2+3.3*roll,0.,2.8+3.*variation.y);
  vec3 drift=air*windTime+down*time;
  float radius=mix(.19,.89,snowing)+1.4*billow;
  drift+=radius*vec3(.54*eddy+.58*wobble,.34*sin(.77*swirl),cos(swirl*.88));
  vec3 r=mod((parcel.xyz+.5)*cell+drift-cameraPosition,cell)-.5*cell;
  vec3 v=mat3(viewMatrix)*r;
  float z=-v.z;
  float d=length(r);
  float fade=(1.-smoothstep(.30,.495,d/cell))*smoothstep(.53,1.74,d);
  if(z<.38||fade<.001){
    gl_Position=vec4(0.,0.,2.,1.);return;
  }
  // Project the relative velocity onto the image plane. A dive or an
  // off-axis bank turns the streaks without requiring last-frame state.
  vec3 local=air*wind+down+radius*vec3(cos(swirl),.3*cos(swirl*.77),-1.6*sin(swirl*.88));
  vec3 rel=mat3(viewMatrix)*mix(local-travel,air,billow);
  vec2 slope=rel.xy+v.xy*(rel.z/z);
  float speed=length(slope);
  vec2 axis=speed>.0001?slope/speed:vec2(0.,1.);
  vec2 side=vec2(-axis.y,axis.x);
  float shutter=mix(.020*(.69+.58*roll),.006*(.44+.89*roll),snowing)*exposure;
  float extent=.5*speed*shutter;
  float maxLength=z*mix(.065,.037,snowing);
  extent*=inversesqrt(1.+extent*extent/(maxLength*maxLength));
  float flutter=.65+.35*sin(swirl*2.7);
  float focus=1.-smoothstep(.8,2.95,d);
  float radiusM=mix(.006+.009*weight,(.011+.031*weight)*(.71+.47*flutter),snowing);
  float width=max(z*mix(.00172,.00243,snowing),radiusM)+focus*.027;
  float halfSpan=width+extent;
  if(billow>.5){
    fade*=smoothstep(8.,23.,d)*smoothstep(1.,8.,z);
    halfSpan=5.+11.*weight;
    width=halfSpan*(.24+.32*roll);
  }
  v.xy+=position.x*side*width+position.y*axis*halfSpan;
  gl_Position=projectionMatrix*vec4(v,1.);
  // Keep the finest crystal cores at least one pixel wide, paying back
  // their coverage in opacity. The flake can flutter but never wink out.
  float powder=.58+.42*flutter;
  float shine=mix(.55+.4*weight,.74+.21*powder,snowing);
  float coverage=clamp(radiusM/width,.32,1.)*(1.-.77*focus);
  float alpha=mix(.33,.79,snowing)*mix(.52,1.,weight)*powder*coverage;
  float away=1.-smoothstep(21.,62.,d);
  alpha*=mix(.54,1.,away)*mix(.58,1.,nearBand+.2);
  alpha=mix(alpha,(.036+.073*snowing)*(.66+.62*roll),billow);
  float band=1.-smoothstep(strength*.96,strength+.05,variation.y);
  float amount=band*smoothstep(0.,.1,strength)*(.54+.46*strength);
  vec3 color=mix(vec3(.64,.79,.96),vec3(.97,.98,1.),snowing);
  light=vec4(color*shine*(.19+daylight*1.14+energy*1.38),fade*amount*alpha);
  sheet=position.xy;
  profile=vec3(halfSpan/width,billow,phase+time*.27);
}`

const fragment=`
varying vec2 sheet;
varying vec4 light;
varying vec3 profile;
uniform float snowing;
void main(){
  float alpha;
  if(profile.y>.5){
    // Wind tears the airborne powder into elongated, translucent ribbons.
    vec2 p=sheet;
    float x=profile.z;
    p.x+=.22*sin(4.3*p.y+x)+.12*sin(7.*p.y-x);
    float whorl=.68+.21*sin(p.x*7.+p.y*5.+x)+.1*cos(19.*p.x-8.*p.y+x);
    alpha=whorl*(1.-smoothstep(.03,1.,dot(p,p)))*(1.-smoothstep(.69,1.,abs(sheet.x)));
  }else{
    float cap=max(0.,1.-(1.-abs(sheet.y))*profile.x);
    float d=sheet.x*sheet.x+cap*cap;
    float core=exp(-4.3*d)*(1.-smoothstep(.68,1.,d));
    float tail=1.-smoothstep(.27,1.,abs(sheet.y));
    float crystal=.18+.82*(1.-smoothstep(.0,1.05,abs(sheet.y-.08)));
    alpha=core*mix(.37+.39*tail+.24*sheet.y,crystal,snowing);
  }
  alpha*=light.a;
  if(alpha<.001)discard;
  gl_FragColor=vec4(light.rgb,alpha);
}`

// Two populations allow a gradual switch through sleet at the snow line.
// All particle positions and gusts are pure functions of time and wind travel.
export function squall(scene:T.Scene){
 const {smoothstep}=T.MathUtils
 const travel=new T.Vector3()
 const clouds=[0,1].map(snowing=>{
   let seed=3811417+snowing*217
   const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
   const max=34000
   const g=new T.InstancedBufferGeometry()
   g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3))
   g.setIndex([0,2,1,1,2,3])
   for(const name of ['parcel','variation']){
     const data=Float32Array.from({length:max*4},rand)
     g.setAttribute(name,new T.InstancedBufferAttribute(data,4))
   }
   const uniforms={time:{value:0},windTime:{value:0},wind:{value:0},snowing:{value:snowing},
    daylight:{value:0},strength:{value:0},energy:{value:0},exposure:{value:1},travel:{value:travel}}
   const m=new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,
     depthWrite:false,transparent:true,side:T.FrontSide})
   const mesh=new T.Mesh(g,m)
   mesh.name=snowing?'Blowing snow':'Rain shower'
   mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=14
   scene.add(mesh)
   return (f:Frame,strength:number)=>{
     mesh.visible=strength>.001
     if(!mesh.visible)return
     g.instanceCount=[13500,20000,27500,32000,max][f.quality]
     uniforms.time.value=f.time
     uniforms.windTime.value=f.windTime??f.time
     uniforms.wind.value=f.wind
     uniforms.energy.value=f.flash
     uniforms.strength.value=strength
     uniforms.daylight.value=smoothstep(Math.sin((f.hour-6)*Math.PI/12),-.19,.28)
     uniforms.exposure.value=1-.32*smoothstep(f.speed,55,360)
   }
 })
 return (f:Frame)=>{
   const snow=Math.max(f.snow,smoothstep(f.camera.position.y,705,1040)*f.rain)
   const rain=Math.max(0,f.rain-snow)
   if(rain>.001||snow>.001){
     if(f.velocity)travel.copy(f.velocity)
     else f.camera.getWorldDirection(travel).multiplyScalar(f.speed)
     // Time-compressed transfers between landmarks cover hundreds of
     // metres per second. Limit their effective photographic exposure.
     travel.multiplyScalar(1/Math.sqrt(1+travel.lengthSq()/(65*65)))
   }
   clouds[0](f,rain);clouds[1](f,snow)
 }
}
