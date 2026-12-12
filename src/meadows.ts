import * as T from 'three'
import {collide,X,Z,type Frame} from './geo'
import {height,soil,noise,smooth} from './topography'
import {campCover} from './folk-sites'

const {sin,cos,min,max,abs,floor}=Math
const TAU=Math.PI*2
function generator(seed:number){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)|0)>>>0)/4294967296
}

// Build a small linear-space coverage atlas of bowed straw, long blades and
// spent seed heads. Preserve fine silhouettes when sampling its lower mips.
function sedge(){
  const size=256, data=new Uint8Array(size*size*4), rand=generator(8746)
  function stamp(cx:number,cy:number,r:number,v:number){
    for(let i=floor(cx-r);i<=cx+r;i++)for(let j=floor(cy-r);j<=cy+r;j++){
      if(i<1||j<1||i>=255||j>=255)continue
      const w=min(1,r-Math.hypot(i-cx,j-cy))
      if(w<=0)continue
      const k=(i+j*size)*4
      for(let q=0;q<3;q++)data[k+q]=min(255,255*w*v+(1-w)*data[k+q])
      data[k+3]=min(255,255*w+(1-w)*data[k+3])
    }
  }
  for(let n=0;n<128;n++){
    const dx=rand()*2-1,x=126+73*dx,a=dx*41+(rand()-.5)*53
    const flower=rand()<.083,h=flower?177+rand()*53:(71+rand()*115)*(1-.24*dx*dx)
    const width=flower?1.39:1.55+rand()*1.7,tone=.38+.66*rand()
    for(let j=0;j<h;j++){
      const t=j/h, seed=flower&&t>.91
      const y=1+j-t*t*t*abs(a)*.56, u=x+t*t*a+t*(1-t)*23
      stamp(u+(seed?(rand()-.5)*3:0),y,seed?2.54:width*(1-.79*t*t),tone*(seed?1.5:.25+.75*t))
    }
  }
  const atlas=new T.DataTexture(data,size,size)
  atlas.magFilter=T.LinearFilter;atlas.minFilter=T.LinearMipmapLinearFilter
  atlas.generateMipmaps=true;atlas.needsUpdate=true
  return atlas
}

