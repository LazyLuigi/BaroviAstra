import { Euler, Quaternion, Vector3, MathUtils, type PerspectiveCamera } from 'three'
import { X, Z, collide } from './geo'
import { surface } from './land'
import { hitTree } from './woods'

const { clamp, degToRad, damp, smoothstep } = MathUtils
const X_AXIS = new Vector3(1, 0, 0)
const Y_AXIS = new Vector3(0, 1, 0)
const E_LIMIT = X(1536), W_LIMIT = X(0), S_LIMIT = Z(985), N_LIMIT = Z(0)
const TOP_SPEED = 150 / 3.6
const RADIUS = 0.32
const GRAVITY = 9.81
const THRUST = 38
const HOVER = GRAVITY / THRUST
const response = (axis: number, zone = 0.1) => {
  const x = clamp((Math.abs(axis) - zone) / (1 - zone), 0, 1)
  return Math.sign(axis) * (0.54 * x + 0.46 * x ** 3)
}
type AcroOptions = { inputMode: number; curve: number; invertPitch: boolean; invertThrottle: boolean }
type Sticks = { throttle: number; yaw: number; pitch: number; roll: number }
const stickCenter = (s: AcroOptions) => HOVER ** (1 / clamp(s.curve, .4, 3))

/** Mode 2. Positive yaw and roll are rightward. Pushing up pitches nose-down.
 * The throttle channel is unipolar and has no spring or centre dead zone on
 * a transmitter. Standard gamepads reach level hover at the spring centre. */
function readSticks(pad: Gamepad, s: AcroOptions, out: Sticks) {
  const radio = s.inputMode !== 0
  const aetr = s.inputMode === 2
  const zone = radio ? .025 : .09
  const axis = (i: number) => clamp(pad.axes[i] || 0, -1, 1)
  let power = axis(aetr ? 2 : 1) * (s.invertThrottle ? 1 : -1)
  if (radio) out.throttle = .5 * (1 + power)
  else {
    power = response(power, zone)
    const center = stickCenter(s)
    out.throttle = center + power * (power < 0 ? center : 1 - center)
  }
  out.yaw = response(axis(aetr ? 3 : 0), zone)
  out.pitch = response(axis(aetr ? 1 : 3), zone) * (s.invertPitch ? 1 : -1)
  out.roll = response(axis(aetr ? 0 : 2), zone)
}
const editable = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

/**
 * Physical key codes map to ZQSD on a French keyboard,
 * WASD on US keyboards, and an equivalent cluster on other layouts.
 */
export const defaultKeys = {
  forward: 'KeyW', backward: 'KeyS', left: 'KeyA', right: 'KeyD',
  rise: 'Space', fall: 'ControlLeft', boost: 'ShiftLeft', slow: 'AltLeft',
  rollLeft: 'KeyQ', rollRight: 'KeyE',
  lookLeft: 'ArrowLeft', lookRight: 'ArrowRight', lookUp: 'ArrowUp', lookDown: 'ArrowDown',
}
export type FlightKey = keyof typeof defaultKeys

/** Left stick is direction, right stick is sight. In Acro the same two
 * surfaces mirror the sticks of a Mode 2 transmitter. */
class TouchDeck {
  root = document.createElement('div')
  axes = [0, 0, 0, 0, 0, 0]
  holdingThrottle = false
  throttleSample?: number
  private acro = false
  private readonly tags: HTMLElement[] = []
  private readonly powerNub = document.createElement('div')
  private lastPower = NaN
  private release: (() => void)[] = []
  private vertical = document.createElement('div')

