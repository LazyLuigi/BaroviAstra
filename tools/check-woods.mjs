/**
 * node tools/check-woods.mjs   (Node 22.18+)
 *
 * Exercise the production forest, its packed instance buffers, culling and
 * shader uniforms without WebGL. Coverage is the predicted assignment of
 * samples to LODs, before alpha cutouts, lighting or depth testing. Pixel
 * appearance and the two crown silhouettes still need a flight inspection.
 */
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import * as T from 'three'

// Resolve the extensionless imports Vite normally handles, entirely in memory.
const sources = new URL('../src/', import.meta.url).href
registerHooks({
  resolve(id, context, next) {
    if (context.parentURL?.startsWith(sources) && /^\.\/[\w-]+$/.test(id)) id += '.ts'
    return next(id, context)
  }
})
const { woods, treeBands } = await import('../src/woods.ts')
const { X, Z } = await import('../src/geo.ts')

const camera = new T.PerspectiveCamera(68, 16 / 9, .16, 12500)
const scene = new T.Scene()
const load = T.TextureLoader.prototype.load
let update
try {
  T.TextureLoader.prototype.load = () => new T.Texture()
  update = woods(scene)
} finally {
  T.TextureLoader.prototype.load = load
}

const batches = name => scene.children.filter(m => m.material.customProgramCacheKey() === 'svalich-' + name + '-lit')
const levels = ['near', 'middle'].map(name => ({
  foliage: batches(name + '-spray'), wood: batches(name + '-wood')
}))
const far = scene.children.find(m => m.geometry.hasAttribute('originH'))
assert.ok(far, 'No distant canopy')
const { originH, kindShade } = far.geometry.attributes

// Confirm our CPU interpretation still describes the actual injected GLSL.
// Do not silently pass if a shader hook or its insertion point disappears.
function inject(mat, library = 'lambert') {
  const shader = { ...T.ShaderLib[library], uniforms: {} }
  mat.onBeforeCompile(shader)
  const vert = shader.vertexShader.replace(/\s/g, '')
  assert.ok(vert.includes('floatseed=fract(dot(root.xz,vec2(.4291,.3623)));'))
  assert.ok(vert.includes('floatd=length(delta)*(.945+.11*seed);'))
  assert.ok(vert.includes('treeMix=treeDistance('))
  assert.ok(!vert.includes('transformed.xz*='), 'Trunk or crown radius is morphing')
  const frag = shader.fragmentShader.replace(/\s/g, '')
  assert.ok(frag.includes('fract(52.982*fract(dot(p,vec2(.06711056,.00583715)))+treeMix.z)'))
  return { frag, uniforms: shader.uniforms }
}
const canopy = inject(far.material)
assert.ok(canopy.frag.includes('if(treeRank()>=treeMix.y)discard;'))
const { treeRange, treeEye } = canopy.uniforms
for (const [level, { foliage, wood }] of levels.entries()) {
  assert.equal(wood.length, 8)
  assert.equal(foliage.length, 8)
  for (const mesh of [...wood, ...foliage]) {
    const { frag, uniforms } = inject(mesh.material, mesh.material.isMeshStandardMaterial ? 'standard' : 'lambert')
    assert.equal(uniforms.treeRange, treeRange)
    assert.equal(uniforms.treeEye, treeEye)
    const gate = level ? 'if(rankOnTree>=treeMix.x||rankOnTree<treeMix.y)discard;' : 'if(treeRank()<treeMix.x)discard;'
    assert.ok(frag.includes(gate))
    if (mesh.castShadow) assert.ok(inject(mesh.customDepthMaterial, 'depth').frag.includes(gate))
  }
}

const fract = x => x - Math.floor(x)
const seed = t => fract(t.x * .4291 + t.z * .3623)
const key = (x, z) => Math.round(x * 1000) * 1e7 + Math.round(z * 1000)
const aim = new T.Vector3(), frustum = new T.Frustum(), vp = new T.Matrix4()
function frame(quality, treeRange = 0) {
  camera.updateMatrixWorld()
  update({ camera, quality, treeRange, time: 23, wind: 0, snow: 0, rain: 0 })
  assert.ok(treeEye.value.equals(camera.position))
  frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
}

