/**
 * Deterministic Mode 2 tests. Exercise real Pilot physics, handlers and
 * camera alignment. Only DOM, physical sticks and touch hardware are simulated.
 * Run with Node 22.18+ from the project directory.
 */
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { PerspectiveCamera, Vector3 } from 'three'

const sources = new URL('../src/', import.meta.url).href
registerHooks({
  resolve(id, context, next) {
    if (context.parentURL?.startsWith(sources) && /^\.\/[\w-]+$/.test(id)) id += '.ts'
    return next(id, context)
  }
})
const {Pilot} = await import('../src/pilot.ts')
const hover = 9.81 / 38
const close = (a,b,eps=1e-6) => assert.ok(Math.abs(a-b)<eps, a+' != '+b)
class Element extends EventTarget {
  style={}
  children=[]
  append(...children) { this.children.push(...children) }
  getBoundingClientRect() { return {x:0,y:0,width:100,height:100} }
  setPointerCapture() {}
  remove() {}
}
function send(target, type, fields) {
  target.dispatchEvent(Object.assign(new Event(type), fields))
}
Object.assign(globalThis, {
  HTMLElement:Element,
  window:new EventTarget(),
  document:Object.assign(new EventTarget(),{body:new Element(),createElement:()=>new Element()}),
  matchMedia:()=>({matches:false})
})
const pad = {index:0,connected:true,axes:[],buttons:[]}
const nav = {maxTouchPoints:0,getGamepads:()=>pad.connected?[pad]:[]}
Object.defineProperty(globalThis,'navigator',{value:nav,configurable:true})

const cam = new PerspectiveCamera(66,16/9,.16,12500), canvas = new Element()
const launch = new Vector3(0,1700,0)
let pilot
function reset(axes=null,mode=0,touch=false) {
  pilot?.dispose()
  nav.maxTouchPoints=touch?2:0
  pad.connected=!!axes
  pad.axes=axes??[]
  cam.position.copy(launch)
  cam.quaternion.identity()
  pilot=new Pilot(cam,canvas)
  pilot.settings.inputMode=mode
  pilot.active=true
  pilot.acro=true
}
function fly(n,fps=60) {
  for(let i=0;i<n;++i)pilot.update(1/fps)
  close(cam.quaternion.length(),1)
}
const facing=()=>cam.getWorldDirection(new Vector3())
const roof=()=>new Vector3(0,1,0).applyQuaternion(cam.quaternion)
const press=code=>send(window,'keydown',{code})
const release=code=>send(window,'keyup',{code})

// A spring-centered gamepad holds level hover even after changing expo.
// A real radio has an absolute range, including zero and midpoint.
reset([0,0,0,0])
assert.ok(!pilot.settings.assist)
for(const curve of [.5,1,2.5]){
  pilot.settings.curve=curve
  fly(60)
  close(cam.position.y,launch.y)
  close(pilot.throttle,hover)
}
for(const mode of [0,1,2]){
  reset([0,0,0,0],mode)
  const t=mode===2?2:1, p=mode===2?1:3
  const y=mode===2?3:0, r=mode===2?0:2
  close(pilot.previewChannels().throttle,mode?.5:hover)
  pad.axes[t]=1
  assert.ok(!pilot.wantsControl(),'Idle transmitter took over a film')
  fly(30)
  assert.ok(cam.position.y<launch.y-1)
  close(pilot.sticks.throttle,0)
  pad.axes[t]=-1
  assert.ok(pilot.wantsControl())
  fly(60)
  close(pilot.throttle,1)
  assert.ok(cam.position.y>launch.y)
  // Reading the panel must never move the aircraft or mutate its controls.
  pilot.active=false
  const prior={...pilot.sticks}
  pad.axes[y]=1;pad.axes[r]=-1;pad.axes[p]=-1
  assert.deepEqual(pilot.previewChannels(),{throttle:1,yaw:1,roll:-1,pitch:1})
  pilot.settings.invertPitch=pilot.settings.invertThrottle=true
  assert.deepEqual(pilot.previewChannels(),{throttle:0,yaw:1,roll:-1,pitch:-1})
  assert.deepEqual(pilot.sticks,prior)
  for(const sign of [-1,1]){
    for(const axis of [p,r,y]){
      reset([0,0,0,0],mode)
      pad.axes[axis]=sign
      fly(7)
      if(axis===p) {
        assert.ok(facing().y*sign>.2,'Right stick pitch reversed')
        close(facing().x,0)
        close(roof().x,0)
      }
      if(axis===r) {
        assert.ok(roof().x*sign>.2,'Right stick roll reversed')
        close(facing().y,0);close(facing().x,0)
      }
      if(axis===y) {
        assert.ok(facing().x*sign>.2,'Left stick yaw reversed')
        close(roof().x,0);close(facing().y,0)
      }
    }
  }
}
console.log('Verified throttle endpoints, tilt directions and isolated channels on three controller profiles')