  constructor() {
    this.root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;display:none;user-select:none;-webkit-user-select:none;'
    const ring = 'position:absolute;pointer-events:auto;touch-action:none;border-radius:50%;box-sizing:border-box;border:1px solid #ffefce60;background:#131a1c33;'
    for (let side = 0; side < 2; side++) {
      const area = document.createElement('div')
      const nub = side ? document.createElement('div') : this.powerNub
      area.style.cssText = ring + (side ? 'right:' : 'left:') +
        'max(6vw,env(safe-area-inset-' + (side ? 'right' : 'left') + '));width:clamp(90px,23vmin,132px);aspect-ratio:1;bottom:max(7vh,env(safe-area-inset-bottom))'
      nub.style.cssText = 'position:absolute;inset:34%;border-radius:50%;background:#ffe9bc42;border:1px solid #ffefce8a;pointer-events:none'
      const tag = document.createElement('span')
      tag.style.cssText = 'pointer-events:none;position:absolute;left:50%;transform:translateX(-50%);bottom:104%;font:500 12px system-ui;white-space:nowrap;letter-spacing:1px;color:#ffefce;text-shadow:0 1px 5px #000'
      tag.textContent = side ? '↕ PITCH  ↔ ROLL' : '↕ THR  ↔ YAW'
      this.tags.push(tag)
      area.append(nub, tag)
      this.root.append(area)
      let id = -1
      const update = (ev: PointerEvent) => {
        if (ev.pointerId !== id) return
        const rect = area.getBoundingClientRect()
        const dx = ev.clientX - rect.x - rect.width * 0.5
        const dy = ev.clientY - rect.y - rect.height * 0.5
        const radius = rect.width * 0.37
        // Independent limits in Acro. Full yaw must not steal throttle.
        const magnitude = Math.max(radius, this.acro ? 0 : Math.hypot(dx, dy), 1)
        const x = this.axes[side * 2] = clamp(dx / magnitude, -1, 1)
        const y = this.axes[side * 2 + 1] = clamp(dy / magnitude, -1, 1)
        nub.style.transform = 'translate(' + x * radius + 'px,' + y * radius + 'px)'
        if (!side && this.acro) {
          this.holdingThrottle = true
          this.throttleSample = .5 * (1 - y)
          this.lastPower = NaN
        }
      }
      const clear = () => {
        id = -1
        if (!side) {
          this.holdingThrottle = false
          this.lastPower = NaN
        }
        this.axes[side * 2] = this.axes[side * 2 + 1] = 0
        nub.style.transform = ''
      }
      this.release.push(clear)
      area.onpointerdown = e => {
        if (id !== -1) return
        e.preventDefault()
        area.setPointerCapture(id = e.pointerId)
        update(e)
      }
      area.onpointermove = update
      area.onlostpointercapture = area.onpointercancel = area.onpointerup =
        e => { if (id === e.pointerId) clear() }
    }
    this.vertical.style.cssText = 'position:absolute;display:flex;flex-direction:column;gap:7px;right:calc(max(6vw,env(safe-area-inset-right)) + clamp(99px,26vmin,146px));bottom:max(7vh,env(safe-area-inset-bottom))'
    this.root.append(this.vertical)
    for (let j = 0; j < 2; j++) {
      const key = document.createElement('div')
      key.style.cssText = ring + 'position:relative;width:42px;height:42px;display:grid;place-items:center;color:#fff4d6c9;font:20px serif;'
      key.textContent = j ? '↓' : '↑'
      key.onpointerdown = e => {
        e.preventDefault()
        key.setPointerCapture(e.pointerId)
        this.axes[j + 4] = 1
        key.style.background = '#ffeda355'
      }
      const clear = () => {
        this.axes[j + 4] = 0
        key.style.background = '#131a1c33'
      }
      this.release.push(clear)
      key.onlostpointercapture = key.onpointercancel = key.onpointerup = clear
      this.vertical.append(key)
    }
    document.body.append(this.root)
  }

  show(visible: boolean, acro: boolean) {
    if (this.acro !== acro || !visible) this.reset()
    this.acro = acro
    this.root.style.display = visible ? 'block' : 'none'
    this.vertical.style.display = acro ? 'none' : 'flex'
    for (const tag of this.tags) tag.style.display = acro ? 'block' : 'none'
  }

  // Only horizontal travel of the left stick springs back to neutral.
  indicate(power: number) {
    if (!this.acro || this.holdingThrottle || power === this.lastPower) return
    this.lastPower = power
    this.powerNub.style.transform = 'translateY(' + ((1 - 2 * power) * 37 / 0.32) + '%)'
  }

  reset() {
    for (const clear of this.release) clear()
    this.throttleSample = undefined
  }
}