// Obtain a reference stand from a high view where even trees under the
// viewer are billboards. Later frames must retain those exact tree IDs.
const gateX = X(1428), gateZ = Z(540)
camera.position.set(gateX, 520, gateZ)
frame(1)
const stand = new Map()
let target, nearest = Infinity
for (let i = 0; i < far.geometry.instanceCount; ++i) {
  const t = { x: originH.getX(i), y: originH.getY(i), z: originH.getZ(i), h: originH.getW(i), species: kindShade.getX(i) }
  const r = Math.hypot(t.x - gateX, t.z - gateZ)
  if (r > 220) continue
  t.id = key(t.x, t.z)
  stand.set(t.id, t)
  if (r < nearest && t.h > 20 && t.species < 4) {
    nearest = r
    target = t
  }
}
assert.ok(target && stand.size > 200, 'No test cohort near the eastern gates')

// Read actual instance membership. A trunk without its matching crown, a
// shifted origin, or a changing model matrix is a regression in its own right.
const found = new Map()
function readBuffers(single) {
  found.clear()
  function record(t, level, species, height, base) {
    assert.equal(t.species, species)
    assert.equal(t.y, base)
    assert.equal(t.h, height)
    const previous = found.get(t.id) || 0
    assert.ok(!(previous & level), 'Duplicate stem in one batch')
    found.set(t.id, previous | level)
  }
  for (const [level, { wood, foliage }] of levels.entries()) {
    for (const [species, m] of foliage.entries()) {
      const trunk = wood[species]
      assert.equal(m.count, trunk.count)
      assert.equal(m.visible, !!m.count)
      const a = m.instanceMatrix.array
      for (let i = 0; i < m.count * 16; i += 16) {
        const id = key(a[i + 12], a[i + 14])
        if (single && id !== target.id) continue
        const t = stand.get(id)
        if (!t) continue
        record(t, 1 << level, species, a[i + 5], a[i + 13])
        t.transform ??= a.slice(i, i + 16)
        for (let j = 0; j < 16; ++j) {
          assert.equal(t.transform[j], a[i + j])
          assert.equal(t.transform[j], trunk.instanceMatrix.array[i + j])
        }
      }
    }
  }
  for (let i = 0; i < far.geometry.instanceCount; ++i) {
    const id = key(originH.getX(i), originH.getZ(i))
    if (single && id !== target.id) continue
    const t = stand.get(id)
    if (t) record(t, 4, kindShade.getX(i), originH.getW(i), originH.getY(i))
  }
}

function inspect(t) {
  const p = camera.position, r = treeRange.value
  const gap = Math.max(0, p.y - t.y - t.h, t.y - p.y)
  const dist = Math.hypot(p.x - t.x, p.z - t.z, gap) * (.945 + .11 * seed(t))
  const a = T.MathUtils.smoothstep(dist, r.x, r.y), b = T.MathUtils.smoothstep(dist, r.z, r.w)
  const required = (a < 1 ? 1 : 0) | (a > 0 && b < 1 ? 2 : 0) | (b > 0 ? 4 : 0)
  const actual = found.get(t.id) || 0
  if ((actual & required) !== required) {
    assert.fail('Stem ' + t.id + ' missing at ' + dist.toFixed(2) + ' m, required ' + required + ', found ' + actual)
  }
  return [a, b]
}

// Camera crosses the two windows. Sample the interleaved gradient on a 64²
// grid at each stop. The mask must be exhaustive and mutually exclusive.
const ranks = Float32Array.from({ length: 4096 }, (_, i) =>
  fract(52.982 * fract((i % 64) * .06711056 + Math.floor(i / 64) * .00583715) + seed(target)))