// The body remains inverted when the roll stick returns to centre. Gravity
// and thrust still act independently. Update frequencies share 120 Hz substeps.
const snapshots=[]
for(const hz of [30,60,120]){
  reset([0,0,1,0])
  fly(hz/2,hz)
  pad.axes[2]=0
  fly(hz/2,hz)
  assert.ok(roof().y<-.999)
  assert.ok(cam.position.y<launch.y-3)
  snapshots.push(cam.quaternion.clone())
}
for(const q of snapshots)close(q.angleTo(snapshots[0]),0)

// Keyboard left cluster = throttle and yaw, right = pitch and roll.
// Event.code is identical on physical AZERTY and QWERTY keyboards.
reset()
assert.equal(pilot.previewChannels(),null)
press('KeyW');fly(15);release('KeyW')
const held=pilot.sticks.throttle
assert.ok(held>hover);fly(15);close(pilot.sticks.throttle,held)
close(facing().y,0)
press('KeyS');fly(15);release('KeyS');close(pilot.sticks.throttle,hover)
press('KeyD');fly(6);release('KeyD')
assert.ok(facing().x>.2);close(roof().x,0)
reset()
press('ArrowUp');fly(6);release('ArrowUp')
assert.ok(facing().y<-.2)
reset()
press('ArrowLeft');fly(6);release('ArrowLeft')
assert.ok(roof().x<-.2)
reset()
send(canvas,'pointerdown',{button:0,pointerId:1})
send(canvas,'pointermove',{pointerId:1,movementX:80,movementY:-100})
fly(1)
assert.ok(facing().y<-.15&&roof().x>.15)
send(canvas,'wheel',{deltaMode:0,deltaY:-100})
fly(1)
assert.ok(pilot.sticks.throttle>hover)
console.log('Verified inverted flight, gravity, 30/60/120 Hz rates, keyboard throttle retention and mouse')

// Left touch stick can reach full throttle and yaw simultaneously. Only
// throttle remains latched when released. The right stick springs to neutral.
reset(null,0,true)
const [left,right] = document.body.children.at(-1).children
const pointer=(pointerId,clientX,clientY)=>({pointerId,clientX,clientY,preventDefault(){}})
left.onpointerdown(pointer(1,87,13))
right.onpointerdown(pointer(2,13,13))
fly(1)
assert.deepEqual(pilot.sticks,{throttle:1,yaw:1,pitch:1,roll:-1})
left.onpointerup(pointer(1,87,13))
right.onpointerup(pointer(2,13,13))
fly(1)
assert.deepEqual(pilot.sticks,{throttle:1,yaw:0,pitch:0,roll:0})
left.onpointerdown(pointer(3,50,87))
left.onpointerup(pointer(3,50,87))
fly(1)
close(pilot.sticks.throttle,0)
pilot.acro=false
fly(1)
close(pilot.sticks.throttle,hover)
console.log('Verified independent two-finger touch travel and throttle latch')

// Mode changes, flight recovery and photo mode must never stack camera tilt.
reset()
pilot.settings.tilt=28
pilot.settings.stabilization=0
cam.rotation.set(.34,-.81,.1,'YXZ')
const pose=cam.quaternion.clone()
for(let i=0;i<5;i++){
  pilot.sync();fly(1)
  pilot.acro=false
  pilot.acro=true
  pilot.photo=true
  pilot.photo=false
  fly(1)
  close(pose.angleTo(cam.quaternion),0)
}
// Standard Cinematic retains forward travel and left/right aim.
reset([0,-1,0,0])
pilot.acro=false
fly(60)
assert.ok(cam.position.z<launch.z-5);close(facing().y,0)
pad.axes=[0,0,1,0]
fly(10)
assert.ok(facing().x>.1)
pilot.dispose()
console.log('Verified camera mount synchronization, mode changes and standard cinematic controls')
