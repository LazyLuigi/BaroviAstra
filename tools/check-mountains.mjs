/**
 * Exercise the production grids, including the actual index buffers and
 * the parent targets consumed by the shader. No browser or GPU needed.
 * node tools/check-mountains.mjs (Node 22.18+)
 */
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import * as T from 'three'

const sources = new URL('../src/', import.meta.url).href
registerHooks({
  resolve(id, context, next) {
    if (context.parentURL?.startsWith(sources) && /^\.\/[\w-]+$/.test(id)) id += '.ts'
    return next(id, context)
  }
})
const { terrainClip, height } = await import('../src/land.ts')
const { alpine } = await import('../src/alpine.ts')
const { X, Z } = await import('../src/geo.ts')

const camera=new T.PerspectiveCamera(67,16/9,.16,12500),scene=new T.Scene()
const load=T.TextureLoader.prototype.load
let terrain
const summit=new T.Scene()
try {
  T.TextureLoader.prototype.load=()=>new T.Texture()
  terrain=terrainClip(scene)
  alpine(summit)
} finally {
  T.TextureLoader.prototype.load=load
}
// A second, camera-relative surface once enclosed each peak. The rocks
// outside the temple stay still while traversing the range.
summit.traverse(m=>{
  if(!m.isMesh)return
  assert.ok(!m.geometry.hasAttribute('bedrock'))
  const shader={...T.ShaderLib.lambert,uniforms:{}}
  m.material.onBeforeCompile(shader)
  assert.ok(!shader.vertexShader.includes('cameraPosition'),'Moving summit shell')
})
const meshes=scene.children[0].children.slice().reverse()
assert.equal(meshes.length,10)
const seen=meshes.map(()=>new Set())
const row=g=>Math.sqrt(g.attributes.position.count)
const span=g=>(row(g)-1)/2
const d=i=>.8*2**i
const data=g=>g.attributes.position.array
function inject(mat,library){
  const shader={...T.ShaderLib[library],uniforms:{}}
  mat.onBeforeCompile(shader)
  assert.ok(shader.vertexShader.includes('mix(position.y,parentSurface.x,'))
  return shader.uniforms.terrainEye
}
const eye=inject(meshes[0].material,'lambert')
assert.equal(eye,inject(meshes[0].customDepthMaterial,'depth'))
const render=(x,z,quality=2,y=1170)=>{
  camera.position.set(x,y,z)
  terrain({camera,quality,hour:15,snow:.2,rain:.3,flash:0})
  assert.equal(eye.value.x,x)
  assert.equal(eye.value.y,z)
}
const blend=(arr,i)=>{
  const r=Math.pow(((arr[i]-eye.value.x)/arr[i+23])**8+((arr[i+2]-eye.value.y)/arr[i+23])**8,.125)
  return T.MathUtils.smoothstep(r,arr[i+22],1)
}
const channels=[1,3,4,5,6,7,8,9,10,11]
function attributes(g,v){
  const arr=data(g),i=v*24,t=blend(arr,i)
  return channels.map((k,j)=>arr[i+k]*(1-t)+arr[i+12+j]*t)
}

let joins=0,triangles=0
function topology(){
  let last
  for(const [layer,m] of meshes.entries()){
    const g=m.geometry,arr=data(g),r=row(g),n=span(g),idx=g.index.array
    seen[layer].add(g.index)
    const previous=layer?span(meshes[layer-1].geometry):0
    const boundary=new Map()
    let area=0
    function edge(a,b){
      const f=a*65536+b,rev=b*65536+a
      assert.ok(!boundary.has(f))
      if(!boundary.delete(rev))boundary.set(f,[a,b])
    }
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i],b=idx[i+1],c=idx[i+2]
      const dx=b%r-a%r,dz=(b/r|0)-(a/r|0),ex=c%r-a%r,ez=(c/r|0)-(a/r|0)
      const twice=dz*ex-dx*ez
      assert.ok(twice>0,'Reversed or degenerate triangle at level '+layer)
      area+=twice
      edge(a,b);edge(b,c);edge(c,a)
    }
    assert.equal(area,2*(4*n*n-previous*previous))
    triangles+=idx.length/3
    const outer=new Map()
    let inner=0
    for(const [a,b] of boundary.values()){
      const at=e=>e%r===0||e%r===r-1||e<r||e>=r*(r-1)
      if(at(a)&&at(b)){
        // Every outer edge is a single parent edge, without T junctions.
        assert.equal(blend(arr,a*24),layer===9?0:1)
        outer.set([arr[a*24],arr[a*24+2],arr[b*24],arr[b*24+2]].join('/'),attributes(g,a))
      }else{
        assert.equal(blend(arr,b*24),0,'Parent starts to blend at inner loop')
        const key=[arr[b*24],arr[b*24+2],arr[a*24],arr[a*24+2]].join('/')
        assert.deepEqual(last.get(key),attributes(g,b),'Mismatched surface attributes '+key)
        last.delete(key)
        inner++;joins++
      }
    }
    assert.equal(last?.size??0,0,'Open loop between layers')
    assert.equal(inner,4*previous)
    assert.equal(outer.size,n*(layer===9?8:4))
    // Check heights on the actual world lattice after scroll/reuse.
    for(let i=0;i<arr.length;i+=24*139){
      const x=Math.round(arr[i]/d(layer))*d(layer),z=Math.round(arr[i+2]/d(layer))*d(layer)
      const outside=Math.max(Math.abs(x)-X(1536),Z(0)-z,z-Z(985))
      if(outside<=0)assert.equal(arr[i+1],Math.fround(height(x,z)))
      else if(outside>1200)assert.ok(arr[i+1]<98,'Raised horizon beyond the valley')
    }
    last=outer
  }
}