export class Pilot {
  settings = {
    cruise: 18, follow: false, avoid: true, rate: 1, tilt: 0, curve: 1, assist: false, stabilization: 1,
    inputMode: 0, invertPitch: false, invertThrottle: false
  }
  bindings: Record<string, string> = { ...defaultKeys }
  speed = 0
  // Stick position is distinct from motor output after expo and motor lag.
  readonly sticks: Sticks = { throttle: HOVER, yaw: 0, pitch: 0, roll: 0 }
  private readonly padInput: Sticks = { ...this.sticks }
  private padLatch = NaN
  private tourPower = NaN
  private padIndex = -1
  private lastCurve = 1
  throttle = HOVER
  mist = 0
  onControl?: () => void

  private readonly camera: PerspectiveCamera
  private readonly canvas: HTMLCanvasElement
  private readonly events = new AbortController()
  private readonly keys = new Set<string>()
  private readonly deck?: TouchDeck
  private readonly velocity = new Vector3()
  private readonly body = new Quaternion()
  private readonly omega = new Vector3()
  private readonly delta = new Quaternion()
  private readonly view = new Quaternion()
  private readonly angles = new Euler(0, 0, 0, 'YXZ')
  private readonly aimVelocity = new Vector3()
  private readonly dir = new Vector3()
  private readonly temp = new Vector3()
  private readonly candidate = new Vector3()
  private readonly normal = new Vector3()
  private readonly inward = new Vector3()
  private drag = -1
  private dx = 0
  private dy = 0
  private yaw = 0
  private pitch = 0
  private bank = 0
  private goalHeight = -1
  private elapsed = 0
  private _active = false
  private _hud = true
  private _acro = false
  private _photo = false

  get active() { return this._active }
  set active(flag: boolean) {
    if (flag === this._active) return
    this._active = flag
    if (!flag) {
      this.clear()
      this.tourPower = NaN
      if (document.pointerLockElement === this.canvas) document.exitPointerLock()
    }
    this.updateDeck()
  }
  get hud() { return this._hud }
  set hud(flag: boolean) {
    if (flag === this._hud) return
    this._hud = flag
    this.updateDeck()
  }
  get acro() { return this._acro }
  set acro(flag: boolean) {
    if (flag === this._acro) return
    this._acro = flag
    this.clear()
    this.resetSticks()
    this.align()
    this.updateDeck()
  }
  get photo() { return this._photo }
  set photo(flag: boolean) {
    if (flag === this._photo) return
    this._photo = flag
    this.sync()
    this.updateDeck()
  }

