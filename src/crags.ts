import * as T from 'three'
import { X, Z, solid } from './geo'
import { height, smooth, noise } from './topography'
import { shale, shaleGLSL } from './scree'

// Fracture close to the camera comes from the same world-space strata as the
// displaced mesh. The fine bump uses the surface gradient in view space, so
// the rock has no distinguished UV axis, even under the lip of an overhang.
function cliffMaterial(){
  const grain=new T.TextureLoader().load('./ground/cliff_side.webp')
  grain.wrapS=grain.wrapT=T.RepeatWrapping
  grain.colorSpace=T.SRGBColorSpace
  grain.anisotropy=4
  const mat=new T.MeshLambertMaterial({vertexColors:true,map:grain,side:T.DoubleSide})
  mat.onBeforeCompile=s=>{
    s.uniforms.shaleMap={value:shale()}
    const head='varying vec3 spurP,spurN;\n'
    s.vertexShader=head+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      spurP=(modelMatrix*vec4(transformed,1.)).xyz;
      spurN=normal;
    `)
    s.fragmentShader=head+shaleGLSL+s.fragmentShader.replace('#include <map_fragment>',`
      vec3 n=normalize(spurN),slope;
      vec3 shaleTone=weatherRock(spurP,n,length(cameraPosition-spurP),slope);
      vec3 w=n*n; w*=w; w/=max(.001,w.x+w.y+w.z);
      vec3 p=spurP-vec3(2779.5,190.,76.5);
      float bed=p.y-.082*p.x+.075*p.z;
      vec2 m=vec2(dot(p.xz,vec2(.73,.63)),bed);
      vec2 fields=texture2D(map,vec2(p.z*.013+.002*p.y,p.x*.009+.004*p.y)).gr;
      float dip=texture2D(map,m*vec2(.006,.009)).g;
      vec3 q=vec3(p.x+.15*p.z,bed,p.z-.14*p.x);
      q+=vec3(.39*fields.x,.63*dip,.43*fields.y);
      vec2 uv=vec2(dot(q.xz,vec2(-.66,.77)),q.y);
      // Three scales, with an independent strike on the second bedding.
      vec3 base=texture2D(map,q.zy*.037).rgb*w.x+
                texture2D(map,q.xz*.041).rgb*w.y+
                texture2D(map,q.xy*.031).rgb*w.z;
      vec3 chip=texture2D(map,(q.zy+vec2(bed*.31,0.))*.163).rgb*w.x+
                texture2D(map,q.zx*.205).rgb*w.y+
                texture2D(map,(q.xy+vec2(.15*bed,-.12*p.x))*.126).rgb*w.z;
      float edge=texture2D(map,uv*vec2(.041,.122)+fields*.32).r;
      float fine=texture2D(map,(uv+.5*m)*.64).g;
      float relief=.42*base.g+.105*chip.g+.04*edge+.0065*fine;
      float tone=(.011+.61*base.g+.24*base.r+.19*chip.g)*clamp(.39+fields.x+dip+.88*edge,.45,1.66);
      tone*=clamp(.32+shaleTone.x*1.03,.22,1.58)*clamp(.73+.52*n.y+.6*shaleTone.y,.3,1.36);
      float stain=smoothstep(.15,.55,fields.x+.32*base.r+.29*chip.g);
      float moss=smoothstep(.32,.68,.57*n.y+1.36*dip+fields.x-.65*chip.g+.18*slope.y);
      vec3 stone=tone*mix(vec3(.77,.89,1.),vec3(1.,.867,.664),stain);
      diffuseColor.rgb*=mix(stone,vec3(.068,.084,.032)*(.21+1.18*edge+2.6*chip.g),.85*moss);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 dx=dFdx(vViewPosition),dz=dFdy(vViewPosition);
      vec3 r1=cross(dz,normal),r2=cross(normal,dx);
      float det=dot(dx,r1);
      vec3 grad=sign(det)*(dFdx(relief)*r1+dFdy(relief)*r2);
      normal=normalize(normal+mat3(viewMatrix)*slope*(.92-.66*moss)+grad*(1.42-.72*moss)/max(.000001,abs(det)));
    `)
  }
  return mat
}

// A continuous escarpment, ordered vertically by deposition bed. A regressive
// seam cuts into softer material, a harder sill projects past it and the
// chipped nose recedes into the bed below. Altering the actual radius at a
// given elevation creates undercuts, including when viewed from underneath.
export function crags(scene:T.Scene){
  const pos:number[]=[],rgb:number[]=[],tri:number[]=[]
  const {sin,cos,min,max,PI,abs}=Math
  const map=cliffMaterial()
  let seed=939909
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  const cx=X(1095),cz=Z(501)
  const ledges:number[][]=[]
  const fins=[
    // angle of strike, reach, height of the shoulder, curvature
    [-2.56,61,249,.14],[-2.25,85,269,-.08],[-1.59,68,263,-.31],
    [-1.03,79,238,.13],[-.65,98,272,-.33],[-.15,59,228,.06],
    [.03,61,264,-.106],[.47,44,274,-.11],[.94,58,224,.13],
    [1.29,65,272,.1],[1.69,57,254,.18],[1.97,74,266,-.12],
    [2.28,115,288,.16],[2.7,66,247,-.14]
  ]
  const beds:number[][]=[[0,-2,.35],[.072,-2.5,.39],[.17,-.55,.7],
    [.32,.8,1.06],[.55,.58,.98],[.79,1.1,1.04],[.92,.55,.89]]
  const rows:number[][]=[]
  // Vary the thickness of sedimentary beds. Maintain extra samples on the
  // underside and along the leading edge, where the normal changes fastest.
  for(let down=0,k=0;down<274;k++){
    const thickness=8+10*rnd()+6*rnd()**3
    for(const [t,recess,light] of beds)
      rows.push([down+t*thickness,k,recess,light,t])
    down+=thickness
  }
  const columns=728,h=rows.length
  for(let i=0;i<=columns;i++){
    const a=PI*(2*i/columns-1)
    const s=sin(a),c=cos(a),u=a*153
    const fold=6*sin(5*a+1.6)+4.8*sin(8*a+3.1)+3*cos(15*a)
    const dip=14*c-12*s+2.8*noise(u*.042,88)
    const jointA=noise(u*.039,1.3)*7
    const side=abs(s),open=c>0?1:smooth(.095,.335,side)
    for(let j=0;j<h;j++){
      const [d,k,recess,light,t]=rows[j]
      const mantle=smooth(0,39,d)
      const slip=sin(u*.039-d*.025)*.78+.73*noise(u*.071,d*.056)
      const y=289.1-7*(1-open)-d+mantle*(dip+slip)+.27*noise(.51*u,.35*d)
      const cut=smooth(0,10,d)
      const arc=u+.074*d+jointA+slip
      const slab=noise(arc*.026,d*.022)
      const wear=noise(u*.049+k*.073,k*1.04)
      const fractures=1-smooth(.002,.134,abs(noise(arc*.083,d*.014)))
      const splits=1-smooth(.015,.083,abs(noise((u-.38*d)*.039,d*.028)))
      const fault=5*fractures+2.8*splits
      const grain=noise(arc*.29,d*.224)
      const outcrop=.35+1.4*smooth(-.62,.73,wear+.5*slab)
      let spur=0
      for(const [bearing,length,peak,curve] of fins){
        const distance=(peak+14-y)/125
        if(distance<=0)continue
        const departure=abs(a-bearing-curve*min(1.3,distance))
        const strength=length*smooth(0,1.21,distance)
        spur=max(spur,strength*(1-smooth(.015,.242,departure)))
      }
      const erosion=wear*4.9+recess*outcrop*2.-fault+grain*1.72
        +2.3*noise(arc*.17,d*.053)+.85*noise(u*.67,d*.5)
      const radius=144+spur+.224*d+fold+slab*11
      // Keep the gap under the western viaduct and the castle's foundation.
      const bound=155+smooth(0,30,d)*17+smooth(0,165,d)*48+smooth(133,180,d)*39
      // Taper only the large-scale shoulder. The small offset always
      // follows the bedding, even where an outer buttress is shortened.
      const contour=bound-10+22*smooth(.0,.45,-c)
      const kneel=max(0,14-abs(contour-radius))
      const face=min(radius,contour)-kneel*kneel/56+10*Math.tanh(erosion*.127)
      const r=106+(face-106)*open*cut
      pos.push(cx+r*c,y,cz+r*s)
      const ao=1-.33*fractures-.22*splits
      const gain=1.07*ao*(1+(light-1)*min(1,outcrop))*(.96+.26*slab+.19*grain+.17*wear)
      rgb.push(gain*.99,gain,gain*.99)
      if(i&&j){
        const q=i*h+j
        tri.push(q-h-1,q-1,q-h,q-1,q,q-h)
      }
      if(t===0&&d>5&&d<160&&r>125&&rnd()<.072)ledges.push([cx+c*(r-2),y,cz+s*(r-2)])
      // Narrow slabs meet the lip two metres inside the chipped outer edge.
      // No solid cuts above the upper surface or across the road opening.
      if(i%4===2&&t===.32&&r>122&&y>65){
        const top=pos[(i*h+j-3)*3+1]-.4
        const centre=(r+110)*.5
        solid(cx+c*centre,cz+s*centre,max(.4,(r-110)*.5-2),r*.018,y-20,top,-a)
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(tri)
  geo.computeVertexNormals()
  // Occlusion in hollows from the shape of the cliff. Compare the
  // surface tangent to the horizon in eight neighbouring directions.
  const normals=geo.getAttribute('normal'),tint=geo.getAttribute('color')
  const neighbours=[1,-1,3,-3,h*4,-h*4,h*2-2,-h*2-2]
  for(let i=0;i<pos.length/3;i++){
    const j=i%h,p=i*3
    if(j<3||j>=h-3||i<4*h||i>=(columns-3)*h)continue
    let blocked=0
    const a=normals.getX(i),b=normals.getY(i),c=normals.getZ(i)
    for(const delta of neighbours){
      const offset=p+delta*3
      const x=pos[offset]-pos[p],y=pos[offset+1]-pos[p+1],z=pos[offset+2]-pos[p+2]
      blocked+=max(0,(a*x+b*y+c*z)/Math.sqrt(x*x+y*y+z*z+1e-8))
    }
    const ao=1.09-.76*smooth(.4,4.7,blocked)
    tint.setXYZ(i,ao*rgb[p],ao*rgb[p+1],ao*rgb[p+2])
  }
  const mesh=new T.Mesh(geo,map)
  mesh.castShadow=true;mesh.receiveShadow=true
  mesh.name='Ravenloft bedrock'
  scene.add(mesh)
  // Every column follows a common bearing. Locate it by azimuth, then
  // intersect exactly two triangles per level. The first hit viewed from
  // above is the exposed shelf, including the overhangs missed by height().
  function project(x:number,z:number){
    const u=(Math.atan2(z-cz,x-cx)/PI+1)*columns*.5
    const start=min(columns-1,Math.floor(u))*(h-1)*6
    let peak=-1
    for(let i=start;i<start+(h-1)*6;i+=3){
      const a=tri[i]*3,b=tri[i+1]*3,c=tri[i+2]*3
      const ax=pos[a],az=pos[a+2],bx=pos[b]-ax,bz=pos[b+2]-az,cx=pos[c]-ax,cz=pos[c+2]-az
      const det=bx*cz-bz*cx
      if(det>=-.00001)continue
      const u=((x-ax)*cz-(z-az)*cx)/det,v=(bx*(z-az)-bz*(x-ax))/det
      if(u<0||v<0||u+v>1)continue
      peak=max(peak,pos[a+1]*(1-u-v)+pos[b+1]*u+pos[c+1]*v)
    }
    return peak
  }
  const plantPos:number[]=[], plantUv:number[]=[],plantIds:number[]=[],plantTint:number[]=[]
  const foliage=new T.TextureLoader().load('./needles.webp')
  foliage.colorSpace=T.SRGBColorSpace
  const sprig=new T.MeshLambertMaterial({map:foliage,alphaTest:.31,side:T.DoubleSide,vertexColors:true})
  const bark=new T.MeshLambertMaterial({color:0x43332a})
  const stems=new T.InstancedMesh(new T.CylinderGeometry(.003,.016,1.21,5),bark,ledges.length*7)
  const o=new T.Object3D()
  // Group low heather and hanging coarse needles on damp recessed steps.
  // Place the rosettes at triangle centroids to guarantee soil contact.
  let herbSeed=292731
  const leaf=()=>((herbSeed=Math.imul(herbSeed,1664525)+1013904223|0)>>>0)/4294967296
  for(let i=0;i<tri.length;i+=3){
    const a=tri[i],b=tri[i+1],c=tri[i+2]
    if(normals.getY(a)<.46||normals.getY(b)<.04||normals.getY(c)<.12)continue
    const x=(pos[3*a]+pos[3*b]+pos[3*c])/3,z=(pos[3*a+2]+pos[3*b+2]+pos[3*c+2])/3
    const y=(pos[3*a+1]+pos[3*b+1]+pos[3*c+1])/3
    const wet=noise(x*.065+.073*y,z*.053+y*.039)
    if(wet<.17||leaf()>.41*wet||y<115||height(x,z)>y-.4)continue
    const root=Math.atan2(z-cz,x-cx)
    const size=.66+1.9*leaf(),kind=Math.floor(3*leaf())
    const tint=.78+.72*leaf()
    for(let b=0;b<6;b++){
      const a=root+2.55*(leaf()-.5),c=cos(a),s=sin(a)
      const rise=size*(b<2?.33+.41*leaf():b<5?.07+.19*leaf():-.91*leaf())
      const length=size*(.35+.82*leaf()),index=plantPos.length/3
      const side=size*(.19+.23*leaf())
      for(let j=0;j<=1;j++)for(const r of [-1,1]){
        const v=side*r
        plantPos.push(x+c*j*length-v*s,y-.12+j*rise+v*.45,z+s*j*length+v*c)
        plantUv.push(.25*kind+.01+.23*j,.235+.092*r)
        const light=tint*(.48+j*.86)
        plantTint.push(light*.92,light*1.38,light*.58)
      }
      plantIds.push(index,index+2,index+1,index+1,index+2,index+3)
    }
  }
  let planted=0
  for(const [x0,_,z0] of ledges){
    const count=1+Math.floor(rnd()*6)
    for(let n=0;n<count;n++){
      const x=x0+(rnd()-.5)*23,z=z0+(rnd()-.5)*23
      const rockY=project(x,z),floor=height(x,z)
      if(rockY<86||rockY<floor-9||Math.hypot(x-cx,z-cz)<113)continue
      const b=max(floor,rockY)-.65
      const aspect=Math.atan2(z-cz,x-cx)
      const cliffside=b<246?.58:1
      const windbreak=cliffside*(aspect>.19&&aspect<1.17&&b>264?.4:.91)
      const h=(4+20*rnd()**1.4)*(.75+.4*rnd())*windbreak
      const tip=rnd()*.088,lean=(rnd()-.57)*.12
      o.position.set(x+tip*h*.35,b+.34*h,z+lean*h*.35)
      o.scale.setScalar(h);o.rotation.set(lean,0,-tip);o.updateMatrix()
      stems.setMatrixAt(planted++,o.matrix)
      const kind=rnd()<.063?4:Math.floor(4*rnd())
      const tint=.56+.57*rnd(),width=h*(kind===4?.36:.235)*(.77+rnd()*.58)
      for(let j=0;j<3;j++){
        const a=j*PI/3+rnd()*.17
        const index=plantPos.length/3
        for(const high of [0,1])for(const side of [-1,1]){
          const v=side*width
          plantPos.push(x+cos(a)*v+tip*h*high,b+h*(high-.027),z+sin(a)*v+lean*h*high)
          plantUv.push((kind+.5+side*.49)*.125,.602+high*.396)
          const light=tint*(high?1.18:.45)
          plantTint.push(light*.92,light,light*.95)
        }
        plantIds.push(index,index+2,index+1,index+1,index+2,index+3)
      }
    }
  }
  stems.count=planted
  const pine=new T.BufferGeometry()
  pine.setAttribute('position',new T.Float32BufferAttribute(plantPos,3))
  pine.setAttribute('uv',new T.Float32BufferAttribute(plantUv,2))
  pine.setAttribute('color',new T.Float32BufferAttribute(plantTint,3))
  pine.setIndex(plantIds)
  pine.computeVertexNormals()
  const trees=new T.Mesh(pine,sprig)
  trees.castShadow=true;trees.receiveShadow=true
  scene.add(stems,trees)
}
