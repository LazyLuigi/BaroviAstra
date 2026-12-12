#!/usr/bin/env node
/**
 * Export the live scene on an explicit clock, independent of GPU speed.
 * Build first (npm run build). No web server or remote assets are used.
 * npm run film -- --help
 */
import { spawn } from 'node:child_process'
import { durations, playbackTime, frameCount, cueTime } from '../src/timing.ts'
import { chapterArgs } from './chapters.mjs'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { appendFile, mkdir, open, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { performance } from 'node:perf_hooks'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const origin = 'https://barovia.invalid'

const t0 = performance.now()
const clock = () => (performance.now() - t0) * 0.001
const stamp = sec => [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, Math.floor(sec) % 60]
  .map(n => String(n).padStart(2, '0')).join(':')
const log = (...args) => console.log('[' + stamp(clock()) + ']', ...args)
const check = (v, message) => { if (!v) throw new Error(message) }
const range = (n, min, max, name, integral = false) => {
  check(Number.isFinite(n) && n >= min && n <= max && (!integral || Number.isInteger(n)),
    '--' + name + ' must be ' + (integral ? 'an integer ' : '') + 'in [' + min + ', ' + max + ']')
  return n
}
const pad = (i, n = 6) => String(i).padStart(n, '0')
const slug = name => String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const temporary = file => file + '.' + process.pid + '.part'
async function save(file, content) {
  const part = temporary(file)
  await writeFile(part, content)
  await rename(part, file)
}
const help = `BAROVIA • deterministic film export

npm run build
npm run film -- [mode] [options]

One mode at a time
  --movie               default. Render frames and WAV, then encode MP4.
  --frames              render numbered JPEG frames, no audio or FFmpeg.
  --rgbd                export overscanned RGB + depth at adaptive intervals and 60 Hz poses.
  --audio               export the full route WAV using studio.wav().
  --encode              encode the last frames + WAV without a browser.
  --stills              PNG of every destination + cover.
  --route N             flight index, default 0. Use 13 for all 22 POIs in 3 min 26 s.
  --stops               render the 22 planned views along route 13.
  --places 0,1,2        PNGs of selected places (indices from director.ts).
  --times 0,45,77.3     PNGs from the flight at exact times in seconds.
  --views bridge,chapel PNGs from selected hand-positioned cameras.
  --shutter             use the FPV motion blur for --times or --stops.
  --hero / --menu       centered cover / framing with room for the menu.

Rendering options
  --out DIR             destination (default project media/).
  --quality N           0–4, default 4. --width N defaults to 1920, aspect 16:9.
  --fps N               source rate, default 60. --samples N defaults to 1.
  --start S --end S     first time included and end excluded, default whole route.
  --resume              reuse matching completed frames or stills.
  --software            force SwiftShader, also used if native WebGL2 fails.

Encoding options
  --upscale             Lanczos upscale to 1920×1080 at encode time.
  --interpolate         optical-flow conversion to 60 fps + upscale.
  --blend               faster linear conversion to 60 fps + upscale.
  CHROME_PATH           optional browser executable. FFMPEG_PATH overrides ffmpeg.

Examples
  npm run film -- --stills --width 2560
  npm run film -- --quality 1 --width 640 --fps 12 --interpolate --out proof
  npm run film -- --frames --samples 3 --resume
  npm run film -- --audio
  npm run film -- --encode
Full export needs several GB of temporary space. --resume uses the same flags
as the original run. The WAV always spans the full film, trimmed during muxing.
`
function args() {
  const switches = 'shutter stops rgbd movie frames audio encode stills hero menu resume software upscale interpolate blend help'.split(' ')
  const inputs = 'route quality width fps samples start end out places times views'.split(' ')
  const options = Object.fromEntries([...switches, ...inputs].map(k => [k, { type: switches.includes(k) ? 'boolean' : 'string' }]))
  const { values: v } = parseArgs({ options })
  if (v.help) { console.log(help); return }
  const modes = ['rgbd', 'movie', 'frames', 'audio', 'encode'].filter(k => v[k])
  if (v.stops || v.stills || v.places !== undefined || v.hero || v.menu || v.times !== undefined || v.views !== undefined) modes.push('stills')
  check(modes.length <= 1, 'Select one export mode at a time. See --help.')
  check(!(v.interpolate && v.blend), 'Choose one of --interpolate and --blend.')
  return { ...v, mode: modes[0] ?? 'movie' }
}

async function settings(v) {
  const out = v.out ? resolve(v.out) : join(root, 'media')
  await mkdir(out, { recursive: true })
  const info = join(out, 'frames.json')
  let previous = {}
  if (v.mode === 'encode') {
    check(existsSync(info), 'No frames.json here. Export --frames to the same --out directory first.')
    previous = JSON.parse(await readFile(info, 'utf8'))
  } else {
    check(existsSync(join(dist, 'index.html')), 'Missing dist/index.html. Run npm run build first.')
  }
  const route=range(+(v.route??previous.route??(v.stops?13:0)),0,durations.length-1,'route',true)
  if(v.mode==='encode')check(route===(previous.route??0),'Wrong route for this sequence')
  const runtime=durations[route]
  const basename=route===13?'barovia-grand-tour':route?'barovia-route-'+route:'barovia-cinematic'
  const quality = range(+(v.quality ?? previous.quality ?? 4), 0, 4, 'quality', true)
  const width = range(+(v.width ?? previous.width ?? 1920), 128, 8192, 'width', true)
  check(width % 2 === 0, '--width must be even for H.264.')
  const height = 2 * Math.round(width * 9 / 32)
  const fps = range(+(v.fps ?? previous.fps ?? 60), 1, 120, 'fps', true)
  const samples = range(+(v.samples ?? previous.samples ?? 1), 1, 64, 'samples', true)
  const start = range(+(v.start ?? previous.start ?? 0), 0, runtime, 'start')
  const end = range(+(v.end ?? previous.end ?? runtime), 0, runtime, 'end')
  const first = frameCount(start,fps), limit = frameCount(end,fps)
  check(limit > first, 'Empty interval. Choose start < end with at least one source frame.')
  const digest = v.mode === 'encode' ? previous.digest : createHash('sha256')
    .update(await readFile(join(dist, 'index.html'))).digest('hex').slice(0, 12)
  check(/^[0-9a-f]{12}$/.test(digest), 'Invalid frame manifest.')
  const key = [digest, 'route'+route, width + 'x' + height, fps + 'fps', 'q' + quality, 's' + samples].join('-')
  const frames = join(out, 'frames', key)
  const wav = join(out, basename + '.wav'), mp4 = join(out, basename + '.mp4')
  const spec = { digest, runtime, route, width, height, quality, samples, fps, start, end }
  const frame = i => join(frames, pad(i) + '.jpg')
  return { ...v, ...spec, first, limit, spec, info, key, out, frames, wav, mp4, frame }
}

// Accept a single origin. Resolve symlinks before issuing any file response.
async function openStudio(config, software) {
  const { chromium } = existsSync(join(root, 'vendor/playwright-core/index.mjs'))
    ? await import('../vendor/playwright-core/index.mjs')
    : await import('playwright')
  const executablePath = config.executablePath || process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
  const browser = await chromium.launch({
    executablePath, headless: config.headless ?? true,
    args: [
      '--enable-webgl', '--ignore-gpu-blocklist', '--disable-dev-shm-usage',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      '--force-color-profile=srgb', '--disable-gpu-watchdog',
      ...(config.requireGPU ? ['--enable-gpu', '--force-high-performance-gpu', '--disable-software-rasterizer'] : []),
      ...(software ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])
    ]
  })
  try {
    const base = await realpath(dist)
    const page = await browser.newPage({
      viewport: { width: config.width, height: config.height }, deviceScaleFactor: 1,
      serviceWorkers: 'block', locale: 'en-GB'
    })
    let fatal
    const fail = err => { fatal ??= err; console.error('Scene error:', err.message) }
    const assertPage = () => { if (fatal) throw fatal }
    page.on('pageerror', fail)
    page.on('crash', () => fail(new Error('Chromium renderer crashed.')))
    page.on('console', m => {
      if (m.type() !== 'error') return
      if (/shader error|context lost|webgl.*fail|invalid[_ ]operation/i.test(m.text())) fail(new Error(m.text()))
      else console.warn('Browser:', m.text())
    })
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin !== origin || route.request().method() !== 'GET') return route.abort()
      if (url.pathname === '/favicon.ico') return route.fulfill({ status: 204 })
      try {
        const name = decodeURIComponent(url.pathname.slice(1)) || 'index.html'
        const path = await realpath(resolve(base, name))
        check(path.startsWith(base + sep), 'Asset points outside dist.')
        return await route.fulfill({ path })
      } catch (e) {
        fail(new Error('Cannot read ' + url.pathname + ': ' + e.message))
        await route.fulfill({ status: 404 }).catch(() => {})
      }
    })
    await page.addInitScript(() => {
      let state = 0x6ba08f5f
      Math.random = () => ((state = Math.imul(1664525, state) + 1013904223 >>> 0) / 4294967296)
    })
    const probe = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2')
      if (!gl) return null
      const info = gl.getExtension('WEBGL_debug_renderer_info')
      return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
    })
    check(probe, 'WebGL2 is unavailable.')
    log('WebGL2:', probe)
    if (config.requireGPU) check(!/swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render|warp rasterizer/i.test(probe),
      'Software rendering detected. Enable graphics acceleration in your browser and try again.')
    await page.goto(origin + '/?hud=0&record=1&quality=' + config.quality+'&route='+config.route, { waitUntil: 'networkidle', timeout: 180000 })
    assertPage()
    await page.waitForFunction(() => !!window.studio, undefined, { timeout: 120000 })
    await page.evaluate(async () => { await document.fonts.ready })
    const actual = await page.evaluate(()=>[window.studio.id,window.studio.duration])
    check(actual[0]===config.route && actual[1]===config.runtime,'Unexpected route or duration. Rebuild dist.')
    assertPage()
    if (config.requireGPU) {
      const actualRenderer = await page.evaluate(() => {
        const gl = document.querySelector('#world').getContext('webgl2')
        const info = gl?.getExtension('WEBGL_debug_renderer_info')
        return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null
      })
      check(actualRenderer && !/swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render|warp rasterizer/i.test(actualRenderer),
        'Cannot identify the GPU rendering this scene. Try Chrome or Edge with hardware acceleration.')
      log('Scene GPU', actualRenderer)
    }
    return { page, browser, assertPage, probe }
  } catch (err) {
    await browser.close().catch(() => {})
    throw err
  }
}