// Geometry consists of real folded strips at low altitude. Each strip has
// separate root and tip lighting. The herbs also bear late-autumn umbels.
type Group='blades'|'sedge'|'herbs'|'gravel'
function prototype(kind:Group){
  const pos:number[]=[],shade:number[]=[],uv:number[]=[],idx:number[]=[]
  const rand=generator(897458)
  const add=(x:number,y:number,z:number,k:number,u=0,v=0)=>{
    pos.push(x,y,z);shade.push(k,k,k);uv.push(u,v)
  }
  if(kind==='gravel'){
    const pebble=new T.IcosahedronGeometry(1,0)
    const p=pebble.getAttribute('position')
    for(let i=0;i<p.count;i++){
      const y=p.getY(i)
      add(p.getX(i),y*.48,p.getZ(i)*.78,.6+.42*y)
      idx.push(i)
    }
    pebble.dispose()
  } else if(kind==='sedge'){
    for(let j=0;j<3;j++){
      const a=j*2.15,x=.91*cos(a),z=.91*sin(a),base=pos.length/3
      for(let i=0;i<2;i++){
        const s=i*2-1
        add(s*x,-.29,s*z,.53,i,0)
        add(s*x+.16*z,1,s*z-.16*x,1.37,i,1)
      }
      idx.push(base,base+1,base+2,base+2,base+1,base+3)
    }
  } else {
    const herb=kind==='herbs'
    for(let j=0;j<(herb?18:12);j++){
      const a=j*2.39+rand()*.45, c=cos(a), s=sin(a)
      const seed=herb&&j<3
      const k=.48+rand()*.82,h=seed?.84+rand()*.38:(.31+.64*rand())*(herb?.69:1)
      const w=seed?.006:(.011+rand()*.018)*(herb?2.7:1)
      const r=rand()*(herb?.097:.26),bend=seed?.17:.16+rand()*.52
      const base=pos.length/3
      for(const side of [-1,1]) add(c*r+s*w*side,-.13,s*r-c*w*side,k*.15)
      for(const side of [-1,1])add(c*(r+bend*.23)+s*w*side,h*.64,s*(r+bend*.23)-c*w*side,k*.78)
      const x=c*(r+bend),z=s*(r+bend)
      add(x,h,z,k*1.52)
      idx.push(base,base+1,base+2,base+2,base+1,base+3,base+2,base+3,base+4)
      if(seed)for(let l=0;l<7;l++){
        const a=l*2.4,xx=x+sin(a)*.057,zz=z+cos(a)*.057
        const n=pos.length/3
        add(x,h-.04,z,.6);add(xx-.01,h,zz-.019,1.9);add(xx+.01,h,zz+.019,2.1)
        add(xx+.023,h+.024,zz-.017,4.6)
        idx.push(n,n+1,n+2,n+1,n+2,n+3)
      }
    }
  }
  const g=new T.InstancedBufferGeometry()
  const normal=pos.map((x,i)=>i%3===1?1:x)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(shade,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(idx)
  if(kind==='gravel')g.computeVertexNormals()
  else g.setAttribute('normal',new T.Float32BufferAttribute(normal,3))
  return g
}

// Keep the full silhouette and let sub-pixel coverage disappear gradually.
// The same screen-door threshold runs on every layer of an opaque object,
// including backfaces. Blended materials can simply attenuate their alpha.
export function fadeBand(mat:T.Material,near:number,far:number,tuft=false){
  const range=new T.Vector2(near,far)
  const prior=mat.onBeforeCompile,key=mat.customProgramCacheKey(),blend=mat.transparent
  mat.customProgramCacheKey=()=>key+(blend?'-veil':tuft?'-tufts':'-coverage')
  mat.onBeforeCompile=(shader,renderer)=>{
    prior.call(mat,shader,renderer)
    shader.uniforms.detailBand={value:range}
    shader.vertexShader='varying float detailRange;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`#include <project_vertex>\n detailRange=length(mvPosition.xyz)${tuft?'/tuftReach':''};`)
    shader.fragmentShader='varying float detailRange; uniform vec2 detailBand;\n'+shader.fragmentShader.replace(
      '#include <alphatest_fragment>',`
        #include <alphatest_fragment>
        if(detailRange>detailBand.x){
          float fade=smoothstep(detailBand.x,detailBand.y,detailRange);
          ${blend?'diffuseColor.a*=1.-fade;':`
          float rank=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          if(rank<fade)discard;`}
        }
      `)
  }
  return range
}

const step=10
type Tile={x:number,z:number,rows:Float32Array}
const probe=new T.Vector3()
function tile(u:number,v:number,kind:Group):Tile{
  const gravel=kind==='gravel',distant=kind==='sedge',weed=kind==='herbs'
  const n=gravel?22:distant?7:weed?6:23
  const rand=generator(Math.imul(u,73856093)^Math.imul(v,19349663)^n)
  const rows:number[]=[]
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(u+(i+rand())/n)*step,z=(v+(j+rand())/n)*step
    const cluster=noise(x*.098,z*.098)+noise(x*.39,z*.39)*.58
    const dry=.5+.3*noise(x*.039,z*.039)+.18*noise(x*.53,z*.53)
    if(!gravel&&cluster<-.89+rand()*.65)continue
    if(weed&&noise(x*.19+56,z*.17)<.37)continue
    const y=height(x,z),road=soil.road,water=soil.stream
    if(water<1||y>645||((x-X(1095))**2+(z-Z(501))**2<125*125))continue
    if(gravel){
      if(road>1.3||rand()<.62||road<-.67&&rand()<.79)continue
      const size=.04+Math.pow(rand(),3)*(road<-.4?.083:.16)
      const k=.092+.23*rand()
      rows.push(x,y-.005,z,size,k,k*.87,k*.69,rand()*TAU)
      continue
    }
    if(road<(distant?.24:-.21)) continue
    if(abs(height(x+.65,z+.47)-y)>.6||abs(height(x-.47,z+.65)-y)>.57)continue
    if(collide(probe.set(x,y+.27,z),distant?.65:.27))continue
    const edge=smooth(-.32,1.4,road)
    const size=(distant?.91:weed?.74:.49)*(.86+.26*cluster)*(.57+.82*rand())*(.37+.63*edge)*(1.-.63*smooth(360,615,y))
    const light=(.62+.51*rand())*(.92+.19*cluster)*(distant?1.63:1.04)
    const amber=max(0,min(1,dry*.94+rand()*.33-.12))
    rows.push(x,y-(distant?.06:.018),z,size*campCover(x,z),
      (.079+.195*amber)*light,(.112+.071*amber)*light,(.039+.033*amber)*light,rand()*TAU)
  }
  return {x:u*step+5,z:v*step+5,rows:Float32Array.from(rows)}
}

