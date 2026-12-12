import * as T from 'three'
import {X,Z,solid} from './geo'
import {height,noise,soil,smooth} from './topography'
import {fadeBand} from './meadows'

// One period of fractured bedding. Red/green encode surface slopes, blue
// contains the occlusion of the broken lips, alpha the undisturbed height.
// A narrow overlap at the margins keeps both the relief and its
// derivatives continuous across every texture boundary.
let relief:T.DataTexture
export function shale(){
 if(relief)return relief
 const n=256, field=new Float32Array(n*n),pixels=new Uint8ClampedArray(n*n*4)
 const {abs,max,min}=Math
 function sample(x:number,y:number){
   const warp=noise(x*.0625,y*.09375)
   const f=x+2.7*noise(x*.046875,y*.03125)+.69*noise(x*.28125,y*.15625)
   const v=y+1.93*warp+.61*noise(x*.1875,y*.125)+.21*noise(x*.625,y*.5)
   const joint=abs(noise(f*.04296875,v*.0234375))
   const bed=abs(noise(f*.015625,v*.0859375))
   const chip=abs(noise((f+v*.5)*.15625,v*.21875))
   const strata=smooth(.04,.44,bed)
   return .18+.26*strata+.23*smooth(.018,.28,joint)+.095*chip+
     .102*warp+.07*noise(f*.171875,v*.46875)+.057*noise(f*.453125,v*.58984375)
 }
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const k=x+y*n
   const fx=smooth(n-24,n,x),fy=smooth(n-24,n,y)
   const top=sample(x,y)*(1-fx)+(fx?fx*sample(x-n,y):0)
   const base=fy?sample(x,y-n)*(1-fx)+(fx?fx*sample(x-n,y-n):0):0
   field[k]=top*(1-fy)+fy*base
 }
 const at=(x:number,y:number)=>field[(x&255)+((y&255)<<8)]
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const i=x+y*n
   const dx=at(x-1,y)-at(x+1,y),dy=at(x,y-1)-at(x,y+1)
   const strength=6.9/Math.sqrt(1+47.61*(dx*dx+dy*dy))
   const occlusion=(at(x-3,y)+at(x+3,y)+at(x,y+3)+at(x,y-3))*.25-field[i]
   pixels[4*i]=128+127*dx*strength
   pixels[4*i+1]=128+127*dy*strength
   pixels[4*i+2]=255*max(.15,min(.99,.835-1.42*occlusion))
   pixels[4*i+3]=255*field[i]
 }
 relief=new T.DataTexture(new Uint8Array(pixels.buffer),n,n)
 relief.wrapS=relief.wrapT=T.RepeatWrapping
 relief.generateMipmaps=true
 relief.magFilter=T.LinearFilter
 relief.minFilter=T.LinearMipmapLinearFilter
 relief.needsUpdate=true
 return relief
}

// Two independently scaled joint systems. The oblique warp and the
// projection change with the face, preserving grain across overhangs.
export const shaleGLSL=`
 uniform sampler2D shaleMap;
 vec3 weatherRock(vec3 p,vec3 n,float r,out vec3 perturb){
   vec3 wt=n*n;wt*=wt;
   wt/=dot(wt,vec3(1.));
   vec3 q=p+vec3(.11*p.z,.14*p.x-.21*p.z,-.29*p.x);
   float lift=texture2D(shaleMap,vec2(.73*q.x-.54*q.z,q.y)*.00186).a;
   float fault=texture2D(shaleMap,vec2(q.x*.38+.65*q.z,q.y-.48*q.x)*.00314).a;
   q+=vec3(.77*lift+fault,.48*lift+.25*fault,fault-.4*lift)*9.;
   vec3 uv=q*vec3(.0104,.0128,.0095);
   vec4 a=texture2D(shaleMap,uv.zy);
   vec4 b=texture2D(shaleMap,uv.xz);
   vec4 c=texture2D(shaleMap,uv.xy);
   vec4 block=a*wt.x+b*wt.y+c*wt.z;
   vec3 g=wt.x*vec3(0.,a.g-.5,a.r-.5)+wt.y*vec3(b.r-.5,0.,b.g-.5)+wt.z*vec3(c.r-.5,c.g-.5,0.);
   float detail=1.-smoothstep(70.,555.,r);
   vec3 uv2=vec3(q.x-.17*q.y,q.y-.15*q.x+.46*q.z,q.z+.19*q.y)*.067;
   a=texture2D(shaleMap,uv2.zy);
   b=texture2D(shaleMap,uv2.xz);
   c=texture2D(shaleMap,uv2.xy);
   vec4 chips=a*wt.x+b*wt.y+c*wt.z;
   g+=detail*.76*(wt.x*vec3(0.,a.g-.5,a.r-.5)+wt.y*vec3(b.r-.5,0.,b.g-.5)+wt.z*vec3(c.r-.5,c.g-.5,0.));
   perturb=(g-n*dot(n,g))*1.56;
   float recess=block.b*(.65+.54*chips.b);
   float strata=(.35+1.12*block.a)*(.56+.84*chips.a);
   float ao=clamp(.05+strata*(.26+recess)*(.68+.7*lift),.14,1.48);
   return vec3(ao,.66*block.a+.34*chips.a,fault);
 }
`

