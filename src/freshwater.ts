import {solarDirection} from './journey'
import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { rivers,shores,streams } from './hydrography'
import { X,Z,U,V,type Frame } from './geo'
import { noise,height,soil } from './topography'

function waterGeometry(){
  const p:number[]=[],a:number[]=[],index:number[]=[]
  // Arc coordinates do not stretch or reverse as the brook bends. The
  // sampled depth also drives the scum line and reveal of submerged shingle.
  const stations:number[]=[]
  rivers.forEach((s,id)=>{
    const half=streams[id].width*.5+4
    let dist=0
    const cuts=id===2||id===0?8:4
    for(let i=1;i<s.length;i++){
      const lo=s[i-1],hi=s[i],pre=s[Math.max(0,i-2)],post=s[Math.min(i+1,s.length-1)]
      const len=Math.hypot(X(hi[0])-X(lo[0]),Z(hi[1])-Z(lo[1]))
      if(len<.01)continue
      const samples=Math.ceil(len/(id===2?1.48:id===0?3.5:9))
      for(let j=i===1?0:1;j<=samples;j++){
        const f=j/samples,m=1-f
        const dx=m*(hi[0]-pre[0])+f*(post[0]-lo[0]),dz=m*(hi[1]-pre[1])+f*(post[1]-lo[1])
        const scale=1/Math.max(.0001,Math.hypot(dx,dz))
        const grade=(lo[2]-hi[2])/len
        const enter=(pre[2]-lo[2])/Math.max(1,8.5*Math.hypot(pre[0]-lo[0],pre[1]-lo[1]))
        const leave=(hi[2]-post[2])/Math.max(1,8.5*Math.hypot(post[0]-hi[0],post[1]-hi[1]))
        const ddy=grade+.5*(enter-grade)*Math.max(0,1-len*f*.39)+.5*(leave-grade)*Math.max(0,1-len*m*.39)
        const cx=X(lo[0]*m+hi[0]*f),cz=Z(lo[1]*m+hi[1]*f),y=lo[2]*m+hi[2]*f
        for(let l=0;l<=cuts;l++){
          const side=l/cuts*2-1,off=side*half,x=cx-dz*scale*off,z=cz+dx*scale*off
          const n=p.length/3,depth=y-height(x,z)
          p.push(x,y+.016,z)
          a.push(dx*scale,dz*scale,side,ddy)
          stations.push(off,dist+len*f,Math.min(5,depth))
          if(l>0&&j!==0)index.push(n-cuts-2,n-cuts-1,n-1,n-cuts-1,n,n-1)
        }
      }
      dist+=len
    }
  })
  for(const s of shores){
    const y=s[0][2],loop=s.slice(0,-1).map(([x,z])=>new T.Vector2(X(x),Z(z)))
    const base=p.length/3
    for(const v of loop){p.push(v.x,y,v.y);a.push(0,0,0,0)}
    for(const tri of T.ShapeUtils.triangulateShape(loop,[]))index.push(base+tri[0],base+tri[1],base+tri[2])
    // Continue the plane beneath the gently displaced bank.
    for(let k=0;k<loop.length;k++){
      const before=loop[(k+loop.length-1)%loop.length],after=loop[(k+1)%loop.length],cur=loop[k]
      const vec=after.clone().sub(before).normalize()
      const i=p.length/3
      for(const r of [-7,7]){
        p.push(cur.x-vec.y*r,y-.014,cur.y+vec.x*r);a.push(0,0,0,0)
      }
      const j=k<loop.length-1?i+2:base+loop.length
      index.push(i,i+1,j,j,i+1,j+1)
    }
  }
  const base=p.length/3
  for(let i=0;i<60;i++){
    const theta=i*Math.PI/30
    p.push(X(544)+86*Math.cos(theta),94.46,Z(525)+86*Math.sin(theta))
    a.push(0,0,0,-1)
    if(i>1)index.push(base,base+i-1,base+i)
  }
  while(stations.length<p.length)stations.push(0,0,9)
  const geo=new T.BufferGeometry()
  geo.setAttribute('channel',new T.Float32BufferAttribute(stations,3))
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('flow',new T.Float32BufferAttribute(a,4))
  geo.setIndex(index)
  return geo
}
export function freshwater(scene:T.Scene){
  const mirror=new Reflector(new T.PlaneGeometry(1,1),{textureWidth:448,textureHeight:256,multisample:0})
  mirror.rotateX(-Math.PI/2)
  mirror.frustumCulled=false;mirror.renderOrder=-9999
  const mirrorMat=mirror.material as T.ShaderMaterial
  mirrorMat.colorWrite=false;mirrorMat.depthWrite=false
  const info=new Uint8Array(512*512*4)
  for(let i=0;i<512*512;i++){
    const u=i%512,v=i>>9
    for(let k=0;k<4;k++){
      const l=2**(k+1)
      info[i*4+k]=Math.round(128+noise(u/l,v/l)*126)
    }
  }
  const nm=new T.DataTexture(info,512,512)
  nm.minFilter=T.LinearMipmapLinearFilter;nm.magFilter=T.LinearFilter
  nm.generateMipmaps=true;nm.needsUpdate=true
  nm.wrapS=nm.wrapT=T.RepeatWrapping
  const sky=new T.TextureLoader().load('./sky.webp')
  sky.wrapS=T.RepeatWrapping
  const bed=new T.TextureLoader().load('./ground/rocky_terrain_02.webp')
  bed.wrapS=bed.wrapT=T.RepeatWrapping;bed.colorSpace=T.SRGBColorSpace
  const u={windTime:{value:0},sunDir:{value:new T.Vector3()},cloudiness:{value:0},bed:{value:bed},reflectionStrength:{value:0},wave:{value:nm},sky:{value:sky},t:{value:0},gust:{value:0},rain:{value:0},sun:{value:0},mist:{value:.55},
    environment:{value:mirror.getRenderTarget().texture},proj:{value:new T.Matrix4()},reflectY:{value:-500}}
  const shader=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:u,vertexShader:`
    varying vec4 vflow;
    varying vec3 vpos,waterway;
    attribute vec4 flow;
    attribute vec3 channel;
    uniform float t;
    void main(){
      vpos=position;vflow=flow;waterway=channel;
      float driven=smoothstep(.03,.24,flow.w);
      float ripples=sin(channel.y*2.7-t*3.1+channel.x*.76)*.022+sin(channel.y*1.77-t*2.4-channel.x*2.9)*.019;
      vpos.y+=ripples*(1.+driven)*(1.-smoothstep(71.,122.,distance(cameraPosition,position)));
      gl_Position=projectionMatrix*viewMatrix*vec4(vpos,1.);
    }`,
    fragmentShader:`
    varying vec4 vflow;
    varying vec3 vpos,waterway;
    uniform sampler2D wave,sky,environment,bed;
    uniform mat4 proj;
    uniform vec3 sunDir;
    uniform float cloudiness,windTime;
    uniform float t,gust,rain,sun,reflectY,mist,reflectionStrength;
    void main(){
      vec3 eye=cameraPosition-vpos;
      float radius=length(eye);
      vec3 ray=eye/max(radius,.001);
      float river=clamp(length(vflow.xy),0.,1.);
      float steep=smoothstep(.045,.41,vflow.w);
      float shallows=river*(1.-smoothstep(-.2,1.55,waterway.z));
      vec2 f=mix(vpos.xz,waterway.xy,river);
      vec2 wind=vec2(.31,.14)*(.31+gust);
      vec2 current=mix(wind,vec2(.0,1.3),river);
      // The texture advects along arc length and orthogonal to the river.
      // Two superposed spectra move at different speeds, with separate
      // world-locked distortion so that riffles break behind obstructions.
      vec4 c=texture2D(wave,f*.0093);
      vec2 warp=(c.zw-.5)*vec2(.85,1.3)*river;
      vec2 q=f+warp;
      vec4 a=texture2D(wave,(q-t*current)*vec2(.051,.092));
      vec4 b=texture2D(wave,mat2(.8,.6,-.6,.8)*(f-t*(current*.72+wind*.21))*.035);
      vec4 fine=texture2D(wave,(f+warp*.45-t*(wind+current*.61))*vec2(.144,.331));
      vec2 perp=vec2(-vflow.y,vflow.x);
      float chute=smoothstep(.53,.81,c.g*.31+c.a*.69)*river;
      vec2 slope=(a.zy-.5)*vec2(.47,.86)+(b.wz-.5)*vec2(.83,1.12)+(fine.yw-.5)*(.31+rain*.91);
      // The short waves have a slope in metres / metre. Fade frequencies above
      // the pixel footprint before they can alias in a low flight over water.
      vec2 waveP=f+warp*.37-t*current*.86;
      vec2 dd1=vec2(.61,.79),dd2=vec2(-.43,.90);
      float ph1=dot(waveP,dd1)*14.4-t*5.2+3.1*b.x;
      float ph2=dot(waveP,dd2)*27.3-t*8.74+1.6*a.y;
      float omega1=1.-smoothstep(.76,3.8,fwidth(ph1));
      float omega2=1.-smoothstep(.76,3.8,fwidth(ph2));
      float live=.65+gust*.61+river*.42;
      slope+=live*(dd1*cos(ph1)*.142*omega1+dd2*cos(ph2)*.107*omega2);
      slope+=live*(fine.xz-.5)*vec2(.30,.39);
      if(rain>.01&&radius<24.){
        vec2 cell=f*2.35;
        vec2 id=floor(cell);
        vec3 seed=textureLod(wave,(id*37.+.5)/512.,0.).xyz;
        vec2 delta=fract(cell)-.5-(seed.xy-.5)*.24;
        float age=fract(seed.z*10.+t*(1.4+seed.y));
        float r=length(delta);
        float ring=exp(-abs(r-age*.39)*36.)*(1.-age)*smoothstep(.004,.07,age);
        slope+=rain*ring*delta/max(.02,r)*.79*(1.-smoothstep(8.,24.,radius));
      }
      vec2 perturb=mix(slope,perp*slope.x+vflow.xy*slope.y,river);
      perturb*=mix(.069+gust*.127,.139+chute*.128+steep*.17+shallows*.096,river);
      perturb+=vflow.xy*vflow.w;
      if(vflow.w<-.5)perturb*=.20;
      vec3 N=normalize(vec3(perturb.x,1.,perturb.y));
      float fres=pow(max(0.,1.-max(dot(N,ray),0.)),4.9);
      vec3 reflected=reflect(-ray,N);
      float theta=asin(clamp(reflected.y,-1.,1.));
      vec2 st=vec2(atan(reflected.z,abs(reflected.x)<1.e-7?1.e-7:reflected.x)/6.2831853+.675+windTime*.00016,.5+theta/3.14159265);
      float weather=textureLod(sky,st,0.).r;
      vec3 horizon=vec3(.39,.48,.56)*(.69+.40*weather)*sun;
      vec3 light=mix(horizon,vec3(.67,.76,.82)*(.053+1.54*pow(weather,2.4))*sun,smoothstep(.0,.36,theta));
      vec3 interior=mix(vec3(.008,.028,.034),vec3(.015,.047,.044),river)*sun*(.45+.71*c.z);
      float across=abs(dot(reflected.xz,perp));
      float cut=river*(1.-smoothstep(-.07,.23,reflected.y-.11*across-.20*shallows-.13*(c.a-.5)));
      vec3 refl=mix(light,vec3(.021,.028,.032)*sun,cut*.87);
      if(reflectionStrength>.001){
        vec4 p=proj*vec4(vpos,1.);
        vec2 uv=p.xy/p.w+perturb*vec2(.11,.38);
        vec3 mirror=texture2D(environment,uv).rgb;
        vec2 edge=min(uv,vec2(1.)-uv);
        float mask=smoothstep(.0,.04,min(edge.x,edge.y))*smoothstep(.0,.007,length(mirror));
        mask*=reflectionStrength*(1.-smoothstep(35.,160.,radius)*river);
        float wash=1.-(.83+.10*river)*exp(-radius*.0077*mist);
        wash=mix(max(wash,.14+.55*(1.-smoothstep(.0,.32,reflected.y))),wash,river);
        refl=mix(refl,mix(mirror,horizon,wash),mask);
      }
      vec3 pebbles=texture2D(bed,vpos.xz*.62+perturb*.26).rgb;
      float depth=max(.0,waterway.z+(c.g-.5)*.51);
      vec3 transmission=exp(-depth*vec3(3.88,2.25,2.75));
      interior=mix(interior,pebbles*sun*.62,transmission);
      vec3 col=mix(interior,refl,.026+.96*fres);
      // Broken glints from the broad opening in the cloud deck. In the
      // day they ride the small waves, becoming diffuse in a storm.
      float sunView=max(0.,dot(sunDir,reflected));
      float visibleSun=sun*(1.-rain*.91)*(1.-.83*cloudiness);
      float sheen=(.32*pow(sunView,19.)+.79*pow(sunView,120.)+1.52*pow(sunView,410.));
      col+=vec3(1.,.884,.68)*sheen*visibleSun*(.19+fres)*(.34+.66*smoothstep(-.04,.41,reflected.y));
      col+=vec3(.074,.10,.118)*max(.0,reflected.y)*sun*pow(max(0.,fine.z),3.)*live;
      // Soft eclipse from the eastern arch, expressed in world metres.
      float shadow=(1.-smoothstep(2.8,8.4,abs(vpos.z-1028.5)))*(1.-smoothstep(15.,25.,abs(vpos.x-4930.)));
      float broken=chute*.33+shallows*.28+steep*.62;
      float billow=.54*a.w+.25*b.x+.21*fine.b;
      float foam=smoothstep(.75,.95,billow+broken*.36)*(broken+.055)*river*(.14+.86*smoothstep(.21,.85,fine.b));
      vec2 rip=vec2(f.x*.23+warp.x*.04,f.y*.028-t*.126);
      vec4 slip=texture2D(wave,rip);
      float plume=smoothstep(.41,.89,.54*slip.w+.26*slip.z+.2*a.a);
      foam+=river*steep*plume*(.19+.57*billow);
      float ribbon=texture2D(wave,(waveP+warp*.72)*vec2(.094,.018)).r;
      float seam=smoothstep(.33,.91,ribbon*c.y+broken*.87);
      float bubbles=smoothstep(.66,.93,fine.g*.69+fine.r*.31);
      foam+=river*seam*bubbles*(.48+.38*steep);
      col*=1.-river*steep*.43;
      if(vflow.w<-.5){
        col*=vec3(.55,.41,.26);
        float duckweed=smoothstep(.72,.93,c.r*.69+a.g*.19+b.g*.16);
        col=mix(col,vec3(.095,.12,.038)*sun,duckweed);
      }
      col=mix(col,vec3(.52,.61,.66)*sun,clamp(foam,.0,.85));
      col*=1.-shadow*.64;
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  })
  const mesh=new T.Mesh(waterGeometry(),shader)
  mesh.name='Valley waters'
  scene.add(mesh,mirror)
  const updateMirror=mirror.onBeforeRender
  const orient=new T.Vector3(0,0,1),norm=new T.Vector3(),inverse=new T.Matrix4()
  mirror.onBeforeRender=function(renderer,scene,camera,geometry,mat,group){
    if(!renderer.extensions.has('EXT_color_buffer_float')){u.reflectionStrength.value=0;return}
    mesh.visible=false
    // Overscan so refracted samples near the border have actual reflected
    // scene data instead of a rectangular seam at the edge of the viewport.
    const m=camera.projectionMatrix.elements,x0=m[0],y0=m[5]
    m[0]=x0*.77;m[5]=y0*.77
    try{updateMirror.call(this,renderer,scene,camera,geometry,mat,group)}
    finally{m[0]=x0;m[5]=y0;mesh.visible=true;this.visible=true}
    u.proj.value.multiplyMatrices(mirrorMat.uniforms.textureMatrix.value,inverse.copy(mirror.matrixWorld).invert())
    mesh.visible=true
  }
  function elev(x:number,z:number){
    height(x,z)
    return soil.water
  }
  return (f:Frame)=>{
    const c=f.camera.position
    const x=U(c.x),v=V(c.z)
    let y=-500
    if(x>457&&x<888&&v>170&&v<325)y=119
    else if(x>284&&x<396&&v>198&&v<304)y=162
    else if(x>996&&x<1071&&v>572&&v<659)y=24
    else if(x>273&&x<446&&v>730&&v<824)y=52
    else if(Math.hypot(x-544,v-525)<10)y=94.46
    const lake=y>0
    let fade=1
    norm.set(0,1,0)
    if(!lake){
      y=elev(c.x,c.z)
      fade=1-T.MathUtils.smoothstep(soil.stream,6,26)
      if(y>-20&&c.y-y<42&&fade>0){
        const dx=(elev(c.x-2,c.z)-elev(c.x+2,c.z))*.25
        const dz=(elev(c.x,c.z-2)-elev(c.x,c.z+2))*.25
        fade*=1-T.MathUtils.smoothstep(Math.hypot(dx,dz),.056,.18)
        norm.set(dx,1,dz).normalize()
      }
    }
    const above=c.y-y
    fade*=T.MathUtils.smoothstep(above,.07,.29)*(1-T.MathUtils.smoothstep(above,lake?112:20,lake?188:42))
    mirror.visible=f.quality>=2&&fade>.001&&y>-20
    u.reflectionStrength.value=mirror.visible?fade:0
    u.reflectY.value=y
    mirror.position.set(c.x,y,c.z)
    mirror.quaternion.setFromUnitVectors(orient,norm)
    u.windTime.value=f.windTime??f.time*f.wind
    u.cloudiness.value=f.clouds
    solarDirection(u.sunDir.value,f.hour,u.windTime.value)
    u.t.value=f.time;u.gust.value=f.wind;u.rain.value=f.rain;u.mist.value=f.fog
    u.sun.value=(.085+.92*T.MathUtils.smoothstep(Math.sin((f.hour-6)*Math.PI/12),-.19,.28)+f.flash*2)*(1.-f.rain*.53)
  }
}
