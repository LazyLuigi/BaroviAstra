// Browser entry for bench-webgpu.mjs only. The game never imports this file.
import * as T from 'three'
import { WebGPURenderer } from 'three/webgpu'
import { terrainClip } from '../src/land'
import { villages } from '../src/villages'
import { castle } from '../src/castle'
import { woods } from '../src/woods'
import { ramparts } from '../src/ramparts'
import { grandStops, route } from '../src/director'
import { playbackTime } from '../src/timing'

const width = 1920, height = 1080

// Freeze the same meshes in world space. Keep instance transforms, texture
// maps and cutouts. Distant trees require a custom vertex shader.
function snapshot(world, fixed) {
  const scene = new T.Scene(), materials = new Map()
  world.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.geometry.isInstancedBufferGeometry) return
    const m = mesh.material
    if (m.isShaderMaterial || m.transparent) return
    if (!materials.has(m)) materials.set(m, new T.MeshBasicMaterial({
      color: m.color, map: m.map, side: m.side, alphaTest: m.alphaTest
    }))
    const copy = mesh.clone(false)
    copy.material = materials.get(m)
    copy.matrix.copy(mesh.matrixWorld)
    copy.matrixAutoUpdate = false
    if (fixed) {
      // Only tag private copies as static. The live terrain must stay dynamic.
      const data = attr => attr.isInterleavedBufferAttribute ? attr.data : attr
      if (Object.values(mesh.geometry.attributes).some(a => data(a).usage === T.DynamicDrawUsage)) {
        copy.geometry = mesh.geometry.clone()
        for (const attr of Object.values(copy.geometry.attributes)) data(attr).setUsage(T.StaticDrawUsage)
      }
      copy.instanceMatrix?.setUsage(T.StaticDrawUsage)
      copy.instanceColor?.setUsage(T.StaticDrawUsage)
    }
    scene.add(copy)
  })
  return scene
}

window.compare = async ({ ids, batch, rounds }) => {
  const options = { powerPreference: 'high-performance', antialias: false }
  const gl = new T.WebGLRenderer(options)
  const ctx = gl.getContext()
  const name = ctx.getParameter(ctx.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  if (/swiftshader|llvmpipe|software/i.test(name)) throw new Error('Software WebGL renderer')
  const gpu = new WebGPURenderer(options)
  await gpu.init()
  if (!gpu.backend.isWebGPUBackend) throw new Error('No native WebGPU backend')
  const info = gpu.backend.device.adapterInfo
  if (info.isFallbackAdapter) throw new Error('Fallback WebGPU adapter')
  console.log('Three r' + T.REVISION, name, info.vendor, info.architecture)

  const world = new T.Scene(), camera = new T.PerspectiveCamera(63, 16 / 9, .16, 12500)
  const textures = new Promise((resolve, reject) => {
    T.DefaultLoadingManager.onLoad = resolve
    T.DefaultLoadingManager.onError = url => reject(new Error('Missing ' + url))
  })
  const systems = [terrainClip, castle, villages, ramparts, woods].map(fn => fn(world))
  await textures
  // Use different framebuffers within a batch. Successive clears must not
  // discard the work of earlier frames before we wait for GPU completion.
  const glTargets = Array.from({ length: batch }, () => new T.WebGLRenderTarget(width, height))
  const gpuTargets = Array.from({ length: batch }, () => new T.RenderTarget(width, height))
  gl.info.autoReset = gpu.info.autoReset = false
  const rows = []
  for (const id of ids) {
    const { t } = grandStops.find(s => s.id === id)
    route(camera, 13, t)
    for (const system of systems) system({ camera, time: t, hour: 12, quality: 2, wind: .3, rain: 0, snow: 0, flash: 0 })
    world.updateMatrixWorld()
    const glCam = camera.clone(), gpuCam = camera.clone()
    for (const fixed of [false, true]) {
      const scene = snapshot(world, fixed)
      const result = backend => ({
        id, t: playbackTime(t), mode: (fixed ? 'static ' : 'original ') + backend, width, samples: []
      })
      const a = result('GL'), b = result('GPU')
      async function run(row) {
        const webgl = row === a
        const renderer = webgl ? gl : gpu, eye = webgl ? glCam : gpuCam
        renderer.info.reset()
        const start = performance.now()
        for (const target of webgl ? glTargets : gpuTargets) {
          renderer.setRenderTarget(target)
          renderer.render(scene, eye)
        }
        // One pixel on the last target, once per batch, including queue drain.
        if (webgl) gl.readRenderTargetPixels(glTargets.at(-1), 0, 0, 1, 1, new Uint8Array(4))
        else await gpu.readRenderTargetPixelsAsync(gpuTargets.at(-1), 0, 0, 1, 1)
        row.samples.push((performance.now() - start) / batch)
        const stats = renderer.info.render
        row.calls = (webgl ? stats.calls : stats.drawCalls) / batch
        row.tris = stats.triangles / batch
      }
      await run(a); await run(b)
      a.samples = []; b.samples = []
      for (let j = 0; j < rounds; ++j) {
        await run(j % 2 ? b : a)
        await run(j % 2 ? a : b)
      }
      if (!a.tris || a.calls !== b.calls || a.tris !== b.tris) {
        throw new Error('Different workloads ' + JSON.stringify([a, b]))
      }
      const pixels = new Uint8Array(width * height * 4)
      gl.readRenderTargetPixels(glTargets[0], 0, 0, width, height, pixels)
      const alternate = await gpu.readRenderTargetPixelsAsync(gpuTargets[0], 0, 0, width, height)
      let diff = 0, lit = 0
      for (let i = 0; i < pixels.length; ++i) {
        if (i % 4 === 3) continue
        lit += pixels[i]
        const stride = width * 4
        const flipped = (height - 1 - Math.floor(i / stride)) * stride + i % stride
        diff += Math.abs(pixels[i] - alternate[flipped])
      }
      const mae = diff / (3 * width * height)
      console.log('Place', id, a.mode, 'mean RGB error (0–255)', mae)
      if (!lit || !(mae < 2)) throw new Error('Image comparison failed')
      rows.push(a, b)
    }
  }
  return rows
}
