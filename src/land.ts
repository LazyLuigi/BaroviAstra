import {meadows} from './meadows'
import {alpine,alpineSurface} from './alpine'
import {shale,shaleGLSL} from './scree'
import * as T from 'three'
import {freshwater} from './freshwater'
import {rapids} from './rapids'
import {crags} from './crags'
import {crossings} from './crossings'
import { X, Z, type Frame } from './geo'
import { height, soil, noise } from './topography'
export { height, surface, clearance } from './topography'

// Curled beech leaves settle in drifts beside the compacted lanes. Their
// footprint follows the terrain mesh rather than hovering above wheel ruts.
function leafDrift(){
  const n=512,rgba=new Uint8Array(n*n*4)
  let seed=812521
  const rng=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  for(let i=0;i<495;i++){
    const a=6.28*rng(),c=Math.cos(a),s=Math.sin(a),l=3.7+rng()*6,w=l*(.27+.32*rng())
    const cx=n*rng(),cz=n*rng(),gold=rng(),k=.25+.74*rng()
    for(let x=-11;x<12;x++)for(let z=-11;z<12;z++){
      const u=(x*c-z*s)/l,v=(x*s+z*c)/w
      const d=(u*u+v*v)+Math.abs(u*v)*.47-.04*Math.sin(24*u)
      if(d>1.0)continue
      const light=k*Math.min(1,.92+.23*v-.32*d+(Math.abs(v)<.14?.28:0))
      const q=4*((Math.floor(cx+x)&511)+n*(Math.floor(cz+z)&511))
      rgba[q]=light*(95+144*gold)
      rgba[q+1]=light*(23+95*gold)
      rgba[q+2]=light*(5+19*gold)
      rgba[q+3]=255
    }
  }
  const t=new T.DataTexture(rgba,n,n)
  t.wrapS=t.wrapT=T.RepeatWrapping
  t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter
  t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true
  return t
}

// The mask uses the pilot's position for the visible scene, lake reflection
// and shadow map alike. A rounded square reaches 1.0 at every exterior edge.
const morphShader=`
  uniform vec2 terrainEye;
  attribute vec4 parentSurface;
  attribute vec2 terrainBand;
  float coarsen(){
    vec2 r=(position.xz-terrainEye)/terrainBand.y;
    r*=r; r*=r;
    float radius=sqrt(sqrt(sqrt(dot(r,r))));
    return smoothstep(terrainBand.x,1.,radius);
  }
`
const lift=`
  transformed.y=mix(position.y,parentSurface.x,coarsen());
`