function band(scene:T.Scene,kind:Group,ranges:number[],maxCount:number){
  const geom=prototype(kind)
  const gravel=kind==='gravel',distant=kind==='sedge'
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map:distant?sedge():null,alphaTest:distant?.29:0})
  mat.customProgramCacheKey=()=>kind
  const air={value:new T.Vector4()}
  mat.onBeforeCompile=shader=>{
    shader.uniforms.gusts=air
    shader.vertexShader='attribute vec4 foot, tintYaw; uniform vec4 gusts;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
       vec3 transformed=position;
       float size=foot.w;
       float a=tintYaw.w;
       vec2 dir=vec2(cos(a),sin(a));
       transformed.xz=mat2(dir.x,dir.y,-dir.y,dir.x)*transformed.xz;
       ${gravel?'':`
       float t=gusts.x*(.69+gusts.y);
       float bend=sin(dot(foot.xz,vec2(.26,.205))-t*1.44)+.48*cos(foot.z*.64-t*2.9+position.y);
       transformed.x+=gusts.y*bend*.28*max(0.,position.y)*position.y;
       transformed.z+=gusts.y*.16*sin(foot.x*.34-t)*max(0.,position.y);
       transformed.y*=1.-gusts.z*.38;`}
       transformed=foot.xyz+size*transformed;
       vColor*=mix(tintYaw.rgb,vec3(.39,.42,.46),gusts.z*.62)*(1.-gusts.w*.29);
      `)
    if(!gravel)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal*=faceDirection;
    `)
  }
  const range=fadeBand(mat,1,2)
  const attr=new T.InstancedInterleavedBuffer(new Float32Array(maxCount*8),8)
  attr.setUsage(T.DynamicDrawUsage)
  geom.setAttribute('foot',new T.InterleavedBufferAttribute(attr,4,0))
  geom.setAttribute('tintYaw',new T.InterleavedBufferAttribute(attr,4,4))
  const mesh=new T.Mesh(geom,mat)
  mesh.name='Undergrowth · '+kind
  mesh.frustumCulled=false;mesh.receiveShadow=true;scene.add(mesh)
  let cache=new Map<number,Tile>(),lastQuality=-1
  const anchor=new T.Vector3(1e8,1e8,1e8)
  return (f:Frame,alt:number)=>{
    const p=f.camera.position,r=ranges[f.quality]
    air.value.set(f.time,f.wind,f.snow,f.rain)
    range.set(.61*r,r)
    mesh.visible=alt<r*1.5
    if(!mesh.visible)return
    const tx=floor(p.x/step),tz=floor(p.z/step)
    const pad=distant?8:3.5
    if(anchor.distanceToSquared(p)<pad*pad&&lastQuality===f.quality)return
    anchor.copy(p);lastQuality=f.quality
    const next=new Map<number,Tile>()
    let fill=0
    const extent=Math.ceil((r+pad)/step)
    for(let i=-extent;i<=extent;i++)for(let j=-extent;j<=extent;j++){
      if(Math.hypot(max(0,abs(i)-1),max(0,abs(j)-1))*step>r+pad)continue
      const u=tx+i,v=tz+j,key=u*8192+v
      const batch=cache.get(key)??tile(u,v,kind)
      next.set(key,batch)
      const rows=batch.rows,dist2=(r+pad)**2
      for(let k=0;k<rows.length&&fill<attr.array.length;k+=8){
        if((rows[k]-p.x)**2+(rows[k+1]-p.y)**2+(rows[k+2]-p.z)**2>dist2)continue
        for(let l=0;l<8;l++) attr.array[fill++]=rows[k+l]
      }
    }
    cache=next;geom.instanceCount=fill/8
    attr.clearUpdateRanges();attr.addUpdateRange(0,fill);attr.needsUpdate=!!fill
  }
}

export function meadows(scene:T.Scene){
  const update=[
    band(scene,'sedge',[60,85,110,137,152],41600),
    band(scene,'blades',[10,15,19,23,26],17200),
    band(scene,'herbs',[17,26,34,40,47],3700),
    band(scene,'gravel',[13,21,26,32,38],3200)
  ]
  return (f:Frame)=>{
    const p=f.camera.position,alt=p.y-height(p.x,p.z)
    for(const fn of update) fn(f,alt)
  }
}
