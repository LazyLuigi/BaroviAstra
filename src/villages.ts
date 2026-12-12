// Built to the road network in the supplied drawing. Distances below are metres,
// except the two map coordinates passed to yard(). Units are batched per district.
import * as T from 'three'
import { fadeBand } from './meadows'
import { X, Z, solid, type Frame } from './geo'
import { height } from './land'
import { patina } from './patina'

const PI = Math.PI
const STONE=0, WOOD=1, WALL=2, SLATE=3, GLOW=4, SHADE=5
type V = T.Vector3
const v = (x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const both=[-1,1]
// Scratch arrays are reused between districts. Only the occupied region is
// copied onto GPU-side buffers, using normalized bytes for colour and normals.
class Batch {
  count=0
  elements=0
  xyz=new Float32Array(3072)
  uv=new Float32Array(2048)
  rgb=new Uint8ClampedArray(3072)
  normal=new Int8Array(3072)
  indices=new Uint32Array(1536)
  grow(){
    const n=this.xyz.length
    const xyz=new Float32Array(n*2), uv=new Float32Array(n*4/3), rgb=new Uint8ClampedArray(n*2)
    const normal=new Int8Array(n*2), indices=new Uint32Array(n)
    xyz.set(this.xyz);uv.set(this.uv);rgb.set(this.rgb);normal.set(this.normal);indices.set(this.indices)
    this.xyz=xyz;this.uv=uv;this.rgb=rgb;this.normal=normal;this.indices=indices
  }
  write(p:V,u:number,v:number,n:V,color:T.Color,f:number){
    const i=this.count++,k=i*3,qi=f*255
    this.xyz[k]=p.x;this.xyz[k+1]=p.y;this.xyz[k+2]=p.z
    this.uv[i*2]=u;this.uv[i*2+1]=v
    this.rgb[k]=color.r*qi;this.rgb[k+1]=color.g*qi;this.rgb[k+2]=color.b*qi
    this.normal[k]=Math.round(127*n.x);this.normal[k+1]=Math.round(127*n.y);this.normal[k+2]=Math.round(127*n.z)
  }
  triangle(i:number,j:number,k:number){
    const n=this.elements;this.indices[n]=i;this.indices[n+1]=j;this.indices[n+2]=k;this.elements+=3
  }
}
export function villages(scene:T.Scene) {
  let seed=213578
  const rnd=()=>{ seed=Math.imul(seed,1664525)+1013904223|0;return (seed>>>0)/4294967296 }
  const span=(lo:number,hi:number)=>lo+(hi-lo)*rnd()
  const pick=<U>(a:U[]):U=>a[Math.floor(rnd()*a.length)]
  const tex=new T.TextureLoader()
  function map(name:string,norm=false){
    const t=tex.load('./village/'+name+(norm?'-n':'')+'.webp')
    t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4
    if(!norm)t.colorSpace=T.SRGBColorSpace
    return t
  }
  const textured=['old_stone_wall','medieval_wood','worn_mossy_plasterwall','roof_slates_02'].map((name,i)=>{
    const k=[1.05,.72,.56,.78][i]
    return new T.MeshStandardMaterial({vertexColors:true, map:map(name),normalMap:map(name,true),
      normalScale:new T.Vector2(k,k),roughness:.92,side:T.DoubleSide})
  })
  const glow=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
  function falloff(smoke:boolean){
    const c=document.createElement('canvas');c.width=c.height=64
    const ctx=c.getContext('2d')!,f=ctx.createRadialGradient(32,32,1,32,32,32)
    for(let i=0;i<8;i++){
      const r=i/7, k=smoke?Math.pow(1-r,1.8):Math.pow(1-Math.pow(r,5),2)
      f.addColorStop(r,'rgba(255,255,255,'+k+')')
    }
    ctx.fillStyle=f;ctx.fillRect(0,0,64,64)
    const t=new T.CanvasTexture(c);return t
  }
  const shade=new T.MeshBasicMaterial({color:0x100d0b,map:falloff(false),transparent:true,
      opacity:.64,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,side:T.DoubleSide})
  const materials:T.Material[]=[...textured,glow,shade]
  const districts:{obj:T.Object3D,x:number,y:number,z:number,cut:number}[]=[]
  // Batches keep sharing textures and shader programs. The per-material
  // distance uniforms let different streets fade detail at the actual mesh,
  // instead of dropping a whole district when its centre crosses a ring.
  const surfaces=new Map<number,T.Material>()
  const rainSurfaces:{mat:T.MeshStandardMaterial,loss:number}[]=[]
  const glassDay={value:1}
  const applyPatina=patina(glassDay)
  function districtMaterial(kind:number,begin:number,end:number){
    const key=end*8+kind
    let mat=surfaces.get(key)
    if(!mat){
      mat=materials[kind].clone()
      if(kind===GLOW)(mat as T.MeshBasicMaterial).color=glow.color
      if(kind<GLOW)rainSurfaces.push({mat:mat as T.MeshStandardMaterial,loss:kind===SLATE?.45:.31})
      if(kind<=GLOW)applyPatina(mat,kind)
      fadeBand(mat,begin,end)
      surfaces.set(key,mat)
    }
    return mat
  }
  const vents:V[]=[]
  const fires:V[]=[]
  const signPivot=new T.Group()
  const lantern=new T.Mesh(new T.PlaneGeometry(.834,1.094),new T.MeshBasicMaterial({color:0xffae5f,side:T.DoubleSide}))
  scene.add(signPivot,lantern)
  let mill:T.Group
  let baseX=0,baseZ=0,ox=0,oy=0,oz=0,cos=1,sin=0,yaw=0, detail=0, lean=0
  const store=new Map<number,Batch>(),pool=new Map<number,Batch>()
  const batch=(kind:number)=>{
    const key=kind+10*detail
    let b=store.get(key)
    if(!b){b=pool.get(key)??new Batch();pool.set(key,b);store.set(key,b)}
    return b
  }
  function flush(cut=2400,parent?:T.Group){
    for(const [key,b] of store){
      const kind=key%10,level=Math.floor(key/10)
      if(!b.elements)continue
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(b.xyz.subarray(0,b.count*3),3))
      g.setAttribute('color',new T.Uint8BufferAttribute(b.rgb.subarray(0,b.count*3),3,true))
      g.setAttribute('normal',new T.Int8BufferAttribute(b.normal.subarray(0,b.count*3),3,true))
      g.setAttribute('uv',new T.Float32BufferAttribute(b.uv.subarray(0,b.count*2),2))
      const indices=b.indices.subarray(0,b.elements)
      g.setIndex(b.count>=65536?new T.Uint32BufferAttribute(indices,1):new T.Uint16BufferAttribute(indices,1))
      b.elements=0;b.count=0
      g.computeBoundingSphere()
      const begin=level===0?.81*cut:level===1?415:132
      const end=level===0?1.12*cut:level===1?625:226
      const m=new T.Mesh(g,districtMaterial(kind,begin,end))
      m.receiveShadow=kind<GLOW
      m.castShadow=kind<GLOW&&level<2
      if(parent){parent.add(m);continue}
      const {x,y,z}=g.boundingSphere!.center
      districts.push({obj:m,x,y,z,cut:end+g.boundingSphere!.radius+1})
      scene.add(m)
    }
    detail=0;store.clear()
  }
  function yard(u:number,t:number){flush();baseX=X(u);baseZ=Z(t);at(0,0)}
  function at(dx:number,dz:number,a=0,y=height(baseX+dx,baseZ+dz)){
    ox=baseX+dx;oz=baseZ+dz;oy=y;cos=Math.cos(a);sin=Math.sin(a);yaw=a;lean=0;detail=0
  }
  function pt(x:number,y:number,z:number){return v(ox+cos*(x+lean*y)+sin*z,oy+y,oz+cos*z-sin*(x+lean*y))}
  function foot(x:number,z:number){const p=pt(x,0,z);return height(p.x,p.z)-oy}
  function blocker(x:number,z:number,w:number,d:number,lo:number,hi:number,a=0){
    const p=pt(x,0,z);solid(p.x,p.z,w/2,d/2,p.y+lo,p.y+hi,yaw+a)
  }
  const colors=new Map<number,T.Color>()
  const sizes=[3.6,2.4,4.4,3.8,1,1]
  function quad(k:number,c:number,a:V,b:V,d:V,e?:V,topFactor=1,lowFactor=1,u0=0,v0=0){
    const dst=batch(k),start=dst.count,scale=sizes[k]
    if((start+4)*3>dst.xyz.length)dst.grow()
    let color=colors.get(c)
    if(!color){color=new T.Color(c);colors.set(c,color)}
    const right=v().subVectors(b,a),up=v().subVectors(e??d,a),n=v().crossVectors(right,up).normalize()
    if(k===GLOW){u0=0;v0=0}
    const width=k>=GLOW?1:right.length()/scale,h=k>=GLOW?1:up.length()/scale
    dst.write(a,u0,v0,n,color,lowFactor);dst.write(b,u0+width,v0,n,color,lowFactor)
    const wt=k>=GLOW?1:e?d.distanceTo(e)/scale:0
    dst.write(d,u0+(width+wt)/2,v0+h,n,color,topFactor)
    dst.triangle(start,start+1,start+2)
    if(e){dst.write(e,u0+(width-wt)/2,v0+h,n,color,topFactor);dst.triangle(start,start+2,start+3)}
  }
  function box(k:number,c:number,x:number,y:number,z:number,w:number,h:number,l:number,rz=0,ry=0,top=1,bottom=1){
    const xs=w/2,ys=h/2,zs=l/2,sy=Math.sin(ry),cy=Math.cos(ry),sr=Math.sin(rz),cr=Math.cos(rz)
    function q(i:number,j:number,m:number){
      const a=i*xs*cr-j*ys*sr
      return pt(x+cy*a+sy*m*zs,y+i*xs*sr+j*ys*cr,z+cy*m*zs-sy*a)
    }
    const a=q(-1,-1,1),b=q(1,-1,1),d=q(1,1,1),e=q(-1,1,1),
          f=q(-1,-1,-1),g=q(1,-1,-1),i=q(1,1,-1),j=q(-1,1,-1)
    const u0=x*.309+z*.13,v0=y*.29
    quad(k,c,a,b,d,e,top,bottom,u0,v0);quad(k,c,g,f,j,i,top,bottom,u0,v0)
    quad(k,c,b,g,i,d,top,bottom,u0,v0);quad(k,c,f,a,e,j,top,bottom,u0,v0)
    quad(k,c,e,d,i,j,top,top);quad(k,c,f,g,b,a,bottom,bottom)
  }
  function tube(k:number,c:number,x:number,y:number,z:number,r:number,rt:number,h:number,N=8){
    let a=pt(x+r,y,z),e=pt(x+rt,y+h,z)
    for(let i=1;i<=N;i++){
      const t=i/N*2*PI,b=pt(x+r*Math.cos(t),y,z-r*Math.sin(t)),d=pt(x+rt*Math.cos(t),y+h,z-rt*Math.sin(t))
      quad(k,c,a,b,d,e,1,.65)
      if(rt>.01)quad(k,c,e,d,pt(x,y+h,z))
      a=b;e=d
    }
  }
  // Polygonal hip, clipped hip and gable profiles. A split ridge keeps the old
  // roof planes from reading as perfectly straight repeating extrusions.
  const beams=0x877363,damp=0x574b40, iron=0x312c29,glass=0x2d3536
  const stones=[0xc9c9c1,0xabadac,0xe6ded4,0xbfb8ab]
  const slates=[0x9ca5ad,0x71777e,0x897e70,0xb3725e,0x7d848a,0x5d6065,0xa49483]
  function roof(x:number,y:number,z:number,w:number,d:number,rise:number,hip:number,c:number,sag=0,k=SLATE){
    const a=w/2,b=d/2,t=a-hip
    for(const s of both){
      const ridge=pt(x,y+rise-sag,z)
      const l=pt(x-s*a,y,z+s*b),m=pt(x,y-sag*.54,z+s*b),r=pt(x+s*a,y,z+s*b)
      const p=pt(x+s*t,y+rise,z),q=pt(x-s*t,y+rise,z)
      quad(k,c,l,m,ridge,q,1,.81)
      quad(k,c,m,r,p,ridge,1,.8)
      if(hip>.01)quad(k,c,r,pt(x+s*a,y,z-s*b),p,undefined,1,.71)
      else quad(WOOD,beams,r,pt(x+s*a,y,z-s*b),p,undefined,.8,.56)
      const prev=detail
      detail=Math.max(prev,1)
      box(WOOD,damp,x,y-.045,z+s*b,w+.07,.18,.16)
      box(WOOD,beams,x+s*t/2,y+rise-sag*.5,z,t+.12,.175,.2,Math.atan2(s*sag,t))
      if(hip===0)for(const edge of both){
        box(WOOD,beams,x+edge*a,y+rise/2,z+s*b/2,Math.hypot(rise,b)+.24,.15,.19,
               Math.atan2(-s*rise,b),-PI/2)
      }
      detail=prev
    }
  }
  function contact(x:number,z:number,w:number,d:number){
    const prev=detail;detail=1
    const q=(a:number,b:number)=>pt(x+a*w*.71,foot(x+a*w*.71,z+b*d*.71)+.08,z+b*d*.71)
    quad(SHADE,0xffffff,q(-1,1),q(1,1),q(1,-1),q(-1,-1))
    detail=prev
  }
  function pane(x:number,y:number,z:number,w:number,h:number,lit:boolean,a=0,blocked=false){
    const prev=detail;detail=1
    const s=Math.sin(a),c=Math.cos(a)
    const sl=(m:number,t:number,dx:number,dy:number,dz:number,W:number,H:number,D:number,r=0)=>
      box(m,t,x+c*dx+s*dz,y+dy,z+c*dz-s*dx,W,H,D,r,a)
    sl(WOOD,iron,0,0,0,w+.26,h+.25,.13)
    sl(GLOW,lit?pick([0xffb361,0xffc781,0xe29341]):glass,0,0,.074,w,h,.03)
    detail=2
    sl(WOOD,beams,0,-h/2-.07,.06,w+.39,.125,.31)
    sl(WOOD,damp,0,0,.112,.066,h+.05,.066)
    sl(WOOD,damp,0,h*.10,.11,w,.059,.067)
    if(blocked)for(const sign of both)
      sl(WOOD,pick([beams,0xb19d83]),0,sign*.15,.18,w+.32,.23,.09,sign*span(.2,.62))
    else if(rnd()<.42)for(const sign of both)
      sl(WOOD,pick([0x776657,0x7d6d5f,0x796253]),sign*(w*.73+.18),0,.05,w*.44,h+.1,.1)
    detail=prev
  }
  function cross(x:number,y:number,z:number,h:number,t:number,k=WOOD,c=beams,r=0){
    box(k,c,x-h*.49*Math.sin(r),y+h*.49*Math.cos(r),z,t,h,t,r)
    box(k,c,x-h*.70*Math.sin(r),y+h*.70*Math.cos(r),z,h*.59,t,t*1.09,r)
  }
  function door(x:number,z:number,base:number,w=1.35,h=2.19){
    detail=1
    box(WOOD,damp,x,base+h/2,z,w+.45,h+.26,.25)
    box(WOOD,0x9c806c,x,base+h/2,z+.142,w,h,.087)
    box(STONE,0xa79178,x,base-.12,z+.31,w+.5,.25,.83)
    box(STONE,0x978877,x,base-.31,z+.64,w+.8,.22,1.04)
    detail=2
    for(const sign of both){
      box(WOOD,iron,x,base+h*(.5+.35*sign),z+.19,w*.95,.098,.079)
      box(WOOD,beams,x+sign*(w*.5+.089),base+h*.5,z+.1,.13,h,.15)
    }
    box(WOOD,iron,x+w*.34,base+h*.48,z+.23,.11,.21,.105)
    detail=0
  }
  // Street dressing gets its own sequence so additions cannot move a building,
  // change a flight clearance, or extinguish a window in a different district.
  function doorstep(lot:number,a:number,b:number,h:number){
    const original=seed
    seed=Math.imul(lot+1208,0x24ad7c55)
    const s=lot<14?-1:1, z=b+.17
    const stain=pick([0x74513d,0x5e6250,0x975747,0x655f59,0x7f6d54])
    detail=1
    // Add repairs where the eaves meet the side wall, and a crooked shutter.
    if(lot%3!==0||lot===24){
      for(const q of both){
        box(WOOD,beams,s*(a+.06),h-.33,q*b*.48,.18,.18,b*.97)
        box(WOOD,stain,s*(a+.09),h-1,q*(b-.67),1.81,.15,.13,q*.87,-PI/2)
      }
    }
    const skew=span(-.42,.24)
    box(WOOD,stain,s*(a+.19),1.92,b*.21,.48,1.31,.1,skew,-PI/2)
    for(const dy of [-.42,.41])
      box(WOOD,damp,s*(a+.25),1.92+dy,b*.21-dy*Math.sin(skew),.49,.065,.044,skew,-PI/2)
    // Strips of loose plaster and creepers crossing the visible outer corner.
    if(lot%3===1||lot===23||lot===24){
      const size=lot===24?.58:1
      for(let j=0;j<7;j++){
        let x=span(-.72,.87),y=span(.1,1.1)
        const end=span(.63,1.04)*size*h
        const vine=(u:number,t:number,d:number)=>pt(s*(a+Math.min(0,u)+d),t,b-Math.max(0,u)+d)
        while(y<end){
          const u=Math.max(-1.32,Math.min(1.33,x+span(-.22,.22))),t=y+span(.14,.37)
          quad(WOOD,0x67452c,vine(x,y,.16),vine(x+.044,y,.16),vine(u+.044,t,.16),vine(u,t,.16))
          for(let m=0;m<4;m++){
            const l=span(-.27,.27)+u,r=span(.085,.18),v=t+span(-.2,.19),d=span(.13,.25)
            quad(WALL,pick([0x586730,0x767138,0x3f582b,0x535f32,0x86612d]),
              vine(l-r,v,d),vine(l,v-r*1.45,d+.08),vine(l+r,v+r*.42,d),vine(l-r*.5,v+r*.89,d+.04),1.24,.61)
          }
          x=u;y=t
        }
      }
    }
    // Deep stack of split logs under a slumped lean-to.
    if(lot%4===2||lot===23||lot===15){
      const x=s*(a-1.42)
      for(const q of both)box(WOOD,beams,x+q*1.22,.61,z+.57,.105,1.44,.105,q*.09)
      box(WOOD,0x927c63,x,1.33,z+.42,1.3,.102,2.85,-.13,-PI/2)
      for(let j=0;j<5;j++)for(let i=0;i<10-j;i++){
        const d=span(.72,.96),tx=x+(i-4.5+j*.5)*.229,y=.14+j*.203,r=span(.089,.138)
        const center=pt(tx,y,z+d),tint=pick([0xc19869,0xe4c99b,0xa7825d,0xd3aa72])
        for(let l=0;l<6;l++){
          const p=l*PI/3,q=p+PI/3
          const a0=tx+r*Math.sin(p),b0=y+r*Math.cos(p),a1=tx+r*Math.sin(q),b1=y+r*Math.cos(q)
          quad(WOOD,damp,pt(a0,b0,z),pt(a1,b1,z),pt(a1,b1,z+d),pt(a0,b0,z+d))
          quad(WOOD,tint,pt(a0,b0,z+d),pt(a1,b1,z+d),center)
        }
      }
      contact(x,z+.55,2.6,.96)
    }else if(lot%3===0){
      const x=-s*(a-1.64)
      box(WOOD,stain,x,.57,z+.49,2.37,.13,.61,-.028)
      for(const q of both)box(WOOD,damp,x+q*.89,.19,z+.49,.18,.67,.47,q*.14)
      tube(WOOD,0xb7a088,x-.57,.63,z+.48,.19,.23,.38)
      tube(WOOD,iron,x-.57,.94,z+.48,.24,.24,.033)
      tube(WOOD,iron,x-.57,1.02,z+.48,.2,.2,.01)
    }else{
      for(let i=0;i<3;i++){
        const x=s*(a-.6-i*.59),h=span(.7,1.23)
        tube(WOOD,stain,x,-.06,z+.48,.31,.305,h)
        for(const y of [.12,h-.24])tube(WOOD,iron,x,y,z+.48,.326,.326,.057)
      }
    }
    if(lot===24||lot===21||lot===7||lot===19||lot===3){
      // A tiny lamp under the eave with a bent iron stay and a glowing pane.
      const x=1.22*s
      box(WOOD,iron,x,2.64,z+.31,.07,.07,.81)
      box(WOOD,iron,x,2.43,z+.66,.044,.52,.044)
      box(GLOW,0xf6a653,x,2.07,z+.66,.195,.267,.195)
      for(const q of both){
        box(WOOD,iron,x,2.07+.167*q,z+.66,.29,.066,.29)
        for(const t of both)box(WOOD,iron,x+q*.108,2.07,z+.66+t*.108,.023,.34,.023)
      }
    }else if(lot%3===1){
      for(let j=0;j<3;j++){
        const x=span(-.54,.54),y=span(1.08,2.1),r=span(-.21,.21)
        box(WOOD,0xb68c59,x,y,z+.07,.046,.42,.056,r)
        box(WOOD,0xb68c59,x,y+.05,z+.07,.29,.037,.055,r)
      }
    }
    // Washing left on the line beneath an upstairs window.
    if(h>5.3&&(lot===24||lot===8||lot===20||lot===17)){
      const x=-s*(a*.59)
      for(const q of both)box(WOOD,beams,x+q*1.62,3.98,z+.48,.094,.084,1.16)
      const cord=(u:number)=>3.84+.057*u*u
      for(let j=-4;j<4;j++)box(WOOD,damp,x+(j+.5)*.405,cord((j+.5)*.405),z+1,.43,.031,.032,.046*(j+.5))
      for(let i=0;i<3;i++){
        const u=(i-1)*.92,h=span(.48,1.03),t=pick([0xb4a491,0x875645,0x7b7a69,0x9c9789])
        const cloth=(j:number,lower:boolean)=>{
          const a=u+(j-3)*.116
          return pt(x+a,cord(a)-(lower?h+.041*Math.cos(j):0),z+1+(lower?.12:.025)*Math.sin(j*1.98))
        }
        for(let j=0;j<6;j++)quad(WALL,t,cloth(j,true),cloth(j+1,true),cloth(j+1,false),cloth(j,false),.93,.68)
      }
    }
    weeds(s*(a-.61),z+.21,1.83,16)
    seed=original
  }
  // Vary the street-facing timber frames without touching the survey generator.
  // A projection is tied to a specific house, so it remains identical on reload.
  function joinery(a:number,b:number,h:number,r:number,hip:number,lot:number,c:number,timber:boolean){
    const old=seed
    seed=(Math.imul(Math.floor(ox*31),43531)^Math.imul(Math.floor(oz*41),235417))|0
    const front=lot>=0,rich=front||rnd()<.37, beam=pick([0x685141,0x89715c,0x645646])
    detail=front?1:2
    const sx=front?(lot<14?-1:1):pick(both), z=b+.16
    if(h>5.3&&rich){
      // Front posts and an open, diagonally braced gallery on selected lots.
      const rail=front?(lot%4===0||lot===21||lot===7):rnd()<.28
      if(rail){
        const off=(a-2.9)*sx*.81, hw=Math.min(3.14,a-.38)
        box(WOOD,beam,off,3.04,z+.74,hw*2+.21,.24,1.81)
        for(const q of both){
          box(WOOD,beam,off+q*(hw-.16),1.53,z+1.35,.2,3.42,.19)
          box(WOOD,beam,off+q*(hw-.78),2.45,z+1.35,.15,1.52,.118,-q*.82)
          box(WOOD,beam,off+q*hw,3.91,z+.74,.128,.16,1.54)
          box(WOOD,beam,off+q*hw,4.35,z+1.48,.168,2.52,.148)
          box(WOOD,beam,off+q*hw,5.25,z+.78,.158,.15,1.89)
        }
        box(WOOD,beam,off,3.91,z+1.49,hw*2+.22,.15,.13)
        for(let x=-hw+.22;x<hw-.22;x+=.31){
          if(rnd()<.135)continue
          box(WOOD,0x987964,off+x,3.53,z+1.49,.22,.77,.085,span(-.09,.09))
        }
        // Sloped rain hood with irregular notches at the tips.
        const color=pick(slates)
        quad(SLATE,color,pt(off-hw-.47,5.12,z+2.01),pt(off+hw+.47,5.12,z+2.01),
          pt(off+hw+.47,5.93,b-.1),pt(off-hw-.47,5.93,b-.1))
        box(WOOD,beam,off,5.06,z+1.97,hw*2+.97,.171,.179)
      }
      if(!timber){
        for(const q of both){
          box(WOOD,beam,sx*(a+.06),4.61,b*q*.54,.194,h-3,.194)
          box(WOOD,beam,sx*(a+.085),4.53,q*(b-.91),.148,3.18,.138,q*.49,-PI/2)
          box(WOOD,beam,a*q*.53,(h+3.1)/2,b+.05,.14,h-3.1,.143)
        }
        box(WOOD,beam,sx*(a+.075),h-.26,0,.2,.26,2*b+.34)
      }
    }
    if(hip===0&&rich){
      const x=sx*(a+.697)
      box(WOOD,beam,x,h+.065,0,.206,.207,b*2+1.46)
      box(WOOD,beam,x,h+r*.53,0,.22,r+.28,.22)
      if(r>2.66){
        box(WOOD,0xb7a18d,x,h+.43*r,0,.18,.16,(b+.61)*1.21)
        const warm=rnd()<.2
        pane(x,h+.23*r,0,1.03,Math.min(r*.32,1.22),warm,sx*PI/2)
        for(const q of both)box(WOOD,0x796450,x,h+.225*r,q*b*.39,.193,.47*r,.145)
      }
    }
    if(front){
      // Uneven courses of shingles and raised ridge caps cast short rim shadows.
      const ink=pick([0x9a8b76,0xbab4a1,0x6a716e])
      for(let i=0;i<16;i++){
        const w=(a+.62)*.125
        box(WOOD,ink,w*(i-7.5),h-span(.11,.29),z+.158,.147,.152,.83,span(-.07,.07))
      }
      for(const q of both){
        for(let i=1;i<=(lot%3===0?2:0);i++){
          const u=i*.343, edge=b+.635, width=(a+.62-hip*u)*2
          const y=h+r*u-.177,z0=q*(1-u)*edge
          box(SLATE,c,0,y,z0,width,.19,.26)
        }
      }
      const coat=pick([0xb9865f,0x9d8165,0xa48f70,0xb69b77])
      for(let j=0;j<6;j++){
        const x=span(-a+.32,a-.28)
        box(WOOD,coat,x,h-.79,z-.01,.141,1.36,.121)
      }
      if(lot%5===1||lot===12||lot===25){
        // A timber grain hoist breaks the skyline with a sheltered loft.
        const x=sx*.22*a, y=h+.23*r
        box(WALL,0xbeb39b,x,y-.13,b-.69,2.94,r*.46+1.13,2.63)
        for(const q of both){
          quad(SLATE,c,pt(x+1.91*q,y+1,b+1.12),pt(x+1.91*q,y+1,b-2.67),
            pt(x,y+3.06,b-2.67),pt(x,y+3.06,b+1.12))
          box(WOOD,0x9d8460,x+q*.95,y+2.01,b+1.07,2.87,.14,.196,-q*.83)
          box(WOOD,beam,x+q*1.38,y,b+.69,.21,2.13,.14)
        }
        quad(WOOD,beam,pt(x-1.6,y+.94,b+.7),pt(x+1.6,y+.94,b+.7),pt(x,y+3.04,b+.7))
        pane(x,y,b+.689,1.36,1.51,false)
        box(WOOD,0x987953,x,y+1.52,b+1.17,.25,.26,2.24)
        box(WOOD,0x897465,x,y+.48,b+2.14,.051,2.11,.048)
      }
    }
    seed=old;detail=0
  }
  // Stone voussoirs follow a true opening, with separate inner reveal and soffit.
  // Leave the opening clear so the ruined wings can still be flown through.
  function arch(z:number,y:number,r:number,rise:number,t:number,depth:number,sign:number){
    const count=r<1?11:17
    const arc=(a:number,w:number,d:number)=>pt((r+w)*Math.cos(a),y+(rise+w)*Math.sin(a),z+d*sign)
    for(let i=0;i<count;i++){
      const a=i*PI/count,b=(i+1)*PI/count
      const key=i===(count>>1),w=t*(key?1.43:span(.93,1.08)),d=depth*(key?1.22:span(.96,1.04))
      const c=key?0xeedbc0:pick(stones)
      quad(STONE,c,arc(a,0,d),arc(a,w,d),arc(b,w,d),arc(b,0,d),1,.8)
      quad(STONE,c,arc(a,0,0),arc(b,0,0),arc(b,0,d),arc(a,0,d),.72,.38)
      quad(STONE,c,arc(a,w,0),arc(b,w,0),arc(b,w,d),arc(a,w,d))
      if(r>1){
        // The rough masonry above the passage fills the spandrels, not
        // the arch itself. Carry the inner curve through the whole wall.
        const cap=(u:number,z0:number)=>pt(r*Math.cos(u),y+rise+.12,z+z0*sign)
        for(const z0 of [0,-.8])quad(STONE,c,arc(a,0,z0),arc(b,0,z0),cap(b,z0),cap(a,z0),.8,.46)
        quad(STONE,c,arc(a,0,-.8),arc(b,0,-.8),arc(b,0,0),arc(a,0,0),.46,.38)
        const x1=r*Math.cos(a),x2=r*Math.cos(b)
        blocker((x1+x2)*.5,z-sign*.25,x1-x2,1.14,y+rise*Math.sin((a+b)*.5),y+rise+.17)
      }
      if(key||i===0||i===count-1)for(const edge of [a,b])
        quad(STONE,c,arc(edge,0,0),arc(edge,w,0),arc(edge,w,d),arc(edge,0,d))
    }
  }
  function frontage(a:number,b:number,h:number,lot:number,timber:boolean,porch:boolean){
    const old=seed
    seed=Math.imul(Math.floor(ox*31+oz*197),1327217885)
    const main=lot>=0,s=main?(lot<14?-1:1):pick(both)
    const dye=pick([0x833e2e,0x965336,0x50736a,0x656963,0x753737])
    if((main||rnd()<.41)&&!timber){
      detail=2
      arch(b,2.52,.72,.36,.226,.29,1)
      for(const q of both)for(let j=0;j<6;j++){
        box(STONE,pick(stones),q*.835,.65+j*.34,b+.12,j===5?.396:span(.23,.29),.335,span(.26,.32),span(-.024,.024))
      }
      for(let j=-3;j<=3;j++){
        const top=.323*Math.sqrt(1-(j/3.6)**2)
        box(WOOD,0xb38b6c,j*.189,2.52+top*.5,b+.175,.176,top,.09)
        box(WOOD,iron,j*.188,.777,b+.234,.037,.036,.03)
      }
    }
    if(main||rnd()<.29){
      // A three-sided projecting oriel with leaded lights. Its skew brackets
      // meet the sill, and the back wall remains inside the projecting box.
      detail=1
      const x=s*(a+.58),y=h>5.1&&lot!==21&&rnd()<.64?4.56:1.97
      const hot=main?lot%3!==0:rnd()<.22
      box(WOOD,damp,x-s*.29,y,0,.84,1.65,1.97)
      blocker(x-s*.17,0,.97,2.1,y-.9,y+1.12)
      for(const q of both){
        box(WOOD,beams,x-s*.181,y+q*.812,0,1.09,.135,2.17)
        box(WOOD,dye,x-s*.19,y,q*.99,.99,1.54,.085)
        box(WOOD,beams,x-s*.237,y-1.21,.77*q,.16,1.07,.15,-s*.759)
      }
      for(let j=-1;j<2;j++){
        box(GLOW,hot?pick([0xfeb063,0xe59043,0xf5c073]):glass,x+s*.16,y,j*.603,.09,1.217,.526)
        detail=2
        for(const q of both){
          box(WOOD,iron,x+s*.226,y+q*.24,j*.603,.041,.046,.53)
          box(WOOD,beams,x+s*.201,y+q*.637,j*.603,.129,.072,.59)
          for(const k of both)box(WOOD,iron,x+s*.223,y+.427*k,j*.603,.031,.648,.024,q*.89,-PI/2)
        }
        detail=1
      }
      quad(SLATE,0xa39e91,pt(x+s*.511,y+.88,-1.23),pt(x+s*.511,y+.88,1.23),
        pt(s*(a-.04),y+1.42,1.23),pt(s*(a-.04),y+1.42,-1.23))
    }
    if(!porch&&(main?lot%3!==1:rnd()<.13)){
      // Dyed canvas wraps an oak rail. Each gore has a shallow scalloped hem.
      detail=1
      const x=main?s*(a*.51):0,w=Math.min(a*.51,2.24),out=b+2.01
      for(const q of both){
        box(WOOD,beams,x+q*(w-.094),1.13,out-.12,.113,2.67,.121,q*.024)
        box(WOOD,damp,x+q*(w-.11),2.65,b+1.05,2.32,.132,.096,-.322,-PI/2)
      }
      box(WOOD,damp,x,2.35,out-.117,2*w+.21,.13,.18)
      blocker(x,b+1.04,2*w+.2,2.12,2.27,3.04)
      for(const q of both)blocker(x+q*(w-.094),out-.12,.14,.15,-.06,2.47)
      const hem=(j:number,t:number,drop=0)=>pt(x+w*(j*.2-1),3.08-.631*t-.132*Math.sin(t*PI)
        -.034*Math.cos(j*2.7)-drop,b+2.097*t+.26*drop)
      for(let j=0;j<10;j++){
        const c=j%2?dye:0xd9c298
        for(let l=0;l<3;l++)quad(WALL,c,hem(j,l/3),hem(j+1,l/3),hem(j+1,(l+1)/3),hem(j,(l+1)/3))
        const drop=span(.232,.28)
        quad(WALL,c,hem(j,1),hem(j+1,1),hem(j+1,1,.16),hem(j,1,.16))
        quad(WALL,c,hem(j,1,.16),hem(j+1,1,.16),hem(j+.5,1,drop))
      }
    }
    seed=old;detail=0
  }
  function hut(w:number,d:number,floors:number,style=0,isolated=false,lot=-1){
    const h=floors*span(2.53,2.9)+.55,r=d*span(.45,.85),a=w*.5,b=d*.5
    const c=pick(slates),t=pick(stones),hip=pick([0,0,.14,.33,.23])*w
    lean=span(-.024,.024)
    const timber=style===3||rnd()<.26
    const p=timber?pick([0x927c6a,0x857867,0xa18a73]):pick([0xf1dfc4,0xcac0a6,0xffe7c9,0xc3bbad,0x9d9793,0xe0d5c1])
    const sand=span(0,.15)
    box(STONE,t,0,-.8,0,w+.28,2.85,d+.28,0,0,.78,.18)
    box(timber?WOOD:WALL,p,0,h/2+.24,0,w,h-.48,d,0,0,.76+sand,1.02)
    roof(0,h,0,w+1.24,d+1.27,r,hip,c,span(.03,.23))
    blocker(0,0,w+.15,d+.15,-2,h+.48)
    blocker(0,0,w-hip,d*.63,h+.18,h+r*.68)
    blocker(0,0,w-hip*1.85,d*.26,h+r*.57,h+r)
    contact(0,0,w+3,d+3)
    const chx=span(-a*.57,a*.57),chz=span(-b*.45,b*.45),top=h+r+span(.04,1.8)
    if(rnd()<.91){
      box(STONE,pick([0xa08372,0xc4b49f,0x93786c]),chx,(h+top)/2,chz,.76,top-h,.82,span(-.034,.034))
      detail=1
      box(STONE,0x8f8a7f,chx,top-.10,chz,.95,.20,1.02)
      box(WOOD,iron,chx,top+.035,chz,.55,.09,.63)
      blocker(chx,chz,.79,.84,h,top)
      if(rnd()<.24||style===2)vents.push(pt(chx,top+.31,chz))
      const mix=Math.abs(Math.sin(chx*72+chz*95))
      if(mix>.37){
        detail=lot>=0?1:2
        box(STONE,0xab9b8b,chx,top-.47,chz,.834,.11,.901)
        box(STONE,0x897262,chx,top-.76,chz,.796,.09,.883)
        for(const v of both){
          const h=.29+mix*.24+v*.083
          tube(STONE,0xbc8065,chx+.176*v,top,chz,.16,.133,h,7)
          tube(STONE,0xb3937a,chx+.176*v,top+h,chz,.16,.16,.08,7)
          tube(WOOD,iron,chx+.176*v,top+h+.078,chz,.115,.115,.013,7)
        }
      }
    }
    detail=1
    for(const sign of both){
      box(WOOD,damp,0,h-.19,sign*b,w+.26,.29,.26)
      box(WOOD,damp,0,.73,sign*b,w+.23,.14,.2)
      for(const q of both)box(WOOD,beams,q*a,h*.5+.24,sign*b,.223,h-.46,.217)
      if(floors>1){
        box(WOOD,beams,0,3.14,sign*b,w+.41,.22,.33)
        box(WOOD,beams,sign*a,3.14,0,.33,.22,d+.41)
        if(!timber)for(const j of both)
          box(WOOD,beams,j*(a-.63),h-1.42,sign*b,.154,2.7,.169,j*.42)
      }
      for(let f=0;f<floors;f++){
        const Y=1.97+2.6*f
        const lit=rnd()<.091,boarded=rnd()<.19
        const paneSide=isolated&&sign===1&&f===1
        pane(sign*a,Y,0,.88,1.12,paneSide?false:lit,sign*PI/2,paneSide?false:boarded)
        if(paneSide){
          lantern.position.copy(pt(a+.095,Y,0))
          lantern.rotation.order='YXZ'
          lantern.rotation.y=yaw+PI/2
          lantern.rotation.x=Math.atan(lean)
        }
        const columns=w<8?2:w<12?3:5
        for(let i=0;i<columns;i++){
          const tx=(i-(columns-1)*.5)*w/(columns+.39)
          if(sign>0&&f===0&&Math.abs(tx)<1.36)continue
          pane(tx,Y,sign*b,.85,1.12,rnd()<(style===2?.79:.13),sign===1?0:PI,rnd()<.14)
        }
      }
    }
    door(0,b,.48)
    const porch=style===2||rnd()<.28
    if(porch){
      detail=1
      const width=w*span(.46,.93)
      roof(0,2.67,b+.82,width,2.72,.73,width*.1,c)
      for(const q of both)box(WOOD,beams,q*(width/2-.28),1.25,b+1.71,.19,2.91,.19)
    }
    if(style===2){
      detail=1
      box(WOOD,beams,a-.65,3.6,b+1.19,.17,.18,2.43)
      if(isolated){
        signPivot.position.copy(pt(a-.65,3.6,b+1.81))
        signPivot.rotation.y=yaw
        const plank=new T.Mesh(new T.BoxGeometry(.16,.76,1.45),new T.MeshStandardMaterial({color:0xc07453,map:textured[1].map}))
        plank.position.y=-.83;signPivot.add(plank)
        for(const q of both){
          const chain=new T.Mesh(new T.BoxGeometry(.043,.58,.043),new T.MeshStandardMaterial({color:0x362617}))
          chain.position.set(0,-.26,q*.51);signPivot.add(chain)
        }
      } else {
        for(const q of both)box(WOOD,iron,a-.65,3.29,b+1.81+q*.5,.04,.64,.04)
        box(WOOD,0xa14d39,a-.65,2.88,b+1.81,.18,.75,1.45)
      }
      for(const q of both)tube(WOOD,0xb0977e,q*(a-.8),.05,b+1,.49,.43,1.01,10)
    }
    // Dormers break the long roofline on larger houses.
    if(r>2.65&&w>7.5&&rnd()<.68){
      detail=1
      const dx=span(-a*.26,a*.26),dy=h+r*.46,dz=b*.69
      box(WOOD,beams,dx,dy-.65,dz-.66,1.86,2.52,1.44)
      roof(dx,dy+.62,dz-.68,2.32,1.95,1.17,1.08,c)
      pane(dx,dy-.13,dz+.073,.81,1.01,rnd()<.22)
    }
    if(baseX===X(193)&&style===2)pressLoft(h,r)
    if(lot>=0)doorstep(lot,a,b,h)
    if(baseX===X(1208)||baseX===X(617)||baseX===X(157)){
      joinery(a,b,h,r,hip,lot,c,timber)
      frontage(a,b,h,lot,timber,porch)
    }
    detail=0;lean=0
  }
  function fence(x:number,z:number,length:number,split=false){
    detail=1
    const n=Math.ceil(length/2.5), inc=length/n
    let a=foot(x,z)+1
    for(let i=0;i<=n;i++){
      const b=foot(x+inc*i,z)+span(.87,1.31)
      box(WOOD,pick([damp,beams]),x+inc*i,b-.62,z,.182,1.81,.18,span(-.11,.11))
      if(i&&(!split||rnd()<.79)){
        for(const y of [.09,.57])box(WOOD,beams,x+inc*(i-.5),(a+b)/2-y,z+.088,Math.hypot(inc,b-a)+.23,.157,.073,Math.atan2(b-a,inc))
      }
      a=b
    }
    detail=0
  }
  function cart(x:number,z:number){
    detail=1
    const y=foot(x,z)
    box(WOOD,beams,x,y+.82,z,1.65,.21,2.7)
    for(const s of both){
      box(WOOD,beams,x+s*.84,y+1.14,z,.14,.67,2.8)
      box(WOOD,damp,x+s*.53,y+.49,z+1.75,.11,.14,3,-.17,-PI/2)
      const n=14,r=s===1?.71:.63
      for(let i=0;i<n;i++){
        const a=i*2*PI/n
        box(WOOD,damp,x+s,y+.71+r*Math.cos(a),z+r*Math.sin(a),.33,.116,.14,-a,-PI/2)
        if(i%2===0)box(WOOD,beams,x+s,y+.71+.5*r*Math.cos(a),z+.5*r*Math.sin(a),.055,r,.055,-a,-PI/2)
      }
    }
    blocker(x,z,1.9,2.8,0,1.3);detail=0
  }
  function church(abbey=false){
    const t=abbey?0xd4cdc1:0xb5afa3,s=0x6a6b69
    box(STONE,t,0,3.8,0,11,11,21,0,0,.68,.94)
    blocker(0,0,11,21,-1,10.8);blocker(0,0,7.3,21,9,14)
    box(STONE,t,0,3,-11,8.5,10,5.5)
    roof(0,8.2,-11,9.43,6.6,4.6,3,s)
    tube(SLATE,s,0,10.93,-10.9,4.62,.08,5.7,8)
    for(const sign of both){
      const x=sign*5.58
      quad(SLATE,s,pt(-sign*6.7,9.08,sign*11.44),pt(sign*6.7,9.08,sign*11.44),pt(0,18,sign*9.17))
      quad(SLATE,s,pt(sign*6.7,9.08,sign*11.44),pt(sign*6.7,9.08,-sign*11.44),pt(0,18,-sign*9.17),pt(0,18,sign*9.17))
      box(WOOD,damp,x,9.01,0,1.57,.29,22)
      for(let i=0;i<=5;i++){
        const z=4*i-10
        box(STONE,0x939090,x,2.72,z,1.67,8.42,.84)
        box(STONE,0x939394,x,6.76,z,2.01,.31,1.16)
        if(i===5)continue
        pane(x,5.64,z+2,1.22,3.37,i===2||rnd()<.11,sign*PI/2)
        quad(WOOD,iron,pt(x-sign*.028,7.32,z+1.31),pt(x-sign*.028,7.32,z+2.69),pt(x-sign*.028,8.43,z+2))
      }
    }
    const z=9.6
    box(STONE,t,0,7,z,5.62,18,5.44)
    blocker(0,z,5.6,5.45,-1,20.33)
    blocker(0,z,3.41,3.4,20.33,26.8)
    door(0,z+2.72,.46,2.37,3.54)
    pane(0,8,z+2.76,1.44,3.93,true)
    box(STONE,0xa59f98,0,12.37,z,6,.49,5.76)
    roof(0,15.78,z,8.5,8,2.27,3.72,s)
    box(WOOD,iron,0,18.3,z,3.66,3.52,3.66)
    box(WOOD,beams,0,17.42,z,5.29,1.37,5.29)
    for(const i of both){
      for(const j of [-2.32,-1.16,0,1.16,2.32]){
        box(WOOD,beams,j,19.05,z+i*2.33,.225,2.9,.225)
        box(WOOD,beams,i*2.33,19.05,z+j,.225,2.9,.225)
      }
      for(const j of both){
        tube(SLATE,s,2.43*i,20.39,z+j*2.43,.94,.05,4.52,6)
        cross(2.43*i,24.82,z+j*2.43,.84,.065)
      }
    }
    tube(SLATE,0x5d6164,0,20,z,4.82,2.47,1.61,8)
    tube(SLATE,s,0,21.56,z,2.48,.085,10.72,8)
    cross(0,32.17,z,2.37,.132,WOOD,iron)
    contact(0,0,19,30)
  }
  function graves(){
    for(const i of both){
      for(let j=0;j<6;j++)for(let q=0;q<7;q++){
        if(rnd()<.16)continue
        const x=i*(4.2+j*3+span(-.52,.52)),z=14+q*3.23+span(-.36,.41),y=foot(x,z)
        const r=span(-.25,.25),h=span(.69,1.84),m=pick(stones)
        detail=1
        box(STONE,0x83837b,x,y+.054,z+.87,1.1,.24,2.2)
        if(rnd()<.66)cross(x,y,z,h,.18,STONE,m,r)
        else {
          box(STONE,m,x,y+h*.37,z,.71,h*.86,.23,r)
          box(STONE,m,x-h*.77*Math.sin(r),y+h*.78,z,.83,.14,.36,r)
        }
      }
      fence(i>0?3.5:-24,39,20.5,true)
    }
  }
  // Triumphal threshold. Eroded pillars, curved voussoirs, open portcullis,
  // rough-hewn headless effigies and their fragments in the grass.
  // Worn stone drapery carved in deep folds; no two ridges flare identically.
  function effigy(x:number){
    const t=0xf3edda
    const levels=[
      [3.17,1.56,1.34,.16,4.0],[3.47,1.47,1.25,.25,4.0],
      [4.57,1.42,1.21,.23,4.0],[7.38,1.12,.99,.14,4.0],
      [7.89,1.15,.88,.12,4.0],[7.99,1.04,.87,.13,4.0],
      [8.52,1.31,.88,.07,4.04],[9.69,1.57,.96,.08,4.02],
      [10.33,1.65,.91,.08,4.14],[10.72,1.37,.78,.08,4.14],
      [11.07,.75,.66,.05,4.16],[11.28,.53,.58,.019,4.16],
      [11.46,.47,.47,.016,4.22],[11.42,.02,.02,.0,4.21]]
    const n=48
    const point=(j:number,i:number)=>{
      const [y,rx,rz,ripple,cz]=levels[j],a=i/n*2*PI
      const f=1+ripple*(.56*Math.sin(13*a+.49*y)+.35*Math.cos(8*a+.13*y)+.27*Math.cos(4*a))
      return pt(x+rx*f*Math.cos(a),y+(j===12?.164:.040)*Math.sin(7*a+j),cz+rz*f*Math.sin(a))
    }
    for(let j=1;j<levels.length;j++)for(let i=0;i<n;i++){
      quad(WALL,j===5||j===11?0x8c867c:t,point(j-1,i+1),point(j-1,i),point(j,i),point(j,i+1),
        j===9?.73:1,j===4||j===6?.64:.84)
    }
    for(const q of both){
      box(WALL,0xebe6d3,x+q*1.35,9.21,4.64,.72,2.24,1.08,-q*.23)
      box(WALL,0xd3cdbf,x+q*1.43,8.52,4.95,.71,1.44,.88,-q*.27)
      box(WALL,t,x+q*.96,8.38,5.21,1.55,.76,.76,-q*.39)
      for(let j=0;j<4;j++)box(WALL,0xf2e5d7,x+q*(.29+j*.068),8.35-j*.11,5.47,.69,.19,.52,-q*.32)
      for(let j=0;j<3;j++)
        box(WALL,0xaca89e,x+q*(.54+j*.094),9.39+j*.13,5.01,.22,2.46,.19,-q*.37)
    }
    tube(WALL,0x7b766d,x,3.21,5.61,.126,.112,5.58,8)
    tube(WALL,0xb8b3a5,x,8.79,5.61,.21,.03,.56,7)
    blocker(x,4,3.48,3.66,-1,11.44)
  }
  function mountainPass(){
    yard(393,735);at(0,0,PI/2-.02)
    for(const s of both){
      const x=s*7.7
      box(STONE,0x9b9792,x,7.77,0,5.81,20.45,7.62)
      box(STONE,0xbcbab4,x,16.79,0,6.69,.75,8.54)
      box(STONE,0xdcdcde,x,17.1,0,6.97,.31,8.86)
      blocker(x,0,6,8,-2,19)
      for(let i=0;i<4;i++)for(const q of both){
        box(STONE,0x918a7f,x-2.46+i*1.64,18.43,q*3.44,.91,1.14,.91)
        box(STONE,0xdbd9d3,x-2.46+i*1.64,19.01,q*3.44,1,.17,1.05)
      }
      pane(x,13.2,3.81,.59,2.9,false)
      pane(x,13.2,-3.81,.59,2.9,false,PI)
      for(const q of both){
        box(STONE,0x9f9e99,x+q*2.52,9.57,0,.91,15.77,8.25)
      }
    }
    box(STONE,0xb2aba4,0,12.58,0,11,5.36,5.43)
    blocker(0,0,11,5.43,9.93,15.31)
    for(let i=0;i<15;i++){
      const a=(i+.5)*PI/15
      box(STONE,pick(stones),4.97*Math.cos(a),5.97+4.97*Math.sin(a),0,1.62,1.12,6.12,a)
    }
    flush(2300)
  }
  // Bare orchard trees survive in the neglected plots between dwellings.
  function orchard(h:number,tiers=4){
    const buds=Math.abs(Math.cos(ox*17.64+oz*.49)),canopy=buds>.74
    let leafIndex=0
    function twigLeaves(p:V,normal:V,size:number){
      const k=leafIndex++
      const shade=buds>.91?0xbc743e:0x9c884d
      const old=detail; detail=2
      for(let j=0;j<4;j++){
        const a=k*.943+j*2.39
        const base=p.clone().addScaledVector(normal,(.34*Math.sin(k*2.1+j)-.45)*size)
        const w=v(Math.cos(a),Math.sin(a*.91),Math.sin(a)).multiplyScalar(.13*size)
        const tip=base.clone().addScaledVector(w,1.43).add(v(0,.044,-.039))
        const b=base.clone().addScaledVector(w,.6)
        const r=v(-w.z,w.x*.2,w.x).multiplyScalar(.6)
        quad(WALL,shade,base,b.clone().add(r),tip,b.clone().sub(r),1.1+.36*Math.cos(a*2.4),.84)
      }
      detail=old
    }
    const bark=pick([0x554539,0x645843,0x797162,0x6a5a49])
    // Keep extra bark and growth variation independent of the plot generator.
    let growth=Math.imul(Math.floor(ox*17),73856093)^Math.imul(Math.floor(oz*19),19349663)
    const variation=()=>((growth=Math.imul(growth,1664525)+1013904223|0)>>>0)/4294967296
    function fork(p:V,dir:V,l:number,r:number,k:number){
      const trunk=k===tiers
      const u=v().crossVectors(dir,v(.59,.43,.75)).normalize(),w=v().crossVectors(dir,u).normalize()
      const n=trunk?6:k>1?4:3
      const ring=(s:V,i:number,R:number)=>s.clone().addScaledVector(u,R*Math.sin(i/n*2*PI)).addScaledVector(w,R*Math.cos(i/n*2*PI))
      // Short, sturdy terminal shoots taper to a single connected point.
      if(k===0){
        const len=Math.min(l*(.53+.42*variation()),r*31+ .25)
        const q=p.clone().addScaledVector(dir,len),width=Math.max(.033,r*1.17)
        for(let i=0;i<n;i++)quad(WOOD,bark,ring(p,i,width),ring(p,i+1,width),q)
        if(canopy)twigLeaves(q,dir,Math.min(1.16,len*.82))
        return
      }
      const parts=trunk?5:k>1?3:2
      const twist=variation()*2*PI
      const bend=l*(trunk?.073:.106)
      const path=[p]
      let radius=Math.max(.044,r)*(trunk?1.54:1.04)
      for(let j=1;j<=parts;j++){
        const t=j/parts, angle=twist+t*3.86+variation()*.83
        const reach=bend*Math.sin(PI*t)*(.67+.66*variation())
        const q=p.clone().addScaledVector(dir,l*t).addScaledVector(u,Math.cos(angle)*reach).addScaledVector(w,Math.sin(angle)*reach)
        const end=Math.max(.028,r*(1-.41*t)*(.94+.14*variation()))
        for(let i=0;i<n;i++)quad(WOOD,bark,ring(path[j-1],i,radius),ring(path[j-1],i+1,radius),ring(q,i+1,end),ring(q,i,end))
        path.push(q)
        radius=end
      }
      const a=rnd()*PI*2
      for(let i=0;i<(trunk?5:3);i++){
        const angle=i*2.39+a+(variation()-.5)*.8,spread=i===0?.34:span(.5,1.33)
        const tangent=dir.clone().add(v(spread*Math.sin(angle),i===0?.14:span(-.74,.61),spread*Math.cos(angle))).normalize()
        if(tangent.y<-.31)tangent.y+=.21
        // Stagger the lateral shoots along the actual crooked limb.
        const t=parts*(1-(i<=1?0:(i-1)*(trunk?.148:.38)*(.57+.5*variation())))
        const j=Math.min(parts-1,Math.floor(t))
        const base=path[j].clone().lerp(path[j+1],t-j)
        fork(base,tangent,l*span(.49,.85),r*(i===0?.66:.43),k-1)
      }
    }
    const r=h*.023
    fork(pt(0,-.28,0),v(span(-.21,.21),.98,span(-.2,.2)),h*.34,r,tiers)
    blocker(0,0,r*1.53,r*1.53,0,h*.39)
    contact(0,0,2.4,2.5)
  }
  function weeds(x:number,z:number,r:number,n:number){
    detail=2
    for(let i=0;i<n;i++){
      const u=x+span(-r,r),t=z+span(-r,r)*.31, y=foot(u,t)-.056
      const m=span(.43,1.2)
      for(let q=0;q<7;q++){
        const a=rnd()*PI*2,dx=Math.sin(a),dz=Math.cos(a),r=span(.037,.081)
        const b=pt(u+dx*.13,y,t+dz*.13)
        const left=b.clone().add(v(-r*dz,0,r*dx))
        const top=pt(u+dx*span(.14,.41),y+span(.19,.57)*m,t+dz*span(.15,.43))
        quad(WALL,pick([0x81693b,0x7d793d,0x635728,0x82713e,0x534929]),left,b,top,undefined,1.3,.25)
      }
    }
    detail=0
  }
  function palings(x:number,z:number,len:number){
    fence(x,z,len,true)
    detail=2
    for(let i=0;i<len;i+=span(.26,.39)){
      if(rnd()<.29)continue
      const h=span(.68,1.58),y=foot(x+i,z)
      box(WOOD,pick([0x9e8e75,0x6d5f4e,0x8c7c69,0x6b5b4b]),x+i,y+h*.4,z+.14,.215,h*1.35,.068,span(-.19,.17))
    }
    weeds(x+len/2,z,len/2,Math.ceil(len*3.1))
  }
  const lamps:V[]=[]
  function streetLamp(side:number,lit:boolean){
    const y=foot(0,0), pole=pick([0x867159,0x987a58,0x766050]),h=span(3.34,4.22)
    const x=side*1.11
    detail=1
    box(WOOD,pole,0,y+h/2,0,.228,h+.92,.197)
    box(WOOD,pole,x*.46,y+h,0,1.73,.19,.16,.053*side)
    box(WOOD,pole,x*.35,y+h-.42,0,1.29,.125,.135,.87*side)
    for(const dy of [.4,.87,h-.12,h+.18])
      box(WOOD,iron,0,y+dy,0,.261,.088,.24)
    tube(WOOD,pole,0,y+h+.44,0,.235,.011,.31,6)
    box(WOOD,iron,x,y+h-.23,0,.039,.614,.039)
    tube(WOOD,iron,x,y+h-.694,0,.371,.028,.271,6)
    tube(WOOD,iron,x,y+h-1.27,0,.047,.318,.156,6)
    tube(lit?GLOW:WOOD,lit?0xffab47:glass,x,y+h-1.122,0,.203,.287,.44,6)
    for(let i=0;i<6;i++)box(WOOD,iron,x+Math.sin(i*PI/3)*.255,y+h-.91,Math.cos(i*PI/3)*.255,.031,.51,.034)
    if(lit)lamps.push(pt(x,y+h-.91,0))
    contact(0,0,1.44,1.29)
    blocker(0,0,.24,.22,y-.1,y+h+.34)
    detail=0
  }
  function streetLife(){
    // The main street runs on z=42.5. Leave passage on both axes at the fork.
    const prev=seed;seed=801654305
    yard(1208,608)
    for(const [x,s,lit] of [[145,1,1],[119,-1,0],[84,-1,1],[60,1,1],[21,-1,0],[-13,1,1],[-45,-1,1],[-91,1,0]]){
       at(x,42.5+s*span(4.23,5.38),s*PI/2+span(-.26,.14));streetLamp(1,!!lit)
    }
    for(const [z,s] of [[17,-1],[-22,1],[-63,-1],[-116,1]]){
      at(-68+s*4.74,z,s===-1?0:PI);streetLamp(1,z!==17)
    }
    // A cart stranded outside the inn. A second one pulled off the street.
    for(const [x,s] of [[42,-1],[-18,1],[117,1]]){
      at(x,42.5+s*4.59,PI/2+span(-.34,.42))
      cart(0,0)
      for(const t of both){
        tube(WOOD,0xac8560,t*.32,.93,t*.59,.37,.31,.89,9)
        for(const k of [.1,.71])tube(WOOD,iron,t*.32,.91+k,t*.59,.398,.395,.06,9)
      }
      contact(0,0,2.4,3.52)
    }
    // The old farrier's iron lantern spans two sagging ropes in the alley.
    for(const x of [68,17]){
      at(x,42.5)
      const cord=(t:number)=>6.46+t*t*.066+.068*t
      blocker(0,0,.63,.63,5.42,6.51)
      blocker(0,0,.12,8.52,6.39,6.57)
      detail=1
      for(const q of both){
        const y=cord(5.1*q)
        box(WOOD,0x705b46,0,y*.5,q*5.1,.18,y+.8,.18)
        box(WOOD,iron,0,y,q*5.1,.214,.19,.214)
        blocker(0,q*5.1,.21,.21,0,y+.34)
      }
      for(let i=-8;i<8;i++){
        const z=i*.641,z1=z+.641
        box(WOOD,0x635751,0,(cord(z)+cord(z1))*.5,(z+z1)*.5,Math.hypot(.641,cord(z1)-cord(z))+.06,.087,.085,Math.atan2(cord(z1)-cord(z),.641),-PI/2)
      }
      tube(WOOD,iron,0,5.83,0,.314,.03,.261,6)
      tube(WOOD,iron,0,5.42,0,.192,.25,.41,6)
      box(WOOD,iron,0,6.255,0,.104,.53,.105)
      tube(WOOD,iron,0,6.36,0,.126,.124,.193,6)
      if(x===68){
        tube(GLOW,0xf5ae63,0,5.47,0,.215,.255,.35,6)
        lamps.push(pt(0,5.64,0))
      }
    }
    // Detached sheds, grazed paddocks and orchard trees behind the houses.
    for(const s of both){
      for(let i=0;i<8;i++){
        at(i*23-38+span(-1.3,1.4),42.5+s*span(24,30),span(-.13,.13))
        fence(-8,0,16.3,true)
        if(i%3)orchard(span(9.4,18.3),3)
        else{
          box(WOOD,0xbfa28a,0,.99,0,5.6,3.28,4.89)
          roof(0,2.49,0,6.47,5.64,1.98,.93,pick(slates))
          door(0,2.46,.13)
          blocker(0,0,5.57,4.88,-1,3.98)
        }
      }
    }
    // Old dry-stone enclosures with broken pickets and dark tangled briars.
    for(const s of both){
      at(129,42.5+s*7.7,s>0?-PI/2:PI/2)
      const palette=[0xb0a594,0xd4c3a2,0xa69e82,0xbfb5ac,0x939689]
      for(let j=0;j<21;j++){
        const start=j*1.52
        const rise=4+Math.round(Math.sin(j*.52+s))
        if(j>=8&&j<=10){
          if(j===8)palings(start,0,4.5)
          continue
        }
        for(let l=0;l<rise;l++){
          const count=pick([2,3])
          for(let k=0;k<count;k++){
            const size=1.52/count,x=start+size*(k+.5)+l%2*.18
            box(STONE,pick(palette),x,foot(x,0)+l*.26-.11,span(-.13,.14),
              size+.12,span(.29,.371),span(.53,.71),span(-.15,.16),span(-.13,.13))
          }
        }
        if(j%3===0)weeds(start,.55,1.31,9)
      }
      at(135,42.5+s*7.8,PI/2+span(-.06,.08))
      // Wayside memorial with a weathered plank roof and small candles.
      box(STONE,0xcac1ab,0,.26,0,1.55,.91,1.3)
      box(STONE,0xc2ae92,0,.79,0,1.32,.22,1.11)
      box(WOOD,0x9c7d55,0,1.72,-.34,1.16,1.92,.17)
      box(WOOD,0x4c3730,0,1.73,-.215,.94,1.53,.1)
      cross(0,1.12,-.1,1.22,.11,WOOD,0xcaa776)
      for(const q of both){
        box(WOOD,0x936a49,q*.6,1.74,0,.13,1.91,.54)
        box(WOOD,beams,q*.39,2.77,0,1.09,.12,1.24,-q*.61)
        box(WOOD,beams,q*.39,2.77,.57,1.15,.19,.16,-q*.61)
        if(s<0)continue
        for(let i=0;i<3;i++){
          const x=q*(.12+i*.141),h=span(.14,.31)
          tube(WOOD,0xe8c585,x,.871,.31,.05,.05,h,5)
          tube(GLOW,0xffaf4f,x,.87+h,.31,.043,.005,.112,5)
        }
      }
      blocker(0,0,1.45,1.14,-.16,2.91)
      contact(0,0,2.93,2.04)
    }
    // Long crofts at the back of the houses fill the no-build margin.
    for(const s of both)for(let i=0;i<4;i++){
      at(132+span(-1.3,1.7),42.5+s*(26+i*18),span(-.18,.19))
      palings(-17,0,28)
      if(i%2!==1)orchard(span(11,14),3)
    }
    flush(1200)
    yard(617,316)
    for(const s of both){
      for(let i=0;i<9;i++){
        at(-42.5+s*7.3,-107+i*26,s>0?PI:0)
        streetLamp(1,i%3!==0)
      }
      for(let i=0;i<6;i++){
        at(-87+i*32,119+s*6,s*PI/2)
        streetLamp(1,i%2!==1)
      }
    }
    for(let i=0;i<7;i++){
      at(-42.5,-81+i*29)
      const y=5.83+span(-.45,.32)
      for(const q of both)box(WOOD,beams,q*7,y*.5+.71,0,.17,y+2.12,.18)
      const drape=(x:number)=>y+.024*x*x
      for(let j=-7;j<7;j++){
        const h=drape(j)
        box(WOOD,beams,j+.5,.5*(h+drape(j+1)),0,1.14,.04,.034,.049*j)
        if(rnd()<.2)continue
        const hue=pick([0xd39069,0xb0574a,0x9f4d45,0x5e8082,0xd4b571])
        quad(WALL,hue,pt(j+.03,h,0),pt(j+.91,drape(j+1),0),pt(j+span(.38,.75),h-span(.63,1.33),span(-.17,.46)),undefined,.58,1.03)
      }
    }
    flush(950)
    seed=prev
  }
  function yards(){
    yard(1208,608)
    for(const s of both){
      // Low picket fences along both verges. Leave entrances into the side streets.
      for(let i=0;i<13;i++){
        const x=-89+i*18
        if(s<0&&(i===1||i===4||i===8||i===9))continue
        at(x,42.5+s*span(4.29,5.51),span(-.064,.049))
        palings(.4,0,span(6.7,12.41))
        if(rnd()<.72)for(let k=0;k<8;k++){
          const x=span(-1.4,9),z=span(-.59,1.22)
          box(STONE,pick([0x8b7b62,0x625e4f,0x837862]),x,foot(x,z)+.041,z,span(.26,.68),span(.17,.48),span(.19,.53),span(-.41,.4),rnd()*PI)
        }
      }
      at(138,s*16+42.5,PI/2);palings(-10,0,21)
      at(135,42.5+s*6.37,-.21*s)
      for(let i=0;i<4;i++){
        box(WOOD,beams,i*.61,.63,0,.37,span(1.46,2.11),.19,.22)
      }
      // A discarded load beside the last house.
      at(136,42.5+s*13.8,.56)
      if(s>0)cart(0,0)
      else{
        for(let i=0;i<5;i++){
          for(let j=0;j<7-i;j++){
            box(WOOD,pick([0x9a785b,0x807566,0x6e5f4e]),(j+.5*i)*.31,.11+i*.29,0,.31,.29,span(1.3,1.83),span(-.22,.19))
          }
        }
        tube(WOOD,beams,-1,.0,1.18,.52,.45,.94)
      }
      for(let i=0;i<7;i++){
        at(-85+i*33+span(-6,4),42.5+s*span(19.09,21.6))
        orchard(span(8.43,17.11),i%3===0?4:3)
        weeds(0,0,3.8,18)
      }
      for(const x of [140,166]){
        at(x+span(-5.43,4.4),42.5+s*span(9.6,22.9));orchard(span(9.62,17.47))
        weeds(0,0,3.5,24)
      }
      for(let i=0;i<5;i++){
        at(-68+s*span(4.25,5.1),-101+i*26,-PI/2+span(-.06,.07))
        palings(0,0,span(9,18))
      }
      flush(980)
    }
    for(let i=0;i<22;i++){
      const x=span(1,111),z=pick([-12,-37,-59,-81,-103,68])
      at(x,z,span(-.12,.12))
      fence(-9,0,19,true)
      if(i%2===0)orchard(span(8,15),3)
    }
    for(const s of both){
      at(-68+s*19,-146)
      orchard(span(13.14,18.3))
      at(-68+s*22,-132)
      orchard(span(8.14,12.3),3)
    }
    flush(950)
    yard(617,316)
    for(let i=0;i<24;i++){
      const a=PI*2*i/24
      const x=Math.sin(a)*146,z=Math.cos(a)*146
      if(Math.abs(x+42)<9||Math.abs(z-119)<10)continue
      at(x,z,a);orchard(span(11,17),3)
    }
    for(let i=0;i<11;i++){
      at(-124+i*24,127)
      if(Math.abs(ox-X(612))>18)fence(-7,0,14,true)
    }
    flush(940)
  }
  function gateClimbingVines(u:number,t:number,theta:number){
    yard(u,t);at(0,0,theta)
    detail=1
    for(const s of both){
      for(let j=0;j<20;j++){
        let x=s*span(9.84,12.41),z=2.43,y=span(9.61,10.22)
        const n=Math.floor(span(6,23))
        for(let l=0;l<n;l++){
          const x1=x+span(-.23,.23),y1=y-span(.27,.53)
          box(WOOD,0x514634,(x+x1)/2,(y+y1)/2,z,.06,Math.hypot(x1-x,y1-y)+.07,.06,Math.atan2(x-x1,y1-y))
          for(let k=0;k<4;k++){
            const mid=pt(x1+span(-.28,.27),y1+span(-.19,.23),z+span(-.07,.07)),r=span(.065,.19)
            const a=mid.clone().add(v(0,r,0)),b=mid.clone().add(v(-r*.31,0,-r)),c=mid.clone().add(v(0,-r*1.41,0)),d=mid.clone().add(v(r*.67,0,r))
            quad(WALL,pick([0x58613b,0x434a28,0x68643b,0x6a5428]),a,b,c,d)
          }
          x=x1;y=y1
        }
      }
      // Rubble and tufts against the masonry, with an opening onto the road.
      weeds(s*10.4,6.94,4.52,94)
      weeds(s*9.41,-5.9,3.54,57)
      for(let i=0;i<5;i++){
        const x=s*span(8.9,15.2),z=span(6.87,10.24),y=foot(x,z)
        box(WOOD,0x7b684b,x,y+.34,z,.26,span(1.09,2.4),.16,span(-.62,.59))
      }
    }
    flush(700)
  }
  function lakeTower(){
    yard(359,272)
    tube(STONE,0x888887,0,-6,0,6.34,5.58,9.56,12)
    tube(STONE,0xcac1b2,0,3.41,0,5.57,5.13,18.54,12)
    tube(STONE,0x817c76,0,21.88,0,5.13,6.29,1.43,12)
    tube(STONE,0xbeb9b1,0,23.28,0,6.28,6.28,1.62,12)
    tube(SLATE,0x606666,0,24.82,0,6.33,3.61,1.97,12)
    tube(SLATE,0x656060,0,26.67,0,3.7,.01,8.43,12)
    blocker(0,0,9.72,9.72,-6,26.73);blocker(0,0,4.67,4.66,26,32)
    for(let i=0;i<12;i++){
      const a=(i+.5)*PI/6
      if(i%2===1){
        pane(Math.sin(a)*5.13,15.21,Math.cos(a)*5.13,.77,2.77,i===7,a)
        pane(Math.sin(a)*5.27,8.23,Math.cos(a)*5.27,.68,2.39,false,a)
      }
      box(STONE,0x89857e,Math.sin(a)*6,22.72,Math.cos(a)*6,.74,2.73,.78,0,a)
    }
    door(0,5.69,.37,1.89,3.01)
    cart(8.13,4.64)
    flush()
  }
  function gates(u=1428,t=540,theta=PI/2){
    yard(u,t);at(0,0,theta)
    const s=0xa7a6a1
    for(const sign of both){
      const x=sign*7.5
      box(STONE,s,x,6.7,0,4.55,18.7,5.42)
      blocker(x,0,4.62,5.47,-3,17.11)
      for(const y of [.94,8.87,14.61,15.6,16.33])
        box(STONE,0x8a8882,x,y,0,5.14,.47,5.96)
      for(const q of both)box(STONE,s,x+q*1.72,13.65,0,.84,7.44,6.01)
      box(STONE,0x8b8883,x+sign*3.51,3.83,0,3.64,11.31,4.29)
      box(STONE,0x7d7e75,x+sign*3.51,9.45,0,3.88,.41,4.47)
      // guardian with tapering mantle
      box(STONE,0xa7a698,x,1.1,4,3.47,3.81,3.67)
      box(STONE,0x848582,x,3,4,3.81,.43,3.92)
      effigy(x)
      const fx=x+sign*2.33,fy=foot(fx,8.26)
      tube(STONE,0x847f77,fx,fy-.21,8.26,.62,.94,1.2,9)
      tube(STONE,0x8f8b81,fx,fy+.92,8.26,.94,.47,.61,9)
      box(STONE,0xafaba3,fx,fy+.73,9.16,.22,.52,.33,.31)
      box(STONE,0x949087,fx,fy+.97,9.08,1.09,.21,.33,.24)
      for(let i=0;i<14;i++){
        const d=span(.19,.62),x=sign*span(5.43,14.1),z=span(5.92,12.43)
        box(STONE,pick(stones),x,foot(x,z),z,d,d*span(.75,1.44),d,span(-.53,.61),rnd()*PI)
      }
      // Hinged open far enough for passage. Rivets and the tops of the
      // forged rails stand out against the road through the opening.
      const bend=-sign*.51,gate=0x9c5e40,pivot=sign*5.13
      const g=(t:number)=>pivot+Math.sin(bend)*t
      const q=(t:number)=>-2+Math.cos(bend)*t
      for(let i=0;i<=16;i++){
        const t=i*.31
        const rise=7.65+Math.cos(PI*i/17)*.93
        box(WOOD,gate,g(t),rise*.5,q(t),.133,rise,.133,0,bend)
        tube(WOOD,0xbe8661,g(t),rise,q(t),.21,.01,.77,5)
      }
      for(const y of [.44,1.28,5.68,6.42]){
        box(WOOD,gate,g(2.48),y,q(2.48),.243,.199,5.12,0,bend)
        for(let i=0;i<8;i++)box(WOOD,0xcc8859,g(.66*i),y,q(.66*i),.32,.128,.139,0,bend)
      }
      blocker(g(2.48),q(2.48),.35,5.08,0,8,bend)
    }
    const n=19
    for(let i=0;i<n;i++){
      const u=(i+.5)*PI/n
      box(STONE,pick(stones),5.91*Math.cos(u),9.35+5.91*Math.sin(u),0,1.47,.997,2.52,u)
    }
    blocker(0,0,6.2,2.62,13.71,16.16)
    box(STONE,0xaa9e91,0,15.46,0,1.64,2.38,3.45)
    cross(0,16.39,0,3.38,.29,STONE,0xa29d94)
    for(const s of both){
      for(let i=0;i<6;i++)box(STONE,0x8f8b81,s*7.5+Math.cos(i*PI/3)*1.48,15.46,Math.sin(i*PI/3)*1.45,.65,2.68,.78)
      tube(STONE,0x99928a,s*7.5,16.37,0,1.76,1.09,1.39)
      tube(STONE,0x8a8684,s*7.5,17.72,0,1.26,.051,3.16)
      for(let j=0;j<=3;j++)box(STONE,0x877b70,s*7.5+1.12*(j-1.5),12.71,2.86,.42,3.19,.49)
    }
    flush(1600)
  }
  function barovia(){
    yard(1208,608)
    const street=42.5
    for(const sign of both){
      for(let i=-5;i<=8;i++){
        const dx=(sign>0 ? 16*i : [-83,-68,-53,-36,-10,7,23,39,55,80,96,112,128,142][i+5])+span(-.74,.74)
        if(sign>0&&i===8||sign<0&&(i===-4||i===8))continue
        const dz=street+sign*span(10.85,13.4)
        at(dx,dz,span(-.094,.083)+(sign===1?PI:0))
        const inn=(i===2&&sign===-1)
        hut(span(9.42,12.87),span(7.5,10.21),inn?2:pick([1,1,2,2,2]),inn?2:0,inn,i+5+(sign<0?14:0))
        if(i%3===0)fence(1.02,6.91,6,true)
      }
    }
    at(88.5,35,.23);cart(0,0)
    // North-south lane at u=1200 leads to the bell tower and churchyard.
    for(const sign of both)for(let i=0;i<7;i++){
      at(-68+sign*span(11.45,15.4),12-i*17+span(-1.41,1.62),-sign*PI*.5+span(-.12,.12))
      hut(span(8,12),span(7,10),pick([1,1,2]))
    }
    flush()
    for(let i=0;i<7;i++)for(let j=0;j<7;j++){
      if(rnd()<.26||i===0&&j===0||i>4&&j>4)continue
      const x=(i===4?55:-35+i*24)+span(-1.2,1.2),z=(j===1?-27:j<5?2-j*24:79+(j-5)*22)+span(-1.5,1.5)
      if(Math.hypot(x,z)>135||x<0&&z<-15&&z>-67)continue
      at(x,z,PI/2*pick([0,1,2,3])+span(-.2,.2))
      hut(span(7,13),span(6,10),pick([1,1,1,2]))
      if(rnd()<.64)fence(-9,-7.2,17.03,true)
    }
    at(-24,-38,-.08);hut(17,12,2)
    at(-29,-54,.01);hut(8,8,2)
    yard(1200,589);church();graves()
    flush(3100)
  }
  gates();barovia()
  function town(vallaki:boolean){
    yard(vallaki?617:157,vallaki?316:291)
    const r=vallaki?158:105, tx=vallaki?-42.5:0
    const steps=vallaki?312:216
    for(let i=0;i<steps;i++){
      const a=i/steps*2*PI, x=r*Math.sin(a),z=r*Math.cos(a)
      if((!vallaki&&x>0&&z<0&&Math.abs(z+x)<21)||Math.abs(x-tx)<9||vallaki&&Math.abs(z-119)<10)continue
      at(x,z,a)
      const h=vallaki?5.8:5.1
      box(vallaki?WOOD:STONE,vallaki?0x877661:0xb8afa4,0,h/2-2,0,3.8,h+4,1.15,0,0,.92,.3)
      blocker(0,0,3.8,1.15,-3,h+.5)
      if(i%26===0){
        box(vallaki?WOOD:STONE,vallaki?beams:0xb3ada7,0,2.4,0,5.17,13,5.4)
        box(WOOD,beams,0,8.52,0,6.11,1.37,6.29)
        box(WOOD,iron,0,9.33,0,4.87,1.83,4.89)
        for(const s of both)for(const t of both)box(WOOD,beams,s*2.83,9.82,t*2.78,.24,2.65,.24)
        roof(0,10.82,0,7.36,7.3,6.25,3.42,pick(slates))
        blocker(0,0,6,6,-3,14)
      }
      detail=1
      if(vallaki)for(let j=0;j<7;j++){
        const d=span(.43,1.25)
        box(WOOD,pick([beams,0x776b61,0x695b51]),(j-3)*.455,h/2-1,.37,.417,h+2+d,.67)
        tube(WOOD,beams,(j-3)*.455,h+d/2,.37,.245,.01,.58,4)
      }else box(STONE,0x81817f,0,h,0,2,.81,1.27)
    }
    flush(2300)
    // Keep roads, market square and access to towers open.
    const spacing=vallaki?19.15:26.3
    for(let j=-7;j<=7;j++){
      for(let i=-7;i<=7;i++){
        const x=i*spacing+span(-1.5,1.5),z=j*spacing+span(-1.6,1.6)
        const y=height(baseX+x,baseZ+z)
        if(both.some(i=>both.some(j=>Math.abs(y-height(baseX+x+7*i,baseZ+z+7*j))>1.91)))continue
        if(Math.hypot(x,z)>r-20||Math.abs(x-tx)<15||vallaki&&Math.abs(z-119)<15
          ||Math.abs(x)<27&&Math.abs(z)<27||x>42&&x<90&&Math.abs(z)<34
          ||!vallaki&&(z<0&&x>0&&Math.abs(z+x)<25||rnd()<.29))continue
        const a=Math.abs(tx-x)<40?(tx<x?-PI/2:PI/2):z>=87?0:pick([0,PI,PI/2,-PI/2])
        at(x,z,a+span(-.11,.11))
        hut(span(7.7,12.41),span(7.6,10.13),vallaki?pick([1,2,2,2]):pick([1,1,2]))
        if(!vallaki)fence(-9.8,-8,19,true)
      }
      if(j%4===0)flush()
    }
    at(vallaki?58:56,0)
    church()
    at(-14,0,PI/2);hut(15,9,2,2)
    if(vallaki){
      at(0,0)
      for(let i=0;i<6;i++){
        const x=span(-4,6),z=i*5-15
        box(WOOD,beams,x,.62,z,3.1,1.16,1.89)
        for(const s of both)box(WOOD,beams,x+s*1.45,1.11,z,.13,2.67,.13)
        roof(x,2.37,z,3.83,2.57,.96,.28,i%2?0xa75040:0xc9b67d,0,WALL)
      }
      for(const s of both)box(WOOD,damp,10*s,4,0,.24,9,.24)
      {
        for(let i=-4;i<=4;i++){
          const x=i*2.13,h=7+Math.pow(i/4,2)
          quad(WALL,pick([0x993c32,0xc0ad76,0x485857]),pt(x-.84,h,0),pt(x+.79,h+.12,0),pt(x+.05,h-1.42,.27))
        }
      }
    }
    flush()
  }
  // Carved tracery and coloured glass set proud of the damp, deep window reveal.
  function rose(x:number,y:number,z:number,r:number,broken=false){
    const spoke=(a:number,l:number,d=0)=>pt(x+Math.cos(a)*l*r,y+Math.sin(a)*l*r,z+d)
    const glass=[0x9a4935,0xe29d52,0xc9793d,0x59696a,0x963c2b,0x695a4d,0xd18d56,0x9a653e]
    for(let i=0;i<24;i++){
      const a=i*PI/12,b=a+PI/12
      const lit=!broken||i<6||i===8||i>16
      quad(lit?GLOW:WOOD,lit?glass[i%8]:iron,spoke(a,.94),spoke(b,.94),spoke(a,0))
      if(i%2===0&&(!broken||i<12||i>16))
        box(STONE,0xffefd4,x+Math.cos(a)*r*.54,y+Math.sin(a)*r*.54,z+.05,r*.87,r*.074,.18,a)
      for(const size of [.24,.93]){
        const d=size<.9?.12:.17
        quad(STONE,0xf6ebd9,spoke(a,size,d),spoke(b,size,d),spoke(b,size+.13,d),spoke(a,size+.13,d))
        quad(STONE,0xafaaa0,spoke(a,size,0),spoke(b,size,0),spoke(b,size,d),spoke(a,size,d))
      }
    }
  }
  function narthex(broken:boolean){
    const stone=0xefe3cd, slate=0xb6b8b2
    detail=1
    // Recessed west portal, paired buttresses, carved window hood and belfry.
    for(const s of both){
      const x=s*2.52
      box(STONE,stone,x,4.36,12.41,.84,10.36,1.31,0,0,1.2,.34)
      box(STONE,slate,x,2.52,12.97,.94,6.04,.69)
      for(const h of [1,5.55,9.43])
        box(STONE,stone,x,h,12.61,1.06,.22,h<7?1.82:1.29)
      tube(STONE,slate,x,9.55,12.41,.83,.09,2.54,4)
      box(STONE,stone,s*1.52,2.11,12.81,.43,4.23,.56)
      box(STONE,stone,s,8.07,12.54,.21,4.15,.28)
      for(let j=0;j<4;j++){
        const a=(j+.5)*PI/8
        box(STONE,stone,1.6*s*Math.cos(a),3.7+1.6*Math.sin(a),12.78,.68,.44,.69,PI/2+a*s)
        box(STONE,stone,s*Math.cos(a),10+1.04*Math.sin(a),12.53,.43,.24,.31,PI/2+a*s)
      }
      for(const h of [6.82,7.36,8.91,9.5])box(WOOD,iron,s*.38,h,12.55,.76,.062,.1)
      box(STONE,stone,s*1.52,4.01,12.77,.68,.23,.88)
      // Cold slit windows below the cornice.
      for(let j=-1;j<2;j++)box(WOOD,glass,s*1.66+j*.36,14.18,12.367,.21,1.6,.09)
      if(!broken||s<0)box(GLOW,broken?0x9b5631:0xdd863c,s*1.75,18.96,11.55,.66,1.79,.19)
    }
    rose(0,14.21,12.36,1.29,broken)
    box(STONE,stone,0,5.72,12.53,4.45,.29,.69)
    for(let i=0;i<5;i++)box(STONE,stone,0,.36-i*.13,13.2+.49*i,3.8+i*.32,.24,.55)
    for(const h of [11.98,15.46])box(STONE,slate,0,h,9.59,6.25,.32,6.17)
    for(const h of [17.91,19.86])box(WOOD,0xbc9874,0,h,9.62,5.39,.24,5.36)
    // Octagonal ribs over the bell chamber.
    for(let i=0;i<8;i++){
      const a=i*PI/4
      box(SLATE,0xb6b8b4,Math.sin(a)*1.3,26.86,9.6+Math.cos(a)*1.3,.118,10.96,.14,.217,a-PI/2)
    }
    detail=0
  }
  function cloister(){
    const saved=seed;seed=5308759
    at(0,0);narthex(false)
    // A broad transept with twin glazed gables and pale corner pinnacles.
    for(const s of both){
      const x=9*s
      detail=1
      box(STONE,0xd9d3c8,x,3.5,2,7.4,11,11.3,0,0,.92,.44)
      blocker(x,2,7.4,11.3,-1,10.2)
      roof(x,9,2,8.67,12.65,7,1.47,0x8b8d95)
      box(STONE,0xf1dfc7,x,8.7,7.72,8,.35,.46)
      box(STONE,0x878477,x,.42,7.71,7.44,1.43,.57)
      quad(STONE,0xd8d3c7,pt(x-4.1,8.92,7.84),pt(x+4.1,8.92,7.84),pt(x,15.3,7.84))
      for(const q of both){
        quad(SLATE,0x96968f,pt(x+4.53*q,8.79,8.33),pt(x+4.53*q,8.79,3.1),pt(x,15.78,3.1),pt(x,15.78,8.33))
        box(STONE,0xf4e8d2,x+q*2.16,12.12,8.09,8.19,.33,.52,-q*1.01)
        const u=x+q*3.43
        box(STONE,0xe7ded2,u,4.36,7.97,.78,11,.86)
        box(STONE,0xf6ecd9,u,9.75,7.97,1.16,.33,1.19)
        tube(STONE,0xb1b5b3,u,9.89,7.97,.71,.08,3.39,4)
      }
      rose(x,11.14,7.88,1.45)
      cross(x,15.38,8.11,2.1,.135,WOOD,iron)
      for(let j=-1;j<=1;j++){
        box(STONE,0xe6dccc,x+j*1.66,5.3,7.74,1.36,4.98,.38)
        box(WOOD,iron,x+j*1.66,5.3,7.96,1.04,4.76,.12)
        for(const q of both)box(GLOW,q>0?0xab5132:0xb18454,x+1.66*j+q*.244,5.3,8.04,.38,4.48,.04)
        for(let l=0;l<4;l++)box(WOOD,iron,x+j*1.66,3.9+l*.97,8.08,.97,.087,.07)
      }
      contact(x,2,11,17)
      // Broken slate walk, arcaded bays and the old cemetery.
      at(s*20,13)
      detail=1
      for(let i=0;i<5;i++){
        const z=4.82*i
        for(const h of [.3,4.21,7.21])box(STONE,0xdedbc8,0,h,z,1.31,.45,1.25)
        tube(STONE,0xd3cdbf,-s*.44,.33,z,.283,.239,3.85)
        contact(0,z,2.72,2.4)
        if(i===4)continue
        const damaged=i===2&&s<0
        if(!damaged){
          quad(SLATE,0xa9a9a0,pt(-s*.65,7.3,z-.13),pt(s*4.77,5.21,z-.13),
            pt(s*4.77,5.21,z+4.94),pt(-s*.65,7.3,z+4.94))
          box(WOOD,beams,s*4.43,4.98,z+2.42,.23,.26,4.97)
        }
        box(WOOD,beams,s*4.46,2.4,z,.29,5.69,.27)
        box(WOOD,beams,s*2.14,6,z,5.49,.21,.23,-s*.362)
      }
      at(0,0)
      for(let j=0;j<5;j++)for(let q=0;q<3;q++){
        if(rnd()<.16)continue
        const x=s*(7.46+q*3.37+span(-.42,.24)),z=14+j*3.89+span(-.29,.31),y=foot(x,z)
        detail=1
        box(STONE,pick(stones),x,y+.14,z+.85,1.36,.41,2.51)
        cross(x,y,z,span(1.34,2.39),.231,STONE,pick(stones),span(-.21,.17))
        contact(x,z,2.3,3.67)
      }
      for(const z of [16,28,37]){at(s*4.53,z);streetLamp(-s,z!==28||s>0)}
      at(s*16.1,s>0?18.14:23.56);detail=1;orchard(s>0?13.5:16.5)
      at(s*12.7,s>0?33.6:31.2);detail=1;orchard(s>0?9.73:12.3,3)
    }
    at(0,0)
    detail=1
    for(let i=0;i<30;i++)for(let j=-2;j<3;j++){
      const x=j*1.28,z=15+i*1.03
      box(STONE,pick(stones),x,foot(x,z)-.057,z,1.24,.26,.997,span(-.06,.06),span(-.028,.028),.77,.38)
    }
    seed=saved;detail=0
  }
  // Rings of ashlar, fragmented parapets and breached windows on the
  // old order's six wings. Each has a private detail seed.
  function knightWing(i:number,h:number,leftRoof:boolean,rightRoof:boolean){
    const old=seed;seed=9931903+i*27391
    const ash=0xe6ded0,pale=0xcfc6b8
    detail=1
    contact(0,0,15,16)
    for(const s of both){
      const x=s*5,top=h+5,roofed=s<0?leftRoof:rightRoof
      for(const [y,r,d] of [[-.7,2.52,1.56],[1,2.38,.29],[h-.53,2.33,.25],[top-1.09,2.31,.29],[top-.52,2.52,.46],[top-.11,2.61,.26]]){
        tube(STONE,y<1?pale:ash,x,y,-5,r,r+.068,d,8)
      }
      blocker(x,-5,4.02,4.02,-1,top)
      contact(x,-5,6.11,6.12)
      if(roofed){
        for(const y of [.44,4.33]){
          const r=2.84-.33*y
          tube(SLATE,0x95978b,x,top+y,-5,r,r-.16,.24,8)
        }
        box(WOOD,iron,x,top+8.29,-5,.09,2.6,.09)
        tube(WOOD,0xb8a077,x,top+8.25,-5,.21,.08,.54)
      }else{
        tube(WOOD,0x373431,x,top+.15,-5,1.85,1.83,.08)
      }
      for(let j=0;j<8;j++){
        const a=(j+.5)*PI/4,dx=Math.sin(a),dz=Math.cos(a)
        const mount=(r:number,y:number,w:number,d:number,t:number,c:number,k=STONE)=>
          box(k,c,x+r*dx,y,-5+r*dz,w,d,t,0,a)
        mount(2.21,top-.9,.43,.98,.59,pale)
        if(!roofed&&rnd()<.77){
          const up=span(.69,1.49)
          mount(2.18,top+up*.5,1.01,up,.68,pick(stones))
          mount(2.18,top+up,1.08,.16,.79,ash)
        }
        if(j%2!==i%2)continue
        for(const y of [h*.52,top-3.18]){
          mount(2.02,y,.67,2.04,.18,0x282624,WOOD)
          mount(2.16,y-1.09,.95,.18,.39,ash)
          mount(2.13,y+1.07,.91,.29,.29,pale)
          if(rnd()<.18)mount(2.13,y,.29,1.57,.033,0xdd8141,GLOW)
        }
      }
      // Projecting buttresses and paired lancets along the side walls.
      for(let j=0;j<4;j++){
        const z=5.38-j*3.23,u=s*4.98
        box(STONE,pale,u,h*.43,z,.85,h*.96,.69,0,0,1.2,.36)
        box(STONE,ash,u,h*.91,z,1.08,.38,.84)
        if(j>2)continue
        const base=h*.38
        for(const q of both){
          const a=z-1.59+q*.5
          box(STONE,ash,u,base+1.52,a,.44,3.54,.97)
          box(WOOD,0x282620,u+s*.21,base+1.52,a,.21,3.21,.71)
          if(rnd()<.17)box(GLOW,0xad6536,u+s*.332,base+1.5,a,.051,2.99,.41)
          for(const d of both)box(STONE,pale,u+s*.19,base+3.46,a+d*.27,.15,.96,.29,d*.57,-PI/2)
        }
        box(STONE,pale,u,base-.17,z-1.6,.82,.22,2.44)
      }
      // Fragments of the old heraldic cloth still nailed to the outer wall.
      if((i===0||i===1||i===4)&&s===(i===0?-1:1)){
        const y=h-.49, z=-5.99
        box(WOOD,iron,2.83,y,z,2.49,.14,.27)
        for(let j=0;j<8;j++){
          const strip=(a:number,t:number)=>pt(1.92+a*.237,y-t,z-.23-.18*Math.sin(a*1.35+t*.89))
          const t=span(3.49,4.99)
          for(let l=0;l<3;l++)quad(WALL,j===0||j===7?0xcead79:0xb04c42,
            strip(j,l*t/3),strip(j+1,l*t/3),strip(j+1,(l+1)*t/3),strip(j,(l+1)*t/3),.81,1.24)
        }
      }
      // Creeper runs down corners, tending to the masonry and away from glass.
      detail=2
      for(let j=0;j<8;j++){
        const u=span(-3.9,3.9),length=span(.71,4.1)
        for(let k=0;k<23;k++){
          const t=k/23, a=u+Math.sin(k*.23)*.39+span(-.16,.16),b=h+.42-t*length
          const d=span(.13,.41), z=s*(6.13+span(.07,.22))
          quad(WALL,pick([0x778451,0x485933,0x896934,0x605641]),pt(a,b-d,z),pt(a+d,b,z),
            pt(a,b+d,z+.16),pt(a-d,b+.04,z),1.27,.41)
        }
      }
      detail=1
      for(let j=0;j<20;j++){
        const a=span(-5.3,5.3),b=s*span(6.11,8.52),r=span(.19,.89)
        box(STONE,pick(stones),a,foot(a,b)+r*.14,b,r,r*.79,r*.89,span(-.57,.32),span(-2,2))
      }
    }
    if(i%3===0){
      // A ragged tooth line in place of a level rim on the collapsed bays.
      for(const s of both)for(let j=0;j<10;j++){
        const z=j*1.13-5.06,y=h*.92
        const rise=.57+Math.max(0,3.64-j*.76)+span(-.21,.58)
        box(STONE,pick(stones),s*4.53,y+rise*.5-.25,z,.77,rise+.9,1.1)
        if(j<4||j>6){
          const run=span(1.5,4.67)
          box(WOOD,beams,s*(4.49-run*.3),y+rise+.4*run,z,run,.25,.23,-s*.928)
        }
      }
    }
    seed=old;detail=0
  }
  function relics(){
    const saved=seed;seed=1159454
    at(0,0);narthex(true)
    for(const s of both){
      at(s*8.46,12.88);streetLamp(-s,s>0)
      at(s*10.47,6.05);detail=1;orchard(s>0?10.33:12.41,3)
      at(s*10,33);detail=1;orchard(s>0?16.42:11.81,4)
      at(s*19,28)
      for(let j=0;j<4;j++){
        const x=span(-2.2,2.2),z=4.17*j,y=foot(x,z)
        detail=1
        box(STONE,pick(stones),x,y+.16,z,2.01,.71,2.96)
        box(STONE,0xd1c2ad,x,y+.51,z,2.18,.24,3.19)
        cross(x,y+.52,z-.99,span(1.41,2.37),.29,STONE,pick(stones),span(-.31,.31))
        contact(x,z,3.56,4.25)
      }
    }
    seed=saved;detail=0
  }
  function pressLoft(h:number,r:number){
    const saved=seed;seed=845974
    detail=1
    // Open louvres and copper weathercock over the fermentation room.
    const top=h+r
    tube(WOOD,0x92745e,0,top-3,0,2.4,1.98,3.54,8)
    tube(SLATE,0x989893,0,top+.41,0,2.89,1.86,.8,8)
    tube(WOOD,0x4c433c,0,top+.98,0,1.73,1.73,2.4,8)
    for(let i=0;i<8;i++){
      const a=i*PI/4
      box(WOOD,0xd1ad7b,Math.sin(a)*1.79,top+2.18,Math.cos(a)*1.79,.24,2.57,.24,0,a)
    }
    for(let j=0;j<4;j++)tube(WOOD,0xb79b80,0,top+1.39+.43*j,0,1.94,1.77,.16,8)
    tube(SLATE,0xac8670,0,top+3.26,0,2.83,.08,4.21,8)
    box(WOOD,iron,0,top+7.86,0,.088,2.21,.09)
    box(WOOD,iron,0,top+8.54,0,2.4,.079,.12)
    quad(WOOD,0xc3ac89,pt(-1.32,top+9,0),pt(-.37,top+8.56,0),pt(-1.32,top+8.07,0))
    blocker(0,0,3.87,3.87,top-2,top+5.33)
    const x=5.56,y=h+r*.32
    box(WALL,0xe4c498,x,(h+y)*.5,4.5,4.22,y-h+3.56,3.41,0,0,1.22,.58)
    for(const s of both){
      quad(SLATE,0xaaa59a,pt(x+s*2.85,y+1.52,7.19),pt(x+s*2.85,y+1.52,.68),pt(x,y+5.16,.68),pt(x,y+5.16,7.19))
      quad(WOOD,0xb4997a,pt(x+s*2.74,y+1.51,6.35),pt(x,y+1.5,6.35),pt(x,y+5.16,6.35))
      box(WOOD,0xb3946e,x+s*1.41,y+3.33,6.93,4.78,.22,.24,-s*.91)
      box(WOOD,beams,x+s*1.49,y-.23,6.44,.24,4.73,.27)
      box(WOOD,0x967555,x+s*.65,y+1.95,6.68,.14,1.73,.16,s*.68)
    }
    box(WOOD,iron,x,y-.41,6.26,2.63,3.34,.31)
    box(WOOD,0xc19d75,x,y+2.26,7.61,.31,.38,4.42)
    box(WOOD,iron,x,(y+4)*.5,9.37,.066,y+.47,.073)
    box(WOOD,beams,x,y-2.02,6.85,4.68,.27,2.36)
    // Timber loading gallery along the front, with open access to the cellar.
    for(let j=-2;j<=2;j++){
      const u=j*4.82
      for(const s of both){
        box(WOOD,0xbe9c74,u+s*2.22,4.41,6.18,.21,2.58,.26)
        box(WOOD,0xa18b69,u+s*1.64,4.26,6.2,.19,2.71,.19,-s*.45)
      }
    }
    seed=saved;detail=0
  }
  function wineryYard(){
    const saved=seed;seed=1268856
    at(0,0);detail=1
    for(let j=0;j<6;j++){
      const x=6.8+1.34*(j%3),z=10.63+1.46*Math.floor(j/3),y=foot(x,z)
      tube(WOOD,0xb38a5d,x,y,z,.56,.67,.78,10)
      tube(WOOD,0xb38a5d,x,y+.77,z,.67,.56,.78,10)
      for(const d of [.14,.59,.98,1.37])tube(WOOD,iron,x,y+d,z,d<.3||d>1.3?.61:.69,d<.3||d>1.3?.61:.69,.088,10)
      contact(x,z,2.2,2.21)
    }
    at(-7.3,14.54,-1.05);cart(0,0);contact(0,0,2.77,4.31)
    at(3.21,12.76,.46);cart(0,0);contact(0,0,2.77,4.31)
    for(const s of both){
      at(s*14.64,13);streetLamp(-s,true)
      at(s*32,15);detail=1;orchard(s>0?13.52:16.49)
      at(s*21,-16);detail=1;orchard(s>0?16.23:13.97)
      at(s*33,3);detail=1;orchard(9.7,3)
      at(s*35,18.86);fence(-9,0,22,true)
      at(s*22,17.42);fence(-7,0,13,true)
    }
    // Braced cooper’s shed and racks of drying staves.
    at(21,8,-PI/2);detail=1
    for(const j of [-6,-2,2,6]){
      box(WOOD,0xac8c6e,j,1.52,-6.91,.28,3.67,.31)
      box(WOOD,beams,j,2.83,-5.64,3.37,.24,.21,.23,-PI/2)
      box(WOOD,0xa28b68,j,2.03,-6.14,2.17,.23,.21,.69,-PI/2)
      if(j!==-2){
        box(WOOD,beams,j-2,1.3,-6.7,3.68,.12,.43)
        for(let l=0;l<7;l++)box(WOOD,0xa7957c,j-3.49+l*.49,1.5,-6.77,.41,2.55,.18,.1)
      }
    }
    quad(SLATE,0x9e7767,pt(-7,2.58,-7.41),pt(7,2.58,-7.41),pt(7,3.56,-3.85),pt(-7,3.56,-3.85))
    box(WOOD,beams,0,2.46,-7.39,14.14,.28,.19)
    seed=saved;detail=0
  }
  function grapevine(x:number,y:number,tint:number,h:number,a:number){
    const saved=seed;seed=Math.floor((ox+x)*1603+oz*3697)
    const leaf=pick([0x967443,0xb57846,0x80502e,0x8c853c,0x9d5529,0x774627,0xc6944e])
    const b=y+.54+h*.42
    box(WOOD,damp,x,y+.49,0,.096,1.21,.091,a)
    // Tangled stems on wires with patchy copper autumn leaves.
    for(let j=0;j<10;j++){
      const u=x-.79+j*.156,v=b+a*(u-x)+span(-.22,.34),z=span(-.34,.34)
      const r=span(.14,.41),d=span(.19,.44),l=span(-.3,.3)
      quad(WALL,j%3?leaf:tint,pt(u+l,v-d,z),pt(u+r,v,z+.26),pt(u,v+d,z),pt(u-r,v,z-.24),1.24,.39)
    }
    seed=saved
  }
  function abbey(){
    yard(147,263);church(true)
    for(const s of both){
      at(s*25,-4,PI/2);hut(27,10,2)
      at(s*20,13)
      for(let i=0;i<5;i++){
        box(STONE,0xc2bbb2,0,2.28,i*4.82,.81,5.72,.92)
        blocker(0,i*4.82,1,1,-1,5.24)
        if(i===4)continue
        const n=7
        for(let j=0;j<n;j++){
          const a=(j+.5)/n*PI
          box(STONE,0xd3cabb,0,4.44+2.42*Math.sin(a),i*4.82+2.41+2.42*Math.cos(a),.73,1.27,.92,a,-PI/2)
        }
      }
      box(STONE,0xc7c0b9,0,7,9.42,.84,.83,19.5)
      at(0,0)
      box(STONE,0xa9a6a4,s*33,.63,0,1.24,6.6,64)
    }
    cloister()
    flush()
  }
  function camp(){
    yard(1047,605)
    for(let i=0;i<10;i++){
      const a=i*PI/5,x=Math.sin(a)*18,z=Math.cos(a)*15
      at(x,z,a+PI)
      if(i%2===0){
        cart(0,0)
        box(WOOD,pick([0xb24e47,0x638d87,0x9b7758]),0,1.76,0,1.93,2.18,2.71)
        roof(0,2.83,0,2.34,3.57,.76,.31,0xc38963)
        pane(0,1.89,1.37,.76,.85,true)
      }else{
        roof(0,.15,0,5.47,5.41,3.21,1.02,pick([0xb8aa81,0xa87265,0xaf927a]),0,WALL)
        blocker(0,0,3.61,3.48,0,2.4)
      }
    }
    at(0,0)
    for(let i=0;i<12;i++){
      const t=i/6*PI
      box(STONE,0x9b9691,Math.sin(t)*1.12,.19,Math.cos(t)*1.12,.63,.36,.48,span(-.26,.24),t)
      box(WOOD,damp,0,.44,0,1.49,.18,.15,span(-.37,.43),rnd()*PI)
    }
    tube(GLOW,0xf3973f,0,.47,0,.49,.01,1.07,8)
    fires.push(pt(0,1.45,0));vents.push(pt(0,1.16,0))
    flush(1100)
  }
  function windmill(){
    yard(772,389)
    tube(STONE,0xd6c9b9,0,-3,0,5.13,3.77,18.42,20)
    tube(WOOD,beams,0,14.57,0,4.12,4.26,1.43,18)
    tube(SLATE,0x696460,0,15.95,0,4.78,.07,6.81,15)
    blocker(0,0,7.33,7.33,-3,19)
    door(0,4.58,.43)
    for(const i of both){
      pane(i*4.31,7,0,.96,1.7,false,i*PI/2)
      pane(0,10.25,i*4.17,.92,1.76,i===-1,i===-1?PI:0)
    }
    fence(-17,-9,33,true);cart(8,5);flush(3600)
    mill=new T.Group();mill.position.set(ox,oy+14.52,5.38+oz);scene.add(mill)
    at(-baseX,-baseZ,0,0)
    box(WOOD,damp,0,0,-1.03,1.08,1.18,3.02)
    for(let i=0;i<4;i++){
      const a=i*PI/2
      const blade=(x:number,y:number,w:number,h:number,m=WOOD,c=beams)=>{
        box(m,c,x*Math.cos(a)-y*Math.sin(a),y*Math.cos(a)+x*Math.sin(a),0,w,h,.14,a)
      }
      blade(0,5.74,.34,11.63)
      blade(1.71,7.18,.16,8.95)
      for(let j=0;j<16;j++)if(rnd()<.89)blade(.83,3.12+j*.544,2.35,.098)
      for(let j=0;j<3;j++)if(rnd()<.82)blade(.84,4.52+j*2.67,1.28,2.6,WALL,0xbdaf92)
    }
    flush(3600,mill)
  }
  function winery(){
    yard(193,460);hut(26,12,2,2)
    at(-22,-7,PI/2);hut(19,11,1,3)
    at(21,8,-PI/2);hut(15,9,1,3)
    for(let i=0;i<14;i++){
      at(-13+i*1.23,9+span(-1.3,1.3))
      tube(WOOD,beams,0,0,0,.55,.49,1.21,10)
      for(const q of [.14,1.01])tube(WOOD,iron,0,q,0,.57,.53,.065,10)
    }
    for(const s of both)for(let i=0;i<13;i++){
      const z=s*(22+4.66*i),r=Math.sqrt(84*84-z*z)
      at(-r,z)
      fence(0,0,2*r)
      detail=1
      for(let x=0;x<r*2;x+=1.51){
        const y=foot(x,0)
        grapevine(x,y,pick([0x70613a,0x695932,0x66613c,0x4c492a]),span(.39,.84),span(-.24,.22))
      }
    }
    wineryYard()
    flush(1700)
  }
  function yester(){
    yard(111,602)
    for(let i=0;i<15;i++){
      const a=i/15*2*PI
      at(Math.cos(a)*27,Math.sin(a)*27,-a)
      const h=span(3,8)
      box(STONE,pick(stones),0,h*.36,0,2,h*1.23,2.45,span(-.23,.23),span(-.31,.31))
      blocker(0,0,2,2,-1,h)
    }
    at(0,0)
    blocker(0,0,3.61,3.7,-2,14)
    // Twisted forks, tapering into fine twigs.
    function branch(p:V,dir:V,l:number,r:number,n:number){
      const q=p.clone().addScaledVector(dir,l),u=v().crossVectors(dir,v(.46,.13,.86)).normalize(),w=v().crossVectors(dir,u)
      const ring=(s:V,i:number,R:number)=>s.clone().addScaledVector(u,R*Math.sin(i/3*PI)).addScaledVector(w,R*Math.cos(i/3*PI))
      for(let i=0;i<6;i++)quad(WOOD,0x605347,ring(p,i,r),ring(p,i+1,r),ring(q,i+1,r*.61),ring(q,i,r*.61))
      if(n>0)for(let i=0;i<(n===5?5:2);i++)
        branch(q,dir.clone().add(v(span(-1,1),span(-.45,.42),span(-1,1))).normalize(),l*span(.61,.86),r*span(.44,.67),n-1)
    }
    branch(pt(0,-2,0),v(.08,1,-.12),10.02,2.49,5)
    flush()
  }
  // Berez. Uneven runs of fallen tiles expose the old trusses. The centre
  // aisle stays open and the two approaches of the low flight stay unroofed
  // wherever the original structure was already missing its roof.
  function drowned(i:number,h:number,tile:number,sag:number){
    const old=seed;seed=6581321+i*31313
    const naked=i%3===0
    const crest=h+3.13-sag,dy=crest-h
    const aged=[0x6d6354,0x897768,0x564f45,0x657659,0x897451]
    const axis=pick(both)
    if(!naked){
      box(WOOD,damp,0,crest,0,8.98,.23,.26,.021)
    }
    for(const s of both){
      // Missing sections share an edge with their neighbours. A shallow
      // asymmetry across the two slopes keeps the ridge from looking straight.
      const sheet=(j:number,t:number)=>pt((j-7)*.733,h+dy*t+.117*Math.cos(j*.81+i)*t
        -.18*Math.sin(t*PI),s*6.43*(1-t))
      const hole=span(3,10)
      for(let j=0;j<=14;j++){
        const x=(j-7)*.733
        if(!naked&&j<14){
          const eaten=Math.abs(j-hole)<2.5?span(.13,.41):span(.92,1)
          const base=eaten<.5?span(.01,.11):0
          quad(SLATE,tile,sheet(j,base),sheet(j+1,base),sheet(j+1,eaten),sheet(j,eaten),.94,.52)
          if(eaten<.53)quad(SLATE,tile,sheet(j,.77),sheet(j+1,.77),sheet(j+1,1),sheet(j,1),.92,.61)
        }
        if(naked&&j!==1&&j!==13)continue
        const reach=naked?span(.22,.88):span(.94,1)
        const length=Math.hypot(6.43,dy)*reach
        box(WOOD,pick(aged),x,h+dy*reach*.5-.089,s*6.43*(1-.5*reach),
          length,.17,.181,-s*Math.atan2(dy,6.43),-PI/2)
      }
      detail=1
      if(!naked)box(WOOD,damp,0,h-.09,s*6.39,10.43,.17,.22,span(-.024,.021))
      for(const q of both){
        const x=q*3.13,z=s*5.96
        if(h>1.91){
          box(WOOD,iron,x,h-.81,z,1.18,1.03,.12)
          for(const j of both)box(WOOD,pick(aged),x+j*.57,h-.81,z+.1*s,.159,1.25,.17)
          box(WOOD,pick(aged),x,h-1.42,z+.1*s,1.56,.156,.39,.015)
          box(WOOD,beams,x,h-.75,z+.19*s,1.45,.19,.072,span(-.77,.57))
        }
        box(WOOD,damp,q*1.72,h*.42,z,.199,h+.29,.3,span(-.12,.11))
      }
      for(let j=0;j<12;j++){
        const x=pick(both)*span(1.91,4.49),top=h+span(-.67,.29),z=s*span(5.96,6.27)
        const skew=span(-.19,.33)
        box(WOOD,pick(aged),x,top*.48,z,.18,top+.7,.15,skew,span(-.23,.23),1.2,.25)
      }
      for(let j=0;j<10;j++){
        const z=4.96-j*1.08,x=s*4.77
        box(WOOD,pick(aged),x,h*.5,z,.29,h+span(.2,1.11),.26,span(-.13,.14))
        if(j%3===0)box(WOOD,beams,x+s*.16,h*.43,z,2.77,.22,.21,span(-.77,.61),-PI/2)
      }
      detail=2
      // Clumps of autumn ivy cling to the broken lip of the eaves.
      for(let j=0;j<11;j++){
        const x=span(-4.18,4.18),n=span(3,11)
        if(naked&&Math.abs(x)<2)continue
        for(let l=0;l<n;l++){
          const y=h+.054-l*.137,u=x+span(-.19,.19),z=s*span(6.27,6.55),r=span(.08,.27)
          quad(WALL,pick([0x6b7947,0x51582c,0x88793e]),pt(u,y-r,z),pt(u+r,y,z),
            pt(u,y+r,z-s*.07),pt(u-r,y+.05,z),1.15,.42)
        }
      }
      detail=0
    }
    if(i!==2&&i!==10&&i%4!==3){
      // The stone flue survives the collapsed boards.
      const x=axis*3.74,top=h+span(2.89,4.97)
      box(STONE,0xaa9686,x,top*.5,1.46,1.32,top,1.13,.037,0,1.13,.38)
      blocker(x-top*.018,1.46,1.49,1.24,0,top+.19)
      for(const q of both)box(STONE,0x948270,x-top*.037,top-.24+.19*q,1.46,1.57,.14,1.37)
      for(let j=0;j<4;j++)box(STONE,pick(stones),x-top*.037+(j-1.5)*.331,top+.054,1.86,.31,span(.14,.46),.32,span(-.11,.16))
    }
    seed=old;detail=0
  }
  function arcade(i:number,h:number){
    const old=seed;seed=44823+i*4731
    detail=1
    for(const s of both){
      const base=h-2.27
      arch(s*5.99,base,1.716,1.64,.52,.33,s)
      for(const q of both){
        const z=s*6.124
        box(STONE,0xcac1ae,q*1.982,base*.5,z,.516,base,.57,0,0,.98,.46)
        blocker(q*1.982,z,.56,.58,0,base+.14)
        for(const y of [.36,.81,base-.28,base])box(STONE,pick(stones),q*1.982,y,z,.77,.24,.82)
        box(STONE,0xcdc0ae,q*1.982,base-.16,z,.965,.16,.996)
        const count=Math.floor(base/.59)
        for(let j=0;j<count;j++){
          box(STONE,pick(stones),q*1.982,(j+.46)*base/count,z,.544,base/count-.033,.621,span(-.023,.025))
        }
      }
      // Shallow cornice and chipped voussoirs allow the central opening
      // to read as a passage from the opposite end of the courtyard.
      for(let j=0;j<13;j++){
        const x=(j-6)*.699
        if(i%3===0&&Math.abs(j-5)<2)continue
        box(STONE,pick(stones),x,h+.72,s*6.025,.68,span(.202,.47),.54,span(-.11,.13))
        if(j%2===0)box(STONE,pick(stones),x,h+.41,s*6.092,.31,.52,.47)
      }
    }
    seed=old;detail=0
  }
  // Only the west front and the timber bell chamber still stand. The old
  // floor has flooded and a few individual boards clear the waterline.
  function sunkenBelfry(){
    const old=seed;seed=387647
    at(21,3,-1.73,94.46)
    const ash=0xc4b49f,cap=0xa89782,oak=0x9a8162
    lean=.091
    for(const s of both){
      const x=s*2.01
      box(STONE,ash,x,1.31,1.83,1.49,6.37,1.55,0,0,.98,.12)
      blocker(x,1.83,1.53,1.55,-1.9,4.59)
      for(const y of [.24,1.77,3.98])box(STONE,cap,x,y,1.87,1.68,.22,1.67)
      box(STONE,ash,x,1.12,-1.65,1.34,6.79,1.37,0,0,.94,.13)
      blocker(x,-1.65,1.38,1.38,-1.94,4.44)
      for(let j=0;j<12;j++){
        const h=span(.23,1.27)+Math.max(0,2.77-j*.48),z=-2.51-.617*j
        box(STONE,pick(stones),s*2.39,(h-1.42)*.5,z,.84,h+1.42,.66,span(-.11,.12),0,.87,.21)
        blocker(s*2.39,z,.84,.64,-1.29,h)
      }
    }
    arch(2.61,1.76,1.28,1.71,.42,.29,1)
    box(STONE,ash,0,4.02,1.86,5.51,1.07,1.46)
    box(STONE,ash,0,4.06,-1.62,5.19,.96,1.49)
    box(WOOD,damp,0,4.71,0,6.19,.49,5.34)
    blocker(0,0,5.62,4.86,3.58,5)
    for(const s of both){
      for(const q of both){
        box(WOOD,oak,s*2.29,6.03,q*1.94,.37,2.92,.34)
        blocker(s*2.29,q*1.94,.42,.41,4.59,7.49)
        box(WOOD,beams,s*1.63,6.69,q*1.94,.19,1.78,.23,s*.89)
        box(WOOD,beams,s*2.29,5.54,q*1.33,.23,1.71,.19,s*q*.74,-PI/2)
      }
      box(WOOD,damp,0,7.23,s*1.96,5.47,.38,.38)
      box(WOOD,oak,s*2.28,7.19,0,.32,.38,4.67)
      // A broken cap, with part of one slope stripped down to the rafters.
      const tip=pt(0,10.81,0)
      if(s>0)quad(SLATE,0x94897d,pt(-3,7.31,2.51),pt(3,7.31,2.51),tip)
      quad(SLATE,0x7d8378,pt(s*3,7.31,2.51),pt(s*3,7.31,s>0?-2.51:-.24),tip)
      box(WOOD,damp,s*1.5,9.04,0,4.89,.23,.27,-s*.868)
      box(WOOD,damp,0,9.04,s*1.25,4.57,.23,.21,-s*.95,-PI/2)
    }
    blocker(0,0,5.47,4.61,7.07,8.29)
    blocker(0,0,3.54,2.96,8.29,9.52)
    blocker(0,0,1.58,1.37,9.52,10.8)
    cross(0,10.27,0,2.04,.156,WOOD,0x735947,-.24)
    box(WOOD,beams,0,7.12,0,.34,.36,4.78)
    tube(WOOD,0x796a49,0,5.74,0,.752,.46,.39,12)
    tube(WOOD,0x91815b,0,6.11,0,.48,.32,.72,12)
    tube(WOOD,0xb7a06b,0,5.72,0,.784,.737,.09,12)
    tube(WOOD,iron,0,5.47,0,.117,.127,1.71)
    blocker(0,0,1.26,1.14,5.56,7.28)
    detail=1
    blocker(0,5.91,2.32,6.77,-.22,.19)
    for(const s of both){
      box(WOOD,beams,s*.96,-.12,5.91,.29,.25,6.77)
      for(let j=0;j<4;j++){
        const z=2.92+j*1.94,h=span(.31,1.12)
        box(WOOD,damp,s*1.18,(h-1.77)*.5,z,.24,h+1.77,.23,span(-.17,.23))
      }
    }
    for(let j=0;j<23;j++){
      if(j===13||j===17||j===21)continue
      const z=2.68+j*.295
      box(WOOD,pick([oak,beams,damp]),span(-.13,.14),.17-.011*j,z,span(2.13,2.49),.145,.27,span(-.058,.064),span(-.048,.047))
    }
    for(let j=0;j<38;j++){
      const s=pick(both),x=s*span(1.76,4.54),z=span(-9.46,4.16),r=span(.41,.94)
      box(STONE,pick(stones),x,foot(x,z)+r*.14,z,r,r*.79,r*.89,span(-.74,.61),span(-2,2))
    }
    for(let j=0;j<22;j++){
      const x=span(-2.87,2.87),len=span(.22,1.94)
      for(let l=0;l<len;l+=.176){
        const y=4.94-l,u=x+span(-.16,.16),z=span(2.94,3.12),r=span(.12,.27)
        quad(WALL,pick([0x657747,0x493d28,0x777535]),pt(u,y-r,z),pt(u+r,y,z),
          pt(u,y+r,z-.106),pt(u-r,y+.05,z),1.24,.34)
      }
    }
    seed=old;detail=0;lean=0
  }
  function ruin(swamp:boolean){
    yard(swamp?544:497,swamp?525:445)
    const n=swamp?16:6
    for(let i=0;i<n;i++){
      const a=i/n*2*PI,r=swamp?span(42,72):25
      at(Math.sin(a)*r,Math.cos(a)*r,a+PI)
      const h=swamp?span(1.1,3.34):span(6,14),m=swamp?WOOD:STONE,c=swamp?beams:0xb7b2ae
      for(const s of both){
        box(m,c,s*4.53,h*.42,0,.62,h+1.4,11.77,span(-.058,.033))
        blocker(s*4.53,0,.61,11.71,-1,h)
        for(const q of both){
          box(m,c,s*3,h*.39,q*5.61,2.69,h+.69,.67)
          blocker(s*3,q*5.61,2.69,.67,-.4,h*.89+.35)
        }
        if(!swamp){
          box(STONE,c,0,h+.14,s*5.62,9.76,1.51,.88)
          blocker(0,s*5.62,9.76,.88,h-.615,h+.9)
        }
      }
      const tile=i%3!==0?pick(slates):slates[0],sag=i%3!==0?span(.7,1.32):1.13
      if(swamp){
        drowned(i,h,tile,sag)
        fence(-7,10,16,true)
      } else {
        if(i%3!==0)roof(0,h,0,10.56,13.07,7,2.1,tile,sag)
        arcade(i,h)
        const roofed=both.map(()=>rnd()<.6)
        for(const s of both){
          tube(STONE,c,s*5,-3,-5,2.22,2.17,h+8,8)
          if(roofed[s<0?0:1])tube(SLATE,0x6a6965,s*5,h+5,-5,2.76,.05,8.2,8)
        }
        knightWing(i,h,roofed[0],roofed[1])
      }
    }
    if(swamp)sunkenBelfry()
    else{
      at(0,0);church()
      at(-6,4);cross(0,0,0,4.21,.51,STONE,0xbfb8ab)
      relics()
    }
    flush()
  }
  function dock(){
    yard(612,291);at(0,0,0,119.7)
    for(let i=0;i<82;i++){
      const z=-i*.485
      box(WOOD,pick([0x8e8477,beams,damp]),0,Math.max(0,1.63+z*.125),z,4+span(-.14,.28),.19,.47,span(-.012,.013))
      if(i%10===0)for(const s of both)box(WOOD,damp,s*1.76,-1.64,z,.26,5.08+Math.max(0,3.2+z*.25),.28)
    }
    blocker(0,-26,3.97,27,-.7,.16)
    flush(1300)
  }
  function temple(){
    yard(587,908)
    at(0,17,PI)
    box(STONE,0x7d7772,0,9,-14,61,34,16)
    blocker(0,-14,61,16,-7,26)
    box(STONE,0x777269,0,22.07,0,55,7.7,18)
    blocker(0,0,55,18,18,26)
    for(const s of both){
      box(STONE,0x9b9587,s*16.1,5.42,-3,20,28.2,9)
      blocker(s*16,-3,20,9,-7,20)
      for(let i=0;i<4;i++){
        const x=s*(6.85+i*5.37)
        tube(STONE,0xbbb5b2,x,-1,6,1.6,1.24,19.67,8)
        blocker(x,6,3,3,-2,19)
        for(const y of [2.28,17.42])box(STONE,0x888481,x,y,6,3.9,1.42,3.9)
      }
      box(GLOW,0x99531f,s*4.74,7.81,-5.66,.35,14,.91)
    }
    for(let i=0;i<16;i++)box(STONE,0xb3b4b2,0,-3-i*.156,11+i*.84,48+1.2*i,9,1.52)
    for(let i=0;i<5;i++){
      box(STONE,0xb7b5b0,0,18.3+i*.46,9.28+i*.11,55+i*.28,.28,.8+i*.24)
      box(STONE,0xccc8be,0,24.6+i*.44,9.2+i*.2,55+i*.33,.28,.81+i*.16)
    }
    for(let i=-21;i<=21;i++){
      const n=Math.abs(i)
      box(STONE,0xa2957c,i*1.25,22.53,9.49,1.12,3,.99)
      box(STONE,0xb4a787,i*1.25,22.26,10.06,.87,.87,.48,PI/4)
      if(n%4===0)box(GLOW,0x935720,i*1.25,22.26,10.33,.35,.35,.16,PI/4)
    }
    for(const s of both){
     box(STONE,0xcac1ae,s*4.68,8.48,-4.3,1,16.9,1.9)
     box(GLOW,0x985e2f,s*4.56,8.48,-3.3,.22,16.88,.18)
     for(let i=0;i<4;i++){
       const x=s*(6.85+i*5.37)
       for(let j=0;j<21;j++)tube(STONE,0xb5b0a7,x,3+j*.656,6,1.61-j*.013,1.62-j*.013,.136,12)
     }
    }
    flush(2800)
  }
  camp();windmill();town(true);town(false);abbey();winery();yester();ruin(false);ruin(true);dock();temple()
  gates(910,442,.56);mountainPass();lakeTower();yards()
  gateClimbingVines(1428,540,PI/2);gateClimbingVines(910,442,.56)

  streetLife()
  pool.clear()
  for(const item of signPivot.children)fadeBand((item as T.Mesh<T.BufferGeometry,T.Material>).material,320,520)
  lantern.material.transparent=true;lantern.material.depthWrite=false
  // One camera-facing, instanced batch for chimney draughts and the Tser fire.
  const mist=new T.MeshBasicMaterial({map:falloff(true),color:0xbab9b4,opacity:.095,transparent:true,depthWrite:false})
  const smoke=new T.InstancedMesh(new T.PlaneGeometry(1,1),mist,vents.length*13)
  smoke.frustumCulled=false;scene.add(smoke)
  // The lens scatter is attenuated by depth. The actual glass remains a
  // separate silhouette, visible to the pilot even when approaching a post.
  const gleam=new T.MeshBasicMaterial({map:falloff(true),color:0xfd8334,transparent:true,
      blending:T.AdditiveBlending,opacity:.32,depthWrite:false,side:T.DoubleSide})
  const glints=new T.InstancedMesh(new T.PlaneGeometry(1,1),gleam,lamps.length)
  glints.frustumCulled=false;scene.add(glints)
  fadeBand(gleam,244,385);fadeBand(mist,476,740)
  const streetGlow=new T.PointLight(0xff9242,0,9,2)
  scene.add(streetGlow)
  const toward=v()
  const puppet=new T.Object3D()
  const fire=new T.PointLight(0xff8731,48,13,2);fire.position.copy(fires[0]);scene.add(fire)
  return (f:Frame)=>{
    const p=f.camera.position
    for(const {obj,x,y,z,cut} of districts)obj.visible=(p.x-x)**2+(p.y-y)**2+(p.z-z)**2<cut*cut
    mill.visible=mill.position.distanceToSquared(p)<4070*4070
    mill.rotation.z=-f.time*.234+Math.sin(.36*f.time)*.063
    const twilight=1-T.MathUtils.smoothstep(Math.sin((f.hour-6)*PI/12),-.02,.53)
    glassDay.value=.06+.94*T.MathUtils.smoothstep(Math.sin((f.hour-6)*PI/12),-.18,.28)
    const lampPower=.67+.72*twilight+.16*f.rain
    const warmth=lampPower*(1+Math.sin(f.time*3.41)*.04)
    gleam.opacity=.31*lampPower
    glow.color.setRGB(1.53*warmth,1.16*warmth,.99*warmth)
    const d=p.distanceTo(lantern.position)
    const flicker=1+.09*Math.sin(f.time*8.74)+.077*Math.cos(f.time*14.23)
    // The occupant snuffs the window lamp as the drone approaches. Let its
    // spill fade with the glass rather than snapping off a whole wall.
    const lit=T.MathUtils.smoothstep(d,28,33)*(1-T.MathUtils.smoothstep(d,325,366))
    lantern.material.opacity=lit*Math.min(1,lampPower);lantern.visible=lit>0
    signPivot.visible=signPivot.position.distanceToSquared(p)<524*524
    signPivot.rotation.z=(.026+f.wind*.29)*Math.sin(f.time*2.7+.3*Math.sin(f.time))
    if(d<370){
      fire.position.copy(lantern.position);fire.position.x+=1.19
      fire.intensity=19*flicker*lit*lampPower
    }else{
      fire.position.copy(fires[0]);fire.intensity=47*flicker*T.MathUtils.smoothstep(d,370,418)
    }
    for(const {mat,loss} of rainSurfaces)mat.roughness=.91-f.rain*loss
    let count=0
    puppet.quaternion.copy(f.camera.quaternion)
    let nearest=144,light=0
    for(let i=0;i<lamps.length;i++){
      const point=lamps[i]
      toward.subVectors(p,point)
      const dist=toward.length()
      if(dist>392)continue
      if(dist<nearest){streetGlow.position.copy(point);nearest=dist}
      puppet.position.copy(point).addScaledVector(toward,Math.min(.33,.51/(dist+.01)))
      puppet.scale.setScalar((1.8+Math.min(dist,112)*.027)*(.96+.047*Math.sin(f.time*3.23+i)))
      puppet.updateMatrix()
      glints.setMatrixAt(light++,puppet.matrix)
    }
    streetGlow.intensity=18*lampPower*flicker*(1-T.MathUtils.smoothstep(nearest,7,10))
    glints.count=light;glints.visible=!!light
    if(light)glints.instanceMatrix.needsUpdate=true
    for(let i=0;i<vents.length;i++){
      const source=vents[i]
      if(p.distanceToSquared(source)>801*801)continue
      for(let j=0;j<13;j++){
        const t=(f.time*(.064+.019*Math.cos(i*13.4))+i*.119+j/13)%1
        puppet.position.copy(source)
        puppet.position.y+=t*(14+5*Math.sin(i*3.2))
        puppet.position.x+=t*t*(6+21*f.wind)+.59*Math.sin(t*9.3+f.time*.66+i*.8)
        puppet.position.z+=t*(1+1.79*Math.sin(t*7.7+f.time*.71+i*4.83))
        puppet.scale.setScalar((1.33+11*t)*Math.min(1,(1-t)*3.3,t*26))
        puppet.updateMatrix()
        smoke.setMatrixAt(count++,puppet.matrix)
      }
    }
    smoke.count=count;smoke.visible=count>0
    if(count)smoke.instanceMatrix.needsUpdate=true
  }
}