function material(){
  const loader=new T.TextureLoader()
  const map=(n:string)=>{
    const t=loader.load('./ground/'+n+'.webp')
    t.wrapS=t.wrapT=T.RepeatWrapping
    t.anisotropy=4
    t.colorSpace=T.SRGBColorSpace
    return {value:t}
  }
  const terrainEye={value:new T.Vector2()}
  const u={terrainEye,shaleMap:{value:shale()},cliff:map('cliff_side'),drift:{value:leafDrift()},meadow:map('rocky_terrain_02'),mud:map('brown_mud_03'),litter:map('mud_forest'),stone:map('rock_boulder_dry'),
    wet:{value:0},ice:{value:0},sunlight:{value:1}}
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  depth.onBeforeCompile=s=>{
    s.uniforms.terrainEye=terrainEye
    s.vertexShader=morphShader+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+lift)
  }
  const mat = new T.MeshLambertMaterial()
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,u)
    const v='varying vec3 groundPos,groundUp; varying vec4 grades; varying vec2 dampValley;\n'
    s.vertexShader=v+morphShader+'attribute vec4 climate,parentClimate; attribute vec2 gutter,parentGutter;\n'+s.vertexShader
    .replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      float lodFraction=coarsen();
      objectNormal=mix(normal,parentSurface.yzw,lodFraction);
    `)
    .replace('#include <normal_vertex>',`
      #include <normal_vertex>
      // Preserve the interpolated magnitude until fragment normalization.
      vNormal=transformedNormal;
    `)
    .replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.y=mix(position.y,parentSurface.x,lodFraction);
      groundPos=transformed;groundUp=objectNormal;
      grades=mix(climate,parentClimate,lodFraction);
      dampValley=mix(gutter,parentGutter,lodFraction);
    `)
    s.fragmentShader=v+shaleGLSL+'uniform sampler2D drift, meadow, mud, litter, stone, cliff; uniform float wet,ice,sunlight;\n'+s.fragmentShader
    .replace('#include <map_fragment>',`
      vec2 uv0=groundPos.xz;
      vec3 ng=normalize(groundUp);
      vec3 weights=ng*ng;
      float radius=length(cameraPosition-groundPos);
      float nearDist=1.-smoothstep(42.,225.,radius);
      float dist1=texture2D(mud,uv0*.023).r;
      // Grass creeps into the wheel ruts irregularly. The track is washed
      // wider in low spots and changes hue with pooled water and crushed leaves.
      vec2 scuff=texture2D(mud,uv0*.12).rg;
      float ripple=texture2D(litter,uv0*.053).r;
      float groove=(dist1-.145)*1.01+(scuff.x-.11)*.39;
      float wear=texture2D(meadow,mat2(.8,.6,-.6,.8)*uv0*.126).g;
      float roadDist=grades.x+groove*.62+(wear-.097)*2.+(ripple-.079)*1.65;
      float ways=1.-smoothstep(-.64,.42,roadDist);
      float lane=abs(abs(grades.z+groove)-grades.y*.395);
      float tyre=ways*(1.-smoothstep(.11,.37,lane));
      vec3 st=texture2D(stone,uv0*.091).rgb*weights.y+
              texture2D(stone,groundPos.zy*vec2(.068,.086)).rgb*weights.x+
              texture2D(stone,groundPos.xy*vec2(.068,.086)).rgb*weights.z;
      vec3 soilColor=texture2D(litter,uv0*.243).rgb;
      vec3 moss=texture2D(meadow,uv0*.078).rgb;
      vec3 path=texture2D(mud,uv0*.395).rgb;
      float macro=grades.w*.41+dist1*.85+(wear-.1)*.52;
      vec3 vegetation=mix(soilColor*vec3(1.,1.22,1.31),moss*vec3(.99,.96,1.54),smoothstep(-.32,.56,macro));
      vegetation+=vec3(.012,.017,.013);
      // Broken straw-coloured sweeps on the meadows, and moss at their
      // edges. Darken under the grass layer so clumps meet the soil.
      float straw=smoothstep(.08,.38,macro*.73+wear*.53+ripple*.28);
      vegetation=mix(vegetation*vec3(.92,1.08,1.02),vegetation*vec3(1.45,1.09,.75)+vec3(.043,.029,.016),straw);
      vegetation*=1.-nearDist*.24;
      float bank=1.-smoothstep(.55,4.7,dampValley.x+(scuff.r-.13)*5.5);
      vegetation=mix(vegetation,mix(soilColor*vec3(.42,.54,.42),st*vec3(.178,.209,.198),smoothstep(.04,.18,wear)),bank);
      float exposed=smoothstep(.15,.55,1.-ng.y+dist1*.48+.16*smoothstep(294.,540.,groundPos.y));
      float snowline=smoothstep(544.,755.,groundPos.y+grades.w*94.+dist1*104.+731.*ice);
      float faceVariation=texture2D(stone,(uv0+groundPos.y*vec2(.71,.55))*.0038).g;
      float ridgeZone=smoothstep(294.,570.,groundPos.y);
      float snowpack=snowline*smoothstep(.54,.91,ng.y+(st.g-.28)*.55+(faceVariation-.24)*.87);
      exposed=max(exposed,smoothstep(.16,.42,faceVariation+1.-ng.y)*ridgeZone);
      vec3 base=mix(vegetation,st*vec3(.33,.384,.42),exposed);
      float seam=abs(roadDist);
      float rim=1.-smoothstep(.15,1.35,seam);
      float pebbles=smoothstep(.105,.205,scuff.x+wear*.29);
      vec3 trodden=mix(path,st*.45,.45*pebbles);
      trodden*=vec3(1.04,.99,.97)*(1.-tyre*.52);
      float fieldLitter=smoothstep(.036,.122,ripple+.38*wear);
      float leaves=mix(.072,.72,fieldLitter*rim);
      trodden=mix(trodden,soilColor*vec3(1.51,1.31,1.14),leaves);
      base=mix(base,trodden,ways);
      base*=mix(1.,.67,rim)*dampValley.y;
      base*=clamp(.84+macro*.7,.43,1.64);
      base*=1.-wet*.26;
      base*=mix(1.,.53+faceVariation*1.1,ridgeZone);
      // Thin specular film around the edges of actual deeper puddles.
      float depression=dist1*.66+(1.-scuff.g)*.08+.085*wet+.026*grades.w;
      float rutted=1.-smoothstep(.105,.37,lane+scuff.r*.39);
      float pool=smoothstep(.145,.183,depression)*rutted;
      pool+=smoothstep(.186,.221,depression+path.x*.031)*.8;
      pool=clamp(pool,0.,1.)*ways;
      base*=1.-pool*.62;
      vec4 autumn=texture2D(drift,uv0*.176+groove*.051);
      float driftDensity=nearDist*(.17+.77*fieldLitter)*(.32+.68*rim)*(1.-.79*tyre);
      base=mix(base,autumn.rgb*.85,autumn.a*driftDensity*(1.-exposed));
      pool*=1.-autumn.a*driftDensity;
      base=mix(base,vec3(.58,.65,.71)*(.80+st.g*.37),snowpack*(1.-ways*.48));
      ${alpineSurface}
      diffuseColor.rgb*=base;
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      float df=dot(base,vec3(.22,.62,.16));
      vec3 dp1=dFdx(vViewPosition),dp2=dFdy(vViewPosition);
      vec3 r1=cross(dp2,normal),r2=cross(normal,dp1);
      float det=dot(dp1,r1);
      vec3 grad=sign(det)*(dFdx(df)*r1+dFdy(df)*r2);
      normal=normalize(normal+mat3(viewMatrix)*facet+grad*(.057-.053*pool)*nearDist/max(.000001,abs(det)));
    `).replace('#include <opaque_fragment>',`
      vec3 toEye=normalize(cameraPosition-groundPos);
      float fres=pow(max(0.,1.-abs(dot(ng,toEye))),3.);
      float glint=pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),4.);
      float reflection=.78+.17*sin(uv0.x*.83+uv0.y*.5)+.07*cos(uv0.y*4.6+uv0.x);
      float dampLight=(.031+fres*.43)*pool*reflection+glint*ways*(.013+.059*wet);
      outgoingLight+=vec3(.51,.61,.68)*sunlight*dampLight*(1.-snowpack);
      #include <opaque_fragment>
    `)
  }
  return {mat,depth,update:(f:Frame)=>{
    terrainEye.value.set(f.camera.position.x,f.camera.position.z)
    u.wet.value=f.rain;u.ice.value=f.snow
    u.sunlight.value=.09+T.MathUtils.smoothstep(Math.sin((f.hour-6)*Math.PI/12),-.19,.28)+f.flash
  }}
}

