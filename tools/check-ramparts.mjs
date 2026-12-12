/** Check both new curtain walls in physical metres, without a renderer. */
import * as T from 'three'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const sources=new URL('../src/',import.meta.url).href
registerHooks({
  resolve(id,context,next) {
    if(context.parentURL?.startsWith(sources)&&/^\.\/[\w-]+$/.test(id))id+='.ts'
    return next(id,context)
  }
})
const { X,Z,collide }=await import('../src/geo.ts')
const { height,soil }=await import('../src/topography.ts')
const { rampartRuns,rampartClearing,ramparts }=await import('../src/ramparts.ts')
const scene=new T.Scene(),camera=new T.PerspectiveCamera(61,16/9,.16,12500)
const save=T.TextureLoader.prototype.load
let update
try{
  T.TextureLoader.prototype.load=()=>new T.Texture()
  update=ramparts(scene)
}finally{
  T.TextureLoader.prototype.load=save
}

const east=X(1428),road=Z(540),probe=new T.Vector3()
let tris=0,bytes=0
for(const m of scene.children){
  const g=m.geometry
  tris+=g.index.count/3
  bytes+=g.index.array.byteLength
  for(const a of Object.values(g.attributes)){
    bytes+=a.array.byteLength
    assert.ok(a.array.every(Number.isFinite))
  }
  assert.ok(g.index.array.every(v=>v<g.attributes.position.count))
  assert.ok(g.boundingSphere.radius>0)
}
console.log('Rampart geometry:',scene.children.length,'batches,',tris,'triangles,',(bytes/1048576).toFixed(2),'MiB')
let samples=0
for(const [direction,path] of rampartRuns.entries()){
  let length=0,shore=Infinity
  assert.ok(Math.abs(path[0].z-road)<10)
  assert.equal(path[0].x,east)
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i]
    const len=Math.hypot(a.x-b.x,a.z-b.z)
    length+=len
    const count=Math.ceil(len*2)
    for(let j=0;j<=count;j++){
      const u=j/count
      const x=a.x+u*(b.x-a.x),z=a.z+u*(b.z-a.z),h=height(x,z)
      shore=Math.min(shore,soil.stream)
      assert.ok(soil.road>4)
      assert.ok(rampartClearing(x,z),'Tree clipping through rampart')
      assert.ok(collide(probe.set(x,h+2,z),.35),'Unexpected breach at '+x+' / '+z)
      assert.ok(!collide(probe.set(x,h+40,z),.35),'Invisible wall above the towers')
      samples++
    }
  }
  assert.ok(length>975&&length<1025)
  assert.ok(shore>8)
  console.log(direction?'South':'North',length.toFixed(1),'m, clearance from water ≥',shore.toFixed(1),'m')
}
for(let x=east-90;x<east+90;x+=.5){
  const y=height(x,road)+2
  for(let z=road-4;z<=road+4;z++)assert.ok(!collide(probe.set(x,y,z),.35))
}
camera.position.set(X(1433.6),65.6,road)
camera.lookAt(east,68,road)
camera.updateMatrixWorld()
update({camera,rain:0,time:0})
const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
const visible=scene.children.filter(m=>m.visible&&frustum.intersectsObject(m))
assert.ok(visible.length>0)
console.log(samples,'wall samples. Visible from gate approach:',visible.length,'batches,',
  visible.reduce((n,m)=>n+m.geometry.index.count/3,0),'triangles')
camera.position.set(X(617),135,Z(316))
update({camera,rain:.91,time:53})
assert.ok(scene.children.every(m=>!m.visible))