// ±2/3 of the largest cell causes alternating ±2/3 offsets down the
// hierarchy. The nine pairs cover every possible inner-hole placement.
for(const u of [-1,0,1])for(const v of [-1,0,1]){
  render((-2+u*2/3)*d(9),(8+v*2/3)*d(9))
  topology()
}
assert.deepEqual(seen.map(s=>s.size),[1,9,9,9,9,9,9,9,9,9])

// Intersect the actual XZ triangles at fixed world positions, interpolating
// the same 10 fields as the vertex shader. On a grid snap a complete strip
// switches ownership between a level and its parent.
function sample(mesh,layer,points){
  const g=mesh.geometry,idx=g.index.array,arr=data(g),r=row(g)
  const x0=Math.round(arr[0]/d(layer)),z0=Math.round(arr[2]/d(layer))
  for(const point of points){
    const x=point.x/d(layer)-x0,z=point.z/d(layer)-z0
    if(point.values||x<0||x>r-1||z<0||z>r-1)continue
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i],b=idx[i+1],c=idx[i+2]
      const tx=x-a%r,tz=z-(a/r|0)
      if(Math.abs(tx)>2||Math.abs(tz)>2)continue
      const dx=b%r-a%r,dz=(b/r|0)-(a/r|0),ex=c%r-a%r,ez=(c/r|0)-(a/r|0)
      const sampleArea=dx*ez-dz*ex
      const v=(tx*ez-tz*ex)/sampleArea,w=(tz*dx-tx*dz)/sampleArea
      if(v<0||w<0||v+w>1)continue
      const va=attributes(g,a),vb=attributes(g,b),vc=attributes(g,c)
      point.values=va.map((n,j)=>(1-v-w)*n+v*vb[j]+w*vc[j])
      point.layer=layer
      break
    }
  }
}

let swaps=0,error=0
for(let i=0;i<9;i++){
  const [u,v]=i%2?[1030,90]:[671,840]
  const step=d(i),n=span(meshes[i].geometry)
  const cx=(2*Math.round((X(u)/step-1)/2)+1)*step,cz=Z(v)+3.229
  function strip(delta){
    render(cx+delta,cz)
    const points=[]
    for(const side of [-1,1])for(let t=-11;t<=11;t++)for(const r of [-.78,-.15,.42,.86]){
      points.push({x:cx+step*(n+r)*side,z:cz+step*(t*n/13+.23)})
    }
    for(const level of [i,i+1])sample(meshes[level],level,points)
    return points
  }
  const a=strip(-.000001),b=strip(.000001)
  for(const [j,p] of a.entries()){
    assert.ok(p.values&&b[j].values,'No ground at shared edge')
    assert.notEqual(p.layer,b[j].layer)
    error=Math.max(error,...p.values.map((val,k)=>Math.abs(val-b[j].values[k])))
    swaps++
  }
}
assert.ok(error<.0002,'LOD pop in interpolated field: '+error)

// Changing height and auto-quality while stationary must leave the entire
// geometry (including holes, normals and material channels) intact.
render(X(1030),Z(90),3)
const fixed=meshes.map(m=>[m.geometry,m.geometry.index,m.geometry.attributes.position.data.version])
for(const quality of [2,1,0,1,2,3,4]){
  render(X(1030),Z(90),quality,800+quality*140)
  for(const [i,m] of meshes.entries()){
    assert.equal(m.geometry,fixed[i][0])
    assert.equal(m.geometry.index,fixed[i][1])
    assert.equal(m.geometry.attributes.position.data.version,fixed[i][2])
  }
}
console.log('Terrain:',triangles,'triangles checked,',joins,'shared edges,',swaps,'surface transfers. Maximum difference',error.toExponential(3))