const report = []
const centre = new T.Vector3(target.x, target.y + .5 * target.h, target.z)
for (const [quality, ranges] of treeBands.entries()) {
  let worst = 0, error = 0
  for (const band of [0, 1]) {
    const lo = ranges[band * 2], hi = ranges[band * 2 + 1]
    assert.ok(hi > lo && ranges[1] < ranges[2])
    if (quality >= 1 && band) assert.ok(lo >= 110 && hi - lo >= 75, 'Impostor band too close or abrupt')
    let previous = 0
    for (let step = 0; step <= 20; ++step) {
      const distance = (lo + (hi - lo) * step / 20) / (.945 + .11 * seed(target))
      camera.position.copy(centre)
      camera.position.z += distance
      camera.lookAt(centre)
      frame(quality)
      assert.deepEqual(treeRange.value.toArray(), ranges)
      readBuffers(true)
      const [a, b] = inspect(target)
      let assigned = 0
      for (const r of ranks) {
        const near = r >= a, mid = r < a && r >= b, distant = r < b
        assert.equal(+near + +mid + +distant, 1)
        if (band ? distant : mid) assigned++
      }
      const fraction = assigned / ranks.length
      assert.ok(fraction >= previous && fraction - previous < .085)
      error = Math.max(error, Math.abs(fraction - (band ? b : a)))
      worst = Math.max(worst, fraction - previous)
      previous = fraction
    }
    assert.equal(previous, 1)
  }
  assert.ok(error < .005)
  report.push({ quality, bands: ranges.join(' / '), maxStep: worst.toFixed(4), maskError: error.toFixed(5) })
}
console.table(report)

// Rotating in place is critical. The camera can turn through 180 degrees
// without crossing the one-metre translation guard in the tile cache.
let checked = 0, views = 0
const ids = new Set()
camera.position.copy(centre)
camera.position.z += 104
for (const fov of [68, 49]) {
  camera.fov = fov
  camera.updateProjectionMatrix()
  for (const yaw of [0, 28, -35, 91, 150, 0]) {
    for (const roll of [0, 1, 2, 31, 69, 90, 160, 235, 270, 360]) {
      camera.rotation.set(0, yaw * Math.PI / 180, roll * Math.PI / 180, 'YXZ')
      frame(2)
      if (fov < 60) assert.ok(treeRange.value.z > treeBands[2][2])
      readBuffers(false)
      for (const t of stand.values()) {
        aim.set(t.x, t.y + t.h * .5, t.z)
        if (!frustum.containsPoint(aim)) continue
        inspect(t)
        ids.add(t.id)
        checked++
      }
      views++
    }
  }
}
assert.ok(checked > 10000)
console.log('Verified', views, 'rotated views,', ids.size, 'unique stems,', checked, 'visible stem checks.')


// A saved override may be changed without moving the camera. The complete
// range must be re-uploaded even when the general preset remains unchanged.
camera.fov=75
camera.updateProjectionMatrix()
camera.position.copy(centre)
camera.position.z+=184
camera.lookAt(centre)
for (const chosen of [1,5,3,2,4,0]) {
  frame(1,chosen)
  assert.deepEqual(treeRange.value.toArray(),treeBands[chosen?chosen-1:1])
  readBuffers(true)
  inspect(target)
}
console.log('Verified all independent tree distance settings, including restoring Auto')

// While Auto changes a preset, the ranges travel continuously. At each
// fractional step the 3D and atlas populations must still overlap.
for (const quality of [3,2.95,2.5,2.25,2,1.98,1.52,1,0.05,0,.25,.5,1.5,2.5,3]){
  const lo=Math.floor(quality),hi=Math.ceil(quality),f=quality-lo
  update({camera,quality:lo,woodQuality:quality,time:23,wind:0,snow:0,rain:0})
  assert.deepEqual(treeRange.value.toArray(),treeBands[lo].map((x,i)=>x+(treeBands[hi][i]-x)*f))
  readBuffers(true)
  inspect(target)
}
console.log('Verified continuous forest bands during Auto downgrade and recovery')
