import * as T from 'three'
import { X,Z,solid,type Frame } from './geo'
import { rivers,shores,streams } from './hydrography'
import { height, soil,noise } from './topography'
import { gorge } from './gorge'

// Bank deposits follow bends in the actual digitised river. Stones are
// batched by location so the far reaches don't pay for the close-range mesh.
export function rapids(scene:T.Scene){
  let seed=87347
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  const rock=new T.IcosahedronGeometry(1,1)
  const verts=rock.getAttribute('position')
  for(let i=0;i<verts.count;i++){
    const x=verts.getX(i),y=verts.getY(i),z=verts.getZ(i)
    const crinkle=.99+.16*noise(x*3+y,z*3-y)+.065*noise(4*y+z,2*x)
    verts.setXYZ(i,x*crinkle,Math.min(.83,y*crinkle),z*(crinkle*.93+.07))
  }
  rock.computeVertexNormals()
  const texture=new T.TextureLoader().load('./ground/rock_boulder_dry.webp')
  texture.colorSpace=T.SRGBColorSpace
  // Grains and mineral veins on the boulders use metre coordinates.
  // Mapping them on the icosahedron UVs streaks the faces close to its poles.
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.anisotropy=4
  const mat=new T.MeshLambertMaterial({map:texture})
  const normals=rock.getAttribute('normal')
  const face=new T.Vector3(),radial=new T.Vector3()
  for(let i=0;i<normals.count;i++){
    face.fromBufferAttribute(normals,i)
    radial.fromBufferAttribute(verts,i).normalize()
    face.lerp(radial,.67).normalize()
    normals.setXYZ(i,face.x,face.y,face.z)
  }
  mat.onBeforeCompile=s=>{
    const decl='varying vec3 rockN,rockP;\n'
    s.vertexShader=decl+s.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      rockP=(instanceMatrix*vec4(transformed,1.)).xyz;
      rockN=inverseTransformDirection(transformedNormal,viewMatrix);
    `)
    s.fragmentShader=decl+s.fragmentShader.replace('#include <map_fragment>',`
      vec3 nRock=normalize(rockN);
      vec3 w=nRock*nRock;
      vec3 sediment=texture2D(map,rockP.zy*.37).rgb*w.x+
                    texture2D(map,rockP.xz*.39).rgb*w.y+
                    texture2D(map,rockP.xy*.37).rgb*w.z;
      float grain=texture2D(map,(rockP.xz+rockP.y*vec2(.45,.94))*.91).g;
      float oxide=smoothstep(.55,1.08,nRock.y+.45*grain);
      float ridges=sediment.g+.42*grain;
      vec3 moss=mix(vec3(.092,.183,.062),vec3(.29,.375,.148),smoothstep(.06,.24,ridges));
      diffuseColor.rgb*=mix(sediment*(1.15+.68*grain)+vec3(.028,.039,.047),moss,oxide*.58);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 ax=dFdx(-vViewPosition),ay=dFdy(-vViewPosition);
      vec3 rx=cross(ay,normal),ry=cross(normal,ax);
      float detR=dot(ax,rx);
      vec3 dd=sign(detR)*(dFdx(ridges)*rx+dFdy(ridges)*ry);
      normal=normalize(normal-.038*dd/max(abs(detR),1.e-7));
    `)
  }
  const bins=new Map<number,number[][]>()
  const points:number[]=[],random:number[]=[]
  for(let id=0;id<rivers.length+shores.length;id++){
    const lake=id>=rivers.length
    const spine=lake?shores[id-rivers.length]:rivers[id]
    for(let i=1;i<spine.length;i++){
      const [u,v,y]=spine[i],[u0,v0,y0]=spine[i-1]
      const dx=X(u)-X(u0),dz=Z(v)-Z(v0),l=Math.hypot(dx,dz)
      if(!l)continue
      const w=lake?0:streams[id].width*.5
      const slope=(y0-y)/l
      const fall=slope>.34
      const feature=fall||id===2||id===0&&u>850
      const density=feature?1.09:lake?.20:.13
      const count=Math.floor(l*density*(.28+1.6*rnd()))
      for(let j=0;j<count;j++){
        const along=rnd()
        const bank=lake?rnd()*5-2.5:(rnd()>.5?1:-1)*(.6*w+rnd()*(4+.4*w))
        const x=X(u0)+along*dx+dz/l*bank,z=Z(v0)+along*dz-dx/l*bank
        const base=height(x,z)
        if(soil.road<1||soil.stream>6)continue
        const radius=(.09+Math.pow(rnd(),2)*(fall?2.16:1.04))*(lake?1.34:1.)
        const h=radius*(.37+.63*rnd())
        const key=Math.floor(x/272)+Math.floor(z/272)*100
        const group=bins.get(key)||[]
        bins.set(key,group)
        const yp=Math.max(soil.water-.53*h,base-.12*h)
        group.push([x,yp,z,radius,h,rnd(),rnd(),rnd()])
        if(h>.81&&soil.stream>0)solid(x,z,radius*.7,radius*.7,yp-.86*h,yp+.85*h)
      }
      if(fall){
        for(let j=0;j<390;j++){
          const bank=(rnd()-.5)*w*1.89
          const a=rnd()
          points.push(X(u0)+dx*a+dz/l*bank,y0+(y-y0)*a,Z(v0)+dz*a-dx/l*bank)
          random.push(rnd(),rnd(),rnd(),rnd())
        }
      }
    }
  }
  // Local glacial debris, layered shelves and converging rapids. A second
  // seed is used so adding a deposit does not move a single existing tree.
  const backup=seed
  seed=42552967
  const drifts:number[][]=[]
  const foam:number[]=[],band:number[]=[],faces:number[]=[]
  const line=rivers[2]
  function scour(x:number,z:number,y:number,dx:number,dz:number,r:number,grade:number){
    const ang=rnd()*6.28
    let base=foam.length/3
    for(let i=0;i<=16;i++){
      const a=i/16*6.2831853,across=Math.cos(a),along=Math.sin(a)
      const root=1.04+.095*rnd()
      for(const size of [.61,root,1.66+.23*rnd()]){
        const downstream=along*r*size*(along>0?1.56:1.)
        const lateral=across*r*size
        foam.push(x+downstream*dx+dz*lateral,y+.038-downstream*grade,z+downstream*dz-dx*lateral)
        band.push(size,a,ang)
      }
      if(i)for(let k=0;k<2;k++){
        const j=base+3*i+k
        faces.push(j-3,j,j-2,j,j+1,j-2)
      }
    }
  }
  for(let i=1;i<line.length;i++){
    const [u,v,y]=line[i],[a,b,h]=line[i-1]
    if(v<549||v>652||u<1248)continue
    const l=Math.hypot(X(u)-X(a),Z(v)-Z(b)),dx=(X(u)-X(a))/l,dz=(Z(v)-Z(b))/l
    const grade=(h-y)/l
    if(grade>.16)continue
    function site(dist:number,bank:number){
      return [X(a)+dx*dist+dz*bank,Z(b)+dz*dist-dx*bank]
    }
    function deposit(dist:number,bank:number,r:number,tall:number,island=false){
      const [x,z]=site(dist,bank),ground=height(x,z)
      if(soil.road<1.6||Math.abs(soil.water-y)>3.)return
      const key=Math.floor(x/272)+Math.floor(z/272)*100
      const group=bins.get(key)||[]
      bins.set(key,group)
      const level=Math.max(ground-tall*.3,soil.water-tall*.38)
      const axis=rnd()
      group.push([x,level,z,r,tall,axis,.19+.51*rnd(),.19+.45*rnd()])
      if(island&&r>.61&&soil.stream<.3)scour(x,z,soil.water,dx,dz,r*.93,grade)
      if(Math.abs(bank)>5.6&&tall>1.3)solid(x,z,r*.55,r*.57,level-.6*tall,level+.76*tall)
    }
    const sign=rnd()<.5?1:-1
    const at=l*(.25+.5*rnd())
    if(rnd()<.71){
      const reach=.68+rnd()*1.66
      for(let j=0;j<17;j++){
        const d=at+(rnd()-.5)*8.4,w=5+rnd()*3.32
        const r=.18+reach*rnd()**1.7
        deposit(d,sign*w,r,r*(.43+.4*rnd()),j%3===0)
      }
      if(rnd()<.29)for(let j=0;j<7;j++){
        const r=1.45+2.01*rnd()
        deposit(at+(rnd()-.5)*13,sign*(8.+rnd()*2.4),r,r*(.71+.75*rnd()))
      }
    }
    if(i%4===0||rnd()<.15)for(let j=0;j<6;j++){
      const w=2.2+3.0*rnd(),r=.25+rnd()*.81
      deposit(at+rnd()*4.,-sign*w,r,r*(.53+.32*rnd()),true)
    }
    if(rnd()<.29){
      const [x,z]=site(at,sign*7.37)
      const g=height(x,z)
      if(soil.road>2.)drifts.push([x,z,g,dx,dz,sign,soil.water])
    }
  }
  seed=backup
  const rush=new T.BufferGeometry()
  rush.setAttribute('position',new T.Float32BufferAttribute(foam,3))
  rush.setAttribute('contour',new T.Float32BufferAttribute(band,3))
  rush.setIndex(faces)
  const wakesMat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{clock:{value:0},light:{value:1}},
    vertexShader:`
      attribute vec3 contour;
      varying vec3 band;
      varying vec2 p;
      void main(){
        band=contour;p=position.xz;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      uniform float clock,light;
      varying vec3 band;
      varying vec2 p;
      void main(){
        float q=sin(p.x*7.+clock*3.1)*cos(p.y*11.-clock*4.8);
        float a=sin(band.y*5.+band.z+clock*2.7+q)*.12;
        float foam=(1.-smoothstep(.02,.53,abs(band.x-.98+a+.19*q)));
        float chaff=sin(26.*p.x+sin(28.*p.y+q*7.)*3.+clock*3.1)*cos(p.y*37.+q*14.);
        float froth=.42+.39*chaff+.16*q;
        gl_FragColor=vec4(vec3(.59,.65,.66)*light,foam*froth*(.63-.23*sin(band.y)));
      }`
  })
  const wakes=new T.Mesh(rush,wakesMat)
  scene.add(wakes)
  const u={clock:{value:0},wind:{value:0},bright:{value:1}}
  const updateFalls=tser(scene,bins,u.bright,u.clock,u.wind,texture)
  const boulders:T.InstancedMesh[]=[]
  const obj=new T.Object3D(),color=new T.Color()
  for(const rows of bins.values()){
    const mesh=new T.InstancedMesh(rock,mat,rows.length)
    rows.forEach(([x,y,z,r,h,a,b,c],i)=>{
      obj.position.set(x,y,z);obj.rotation.set((b-.5)*.8,a*Math.PI*2,(c-.5)*.47)
      obj.scale.set(r*(.75+b*.61),h,r*(.66+c*.61));obj.updateMatrix()
      mesh.setMatrixAt(i,obj.matrix)
      const val=.12+a*.37
      mesh.setColorAt(i,color.setRGB(.86*val,val,val*(c>.44?.96:.61)))
    })
    mesh.computeBoundingSphere()
    mesh.receiveShadow=true;mesh.castShadow=true
    scene.add(mesh);boulders.push(mesh)
  }
  // Bare, broken willows emerge from deeper pools. Each branch has its
  // own pair of endpoints, the entire copse shares one cylinder draw.
  const wood=new T.MeshLambertMaterial({color:0x40342e})
  const snags=new T.InstancedMesh(new T.CylinderGeometry(.43,1,1,6),wood,3700)
  const up=new T.Vector3(0,1,0),slope=new T.Vector3()
  let twig=0
  function limb(a:T.Vector3,b:T.Vector3,r:number){
    slope.subVectors(b,a)
    obj.position.copy(a).lerp(b,.5)
    obj.scale.set(r,slope.length(),r)
    obj.quaternion.setFromUnitVectors(up,slope.normalize());obj.updateMatrix()
    snags.setMatrixAt(twig++,obj.matrix)
  }
  for(let i=0;i<27;i++){
    const a=2.4*i,r=i<9?12+rnd()*19:32+rnd()*44
    const base=new T.Vector3(X(544)+r*Math.sin(a),92,Z(525)+r*Math.cos(a))
    const b=base.clone().add(new T.Vector3(rnd()*3-1.5,5+rnd()*5,rnd()*3-1.5))
    limb(base,b,.42+rnd()*.38)
    solid(base.x,base.z,.35,.35,92,b.y)
    for(let k=0;k<8;k++){
      const turn=k*2.39+rnd()
      const origin=base.clone().lerp(b,.6+rnd()*.4)
      const reach=2.+rnd()*2.13
      const end=origin.clone().add(new T.Vector3(Math.cos(turn)*reach,rnd()*4.21,Math.sin(turn)*reach))
      limb(origin,end,.16)
      for(let j=0;j<4;j++){
        const s=end.clone().lerp(origin,rnd()*.53)
        const e=s.clone().add(new T.Vector3(rnd()*3.5-1.75,rnd()*3.88,rnd()*2.7-1.35))
        limb(s,e,.057)
      }
    }
  }
  // Driftwood lodged on the outside of bends, with broken limb ends.
  for(const [x,z,g,dx,dz,side,surface] of drifts){
    const point=(d:number,q:number,h:number)=>new T.Vector3(x+d*dx-dz*side*q,h,z+d*dz+dx*side*q)
    const a=point(0,0,g+.25),b=point(1.7+rnd()*3.4,2.24+rnd()*1.73,surface+.22)
    const joint=a.clone().lerp(b,.63)
    joint.y+=.19
    limb(a,joint,.25);limb(joint,b,.14)
    for(let j=0;j<10;j++){
      const p=a.clone().lerp(b,rnd())
      const q=p.clone().add(new T.Vector3(rnd()*1.74-.87,.31+rnd()*.93,rnd()*1.6-.81))
      limb(p,q,.072)
      const z=q.clone().add(new T.Vector3(rnd()*.8-.4,rnd()*.65,rnd()*.92-.46))
      limb(q,z,.037)
    }
  }
  snags.count=twig;snags.castShadow=true;scene.add(snags)
  const sprayGeo=new T.BufferGeometry()
  sprayGeo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  sprayGeo.setAttribute('sid',new T.Float32BufferAttribute(random,4))
  const spray=new T.Points(sprayGeo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:u,vertexShader:`
    uniform float clock,wind;
    attribute vec4 sid;
    varying float density;
    void main(){
      float a=fract(clock*(.25+sid.z*.61)+sid.w);
      vec3 p=position+vec3((sid.x-.5)*2.+wind*4.,sid.y*(1.-a*.57)*4.,(sid.z-.5)*3.)*a;
      vec4 v=viewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*v;
      gl_PointSize=clamp((110.+224.*sid.x)*(.3+a)/max(.4,-v.z),1.,56.);
      density=.142*(1.-abs(a*2.-1.))*(1.-smoothstep(68.,325.,-v.z));
    }`,
    fragmentShader:`uniform float bright;
    varying float density;
    void main(){
      float r=length(gl_PointCoord-.5);
      gl_FragColor=vec4(vec3(.74,.82,.86)*bright,density*(1.-smoothstep(.0,.50,r)));
    }`
  }))
  scene.add(spray)
  return (f:Frame)=>{
    u.clock.value=f.time;u.wind.value=f.wind
    u.bright.value=.09+.84*T.MathUtils.smoothstep(Math.sin((f.hour-6)*Math.PI/12),-.19,.28)+f.flash
    const p=f.camera.position
    updateFalls(p)
    const reach=p.x>X(1200)&&p.z>Z(505)&&p.z<Z(700)
    snags.visible=reach||(p.x-X(544))**2+(p.z-Z(525))**2<680*680
    wakes.visible=reach
    wakesMat.uniforms.clock.value=f.time;wakesMat.uniforms.light.value=u.bright.value
    for(const mesh of boulders){
      const sphere=mesh.boundingSphere!
      const limit=sphere.radius+185+f.quality*52
      mesh.visible=sphere.center.distanceToSquared(p)<limit*limit
    }
  }
}

// Tser. The ribbon sets the valley drainage, while the actual water goes
// over two eroded rock shelves before reaching the lower reach. Work in a
// curving stream frame (distance down the pool, lateral distance), metres.
function tser(scene:T.Scene,bins:Map<number,number[][]>,sun:{value:number},clock:{value:number},wind:{value:number},texture:T.Texture){
  let seed=76287
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  const {min,max,sin,cos,abs}=Math
  const S=T.MathUtils.smoothstep
  const source=rivers[0],origin=source.findIndex(p=>p[0]===935&&p[1]===548)
  if(origin<1)return ()=>{}
  // Guide stations are taken from the same spline as the terrain survey.
  const stations=source.slice(origin-1,origin+7).map(([a,b,y])=>new T.Vector3(X(a),y,Z(b)))
  const dist=[-Math.hypot(stations[1].x-stations[0].x,stations[1].z-stations[0].z),0]
  for(let i=2;i<stations.length;i++)dist[i]=dist[i-1]+Math.hypot(stations[i].x-stations[i-1].x,stations[i].z-stations[i-1].z)
  function point(d:number,w:number){
    let i=1
    while(d>dist[i]&&i<dist.length-1)i++
    const a=stations[i-1],b=stations[i],t=(d-dist[i-1])/(dist[i]-dist[i-1])
    const A=stations[max(0,i-2)],B=stations[min(i+1,stations.length-1)]
    const dx=(b.x-A.x)*(1-t)+(B.x-a.x)*t,dz=(b.z-A.z)*(1-t)+(B.z-a.z)*t
    const k=w/Math.hypot(dx,dz)
    return new T.Vector3(a.x+t*(b.x-a.x)-dz*k,a.y+t*(b.y-a.y),a.z+t*(b.z-a.z)+dx*k)
  }
  function lip(w:number,n:number){
    return (n?47.3:22.3)+noise(w*.17,1+n)*2.65+noise(w*.41,17+n)*.58
  }
  function drop(d:number,w:number){
    const a=lip(w,0),b=lip(w,1)
    // Each run leaves its shelf at a different speed and accelerates down.
    const u=T.MathUtils.clamp((d-a+13.5)/13.5,0,1)
    const v=T.MathUtils.clamp((d-b+12.6)/12.6,0,1)
    const level=61.12-10.1*u*u-8.08*v*v
    const rough=noise(w*.5,d*.37)*.33+noise(w*1.6,d*.84)*.09
    const shoulder=noise(w*.32,d*.076)*.53
    const scallop=1.55*noise(d*.13,w*.05)+.61*noise(d*.21,w*.31)
    const width=10.4+scallop-.81*sin(d*.39+w*.16)
    const end=1.-S(d,49,65)
    const curve=S(d,-6,1)*end
    const impact=Math.exp(-abs(d-a)*.53)+Math.exp(-abs(d-b)*.47)
    const jet=max(u*(1-S(u,.95,1)),v*(1-S(v,.95,1)))
    const p=point(d,w)
    const raise=max(.13,level-p.y+rough+shoulder+impact*.42)
    p.y+=curve*raise-.26*(1-curve)
    return {p,width,impact,jet,curve}
  }
  // Fill the raised shelves above the coarse hydraulic bed with overlapping
  // local columns. At water level this keeps the pilot over the new skin.
  for(let d=-1;d<61;d+=.86){
    const dp=point(d+.4,0).sub(point(d-.4,0))
    const angle=-Math.atan2(dp.z,dp.x)
    const width=drop(d,0).width
    for(let w=-width+.46;w<width;w+=.98){
      const p=drop(d,w).p,h=point(d,w).y
      if(p.y>h+.14)solid(p.x,p.z,.47,.55,h-.74,p.y-.045,angle)
    }
  }
  // Step outcrops flank the chute. Submerged blocks break each water lip
  // into several unequal fans. Collision bounds leave the foamy crest open.
  function block(d:number,w:number,r:number,h:number,bury:number){
    const {p}=drop(d,w)
    const bed=height(p.x,p.z)
    const y=max(bed-.18*h,p.y-h*bury)
    const key=Math.floor(p.x/272)+Math.floor(p.z/272)*100
    const group=bins.get(key)||[]
    bins.set(key,group)
    group.push([p.x,y,p.z,r,h,.19+.76*rand(),.17+.59*rand(),.21+.53*rand()])
    if(r>1.3)solid(p.x,p.z,.57*r,.57*r,y-.79*h,y+.69*h)
  }
  for(const s of [-1,1]){
    for(let i=0;i<34;i++){
      const d=rand()*68-3
      const w=s*(10.3+2.3*noise(d*.11,s*5)+4.8*rand())
      const r=1.28+rand()*2.75
      block(d,w,r,r*(1.08+rand()*.84),.21+.29*rand())
      for(let j=0;j<5;j++){
        const f=.17+rand()*1.75
        block(d+rand()*6-3,w-2*s+rand()*3-1.5,f,f*(.77+rand()),.25+.41*rand())
      }
    }
  }
  for(const [d,w,r,h] of [[6,-1.7,2.1,1.3],[17,3.8,2.8,3.1],[22,-6,1.8,2.4],[27,-5.7,3.3,1.9],
    [33,-3,2.6,1.8],[36,6.6,3.5,2.7],[42,-2.1,1.5,2.5],[46,5.4,2.2,2.3],[51,-6,2.75,2.1],
    [54,4.2,1.61,1.5],[57,-1.3,1.05,.96],[60,-6.8,1.3,1.5],[64,6,2.2,1.33],[71,-4.2,1.4,1.1]]){
    block(d,w,r,h,.35)
    for(let j=0;j<11;j++){
      const a=rand()*6.28,k=r*(.58+rand()*.91),f=r*(.11+rand()*.4)
      block(d+k*sin(a),w+k*cos(a),f,f*(.55+rand()),rand()*.66+.18)
    }
  }
  const pos:number[]=[],field:number[]=[],index:number[]=[],fx:number[]=[],fy:number[]=[]
  const nx=72,ny=158
  for(let i=0;i<=ny;i++)for(let j=0;j<=nx;j++){
    const d=-6+i/ny*72,f=j/nx*2-1,w=f*drop(d,f*10).width
    const {p,impact,jet,curve}=drop(d,w)
    pos.push(p.x,p.y,p.z)
    field.push(w,d,impact,jet,curve,abs(f))
    if(i&&j){
      const k=i*(nx+1)+j
      index.push(k-1,k-2-nx,k,k,k-2-nx,k-1-nx)
    }
  }
  // Interleave stream and boundary parameters into the same attribute buffer.
  const surface=new T.BufferGeometry(),buf=new T.InterleavedBuffer(new Float32Array(field),6)
  surface.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  surface.setAttribute('jet',new T.InterleavedBufferAttribute(buf,4,0))
  surface.setAttribute('rim',new T.InterleavedBufferAttribute(buf,2,4))
  surface.setIndex(index)
  const data=new Uint8Array(256*256)
  for(let i=0;i<data.length;i++)data[i]=rand()*255
  const flecks=new T.DataTexture(data,256,256,T.RedFormat)
  flecks.wrapS=flecks.wrapT=T.RepeatWrapping
  flecks.generateMipmaps=true
  flecks.minFilter=T.LinearMipmapLinearFilter;flecks.magFilter=T.LinearFilter;flecks.needsUpdate=true
  const uniforms={sun,clock,wind,flecks:{value:flecks}}
  const cascade=new T.Mesh(surface,new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,
    vertexShader:`
    uniform float clock;
    attribute vec4 jet;
    attribute vec2 rim;
    varying vec4 stream;
    varying vec2 edge;
    void main(){
      stream=jet;edge=rim;
      vec3 p=position;
      float t=clock*6.4;
      p.y+=rim.x*(.042+.12*jet.z+.05*jet.w)*(sin(jet.y-t+jet.x*3.1)+.57*sin(jet.y*2.52-t*2.7+jet.x*4.4));
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`
    varying vec4 stream;
    varying vec2 edge;
    uniform sampler2D flecks;
    uniform float sun,clock;
    float n(vec2 p){return texture2D(flecks,(p+.5)/256.).r;}
    void main(){
      float x=stream.x,z=stream.y,plume=stream.z,jet=stream.w;
      // Surface speed rises towards the foot. The bands travel downstream
      // along the curving strip and scatter laterally in the impact pool.
      float u=x+.55*sin(.28*z+x*.27)+.14*sin(z*.58+clock*2.4+x);
      float v=.23*z-.38*sin(z*.25-.75)-clock*1.57;
      float spine=n(vec2(u*1.42,z*.117));
      float fans=n(vec2(u*3.3,v*1.44));
      float strands=n(vec2(u*13.+fans,v*3.34));
      float bubbles=n(vec2(x*19.+v,z*9.-clock*16.));
      float turbulent=.42*fans+.29*strands+.17*bubbles+.12*spine;
      float mainFlow=smoothstep(.22,.93,.47*spine+.25*fans+.28*jet+.15*turbulent);
      float foam=smoothstep(.34,.82,turbulent+.20*jet+.31*plume+.08*spine);
      float coverage=clamp(mainFlow*.68+foam*.47+.23*plume,.0,.98);
      coverage*=.28+.72*smoothstep(.15,.80,strands*.46+turbulent*.54);
      coverage*=1.-.41*smoothstep(.68,1.,edge.y);
      vec3 dark=vec3(.029,.073,.079)*(.59+.76*spine);
      vec3 white=vec3(.52,.63,.66)*(.65+.46*bubbles);
      vec3 col=mix(dark,white,coverage);
      col*=mix(.67,1.,smoothstep(.0,.32,edge.x));
      gl_FragColor=vec4(col*sun,1.);
    }`
  }))
  cascade.name='Tser • cascades'
  // Mist is densest at the toe. Fine droplets follow short ballistic arcs.
  for(let i=0;i<2000;i++){
    const w=rand()*18-9,n=i<810?0:1
    const d=lip(w,n)+rand()*3
    const {p}=drop(d,w)
    fx.push(p.x,p.y-.23,p.z)
    fy.push(rand(),rand(),rand(),i%3===0?rand():1.+rand())
  }
  const vapor=new T.BufferGeometry()
  vapor.setAttribute('position',new T.Float32BufferAttribute(fx,3))
  vapor.setAttribute('life',new T.Float32BufferAttribute(fy,4))
  const mist=new T.Points(vapor,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
    uniform float clock,wind;
    attribute vec4 life;
    varying float alpha;
    void main(){
      bool drop=life.w>=1.;
      float age=fract(life.x+clock*(drop?1.31+life.z*.74:.22+life.z*.21));
      float side=life.y-.5;
      vec3 p=position;
      p.xz+=age*(vec2(4.,2.)+side*vec2(2.1,-3.3))*(.49+life.z*.93);
      p.x+=age*wind*1.9;
      p.y+=drop?age*(2.9+life.z*8.6-age*10.4):age*(2.9+4.4*life.z);
      vec4 q=viewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*q;
      gl_PointSize=clamp((drop?58.+life.z*87.:930.+life.y*1780.)*(.46+age)/max(.4,-q.z),1.,142.);
      alpha=sin(3.14159*age)*(drop?.43:.062)*(1.-smoothstep(180.,540.,-q.z));
    }`,
    fragmentShader:`
    uniform float sun;
    varying float alpha;
    void main(){
      vec2 d=gl_PointCoord-.5;
      float r=dot(d,d)*4.;
      gl_FragColor=vec4(vec3(.58,.68,.74)*sun,alpha*pow(max(0.,1.-r),3.));
    }`
  }))
  mist.name='Tser • spray'
  mist.renderOrder=3
  scene.add(cascade,mist)
  const showGorge=gorge(scene,texture)
  return (p:T.Vector3)=>{
    const d=(p.x-X(938))**2+(p.z-Z(551))**2
    showGorge(d)
    cascade.visible=d<1060*1060
    mist.visible=d<560*560
  }
}
