import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { X,Z,solid } from './geo'

// u,v, elevation, run in plan view, half length, clear half arch, arc height, foot level
const viaducts=[
 [1348,613,44,1,.04,39,13,5.3,30],
 [1158.6,664.3,25,10,-16,34,14,6,9],
 [938.3,550.7,105.3,10,-14,44,19,14,37],
 [547,344,152,16,-7,42,19,16,104],
 [306.8,323.5,207.6,10,16,44,18,14,133],
 [409,734.2,490,1,-.04,99,44,37,44]
]

export function crossings(scene:T.Scene){
  const albedo=new T.TextureLoader().load('./village/old_stone_wall.webp')
  albedo.wrapS=albedo.wrapT=T.RepeatWrapping
  albedo.colorSpace=T.SRGBColorSpace
  const grit=new T.TextureLoader().load('./village/old_stone_wall-n.webp')
  grit.wrapS=grit.wrapT=T.RepeatWrapping
  const material=new T.MeshStandardMaterial({map:albedo,normalMap:grit,normalScale:new T.Vector2(.87,.87),roughness:.71,color:0xb5b7b2,side:T.DoubleSide,vertexColors:true})
  const lit=new T.MeshBasicMaterial({color:new T.Color(2.2,.89,.24)})
  const metal=new T.MeshStandardMaterial({color:0x211c14,roughness:.53,metalness:.65})
  const ivy=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  let seed=5526
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  for(const [u,v,top,dx,dz,length,w,rise,base] of viaducts){
    const x=X(u),z=Z(v),yaw=-Math.atan2(dz,dx)
    const parts:T.BufferGeometry[]=[]
    function addBox(cx:number,y:number,cz:number,width:number,h:number,depth:number,collides=false){
      const shape=new T.BoxGeometry(width,h,depth)
      const normal=shape.getAttribute('normal'),uv=shape.getAttribute('uv')
      for(let j=0;j<uv.count;j++){
        uv.setXY(j,uv.getX(j)*(normal.getX(j)?depth:width)/3,
          uv.getY(j)*(normal.getY(j)?depth:h)/3)
      }
      parts.push(shape.translate(cx,y,cz))
      if(collides)solid(x+Math.cos(yaw)*cx+Math.sin(yaw)*cz,z-Math.sin(yaw)*cx+Math.cos(yaw)*cz,
        width/2,depth/2,top+y-h/2,top+y+h/2,yaw)
    }
    const girder=new T.Shape()
    girder.moveTo(-w,-.86)
    for(let i=0;i<=36;i++){
      const a=i/36*Math.PI
      girder.lineTo(-Math.cos(a)*w,-1-rise+Math.sin(a)*rise)
    }
    girder.lineTo(w,-.86)
    girder.closePath()
    const arch=new T.ExtrudeGeometry(girder,{depth:7.6,bevelEnabled:false})
    const pos=arch.getAttribute('position'),uv=arch.getAttribute('uv')
    for(let j=0;j<uv.count;j++){
      const k=arch.getAttribute('normal').getZ(j)
      uv.setXY(j,(pos.getX(j)+pos.getY(j)*(k===0?.85:0))/3.1,(k===0?pos.getZ(j):pos.getY(j))/3.1)
    }
    parts.push(arch.translate(0,0,-3.8))
    addBox(0,-.415,0,2*length,.94,7.88,true)
    for(const s of [-1,1]){
      addBox(s*(w+length)*.5,-(top-base)/2,0,length-w,top-base,7.74,true)
      addBox(s*(w+1.23),-(top-base)/2,0,2.4,top-base,9.33)
      addBox(s*(w+1.23),-1.6,0,2.72,.52,9.75)
      addBox(0,.41,s*3.72,2*length,.87,.42,true)
      addBox(0,.92,s*3.72,2*length,.16,.55)
      for(let i=-length+1;i<length;i+=6.3){
        addBox(i,.62,s*3.72,.81,1.31,.78)
        addBox(i,1.31,s*3.72,.89,.16,.87)
      }
      for(let k=0;k<24;k++){
        const a=(k+.5)*Math.PI/24
        const block=new T.BoxGeometry(Math.hypot(w*Math.sin(a),rise*Math.cos(a))*Math.PI/24*.98,1.1,.29)
        block.rotateZ(Math.atan2(rise*Math.cos(a),Math.abs(w*Math.sin(a))))
        block.translate(-(w+.48)*Math.cos(a),-1-rise+(rise+.51)*Math.sin(a),3.84*s)
        parts.push(block)
      }
    }
    // The string course and the voussoirs follow the load line of the arch.
    for(const s of [-1,1]){
      addBox(0,-.041,s*3.93,length*2,.19,.28)
      addBox(0,-.213,s*3.95,length*2,.072,.16)
      for(const q of [-1,1]){
        const mid=q*(w+1.23)
        for(let i=0;i<5;i++){
          addBox(mid,1.31+i*.144,s*3.72,1.71-i*.182,.149,1.73-i*.163)
        }
        addBox(mid,2.44,s*3.72,.77,1.2,.78)
        addBox(mid,3.11,s*3.72,.9,.16,.9)
        for(let i=0;i<8;i++){
          const d=.788-.093*i
          addBox(mid,3.23+i*.153,s*3.72,d,.163,d)
        }
        addBox(mid,-.62,s*4.44,2.73,.19,.75)
        addBox(mid,-2.16,s*4.53,2.54,.12,.41)
        if(u===1348||u===938.3){
          const lamp=new T.Group()
          const metalBits:T.BufferGeometry[]=[]
          for(const d of [-1,1])for(const e of [-1,1]){
             metalBits.push(new T.BoxGeometry(.046,.767,.046).translate(d*.187,0,e*.187))
          }
          for(const d of [-1,1])metalBits.push(new T.BoxGeometry(.49,.067,.49).translate(0,d*.382,0))
          metalBits.push(new T.BoxGeometry(.083,.61,.09).translate(0,0,0))
          metalBits.push(new T.BoxGeometry(.13,.135,.65).translate(0,.35,-s*.44))
          lamp.add(new T.Mesh(mergeGeometries(metalBits),metal))
          const pane=new T.Mesh(new T.BoxGeometry(.341,.694,.341),lit)
          lamp.add(pane)
          lamp.position.set(mid,top+2.42,s*4.49).applyAxisAngle(new T.Vector3(0,1,0),yaw)
          lamp.position.x+=x;lamp.position.z+=z
          lamp.rotation.y=yaw
          scene.add(lamp)
        }
      }
      addBox(0,-.61,s*3.965,1.04,1.1,.42)
      addBox(0,-.45,s*4.18,.084,.56,.11)
      addBox(0,-.34,s*4.18,.43,.09,.11)
      // Creeper tendrils, with angled pairs of overlapping leaves.
      if(top<400){
        const pts:number[]=[],rgb:number[]=[]
        for(let l=0;l<27;l++){
          const sign=rand()>.5?1:-1
          const center=sign*(w*.55+rand()*.63*w)
          const strength=.63+2*rand()
          for(let m=0;m<8;m++){
            let a=center+rand()*2-1,b=1+rand()*.3
            const extent=strength*(.22+rand()*.95)
            for(let k=0;k<extent*13;k++){
              const shade=.56+.57*rand()
              const radius=(.071+rand()*.108)*(1.-k*.032/extent)
              b-=.073
              a+=(rand()-.5)*.136
              const d=a+(k%2?1:-1)*.067
              const f=s*((Math.abs(Math.abs(d)-(w+1.23))<1.48?4.94:4.14)+rand()*.22)
              const bounce=(rand()-.5)*radius
              pts.push(d-radius,b,f,d+radius,b+bounce,f,d+bounce,b-1.6*radius,f+s*.077)
              rgb.push(.09*shade,.13*shade,.036*shade,.063*shade,.084*shade,.028*shade,.032*shade,.053*shade,.014*shade)
            }
          }
        }
        const leaf=new T.BufferGeometry()
        leaf.setAttribute('position',new T.Float32BufferAttribute(pts,3))
        leaf.setAttribute('color',new T.Float32BufferAttribute(rgb,3));leaf.computeVertexNormals()
        const vines=new T.Mesh(leaf,ivy)
        vines.position.set(x,top,z);vines.rotation.y=yaw
        vines.receiveShadow=true
        scene.add(vines)
      }
    }
    const ready=parts.map(g=>g.index?g.toNonIndexed():g)
    for(const g of ready){
      const ps=g.getAttribute('position'),rgba=[]
      const tone=.65+.66*rand()
      for(let j=0;j<ps.count;j++){
        const depth=Math.max(0,-ps.getY(j))
        const ao=1.-.49*Math.exp(-Math.abs(depth-1.1)*.54)
        const damp=.94-.27*Math.min(1,depth*.18)
        rgba.push(tone*damp*ao,tone*(damp+.036)*ao,tone*damp*.925*ao)
      }
      g.setAttribute('color',new T.Float32BufferAttribute(rgba,3))
    }
    const mesh=new T.Mesh(mergeGeometries(ready),material)
    mesh.position.set(x,top,z); mesh.rotation.y=yaw
    mesh.castShadow=mesh.receiveShadow=true
    mesh.name='Stone bridge'
    scene.add(mesh)
  }
}