// All samples are drawn and read back inside one browser task. This also
// captures WebGL surfaces with preserveDrawingBuffer=false before compositing.
async function capture(studio, config, kind, value, png = false) {
  const { width, height, fps } = config
  const samples = kind === 'render' && !png ? config.samples : 1
  studio.assertPage()
  const { data, stats } = await studio.page.evaluate(({ kind, value, width, height, fps, samples, png, shutter }) => {
    const api = window.studio
    const target = window.__movieSurface ??= document.createElement('canvas')
    if (target.width !== width || target.height !== height) {
      target.width = width
      target.height = height
    }
    const ctx = target.getContext('2d', { alpha: false, willReadFrequently: samples > 1 })
    ctx.imageSmoothingQuality = 'high'
    if (samples > 1 && !window.__linear) {
      window.__linear = Float32Array.from({ length: 256 }, (_, i) =>
        i <= 10 ? i / 3294.6 : Math.pow((i / 255 + 0.055) / 1.055, 2.4))
      window.__gamma = Uint8ClampedArray.from({ length: 65536 }, (_, i) => {
        const x = i / 65535
        return 255 * (x < 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)
      })
      window.__exposure = new Float32Array(width * height * 4)
    }
    const accum = window.__exposure
    if (samples > 1) accum.fill(0)
    const begun = performance.now()
    for (let j = 0; j < samples; j++) {
      // 270-degree shutter, centered on the sample instant.
      const offset = ((j + 0.5) / samples - 0.5) * 0.75 / fps
      if (kind === 'render') api.render(Math.max(0, Math.min(api.duration, value + offset)),1,(!png||shutter)&&samples===1)
      else if (kind === 'pose') api.pose(value)
      else if (kind === 'view') api.view(value)
      else api.hero(value)
      const src = api.canvas || document.querySelector('#world') || Array.from(document.querySelectorAll('canvas'))
        .sort((a, b) => b.width * b.height - a.width * a.height)[0]
      if (!src?.width || !src.height) throw new Error('No rendered canvas.')
      if (src.getContext('webgl2')?.isContextLost()) throw new Error('Lost WebGL2 context.')
      ctx.drawImage(src, 0, 0, width, height)
      if (samples > 1) {
        const im = ctx.getImageData(0, 0, width, height)
        const a = im.data, lut = window.__linear
        for (let k = 0; k < a.length; k += 4) {
          accum[k] += lut[a[k]]
          accum[k + 1] += lut[a[k + 1]]
          accum[k + 2] += lut[a[k + 2]]
        }
        if (j === samples - 1) {
          const gamma = window.__gamma, norm = 65535 / samples
          for (let k = 0; k < a.length; k += 4) {
            a[k] = gamma[Math.round(accum[k] * norm)]
            a[k + 1] = gamma[Math.round(accum[k + 1] * norm)]
            a[k + 2] = gamma[Math.round(accum[k + 2] * norm)]
          }
          ctx.putImageData(im, 0, 0)
        }
      }
    }
    const data = target.toDataURL(png ? 'image/png' : 'image/jpeg', 0.973).split(',')[1]
    const { calls, tris, tile, stems, close, intermediate, distant, geometries, memory, width: nativeWidth, height: nativeHeight } = api.report ?? {}
    return { data, stats: { calls, tris, tile, stems, close, intermediate, distant, geometries, estimatedMiB: memory, nativeWidth, nativeHeight,
      drawReadbackAndCompressionMs: +(performance.now() - begun).toFixed(2) } }
  }, { kind, value, width, height, fps, samples, png, shutter:!!config.shutter })
  studio.assertPage()
  check(data?.length > 100, 'Empty capture at ' + kind + ' ' + value)
  // Timings include readback + image compression, never realtime GPU FPS.
  const row = { capture: config.key, renderer: studio.probe, kind, value, samples, png, ...stats }
  await appendFile(join(config.out, 'measurements.jsonl'), JSON.stringify(row) + '\n')
  return Buffer.from(data, 'base64')
}

