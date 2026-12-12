import * as T from 'three'
import { fadeBand } from './meadows'
import {X,Z,solid,type Frame} from './geo'
import {shores,rivers,streams} from './hydrography'
import {height,soil} from './topography'

// Hand-built clinker fishing boat. The rib, stem and overlapping strakes share
// one cross-section so that every plank ends at the curve of the gunwale.
function skiff(){
 const hull=new T.Group()
 const timber=new T.TextureLoader().load('./village/medieval_wood.webp')
 timber.colorSpace=T.SRGBColorSpace
 timber.wrapS=timber.wrapT=T.RepeatWrapping
 const material=new T.MeshStandardMaterial({map:timber,roughness:.72,side:T.DoubleSide,vertexColors:true})
 const points:number[]=[],tex:number[]=[],col:number[]=[],index:number[]=[]
 const color=new T.Color()
 function add(x:number,y:number,z:number,u:number,v:number,tint:number){
    points.push(x,y,z);tex.push(u,v)
    color.setRGB(tint,tint*.89,tint*.76);col.push(color.r,color.g,color.b)
    return points.length/3-1
 }
 function shape(z:number,q:number){
   const f=z/3.13
   return [(1-Math.pow(Math.abs(f),2.3))*(.34+.67*Math.sin(q*1.45)),q*.92-.41+.28*f*f]
 }
 for(const side of [-1,1])for(let n=0;n<10;n++){
   const tone=.29+.06*Math.sin(n*1.7)+n*.06
   for(let j=0;j<=32;j++){
     const z=3.13*(j/16-1)
     for(const top of [0,1]){
       let [x,y]=shape(z,(n+top)/10)
       const i=add((x+(top===0?.016:0))*side,y-.017*(1-top),z,z*.32,n*.15+top*.12,tone)
       if(top&&j)index.push(i-3,i-2,i-1,i-2,i,i-1)
     }
   }
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
 geo.setAttribute('color',new T.Float32BufferAttribute(col,3))
 geo.setIndex(index);geo.computeVertexNormals()
 const skin=new T.Mesh(geo,material)
 skin.castShadow=skin.receiveShadow=true
 hull.add(skin)
 const blocks=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({map:timber,roughness:.86}),160)
 const st=new T.Object3D()
 let count=0
 function plank(x:number,y:number,z:number,w:number,h:number,d:number,angle=0,tilt=0,tone=.6){
   st.rotation.set(tilt,angle,0);st.position.set(x,y,z);st.scale.set(w,h,d);st.updateMatrix()
   blocks.setMatrixAt(count,st.matrix);blocks.setColorAt(count++,color.setRGB(tone,tone*.94,tone*.85))
 }
 for(const s of [-1,1]){
  for(let i=0;i<24;i++){
   const z=6.26*(i/24-.5),[x,y]=shape(z,1),[xx,yy]=shape(z+6.26/24,1)
   plank((x+xx)*.5*s,(y+yy)*.5,z+.13,.088,.071,Math.hypot(x-xx,.27),Math.atan((xx-x)/.26)*s,(y-yy)/.26,.81)
  }
  plank(0,.35,s*3.1,.12,1.14,.11,0,s*.14)
 }
 for(let z=-2.4;z<2.5;z+=.2)plank(0,.028,z,shape(z,.53)[0]*2,.056,.19,0,0,.26)
 for(const z of [-1.52,-.21,1.32])plank(0,.324,z,shape(z,.82)[0]*2,.09,.38,0,0,.92)
 plank(-.41,.412,-.08,.06,.06,3.8,.28)
 plank(-.83,.412,-1.55,.18,.065,.69,.28)
 blocks.count=count;blocks.castShadow=blocks.receiveShadow=true;hull.add(blocks)
 fadeBand(material,465,720);fadeBand(blocks.material,465,720)
 return hull
}
export function banks(scene:T.Scene){
 let seed=1278
 const rng=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
 const boat=skiff(),bx=X(612)+5.6,bz=Z(291)-35
 scene.add(boat);solid(bx,bz,1,2.88,118.82,119.58,-.34)
 const pos:number[]=[],rgb:number[]=[],indices:number[]=[]
 for(let i=0;i<35;i++){
  const a=6.283*rng(),c=Math.cos(a),s=Math.sin(a),l=.72+.56*rng()
  const x=rng()-.5,z=rng()-.5,h=l*(rng()*.64+.34)
  const tint=rng()*.22+.53,width=i%3?.025:.014
  let base=pos.length/3
  for(let j=0;j<=4;j++){
    const t=j/4,r=h*t*t*(i%3?.35:.115),y=t*h*(1.-(i%3?.22:.06)*t*t)
    const w=width*(1-.86*t*t)
    const light=(.25+.75*t)*tint
    for(const k of [-1,1]){
      pos.push(x+c*r+k*s*w,y,z+s*r-k*c*w)
      rgb.push(light*.56,light*.416,light*.183)
    }
    const b=base+j*2
    if(j)indices.push(b-2,b-1,b,b,b-1,b+1)
  }
 }
 const geometry=new T.BufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
 geometry.setIndex(indices);geometry.computeVertexNormals()
 const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
 const breeze={value:new T.Vector2()}
 mat.onBeforeCompile=s=>{
   s.uniforms.sway=breeze
   s.vertexShader='uniform vec2 sway; attribute float tuftReach;\n'+s.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   transformed.x+=.12*position.y*position.y*sway.y*sin(sway.x*1.65+instanceMatrix[3].x*.58+position.z);
   `)
 }
 // Sparse clumps along mapped waterlines. Keep paths and deep water open.
 const ids:number[][]=[]
 for(const loop of shores){
   for(let j=0;j<loop.length-1;j++){
     const [a,b]=loop[j],[c,d]=loop[j+1]
     if(rng()<.57)continue
     const t=rng()
     for(let k=0;k<15;k++){
       const x=X(a+(c-a)*t)+rng()*8-4,z=Z(b+(d-b)*t)+rng()*8-4
       const y=height(x,z);if(y<soil.water-.49||y>soil.water+.89||soil.road<1.6)continue
       ids.push([x,y-.085,z,.51+rng()*1.14,rng()*6.28])
     }
   }
 }
 for(let i=0;i<390;i++){
   const a=rng()*6.28,d=34+52*rng()
   const x=X(544)+Math.sin(a)*d,z=Z(525)+Math.cos(a)*d
   const y=height(x,z);if(y>93.91)ids.push([x,y-.036,z,.61+rng(),a])
 }
 // Along meanders, reed beds grow in pockets of slower current just
 // outside the cut bank. Sample true ground height instead of plane height.
 const pockets=new Map<number,number[][]>()
 for(const [index,line] of rivers.entries()){
   const edge=streams[index].width*.5
   for(let j=1;j<line.length;j++){
     const [a,b,y]=line[j-1],[c,d,v]=line[j]
     const dx=X(c)-X(a),dz=Z(d)-Z(b),l=Math.hypot(dx,dz)
     if(!l||Math.abs(y-v)>.074*l||y>440)continue
     for(const side of [-1,1]){
       for(let dist=rng()*8;dist<l;dist+=4+8*rng()){
         const drift=rng()*2.9+.3
         for(let k=0;k<19;k++){
           const step=(dist+rng()*6-3)/l,away=side*(edge+drift+rng()*2.4-1.2)/l
           const x=X(a)+dx*step+dz*away,z=Z(b)+dz*step-dx*away
           const h=height(x,z)
           if(h<soil.water-.35||h>soil.water+.86||soil.road<1.6)continue
           const id=Math.floor(x/100)+Math.floor(z/100)*256
           if(!pockets.has(id))pockets.set(id,[])
           pockets.get(id)!.push([x,h-.108,z,.4+rng()*1.14,rng()*6.28])
         }
       }
     }
   }
 }
 // Keep every tuft at its real scale. The CPU refreshes only the list,
 // with enough overscan for one refresh stride and a fully bent reed.
 // Reeds share an instance budget, even in tightly folded river bends.
 // Bind range to a tuft's seeded heading, not its order in the visible list.
 for(const row of ids){
    const id=Math.floor(row[0]/100)+Math.floor(row[2]/100)*256
    if(!pockets.has(id))pockets.set(id,[])
    pockets.get(id)!.push(row)
 }
 ids.length=0
 const outer=145,capacity=2048
 for(const rows of pockets.values())for(const row of rows){
   const phase=row[4]*1.117%1
   row.push(rows.length<162?outer:67+78*phase**3)
 }
 const extent=new T.InstancedBufferAttribute(new Float32Array(capacity),1)
 extent.setUsage(T.DynamicDrawUsage)
 geometry.setAttribute('tuftReach',extent)
 fadeBand(mat, .69,1,true)
 const reeds=new T.InstancedMesh(geometry,mat,capacity);reeds.frustumCulled=false;scene.add(reeds)
 const at=new T.Vector3(1e8,1e8,1e8),stub=new T.Object3D()
 reeds.count=0
 return function(f:Frame){
   const p=f.camera.position
   boat.position.set(bx+Math.sin(.21*f.time)*.46,119.06+.048*Math.sin(f.time*1.2),bz+.32*Math.sin(.28*f.time))
   boat.rotation.set(.02*Math.cos(.88*f.time),-.38+.12*Math.sin(f.time*.24),.03*Math.sin(f.time*1.41))
   boat.visible=boat.position.distanceToSquared(p)<735*735
   breeze.value.set(f.time,f.wind)
   if(at.distanceToSquared(p)<16)return
   at.copy(p);let n=0
   const groups:number[][][]=[],cx=Math.floor(p.x/100),cz=Math.floor(p.z/100)
   for(let dx=-2;dx<=2;dx++)for(let dz=-2;dz<=2;dz++){
     const items=pockets.get(cx+dx+256*(cz+dz))
     if(items)groups.push(items)
   }
   for(const group of groups)for(const [x,y,z,h,a,reach] of group){
    const d2=(p.x-x)**2+(p.y-y)**2+(p.z-z)**2
    if(d2>(reach+7)**2||n===capacity)continue
    extent.setX(n,reach)
    stub.position.set(x,y,z);stub.rotation.y=a;stub.scale.setScalar(h);stub.updateMatrix()
    reeds.setMatrixAt(n++,stub.matrix)
   }
   reeds.count=n;reeds.visible=n!==0
   if(n){
     reeds.instanceMatrix.clearUpdateRanges();reeds.instanceMatrix.addUpdateRange(0,n*16)
     extent.clearUpdateRanges();extent.addUpdateRange(0,n)
     reeds.instanceMatrix.needsUpdate=extent.needsUpdate=true
   }
 }
}
