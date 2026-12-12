/** Render two identical passes without the score. Their difference isolates
 * thunder, including its delay, stereo placement, echoes and reverb. */
import { registerHooks } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PerspectiveCamera, Vector3 } from 'three'

const sources = new URL('../src/', import.meta.url).href
registerHooks({
  resolve(id, context, next) {
    if (context.parentURL?.startsWith(sources) && /^\.\/[\w-]+$/.test(id)) id += '.ts'
    return next(id, context)
  }
})
const { renderWav } = await import('../src/audio.ts')
const { route } = await import('../src/director.ts')
const { journey } = await import('../src/journey.ts')
const { strikeTimes, strikePulse, thunderDistance } = await import('../src/strike.ts')
const { durations, cueTime } = await import('../src/timing.ts')
const out = process.argv[2]
if (!out) throw Error('Specify a temporary folder for the two sound passes.')
await mkdir(out, { recursive: true })

// Match the Grand Tour studio clock at 30 updates per second. The mixer
// restarts with the same noise seed and sound sources for both passes.
for (const storm of [false, true]) {
  const camera = new PerspectiveCamera(), last = new Vector3()
  const wav = renderWav(durations[13], seconds => {
    const time = cueTime(seconds)
    route(camera, 13, time)
    const speed = seconds ? last.distanceTo(camera.position) * 30 : 27
    last.copy(camera.position)
    const f = { camera, speed, time, mist: 0, flash: 0, bolt: 0 }
    journey(f, 13, time)
    if (storm) {
      const i = strikeTimes.findIndex(t => time >= t && time - t < .56)
      if (i !== -1) {
        f.bolt = i + 1
        f.flash = strikePulse(f.bolt, time - strikeTimes[i])
        f.thunderDistance = thunderDistance(f.bolt, camera.position)
      }
    }
    return f
  }, { music: 0, ambient: .7, motor: 0, master: 1 })
  const file = join(out, storm ? 'effects.wav' : 'ambience.wav')
  await writeFile(file, wav)
  console.log('Rendered', file)
}