// A tilted spur consists of discontinuous, overlapping courses with toes,
// projecting hard beds and notches under eroded lips. Every row wraps
// independently around the block so the visible edges are actual relief.
function spurGeometry(seed:number){
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
 const {sin,cos,PI,abs,sign,max}=Math
 const p:number[]=[],tri:number[]=[],tones:number[]=[]
 const count=12
 const rings=[
   [-2.49,.47],[-1.28,.97],[-.59,.78],[-.43,1.03],[-.14,1.06],[-.02,.72],
   [.08,.95],[.42,.97],[.54,.76],[.59,.88],[.84,.85],[.97,.59],[1.08,.14]
 ]
 const curve=(x:number)=>sign(x)*abs(x)**.63
 const cut=Array.from({length:count},()=>.68+random()*.49)
 const warp=Array.from({length:count},()=>random()*.24-.11)
 for(const [k,[y,s]] of rings.entries()){
   const shift=random()*.18-.05
   for(let j=0;j<count;j++){
     const a=(j+.26+random()*.22)*2*PI/count
     const r=s*(.87+.22*random())*cut[j]
     const x=curve(cos(a))*r,z=curve(sin(a))*r
     p.push(x+.09+shift-.34*y-.24*max(0,-y-1),y+warp[j]+.048*random()-.11*x,z+.09*y)
     const shade=.96+random()*.095-(k===5||k===2||k===8?.29:0)
     tones.push(shade,shade,shade)
     const v=k*count+j,next=k*count+(j+1)%count
     if(k)tri.push(v-count,v,next,next,next-count,v-count)
   }
 }
 const tail=p.length/3-count
 for(let j=2;j<count;j++)tri.push(0,j-1,j,tail,tail+j,tail+j-1)
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(p,3))
 g.setAttribute('color',new T.Float32BufferAttribute(tones,3))
 g.setIndex(tri)
 g.computeVertexNormals()
 return g
}