// The survey clamps at the edge of the map. Extruding the last sample
// indefinitely made a straight, elevated wall across the far horizon.
// Continue only the unplayable back slope, down into the surrounding mist.
const east=X(1536),north=Z(0),south=Z(985)
function groundHeight(x:number,z:number){
  const h=height(x,z)
  const outside=Math.max(Math.abs(x)-east,north-z,z-south)
  if(outside<=0)return h
  const shoulder=885+314*noise(x*.0014,z*.0012)
  const descent=T.MathUtils.smoothstep(outside,0,shoulder)
  const valley=22+57*noise(x*.0017,z*.0016)+18*noise(x*.004,z*.005)
  return h+(valley-h)*descent
}

// Fixed radii prevent a quality change from replacing a mountain contour.
// The last layer spans at least 15 km on each side, beyond the far plane.
// Keeping more samples in the middle bands preserves distant ridge lines.
const radii=[40,40,44,48,54,62,70,72,54,40]
const stride=24
type Grid={data:Float32Array,n:number,row:number,x:number,z:number,update:(x:number,z:number)=>void}
function clipLevel(scene:T.Group,ground:ReturnType<typeof material>,level:number,parent?:Grid):Grid{
  const n=radii[level],prev=radii[level-1]||0
  const step=.8*(1<<level),row=n*2+1
  const data=new Float32Array(row*row*stride)
  const buffer=new T.InterleavedBuffer(data,stride).setUsage(T.DynamicDrawUsage)
  const g=new T.BufferGeometry()
  const field=(name:string,size:number,offset:number)=>
    g.setAttribute(name,new T.InterleavedBufferAttribute(buffer,size,offset))
  field('position',3,0);field('normal',3,3);field('climate',4,6);field('gutter',2,10)
  field('parentSurface',4,12);field('parentClimate',4,16);field('parentGutter',2,20)
  field('terrainBand',2,22)
  // Two cells at the perimeter have already reached the parent's shape
  // before the grid centre snaps. The inner edge stays entirely unblended.
  const outer=parent?(n-2)*step:1e6
  const inner=parent?Math.max(.67*n,1.1*(prev*.5+1.5))/(n-2):.99
  const indices=new Map<number,T.BufferAttribute>()
  const mesh=new T.Mesh(g,ground.mat)
  mesh.frustumCulled=false;mesh.receiveShadow=level<5;mesh.castShadow=level<3
  mesh.customDepthMaterial=ground.depth
  mesh.name='Terrain · '+level
  scene.add(mesh)
  let key=Infinity
  const grid={data,n,row,x:Infinity,z:Infinity,update}

  // On each exterior edge, connect directly to every second vertex.
  // This removes T junctions, including at the four corner triangles.
  function id(u:number,v:number){
    if(parent){
      if(Math.abs(v)===n && (u&1))u--
      if(Math.abs(u)===n && (v&1))v--
    }
    return (v+n)*row+u+n
  }
  function update(x:number,z:number){
    const cx=Math.round(x/(2*step))*2,cz=Math.round(z/(2*step))*2
    const ix=level?Math.round(x/step)-cx:0,iz=level?Math.round(z/step)-cz:0
    const block=ix+iz*5
    if(block!==key){
      if(!indices.has(block)){
        const ids:number[]=[]
        const tri=(a:number,b:number,c:number)=>{
          if(a!==b&&b!==c&&a!==c)ids.push(a,b,c)
        }
        for(let v=-n;v<n;v++)for(let u=-n;u<n;u++){
          if(level&&u>=ix-prev/2&&u<ix+prev/2&&v>=iz-prev/2&&v<iz+prev/2)continue
          const a=id(u,v),b=id(u+1,v),c=id(u,v+1),d=id(u+1,v+1)
          if((u+v)&1){tri(a,c,b);tri(b,c,d)}
          else {tri(a,c,d);tri(a,d,b)}
        }
        indices.set(block,new T.Uint16BufferAttribute(ids,1))
      }
      g.setIndex(indices.get(block)!);key=block
    }
    if(cx===grid.x&&cz===grid.z)return
    const dx=cx-grid.x,dz=cz-grid.z
    grid.x=cx;grid.z=cz
    // Reuse the overlapping rectangle. Only exposed rows and columns
    // need the relatively expensive terrain and hydrology survey.
    const reuse=Math.abs(dx)<row&&Math.abs(dz)<row
    if(reuse){
      const offset=(dx+dz*row)*stride
      data.copyWithin(Math.max(-offset,0),Math.max(offset,0))
    }
    for(let j=0,i=0;j<row;j++)for(let k=0;k<row;k++,i+=stride){
      if(reuse&&k+dx>=0&&k+dx<row&&j+dz>=0&&j+dz<row)continue
      const u=(cx+k-n)*step,v=(cz+j-n)*step,h=groundHeight(u,v)
      data[i]=u;data[i+1]=h;data[i+2]=v
      data[i+6]=Math.min(soil.road,10)
      data[i+7]=soil.width
      data[i+8]=Math.max(-15,Math.min(soil.across,15))
      data[i+9]=noise(u*.005,v*.005)+.35*noise(u*.052,v*.052)
      data[i+10]=Math.max(-8,Math.min(soil.stream,10))
      data[i+22]=inner;data[i+23]=outer
    }
    for(let j=0,i=0;j<row;j++)for(let k=0;k<row;k++,i+=stride){
      const l=data[(k?i-stride:i)+1],r=data[(k<row-1?i+stride:i)+1]
      const b=data[(j?i-row*stride:i)+1],t=data[(j<row-1?i+row*stride:i)+1]
      const dyx=(l-r)/(step*(k===0||k===row-1?1:2)),dyz=(b-t)/(step*(j===0||j===row-1?1:2))
      const inv=1/Math.sqrt(1+dyx*dyx+dyz*dyz)
      data[i+3]=inv*dyx;data[i+4]=inv;data[i+5]=inv*dyz
      const curve=(l+r+b+t-data[i+1]*4)/step
      data[i+11]=Math.min(1.09,Math.max(.49,1.-curve*.35))
      if(!parent)continue
      // Edge midpoints interpolate adjacent parent samples. At an odd/odd
      // point pick the actual parent triangle diagonal, not a bilinear mean.
      const gx=cx+k-n,gz=cz+j-n
      const px=gx>>1,pz=gz>>1
      let a=(pz-parent.z+parent.n)*parent.row+px-parent.x+parent.n
      let c=a+(gx&1)+(gz&1)*parent.row
      if((gx&gz&1)&&((px+pz)&1)){a++;c--}
      const p=parent.data
      a*=stride;c*=stride
      data[i+12]=.5*(p[a+1]+p[c+1])
      for(let m=3;m<=11;m++)data[i+10+m]=.5*(p[a+m]+p[c+m])
    }
    buffer.needsUpdate=true
  }
  return grid
}

// Exposed separately for topology and camera-motion regression tests.
export function terrainClip(scene:T.Scene){
  const layers=new T.Group(),ground=material(),levels:Grid[]=[]
  scene.add(layers)
  for(let i=radii.length-1;i>=0;i--)
    levels.push(clipLevel(layers,ground,i,levels.at(-1)))
  return (f:Frame)=>{
    ground.update(f)
    const p=f.camera.position
    for(const level of levels)level.update(p.x,p.z)
  }
}

export function land(scene:T.Scene){
  const herbs=meadows(scene)
  const water=freshwater(scene)
  const spray=rapids(scene)
  crossings(scene)
  crags(scene)
  const updateSpurs=alpine(scene)
  const terrain=terrainClip(scene)
  return (f:Frame)=>{
    herbs(f)
    spray(f)
    water(f)
    terrain(f)
    updateSpurs(f.camera.position)
  }
}
