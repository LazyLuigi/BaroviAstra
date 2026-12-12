/**
 * node tools/check-journey.mjs  (Node 22.18+)
 * Exercise the production weather, lens and lightning systems without WebGL.
 * Compare their numeric signals, not pixels or the sound mix.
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
const { journey, solarDirection } = await import('../src/journey.ts')
const { cameraGlass, pickup } = await import('../src/lens.ts')
const { route, lengths, grandStops, chapters } = await import('../src/director.ts')
const { strikeTimes, strikePulse, strikes, thunderDistance } = await import('../src/strike.ts')

const { cueTime, playbackTime, durations, frameCount } = await import('../src/timing.ts')

// Every route must still reach its authored endpoint, including those
// whose new duration falls between video frames or Opus packets.
assert.equal(durations.length, 14)
assert.equal(cueTime(10), 7)
for (const [id, seconds] of durations.entries()) {
  assert.ok(Math.abs(cueTime(seconds) - lengths[id]) < 1e-10)
  for (const fps of [30, 60]) {
    const n = frameCount(seconds, fps)
    assert.ok((n - 1) / fps < seconds && n / fps >= seconds - 1e-10)
  }
}
assert.deepEqual([0,13].map(id => [30,60].map(fps => frameCount(durations[id], fps))),
  [[3858,7715], [6172,12343]])
assert.equal(playbackTime(strikeTimes[0]), 155)
assert.equal(chapters.length, 22)
for (const [i, chapter] of chapters.entries()) {
  assert.equal(chapter.id, grandStops[i].id)
  assert.ok(Math.abs(cueTime(chapter.t) - grandStops[i].t) < 1e-10)
}
console.log('Verified 70% playback, fractional frame counts and all 22 chapter times.')

const camera = new T.PerspectiveCamera()
const clear = [0, 0, 0, 0]
const weather = (time, flight = 13) => {
  const f = { flight, time }
  journey(f, flight, time)
  return f
}
const glass = cameraGlass()

// Isolate each surface at its actual position on the tour. Raising the
// drone or hovering removes fresh spray while moisture on the glass lingers.
for (const [time, channel, place] of [
  [3.1, 'x', 'gates'], [11.93, 'x', 'village'],
  [22.43, 'y', 'Tser camp'], [79.83, 'y', 'Yester Hill'],
  [16.77, 'z', 'Ivlis'], [26.83, 'z', 'Tser Falls'], [72.57, 'z', 'Luna'], [115, 'z', 'Zarovich']
]) {
  const f = weather(time)
  route(camera, 13, time)
  const p = camera.position
  const spray = (speed, lift = 0) => pickup(new T.Vector4(), p.clone().setY(p.y + lift), speed)
  assert.ok(glass(f, true)[channel] > .65, place + ' missed timed pickup')
  assert.deepEqual(glass(f, false).toArray(), clear, place + ' disabled')
  assert.deepEqual(spray(0).toArray(), clear, place + ' hover')
  assert.deepEqual(spray(40, 6).toArray(), clear, place + ' altitude')
  assert.ok(spray(40)[channel] > .65 && spray(40)[channel] > spray(12)[channel] && spray(12)[channel] > 0,
    place + ' speed response')
}
assert.equal(glass({ ...weather(3.1), rain: 1 }, true).x, 0, 'heavy rain should wash mud off')
assert.equal(glass({ ...weather(115), snow: 1 }, true).w, 0, 'snow cannot add rain droplets')
for (const time of [16.77, 72.57, 115]) {
  const { z: water, w: rain } = glass(weather(time), true)
  assert.ok(water > .9, 'surface spray at ' + time)
  assert.ok(time === 115 ? rain > .9 : rain === 0, 'rain must be independent of spray at ' + time)
}
for (const time of [54, 63.45, 124]) {
  const f = weather(time)
  assert.ok(f.snow > .6 && !f.rain && f.wind > .8, 'mountain squall at ' + time)
}
for (const time of [0, 38, 91, 138, 144]) {
  const f = weather(time)
  assert.ok(!f.snow && !f.rain && f.clouds < .75 && glass(f, true).length() < .01, 'clearing at ' + time)
}
console.log('Verified road mud, dew, spray, rain, dry intervals and mountain snow.')

// Compare samples in exact reverse order using a second, cold lens cache.
// Adjacent frames must also agree with a numerical integral of wind speed.
// This catches a time * wind shortcut even when it is reproducible.
function sample(f, lens) {
  const sun = solarDirection(new T.Vector3(), f.hour, f.windTime)
  assert.ok(Math.abs(sun.length() - 1) < 1e-10)
  const drops = lens(f, true).toArray()
  assert.ok(drops.every(v => v >= 0 && v <= 1))
  return [f.hour, f.fog, f.clouds, f.rain, f.snow, f.wind, f.windTime, ...sun, ...drops]
}
const replay = cameraGlass()
for (const id of [13, 0]) {
  const frames = []
  let previous
  for (let i = 0; i <= lengths[id] * 60; i++) {
    const f = weather(i / 60, id)
    if (!i) assert.equal(f.windTime, 0)
    else {
      const travel = f.windTime - previous.windTime
      assert.ok(travel > 0 && Math.abs(travel - (previous.wind + f.wind) / 120) < 1e-6,
        'wind integral, flight ' + id + ' at ' + f.time)
      assert.ok(f.hour >= previous.hour, 'reversed daylight')
    }
    frames.push(sample(f, glass))
    previous = f
  }
  for (let i = frames.length - 1; i >= 0; i--) {
    assert.deepEqual(sample(weather(i / 60, id), replay), frames[i], 'seek mismatch, flight ' + id + ' frame ' + i)
  }
  console.log('Verified forward and reverse weather on flight', id, 'over', frames.length, 'frames.')
}

// Probe each production discharge, including the return stroke and its
// visible mesh. A seek back to the peak must restore it after the tail.
const scene = new T.Scene()
const update = strikes(scene)
assert.deepEqual(strikeTimes, [108.5, 114.9, 117.2])
assert.equal(scene.children.length, strikeTimes.length)
for (const [i, start] of strikeTimes.entries()) {
  const bolt = i + 1
  const flash = age => {
    update({ time: start + age, bolt })
    const energy = scene.children[i].material.uniforms.energy.value
    const visible = scene.children.filter(m => m.visible)
    const pulse = strikePulse(bolt, age)
    assert.equal(visible.length, pulse > 0 ? 1 : 0)
    if (visible.length) assert.equal(visible[0], scene.children[i])
    assert.equal(energy > 0, pulse > 0)
    return [pulse, energy]
  }
  route(camera, 13, start)
  assert.ok(weather(start).rain > .4 && thunderDistance(bolt, camera.position) > 0)
  assert.deepEqual(flash(-1 / 60), [0, 0])
  const peak = flash(0)
  assert.ok(peak[0] > .2 && peak[0] > flash(.08)[0], 'initial stroke ' + bolt)
  const after = [.17, .12, .21][i]
  assert.ok(flash(after)[0] > flash(after - .03)[0], 'return stroke ' + bolt)
  assert.deepEqual(flash(.57), [0, 0])
  assert.deepEqual(flash(0), peak)
}
update({ time: 144, bolt: 0 })
assert.ok(scene.children.every(mesh => !mesh.visible))
console.log('Verified three timed flashes, secondary discharges and lightning mesh visibility.')