async function audio(studio, c) {
  log('Synthesizing', c.runtime, 's soundtrack…')
  const size = await studio.page.evaluate(async () => {
    const a = window.__movieWav = await window.studio.wav()
    if (!(a instanceof Uint8Array)) throw new Error('studio.wav() must return Uint8Array.')
    return a.length
  })
  check(size > 44, 'Missing PCM soundtrack.')
  const tmp = temporary(c.wav)
  const handle = await open(tmp, 'w')
  try {
    for (let offset = 0; offset < size; offset += 196608) {
      const block = await studio.page.evaluate(start => {
        const a = window.__movieWav.subarray(start, start + 196608)
        let s = ''
        for (let j = 0; j < a.length; j += 8192) s += String.fromCharCode(...a.subarray(j, j + 8192))
        return btoa(s)
      }, offset)
      const bytes = Buffer.from(block, 'base64')
      if (!offset) check(bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE', 'Invalid WAV header.')
      await handle.writeFile(bytes)
    }
    check((await handle.stat()).size === size, 'Incomplete WAV transfer.')
  } finally {
    await handle.close()
    await studio.page.evaluate(() => { delete window.__movieWav }).catch(() => {})
  }
  studio.assertPage()
  await rename(tmp, c.wav)
  log('Audio', c.wav, size, 'bytes')
}

async function stills(studio, c) {
  const directory = join(c.out, 'stills')
  await mkdir(directory, { recursive: true })
  const names = await studio.page.evaluate(() => window.studio.names ?? window.studio.placeNames ?? [])
  const jobs = []
  const all = c.stills && c.places === undefined
  if (all || c.hero) jobs.push(['hero', false, 'ravenloft'])
  if (c.menu) jobs.push(['hero', true, 'menu'])
  if (all || c.places !== undefined) {
    const count = names.length || 22
    const indices = all ? Array.from({ length: count }, (_, i) => i) : c.places.split(',').map(s => range(s.trim() ? +s : NaN, 0, count - 1, 'places', true))
    for (const i of new Set(indices)) {
      const place = Array.isArray(names[i]) ? names[i][1] : names[i]
      jobs.push(['pose', i, pad(i, 2) + '-' + slug(place || 'barovia')])
    }
  }
  if(c.stops){
    check(c.route===13,'--stops requires route 13')
    const stops=await studio.page.evaluate(()=>window.studio.stops)
    for(const [index,{id,t}] of stops.entries())jobs.push(['render',t,pad(index+1,2)+'-'+slug(names[id][1])])
  }
  if (c.times !== undefined) {
    for (const t of c.times.split(',')) {
      const s = range(t.trim() ? +t : NaN, 0, c.runtime, 'times')
      jobs.push(['render', s, 'film-' + pad(Math.round(s * 1000))])
    }
  }
  if (c.views !== undefined) {
    const valid = await studio.page.evaluate(() => window.__worldTaste?.cameras ?? [])
    for (const name of c.views.split(',').map(s => s.trim())) {
      check([...valid, 'bridge', 'chapel','zenith','seam','west','east','seamLeft','seamRight','wrapLeft','wrapRight','poleLeft','poleRight'].includes(name), 'Unknown camera: ' + name)
      jobs.push(['view', name, 'view-' + slug(name)])
    }
  }
  for (const [kind, value, name] of jobs) {
    const path = join(directory, name + '.png')
    if (c.resume && existsSync(path)) {
      const bytes = await readFile(path)
      if (bytes.length > 32 && bytes.readUInt32BE(16) === c.width && bytes.readUInt32BE(20) === c.height) continue
    }
    await save(path, await capture(studio, c, kind, value, true))
    log(relative(c.out, path))
  }
}

async function frames(studio, c) {
  await mkdir(c.frames, { recursive: true })
  await save(c.info, JSON.stringify(c.spec, null, 2) + '\n')
  const total = c.limit - c.first
  let next = c.first
  if (c.resume) {
    while (next < c.limit && existsSync(c.frame(next)) && (await stat(c.frame(next))).size > 100) ++next
    log('Reused', next - c.first, 'consecutive frames')
  }
  const begin = clock()
  if (next > 0 && next < c.limit) {
    // Restore the previous view-projection matrix for velocity-based blur.
    await studio.page.evaluate(t => window.studio.render(t), (next - 1) / c.fps)
  }
  const every = Math.max(1, Math.min(60, Math.floor(total / 100)))
  const startIndex = next
  for (; next < c.limit; next++) {
    await save(c.frame(next), await capture(studio, c, 'render', next / c.fps))
    const completed = next + 1 - c.first
    if (next === startIndex || completed === total || completed % every === 0) {
      const sec = (clock() - begin) / (next + 1 - startIndex)
      log(completed + '/' + total, 't=' + (next / c.fps).toFixed(3) + 's',
        (1 / sec).toFixed(2) + ' frames/s', 'ETA', stamp((total - completed) * sec))
    }
  }
  log('Frames', c.frames)
}

async function encode(c) {
  check(existsSync(c.wav), 'Missing soundtrack. Run --audio for this --out directory.')
  for (let i = c.first; i < c.limit; i++) {
    check(existsSync(c.frame(i)), 'Missing ' + c.frame(i) + '. Run --frames --resume with matching settings.')
  }
  const target = c.interpolate || c.blend ? 60 : c.fps
  const upscale = (c.upscale || c.interpolate || c.blend) && c.width < 1920
  const duration = (c.limit - c.first) / c.fps
  const vf = []
  if (c.fps < target) {
    // Duplicate the last source frame to flush optical-flow lookahead.
    vf.push('tpad=stop=4:stop_mode=clone')
    vf.push(c.blend ? 'framerate=fps=60:interp_start=0:interp_end=255:scene=100' :
      'minterpolate=fps=60:mi_mode=mci:mc_mode=obmc:me_mode=bilat:me=epzs:mb_size=16:search_param=16')
  }
  if (upscale) vf.push('scale=1920:1080:flags=lanczos')
  if (c.cinema) vf.push('scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=lanczos+accurate_rnd')
  vf.push('setsar=1', 'format=yuv420p')
  const tour=c.route===13&&c.first===0&&c.limit===frameCount(c.runtime,c.fps)
  const chapters=tour?await chapterArgs(c.out,duration):null
  const temp = temporary(c.mp4)
  const opts = [
    '-hide_banner', '-loglevel', 'warning', '-stats', '-nostdin', '-y',
    '-framerate', String(c.fps), '-start_number', String(c.first), '-start_number_range', '1',
    '-t', String(duration), '-i', join(c.frames, '%06d.jpg'), '-i', c.wav,
    ...(chapters?.inputs??[]),
    '-map', '0:v:0', '-map', '1:a:0', ...(chapters?.tracks(2)??[]), '-vf', vf.join(','),
    '-af', 'atrim=start=' + c.first / c.fps + ':duration=' + duration + ',asetpts=PTS-STARTPTS,apad',
    '-t', String(duration), '-r', String(target),
    '-c:v', 'libx264', '-crf', c.cinema ? '15' : '16', '-preset', c.cinema ? 'medium' : 'fast', '-pix_fmt', 'yuv420p',
    ...(c.cinema ? ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'] : []),
    '-c:a', 'aac', '-b:a', c.cinema ? '320k' : '224k', '-movflags', '+faststart',
    '-metadata',tour?'title=BAROVIA — The Grand Tour':'title=BAROVIA — Through the Mists',
    '-metadata', 'comment=' + JSON.stringify({ ...c.spec, interpolation: c.interpolate ? 'optical flow' : c.blend ? 'linear' : 'none', upscale }),
    '-f', 'mp4', temp
  ]
  log('Encoding', duration.toFixed(3) + 's', '@', target, 'fps…')
  try {
    await new Promise((ok, reject) => {
      const child = spawn(process.env.FFMPEG_PATH || 'ffmpeg', opts, { stdio: 'inherit' })
      child.once('error', reject)
      child.once('exit', (code, signal) => code === 0 ? ok() : reject(new Error('FFmpeg failed: ' + (signal || code))))
    })
    await rename(temp, c.mp4)
  } finally { await rm(temp, { force: true }) }
  log('Video', c.mp4)
}

// Store the real, overscanned view and its logarithmic depth attachment together.
// Camera matrices cover every output frame, including the final endpoint.
async function rgbd(studio,c) {
  check(c.fps===60, 'Depth recording requires a 60 Hz trajectory')
  const {poses,heights,stops,names,strikeTimes}=await studio.page.evaluate(()=>{
    const api=window.studio,poses=api.poses()
    return {poses,heights:poses.map(p=>p[13]-api.terrain(p[12],p[14])),stops:api.stops,names:api.names,strikeTimes:api.strikeTimes}
  })
  const tour=c.route===13,guard=tour?1.14:1.075,dir=join(c.out,'rgbd'),keys=[]
  await mkdir(dir,{recursive:true})
  const last=poses.length-1
  const step=i=>{
    const cue=cueTime(i)
    if(!tour)return cue<16*60 || cue>=26*60&&cue<31*60 || cue>=50*60&&cue<65*60 ? 6 : cue>=65*60 ? 10 : 8
    if(cue<370)return 6
    const a=poses[i]
    // Bound the change in angle and displacement relative to clearance.
    // The full path is still evaluated at 60 Hz in the depth renderer.
    const cap=cue>8000?10:14
    for(let n=5;n<=cap&&i+n<=last;n++){
      const b=poses[i+n]
      const angle=Math.acos(Math.max(-1,Math.min(1,a[8]*b[8]+a[9]*b[9]+a[10]*b[10])))
      const delta=Math.hypot(a[12]-b[12],a[13]-b[13],a[14]-b[14])
      if(angle>.148 || delta>Math.max(14,.64*Math.min(heights[i],heights[i+n])))return n
    }
    return cap
  }
  for(let i=0;i<last;i+=step(i))keys.push(i)
  if(tour){
    const poi=stops.map(s=>({...s,fr:names[s.id][0],en:names[s.id][1]}))
    await writeFile(join(c.out,'places.json'),JSON.stringify(poi,null,2))
    for(const s of poi){
      const f=Math.round(s.t*60)
      const idx=keys.findIndex(i=>Math.abs(i-f)<=3)
      if(idx>=0)keys[idx]=f
      else keys.push(f)
    }
  }
  // Dense tree tops at high speed can expose a large new area even when
  // terrain clearance is high. Preserve the actual view for every output
  // sample where the two adjacent views would otherwise hide the canopy.
  const denseWindows=[[988,1036],[1638,1686],[2236,2276],[4888,4935],[5299,5304],[8114,8170]]
  if(tour)for(const [a,b] of denseWindows){
    for(let i=Math.floor(playbackTime(a));i<=Math.ceil(playbackTime(b));i++)if(!keys.includes(i))keys.push(i)
  }
  // More lateral parallax above the treeline on the way out of Krezk.
  if(tour)for(const cue of [5849,5860,5869,5877,5883,5889]){
    const frame=Math.round(playbackTime(cue))
    if(!keys.includes(frame))keys.push(frame)
  }
  const flashes=tour?strikeTimes:c.route===0?[playbackTime(81)]:[]
  for(const time of flashes)for(let i=Math.round(time*60)-2;i<=Math.ceil((time+playbackTime(.56))*60);i++)
    if(i<=last&&!keys.includes(i))keys.push(i)
  if(!keys.includes(last))keys.push(last)
  keys.sort((a,b)=>a-b)
  const info=[c.width,c.height,guard,poses.length].join(' ')+'\n'+poses.map(l=>l.join(' ')).join('\n')
  const manifest=join(c.out,'poses.txt')
  if(c.resume&&existsSync(manifest)) check(await readFile(manifest,'utf8')===info,'Incompatible capture directory')
  await writeFile(manifest,info)
  await writeFile(join(c.out,'keys.txt'),keys.join('\n')+'\n')
  const start=performance.now()
  let made=0
  for(let n=0;n<keys.length;n++){
    const i=keys[n],file=join(dir,pad(i)+'.rgbd')
    if(i<c.first||i>c.limit)continue
    if(c.resume&&existsSync(file)&&(await stat(file)).size===c.width*c.height*5)continue
    const base=await studio.page.evaluate(async({i,guard,w,h})=>{
      const api=window.studio
      api.render(i/60,guard,false)
      const gl=document.querySelector('#world').getContext('webgl2')
      if(gl.isContextLost()||gl.drawingBufferWidth!==w||gl.drawingBufferHeight!==h)throw Error('Invalid capture surface')
      const src=new Uint8Array(w*h*4)
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,src)
      const depth=api.depth(),bytes=new Uint8Array(w*h*5)
      if(depth.length!==src.length)throw Error('Depth size mismatch')
      for(let j=0,k=0;j<src.length;j+=4){
        bytes[k++]=src[j]; bytes[k++]=src[j+1];bytes[k++]=src[j+2]
        bytes[k++]=depth[j];bytes[k++]=depth[j+1]
      }
      return new Promise((ok,fail)=>{
         const fr=new FileReader()
         fr.onload=()=>ok(fr.result.split(',')[1]);fr.onerror=()=>fail(fr.error)
         fr.readAsDataURL(new Blob([bytes]))
      })
    },{i,guard,w:c.width,h:c.height})
    studio.assertPage()
    const bytes=Buffer.from(base,'base64')
    check(bytes.length===c.width*c.height*5,'Truncated frame')
    await save(file,bytes)
    made++
    if(made<4||made%10===0||n+1===keys.length)log(n+1,'/',keys.length,'frame',i,Math.round((performance.now()-start)/made),'ms/image')
  }
}

async function main() {
  const v = args()
  if (!v) return
  const c = await settings(v)
  log(c.mode, c.key, '→', c.out)
  if (c.mode !== 'encode') {
    let studio
    try {
      try { studio = await openStudio(c, c.software) }
      catch (err) {
        if (c.software) throw err
        log('Native renderer unavailable:', err.message, 'Retrying with SwiftShader.')
        studio = await openStudio(c, true)
      }
      if(c.route===13&&c.mode!=='rgbd'){
        const poi=await studio.page.evaluate(()=>window.studio.stops.map(s=>({
          ...s,fr:window.studio.names[s.id][0],en:window.studio.names[s.id][1]
        })))
        await save(join(c.out,'places.json'),JSON.stringify(poi,null,2))
      }
      if (c.mode === 'rgbd') await rgbd(studio,c)
      if (c.mode === 'stills') await stills(studio, c)
      if (c.mode === 'movie' || c.mode === 'frames') await frames(studio, c)
      if (c.mode === 'movie' || c.mode === 'audio') await audio(studio, c)
    } finally { await studio?.browser.close() }
  }
  if (c.mode === 'encode' || c.mode === 'movie') await encode(c)
  log('Completed in', clock().toFixed(1), 'seconds.')
}
export { settings, openStudio, capture, frames, encode, save, log, root }
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => {
  console.error('Export failed after', stamp(clock()), e.stack || e.message)
  process.exitCode = 1
})