  constructor(camera: PerspectiveCamera, canvas: HTMLCanvasElement) {
    this.camera = camera
    this.canvas = canvas
    if (navigator.maxTouchPoints || matchMedia('(any-pointer: coarse)').matches) this.deck = new TouchDeck()
    canvas.style.touchAction = 'none'
    const signal = this.events.signal
    window.addEventListener('keydown', e => {
      if (e.metaKey || editable(e.target) || !Object.values(this.bindings).includes(e.code)) return
      if (!this.active && !e.repeat) this.onControl?.()
      if (!this.active) return
      e.preventDefault()
      this.keys.add(e.code)
    }, { signal })
    window.addEventListener('keyup', e => this.keys.delete(e.code), { signal })
    window.addEventListener('blur', () => this.clear(), { signal })
    document.addEventListener('visibilitychange', () => this.clear(), { signal })
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0 || this.drag !== -1) return
      if (!this.active) this.onControl?.()
      if (!this.active || document.pointerLockElement === canvas) return
      e.preventDefault()
      this.drag = e.pointerId
      canvas.setPointerCapture(e.pointerId)
    }, { signal })
    const endDrag = (e: PointerEvent) => { if (e.pointerId === this.drag) this.drag = -1 }
    canvas.addEventListener('pointerup', endDrag, { signal })
    canvas.addEventListener('pointercancel', endDrag, { signal })
    canvas.addEventListener('lostpointercapture', endDrag, { signal })
    canvas.addEventListener('dblclick', () => this.lock(), { signal })
    // Drag motion remains usable where pointer lock is forbidden (e.g. embedded views).
    canvas.addEventListener('pointermove', e => {
      if (e.pointerId !== this.drag || !this.active || document.pointerLockElement === canvas) return
      this.dx += e.movementX
      this.dy += e.movementY
    }, { signal })
    document.addEventListener('mousemove', e => {
      if (this.active && document.pointerLockElement === canvas) {
        this.dx += e.movementX
        this.dy += e.movementY
      }
    }, { signal })
    canvas.addEventListener('wheel', e => {
      if (!this.active) return
      e.preventDefault()
      const amount = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1)
      if (this.acro && !this.photo) {
        this.sticks.throttle = clamp(this.sticks.throttle - clamp(amount, -150, 150) * .00035, 0, 1)
        this.padLatch = this.padInput.throttle
        return
      }
      this.settings.cruise = clamp(this.settings.cruise * Math.exp(-clamp(amount, -150, 150) * 0.00125), 1, TOP_SPEED)
    }, { signal, passive: false })
    this.sync()
  }

  private clear() {
    this.keys.clear()
    this.drag = -1
    this.dx = this.dy = 0
    this.deck?.reset()
  }

  private updateDeck() {
    this.deck?.show(this.active && this.hud, this.acro && !this.photo)
  }

  lock() {
    if (!this.active || document.pointerLockElement === this.canvas || !this.canvas.requestPointerLock) return
    try { this.canvas.requestPointerLock()?.catch(() => {}) } catch { /* drag remains active */ }
  }

  dispose() {
    this.active = false
    this.events.abort()
    this.deck?.root.remove()
  }

  private align() {
    this.body.copy(this.camera.quaternion)
    if (this.acro && !this.photo) {
      // Remove the fixed camera mount before recovering the aircraft pose.
      // Otherwise toggling Acro or resetting would add the tilt a second time.
      this.body.multiply(this.delta.setFromAxisAngle(X_AXIS, -degToRad(this.settings.tilt)))
    }
    this.angles.setFromQuaternion(this.body, 'YXZ')
    this.yaw = this.angles.y
    this.pitch = this.angles.x
    this.bank = this.angles.z
    this.omega.set(0, 0, 0)
    this.goalHeight = -1
    this.dx = this.dy = 0
  }

  private resetSticks() {
    this.padLatch = this.tourPower = NaN
    this.padIndex = -1
    this.lastCurve = this.settings.curve
    this.sticks.throttle = stickCenter(this.settings)
    this.sticks.yaw = this.sticks.pitch = this.sticks.roll = 0
    this.throttle = HOVER
  }

  /** Match an arbitrary route/fast-travel end pose without snapping the camera. */
  sync() {
    this.align()
    this.resetSticks()
    this.speed = 0
    this.velocity.set(0, 0, 0)
    this.boundary(this.camera.position)
  }

  private key(id: FlightKey) {
    const k = this.bindings[id]
    return +(this.keys.has(k) || (k?.endsWith('Left') && this.keys.has(k.replace(/Left$/, 'Right')) && !k.startsWith('Arrow')))
  }

  private boundary(p: Vector3) {
    const west = p.x - W_LIMIT, east = E_LIMIT - p.x
    const north = p.z - N_LIMIT, south = S_LIMIT - p.z
    const d = Math.min(east, west, north, south)
    this.mist = 1 - smoothstep(d, 180, 365)
    // Blended corner normals keep the return arc continuous in a corner.
    this.inward.set(Math.max(0, 310 - west) - Math.max(0, 310 - east), 0,
      Math.max(0, 310 - north) - Math.max(0, 310 - south)).normalize()
    return d
  }

  private controller() {
    if (typeof navigator.getGamepads !== 'function') return
    try {
      const pads = navigator.getGamepads()
      for (let i = 0; i < pads.length; ++i) if (pads[i]?.connected) return pads[i]!
    } catch { /* permissions policy may disable gamepads in sandboxed iframes */ }
  }

  /** Read the four physical inputs even with a paused flight. This does not
   * acquire throttle or alter the cinematic takeover baseline. */
  previewChannels(): Sticks | null {
    const pad = this.controller()
    if (!pad || pad.axes.length < 4) return null
    const channels = { throttle: 0, yaw: 0, pitch: 0, roll: 0 }
    readSticks(pad, this.settings, channels)
    return channels
  }

  wantsControl() {
    const pad = this.controller()
    if (!pad) { this.tourPower = NaN; return false }
    if (pad.buttons[0]?.pressed) return true
    if (!this.acro && !this.settings.inputMode) return pad.axes.slice(0, 4).some(v => Math.abs(v) > .26)
    // Non-centering throttle sticks can sit at either endpoint during a film.
    // A stationary transmitter must not take over a tour automatically.
    readSticks(pad, this.settings, this.padInput)
    const { throttle, pitch, roll, yaw } = this.padInput
    if (!Number.isFinite(this.tourPower)) this.tourPower = throttle
    return Math.max(Math.abs(pitch), Math.abs(roll), Math.abs(yaw)) > .12 ||
      Math.abs(throttle - this.tourPower) > .1
  }

  private acroSticks(pad: Gamepad | undefined, dt: number) {
    const s = this.settings, out = this.sticks, raw = this.padInput
    if (s.curve !== this.lastCurve) {
      // Keep motor command continuous when changing the throttle curve.
      out.throttle **= clamp(this.lastCurve, .4, 3) / clamp(s.curve, .4, 3)
      this.lastCurve = s.curve
    }
    if (pad && pad.axes.length >= 4) {
      if (this.padIndex !== pad.index) this.padLatch = NaN
      this.padIndex = pad.index
      readSticks(pad, s, raw)
      // Keyboard and touch latch the throttle until the physical stick moves.
      if (!Number.isFinite(this.padLatch) || Math.abs(raw.throttle - this.padLatch) > .035) {
        out.throttle = raw.throttle
        this.padLatch = NaN
      }
    } else {
      if (this.padIndex !== -1) out.throttle = stickCenter(s)
      this.padIndex = -1
      raw.yaw = raw.pitch = raw.roll = 0
    }
    const d = this.deck
    const touch = (i: number) => response(d?.axes[i] ?? 0, .035)
    const power = clamp(this.key('forward') - this.key('backward') + this.key('rise') - this.key('fall'), -1, 1)
    if (d?.throttleSample !== undefined || power) {
      if (d?.throttleSample !== undefined) {
        // A brief tap can begin and end between two rendered frames.
        out.throttle = d.throttleSample
        if (!d.holdingThrottle) d.throttleSample = undefined
      } else {
        const slew = this.key('slow') ? .16 : this.key('boost') ? 1.5 : .72
        out.throttle = clamp(out.throttle + dt * power * slew, 0, 1)
      }
      this.padLatch = raw.throttle
    }
    d?.indicate(out.throttle)
    // Two physical keyboard clusters mirror both sticks. Arrow up pushes the
    // right stick forwards, rotating the nose down around local +X.
    out.yaw = clamp(raw.yaw + touch(0) + this.key('right') - this.key('left'), -1, 1)
    out.roll = clamp(raw.roll + touch(2) + this.key('lookRight') - this.key('lookLeft')
      + this.key('rollRight') - this.key('rollLeft'), -1, 1)
    out.pitch = clamp(raw.pitch - touch(3) + this.key('lookUp') - this.key('lookDown'), -1, 1)
    return out
  }

  /** Simulation time is in seconds. Pass unpaused wall time during photo mode. */
  update(deltaSeconds: number) {
    if (!this.active || !(deltaSeconds > 0) || !Number.isFinite(deltaSeconds)) return
    const dt = Math.min(0.16, deltaSeconds)
    const s = this.settings
    const acro = this.acro && !this.photo
    const stick = this.controller()
    const touch = this.deck?.axes
    const button = (i: number) => (acro && s.inputMode) ? 0 : stick?.buttons[i]?.value ?? 0
    const boost = this.key('boost') || button(5)
    const slow = this.key('slow') || button(4)
    const rate = clamp(s.rate, 0.1, 3) * (slow ? 0.4 : 1)
    const stabilize = clamp(s.stabilization, 0, 1)
    const pos = this.camera.position
    const vel = this.velocity
    const ground = surface(pos.x, pos.z)
    const distance = this.boundary(pos)
    const turnBack = 1 - smoothstep(distance, 74, 232)
    const mouseGain = 0.0026 * rate
    const mx = clamp(this.dx, -650, 650) * mouseGain
    const my = clamp(this.dy, -650, 650) * mouseGain
    this.dx = this.dy = 0
    this.elapsed += dt

    if (acro) {
      // Body axes of a real quad. Rotation is composed in local space, with
      // no Euler pitch singularity, so inverted flight and full rolls work.
      const input = this.acroSticks(stick, dt)
      const wx = -input.pitch * degToRad(360) * rate
      const wy = -input.yaw * degToRad(250) * rate
      const wz = -input.roll * degToRad(360) * rate
      const command = input.throttle ** clamp(s.curve, .4, 3)
      const iterations = Math.ceil(dt * 120)
      const h = dt / iterations
      for (let i = 0; i < iterations; ++i) {
        this.omega.x = damp(this.omega.x, wx, 38, h)
        this.omega.y = damp(this.omega.y, wy, 31, h)
        this.omega.z = damp(this.omega.z, wz, 38, h)
        this.dir.copy(this.omega).multiplyScalar(h)
        this.dir.x += my / iterations
        this.dir.z -= mx / iterations
        const angle = this.dir.length()
        if (angle > 1e-8) this.body.multiply(this.delta.setFromAxisAngle(this.dir.divideScalar(angle), angle)).normalize()
        this.dir.set(0, 1, 0).applyQuaternion(this.body)
        let target = command
        if (s.assist && this.dir.y > .25) {
          // Optional vertical damping only near hover, never auto-level or
          // alter the two endpoints of the throttle channel.
          const mix = (1 - smoothstep(Math.abs(command - HOVER), .015, .18)) * smoothstep(this.dir.y, .25, .6)
          const corrected = (GRAVITY - vel.y * 1.8) / (this.dir.y * THRUST)
          target += mix * (clamp(corrected, 0, .73) - HOVER)
        }
        this.throttle = damp(this.throttle, clamp(target, 0, 1), 34, h)
        vel.addScaledVector(this.dir, this.throttle * THRUST * h)
        vel.y -= GRAVITY * h
        vel.multiplyScalar(Math.exp(-(0.05 + vel.length() * 0.009 + (s.assist ? 0.15 : 0)) * h))
      }
      this.view.copy(this.body).multiply(this.delta.setFromAxisAngle(X_AXIS, degToRad(s.tilt)))
    } else {
      const axis = (i: number) => response((stick?.axes[i] ?? 0) + (touch?.[i] ?? 0))
      const lx = axis(0), ly = axis(1), rx = axis(2), ry = axis(3)
      const roll = this.key('rollLeft') - this.key('rollRight')
      const fore = this.key('forward') - this.key('backward')
      const strafe = this.key('right') - this.key('left')
      const rise = this.key('rise') - this.key('fall') + button(7) - button(6) + (touch?.[4] ?? 0) - (touch?.[5] ?? 0)
      const turn = this.key('lookLeft') - this.key('lookRight')
      const tilt = this.key('lookUp') - this.key('lookDown')
      const f = clamp(fore - ly, -1, 1)
      const r = clamp(strafe + lx, -1, 1)
      const speed = clamp(s.cruise, 1, TOP_SPEED) * (slow ? 0.12 : boost ? 2.45 : this.photo ? 0.3 : 1)
      const spin = clamp(turn - rx, -1, 1) * rate * 1.8
      this.yaw += spin * dt - mx
      this.pitch += clamp(tilt - ry, -1, 1) * rate * 1.5 * dt - my
      this.pitch = clamp(this.pitch, -1.545, 1.545)
      const lean = clamp(spin - mx / dt, -2, 2)
      const goal = (roll + button(2) - button(1)) * 0.85 + (this.photo ? 0 : (lean * 0.065 - r * 0.13) * (1.45 - stabilize * 0.6))
      this.bank = damp(this.bank, goal, 8, dt)
      if (turnBack > 0) {
        const heading = Math.atan2(-this.inward.x, -this.inward.z)
        const delta = heading - this.yaw
        this.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-2.2 * dt * turnBack))
      }
      this.view.setFromEuler(this.angles.set(this.pitch, this.yaw, this.bank, 'YXZ'))
      const follow = s.follow && !this.photo
      const dir = this.aimVelocity.set(0, 0, -f)
      if (follow) dir.applyAxisAngle(Y_AXIS, this.yaw)
      else dir.applyQuaternion(this.view)
      dir.x += r * Math.cos(this.yaw)
      dir.z -= r * Math.sin(this.yaw)
      if (!follow) dir.y += 0.82 * rise
      dir.clampLength(0, 1).multiplyScalar(Math.min(TOP_SPEED, speed))
      if (follow) {
        if (this.goalHeight < 0) this.goalHeight = Math.max(1.2, pos.y - ground)
        this.goalHeight = Math.max(0.55, this.goalHeight + rise * speed * 0.65 * dt)
        const ahead = surface(pos.x + dir.x * 0.23, pos.z + dir.z * 0.23)
        dir.y = clamp((Math.max(ground, ahead) + this.goalHeight - pos.y) * 4, -26, 31)
      } else this.goalHeight = -1
      const easing = this.photo ? 12 : 9.5 - 4.4 * stabilize
      // Estimate motor load from target acceleration, lift and air drag.
      this.temp.subVectors(dir, vel).multiplyScalar(easing)
      this.temp.addScaledVector(vel, 0.05 + vel.length() * 0.009)
      this.temp.y += 9.81
      this.throttle = damp(this.throttle, clamp(this.temp.length() / 38, 0, 1), 16, dt)
      vel.lerp(dir, 1 - Math.exp(-easing * dt))
    }

    if (turnBack > 0) {
      // Wind pulls the aircraft back into the valley, without a hard seam.
      const normalSpeed = vel.dot(this.inward)
      const target = 22 * turnBack
      if (normalSpeed < target) vel.addScaledVector(this.inward, (target - normalSpeed) * (1 - Math.exp(-turnBack * 12 * dt)))
    }
    if (s.avoid && !this.photo && (!acro || s.assist)) this.avoid(dt, ground)
    vel.clampLength(0, TOP_SPEED)
    const subdivisions = Math.max(1, Math.ceil(vel.length() * dt / (RADIUS * 0.77)))
    for (let n = 0; n < subdivisions; ++n) this.move(dt / subdivisions)
    this.speed = vel.length()
    this.boundary(pos)
    if (!this.photo && !acro && stabilize < 1) {
      const jitter = (1 - stabilize) * (0.00055 + this.speed * 0.00004)
      this.view.multiply(this.delta.setFromAxisAngle(X_AXIS, jitter * (Math.sin(this.elapsed * 24) + 0.4 * Math.sin(this.elapsed * 41))))
    }
    if (acro) this.camera.quaternion.copy(this.view).normalize()
    else this.camera.quaternion.slerp(this.view, 1 - Math.exp(-dt * (this.photo ? 19 : 42 - 30 * stabilize))).normalize()
  }

  /** Forward clearance probe biases the drone away from approaching solids.
   * The shorter, swept-radius contact solver stays enabled without assistance. */
  private avoid(dt: number, ground: number) {
    const vel = this.velocity
    if (vel.lengthSq() < 1) return
    const pos = this.camera.position
    const ahead = this.candidate
    for (let i = 1; i <= 3; i++) {
      ahead.copy(pos).addScaledVector(vel, i * 0.052)
      const floor = surface(ahead.x, ahead.z)
      if (floor > ground + 0.015 && ahead.y < floor + 0.35 && vel.y >= -2) {
        vel.y = Math.max(vel.y, Math.min(9, (floor + 0.35 - ahead.y) * 7))
      }
      this.temp.copy(ahead)
      if (collide(ahead, RADIUS * 1.8) || hitTree(ahead, RADIUS * 1.8)) {
        const n = this.normal.subVectors(ahead, this.temp).normalize()
        const contact = vel.dot(n)
        if (contact < 0) vel.addScaledVector(n, -contact * (1 - Math.exp(-22 * dt / i)))
        break
      }
    }
  }

  private move(dt: number) {
    const p = this.camera.position
    const v = this.velocity
    const q = this.candidate.copy(p).addScaledVector(v, dt)
    for (let i = 0; i < 2; i++) {
      this.temp.copy(q)
      const first = collide(q, RADIUS)
      const second = hitTree(q, RADIUS)
      if (!first && !second) break
      const n = this.normal.subVectors(q, this.temp).normalize()
      const incoming = v.dot(n)
      if (incoming < 0) v.addScaledVector(n, -incoming * 1.025)
    }
    // Prevent sudden vertical jumps when a shallow approach meets a cliff.
    const minY = surface(q.x, q.z) + 0.22
    if (q.y < minY) {
      const step = Math.hypot(q.x - p.x, q.z - p.z)
      if (minY > Math.max(p.y, surface(p.x, p.z) + 0.22) + step * 1.2 + 0.01) {
        q.x = p.x
        q.z = p.z
        q.y = Math.max(surface(p.x, p.z) + 0.22, q.y)
        v.x = v.z = 0
      } else q.y = minY
      v.y = Math.max(0, v.y)
    }
    p.copy(q)
  }
}
