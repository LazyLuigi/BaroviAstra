import * as T from 'three'
import { X,Z,solid } from './geo'
import {height,noise} from './topography'
import {shale,shaleGLSL,spurs} from './scree'
// Fractured, snow-dusted buttresses where the portico meets the mountain.
export function alpine(scene:T.Scene){
 let seed=812
 function rand(){return (seed=(Math.imul(seed,1664525)+1013904223)|0)>>>0}
 const r=()=>rand()/4294967296
 // Blend the normals of coincident vertices across the UV seams. Keep a
 // little of each face normal so the stone retains its bedding and joints.
 const buf=new T.IcosahedronGeometry(1,4),v=buf.getAttribute('position')
 const joints=new Map<string,T.Vector3>(),fan:T.Vector3[]=[]
 for(let i=0;i<v.count;i++){
   const x=v.getX(i),y=v.getY(i),z=v.getZ(i)
   const key=[x,y,z].map(c=>Math.round(c*1e5)).join('/')
   if(!joints.has(key))joints.set(key,new T.Vector3())
   fan.push(joints.get(key)!)
   const fold=noise(x*2.35-z*1.59,y*2.61+x*.35)
   const fault=noise(y*7.13+x*3.1,z*5.79-x*.49)
   const d=1+.14*fold+.055*fault+.06*Math.cos(z*7.43+x*4.41-y*1.57)
   v.setXYZ(i,(x+.31*y)*d,y*d,z*d)
 }
 buf.computeVertexNormals()
 const local=new T.Vector3(),normals=buf.getAttribute('normal')
 for(let i=0;i<v.count;i++)fan[i].add(local.fromBufferAttribute(normals,i))
 for(const n of joints.values())n.normalize()
 for(let i=0;i<v.count;i++){
   local.fromBufferAttribute(normals,i).lerp(fan[i],.88).normalize()
   normals.setXYZ(i,local.x,local.y,local.z)
 }
 const texture=new T.TextureLoader().load('./ground/cliff_side.webp')
 texture.colorSpace=T.SRGBColorSpace;texture.wrapS=texture.wrapT=T.RepeatWrapping
 buf.setAttribute('color',new T.BufferAttribute(new Float32Array(v.count*3).fill(1),3))
 const mat=new T.MeshLambertMaterial({map:texture,vertexColors:true})
 mat.onBeforeCompile=s=>{
   s.uniforms.shaleMap={value:shale()}
   const d='varying vec3 mPos,mNor;\n'
   s.vertexShader=d+s.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   mPos=(instanceMatrix*vec4(position,1.)).xyz;
   mNor=normalize(transpose(inverse(mat3(instanceMatrix)))*normal);`)
   s.fragmentShader=d+shaleGLSL+s.fragmentShader.replace('#include <map_fragment>',`
   vec3 norm=normalize(mNor),facet;
   vec3 veins=weatherRock(mPos,norm,length(cameraPosition-mPos),facet);
   vec3 w=norm*norm;
   vec3 p=mPos+vec3(.16*mPos.z,.08*mPos.x-.11*mPos.z,-.29*mPos.x);
   float crack=texture2D(map,vec2(p.x-.84*p.z,p.y+.11*p.x)*.028).g;
   p+=vec3(.39,.75,.91)*(crack-.16);
   vec3 tint=w.z*texture2D(map,p.xy*.069).rgb+w.x*texture2D(map,p.zy*.066).rgb+w.y*texture2D(map,p.xz*.08).rgb;
   float micro=texture2D(map,(p.xy+p.zz*vec2(.55,.38))*.25).g;
   float vein=texture2D(map,(p.yz+p.xx*vec2(-.19,.47))*.148).r;
   float stoneGrey=dot(tint,vec3(.31,.44,.25))+.18*micro;
   float snow=smoothstep(478.,643.,mPos.y)*smoothstep(.47,1.14,norm.y+.36*facet.y+stoneGrey*.83+.49*micro+.53*vein+.68*(crack-.15));
   float seams=clamp(.36+1.92*crack+1.31*vein,.47,1.36);
   vec3 slate=(vec3(.027,.031,.034)+vec3(.53,.58,.67)*stoneGrey)*seams;
   vec3 powder=vec3(.57,.68,.78)*clamp(.49+stoneGrey+.89*micro,.64,1.07);
   slate*=veins.x*mix(vec3(.81,.88,.96),vec3(1.33,1.14,.91),veins.z);
   float damp=(1.-smoothstep(451.,588.,mPos.y))*smoothstep(.54,.91,norm.y+.79*veins.z-.14+.28*(veins.y-.51));
   slate=mix(slate,vec3(.078,.087,.052)*veins.x,damp*.53);
   vec2 fleckUv=vec2(dot(mPos.xz,vec2(.72,.65)),mPos.y+.21*mPos.z);
   float fleck=texture2D(map,fleckUv*.37+.63*vec2(crack,vein)).g;
   float wetRock=1.-smoothstep(480.,673.,mPos.y);
   slate*=mix(.91+wetRock*.34,1.24+wetRock*.42,smoothstep(.03,.24,fleck));
   diffuseColor.rgb*=mix(slate,powder*(.86+.15*veins.x),snow);`)
   .replace('#include <normal_fragment_maps>',`
   #include <normal_fragment_maps>
   normal=normalize(normal+mat3(viewMatrix)*facet*(1.-snow*.8));`)
 }
 const rock=new T.InstancedMesh(buf,mat,136),scree=new T.InstancedMesh(buf,mat,128)
 rock.name='Temple buttresses'
 scree.name='Temple scree'
 const place=new T.Object3D()
 let n=0,m=0
 function stone(x:number,z:number,y:number,w:number,h:number,d:number,hard:boolean,loose=false){
   place.position.set(x,y,z);place.scale.set(w,h,d)
   place.rotation.set(.22*(r()-.5),r()*Math.PI*2,.29*(r()-.5))
   place.updateMatrix()
   if(loose)scree.setMatrixAt(m++,place.matrix)
   else rock.setMatrixAt(n++,place.matrix)
   if(hard)solid(x,z,w*.63,d*.66,y-h*.67,y+h*.89,place.rotation.y)
 }
 for(let i=0;i<80;i++){
   const x=(r()-.5)*208,z=56+35*r()+Math.max(0,42-Math.abs(x))*.5
   stone(X(587)+x,Z(908)+z,625,15+17*r(),34+56*r(),12+17*r(),true)
 }
 for(const s of [-1,1]){
  for(let i=0;i<28;i++){
    const dx=40+58*r(),dz=30-(dx-40)*.77+(r()-.5)*43
    stone(X(587)+dx*s,Z(908)+dz,617,9+r()*12,12+(dz+44)*r()*.77,8+r()*10,true)
  }
  for(let i=0;i<64;i++){
    const x=X(587)+s*(28+r()*55),z=Z(908)+11-r()*62
    const radius=.37+r()**3*5
    stone(x,z,height(x,z)-radius*.36,radius,radius*1.25,radius*.98,radius>2,true)
  }
 }
 rock.count=n;rock.computeBoundingSphere();rock.receiveShadow=true;rock.castShadow=true
 scree.count=m;scree.computeBoundingSphere();scree.receiveShadow=true;scree.castShadow=true
 scene.add(rock,scree)
 return spurs(scene,rock,scree,mat)
}

// The old summit sheath was an extra surface rising more than 100 m as
// the pilot moved away. Keep its fractures and wind-packed snow, sampled
// directly on the same terrain triangles as the rest of the mountains.
export const alpineSurface = `
  vec3 facet=vec3(0.);
  if(groundPos.y>335.||ng.y<.8){
    vec3 veins=weatherRock(groundPos,ng,radius,facet);
    vec3 p=groundPos+vec3(.21*groundPos.y,.31*groundPos.x-.19*groundPos.z,.07*groundPos.x);
    vec3 detail=texture2D(cliff,p.zy*.017).rgb*weights.x+
                texture2D(cliff,p.xz*.013).rgb*weights.y+
                texture2D(cliff,p.xy*.012).rgb*weights.z;
    vec2 side=vec2(dot(p.xz,vec2(.57,.72)),p.y);
    vec2 across=vec2(dot(p.xz,vec2(-.76,.46)),p.y-.45*p.z);
    float rock=dot(detail,vec3(.31,.44,.25));
    float ledge=texture2D(cliff,side*vec2(.004,.012)+detail.gr*.29).g;
    float cleft=texture2D(cliff,across*vec2(.012,.006)+.13*detail.rb).g;
    float broken=texture2D(cliff,(side+.37*across)*vec2(.043,.032)+.19*detail.gb).g;
    float deposit=ng.y+.36*facet.y+.066*ng.z-.081*ng.x+.48*ledge+.54*cleft+.54*rock+.55*broken+.35*(veins.y-.45);
    float whiten=smoothstep(.787,1.04,deposit+ice*.16);
    float wind=smoothstep(551.,769.,groundPos.y+ledge*230.+731.*ice);
    vec3 powder=vec3(.61,.68,.73)*clamp(.77+ledge*.68+.41*rock,.66,1.13);
    vec3 faces=vec3(.035,.039,.045)+(rock+broken*.4)*vec3(.62,.67,.71)*(.62+ledge+cleft+.44*broken);
    float coat=max(1.-smoothstep(.33,.8,ng.y),smoothstep(335.,665.,groundPos.y)*(.9-.22*nearDist))*(1.-ways);
    float cover=wind*whiten;
    faces*=veins.x*mix(vec3(.84,.9,1.),vec3(1.34,1.13,.91),veins.z);
    powder*=.91+.1*veins.x;
    base=mix(base,mix(faces,powder,cover)*dampValley.y,coat);
    facet*=coat*(1.-cover*.77);
  }
`