// Root juniper and short pines on actual vertices of the top and middle
// lips. Branch cards occupy several elevations, with the longest hanging
// downslope from the rock rather than standing straight up.
function junipers(scene:T.Scene,sites:T.Vector3[],random:()=>number){
 const tex=new T.TextureLoader().load('./needles.webp')
 tex.colorSpace=T.SRGBColorSpace
 const leaves=new T.MeshLambertMaterial({map:tex,vertexColors:true,side:T.DoubleSide,alphaTest:.32})
 fadeBand(leaves,375,675)
 const p:number[]=[],uv:number[]=[],c:number[]=[],tri:number[]=[]
 for(const root of sites){
   const {x,y,z}=root
   const size=.61+2.35*random()**1.5
   const tint=.73+.64*random()
   const pine=random()<.22
   const kind=Math.floor(random()*4)
   for(let j=0;j<13;j++){
     const a=j*2.39+random()*.29,cs=Math.cos(a),sn=Math.sin(a)
     const detail=pine&&j<3
     const rise=detail?size*2.86:size*(.87-j*.154+random()*.38)
     const out=detail?0:size*(.74+.66*random())
     const dx=out*cs,dz=out*sn
     const span=detail?size*.73:size*.39
     const k=detail?kind:Math.floor(random()*4)
     const start=p.length/3
     for(const a of [0,1])for(const side of [-1,1]){
       const w=side*span
       p.push(x+dx*a+w*sn,y-.27+a*rise+(detail?0:w*.49),z+dz*a-w*cs)
       if(detail)uv.push((k+.5+side*.49)*.125,.602+a*.396)
       else uv.push((k+.015+a*.97)*.25,.285+.081*side)
       const t=tint*(a?1.32:.51)
       c.push(t*1.04,t*1.32,t*.79)
     }
     tri.push(start,start+2,start+1,start+1,start+2,start+3)
   }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(p,3))
 g.setAttribute('color',new T.Float32BufferAttribute(c,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setIndex(tri)
 g.computeVertexNormals()
 g.computeBoundingSphere()
 const brush=new T.Mesh(g,leaves)
 brush.name='Pass junipers'
 brush.receiveShadow=brush.castShadow=true
 scene.add(brush)
 return brush
}

// Place spurs on exposed bedrock according to local gradient. Reject
// nearby roads and watercourses, and leave the temple approach clear.
export function spurs(scene:T.Scene,temple:T.InstancedMesh,scree:T.InstancedMesh,material:T.MeshLambertMaterial){
 const reach=2350,passReach=1090,chipReach=360
 const pass=material.clone()
 const ground=material.clone()
 pass.onBeforeCompile=ground.onBeforeCompile=material.onBeforeCompile
 scree.material=ground
 fadeBand(material,1380,reach)
 fadeBand(pass,645,passReach)
 fadeBand(ground,235,chipReach)
 const shapes=[spurGeometry(9852),spurGeometry(14383),spurGeometry(20165)]
 const place=new T.Object3D()
 let seed=106124
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
 const {round,hypot,atan2,min}=Math
 const sites:T.Vector3[]=[]
 const draws:[T.InstancedMesh,number][]=[[temple,reach],[scree,chipReach]]
 for(const [u,v,width,depth] of [[671,840,925,834],[1030,90,900,740],[429,729,787,810]]){
   const mx=X(u),mz=Z(v),plots:T.Matrix4[][]=[[],[],[]]
   for(let i=-round(width/37);i<=round(width/37);i++)for(let j=-round(depth/37);j<=round(depth/37);j++){
     const x=mx+(i+.85*(random()-.5))*37,z=mz+(j+.85*(random()-.5))*37
     if(hypot(x-X(587),z-Z(908))<190)continue
     const y=height(x,z)
     if(y<425||soil.road<48||soil.stream<42)continue
     const dx=(height(x-14,z)-height(x+14,z))/28,dz=(height(x,z-14)-height(x,z+14))/28
     const slope=hypot(dx,dz)
     if(slope<1.17||random()>.29+smooth(1.17,2.77,slope)*.63)continue
     const k=.74+.51*random()
     const w=k*(10+7*random()),h=k*min(44,14+slope*5.2)*(.79+random()*.53),d=(16+random()*18)*k
     const yaw=atan2(-dz,dx)+.36*(random()-.5)
     const inclination=.14+.095*noise(x*.002,z*.003)+.075*(random()-.5)
     place.rotation.set(inclination,yaw,-.035,'YXZ')
     // The broad buried root joins the coarser mountain even when the
     // distant mesh interpolates across a narrow summit or a sharp fold.
     const root=w*.41
     const px=x-root*dx/slope,pz=z-root*dz/slope
     place.position.set(px,y-h*.39,pz)
     place.scale.set(w,h,d)
     place.updateMatrix()
     plots[Math.floor(random()*3)].push(place.matrix.clone())
     solid(px,pz,w*.86,d*.72,y-h*1.41,y+h*.48,yaw)
   }
   if(u===429){
     // Follow each actual contour below the viaduct. The backs of the
     // outcrops remain inside the ridge as the river widens at the base.
     const cx=X(409),cz=Z(734.2)
     for(const side of [-1,1])for(const face of [-1,1]){
       for(let col=0;col<11;col++){
         const shoulder=9*random()
         let y=467+13*random()
         for(let j=0;j<15&&y>95;j++){
           const dx=side*(51+col*15.3+random()*7)
           const x=cx+dx,z=cz-.04*dx
           const h=14+random()*13,w=12+8*random()+shoulder,d=9+random()*10
           const top=min(489+random()*5,y+h*.7)
           y-=14+19*random()
           const level=top-h
           if(height(x,z)<level+3||height(x,z+face*108)>level-5)continue
           let lo=2,hi=108
           for(let k=0;k<8;k++){
             const mid=(lo+hi)*.5
             if(height(x,z+face*mid)>level)lo=mid
             else hi=mid
           }
           if(hi>80)continue
           const yaw=-face*Math.PI*.5+.17*(random()-.5)
           const pz=z+face*(lo-w*.16)
           place.rotation.set(.16*(random()-.5),yaw,-.035,'YXZ')
           place.position.set(x,level,pz)
           place.scale.set(w,h,d)
           place.updateMatrix()
           plots[Math.floor(random()*3)].push(place.matrix.clone())
           solid(x,pz,w*.89,d*.78,level-h*1.29,level+h*.92,yaw)
         }
       }
     }
   }
   for(const [j,plot] of plots.entries()){
     if(!plot.length)continue
     const mesh=new T.InstancedMesh(shapes[j],u===429?pass:material,plot.length)
     mesh.name='Rock spurs · '+u+' · '+j
     plot.forEach((m,i)=>mesh.setMatrixAt(i,m))
     if(u===429)for(const model of plot){
       const stones=mesh.geometry.getAttribute('position')
       for(let j=0;j<5;j++){
         const row=j<3?10:7
         const idx=row*12+Math.floor(random()*12)
         const p=new T.Vector3().fromBufferAttribute(stones,idx).applyMatrix4(model)
         if(p.y<210||p.y>493||Math.abs(p.z-Z(734.2))<8||height(p.x,p.z)>p.y+.3)continue
         if(noise(p.x*.026,p.z*.056+p.y*.016)+random()>.58)sites.push(p)
       }
     }
     mesh.computeBoundingSphere()
     mesh.receiveShadow=mesh.castShadow=true
     scene.add(mesh);draws.push([mesh,u===429?passReach:reach])
   }
 }
 // The west scarp of Argynvostholt is shorter and more sheltered than
 // the exposed peaks. Key each course into the bank along its own contour.
 const quarry:T.Matrix4[][]=[[],[],[]]
 for(let j=0;j<20;j++){
   const z=Z(435)+7.3*j+random()*3.2
   for(let y=195+random()*6;y<277;y+=9+random()*13){
     let lo=X(478),hi=X(490)
     if(height(lo,z)<y+3||height(hi,z)>y-2)continue
     for(let k=0;k<9;k++){
       const mid=(lo+hi)*.5
       if(height(mid,z)>y)lo=mid
       else hi=mid
     }
     if(height(lo-7,z)-height(lo+7,z)<9||soil.road<12||soil.stream<8)continue
     const w=4.6+7.5*random(),h=7+11*random(),d=6+8*random()
     const yaw=atan2((height(lo,z+5)-height(lo,z-5))*.1,1.6)+.28*(random()-.5)
     place.rotation.set(.16*(random()-.5),yaw,-.052,'YXZ')
     place.position.set(lo-.24*w,y-.3*h,z)
     place.scale.set(w,h,d)
     place.updateMatrix()
     quarry[Math.floor(random()*3)].push(place.matrix.clone())
     solid(place.position.x,z,.8*w,.78*d,y-h*1.52,y+h*.54,yaw)
   }
 }
 for(const [i,group] of quarry.entries()){
   if(!group.length)continue
   const wall=new T.InstancedMesh(shapes[i],pass,group.length)
   wall.name='Manor escarpment · '+i
   group.forEach((m,k)=>wall.setMatrixAt(k,m))
   wall.computeBoundingSphere()
   wall.receiveShadow=wall.castShadow=true
   scene.add(wall);draws.push([wall,passReach])
 }
 const brush=junipers(scene,sites,random)
 const bound=brush.geometry.boundingSphere!
 return (position:T.Vector3)=>{
   brush.visible=bound.center.distanceToSquared(position)<(bound.radius+675)**2
   for(const [mesh,far] of draws){
     const bound=mesh.boundingSphere!
     mesh.visible=bound.center.distanceToSquared(position)<(bound.radius+far)**2
   }
 }
}
