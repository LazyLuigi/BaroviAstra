/**
 * A procedural stereo sound field. The AudioWorklet and the film bounce share
 * the same seeded DSP. No files to fetch, decode, or loop at region boundaries.
 */
import { X, Z, U, V, type Frame } from './geo'
import { rivers, shores } from './hydrography'
import { woodland } from './wood-mask'
import { surface } from './topography'
import { folkFires } from './folk-sites'
import { herdAnimals } from './herds'
import { playbackTime } from './timing'
import { strikeTimes, thunderPan } from './strike'

export type Levels = { music:number, ambient:number, motor:number, master:number }
const defaults = ():Levels => ({music:.25, ambient:.7, motor:0, master:1})
const clamp = (x:number) => Math.min(1,Math.max(0,x))
const sources = (coords:number[][]) => coords.map(([u,v,y])=>[X(u),y,Z(v)])
const belfries = sources([[1200,589,46],[623.82,316,160],[163.59,291,243],[147,263,333],[1095,501,335]])
const villages = sources([[1208,608,30],[617,316,148],[157,291,231],[193,460,217]])
const flames = sources([[1047,605,28],[1208,608,34],[617,316,145],[157,291,229]])
flames.push(...folkFires.map(({x,y,z})=>[x,y,z]))
const pasture = herdAnimals.filter(a=>a.lookout).map(({x,y,z,scale})=>[x,y+scale,z])
const falls = sources([[938,551,46],[1303,623,25],[745,532,107]])
const castle = sources([[1095,501,290]])[0]
const marsh = sources([[544,525,95]])
const mill = sources([[772,389,201]])
const gate = sources([[1428,540,70],[1084,501,297]])
const watercourse = sources(rivers.flat())
const shore = sources(shores.flat())

// Keep audio positions in metres. Project the vector from the listener to each
// emitter onto the camera's right axis, so banking changes the panorama too.
function field(f:Frame, levels:Levels) {
  const {x,y,z}=f.camera.position, q=f.camera.quaternion
  const rx=1-2*(q.y*q.y+q.z*q.z), ry=2*(q.x*q.y+q.z*q.w), rz=2*(q.x*q.z-q.y*q.w)
  function closest(pts:number[][], radius:number){
    let best=Infinity, side=0
    for(let i=0;i<pts.length;i++){
      const p=pts[i], dx=p[0]-x, dy=p[1]-y, dz=p[2]-z, d=dx*dx+dy*dy+dz*dz
      if(d<best){ best=d; side=dx*rx+dy*ry+dz*rz }
    }
    const distance=Math.sqrt(best)
    return {distance, gain:1/(1+best/(radius*radius)), pan:side/(distance+5)}
  }
  const water=closest(watercourse,35), lake=closest(shore,30), cascade=closest(falls,78)
  const town=closest(villages,147), bell=closest(belfries,159)
  const tower=closest([castle],190)
  const dx=x-castle[0], dz=z-castle[2]
  const hall = (cx:number,cz:number,hx:number,hz:number,top:number) => clamp(
    Math.min(hx+3-Math.abs(dx-cx),hz+3-Math.abs(dz-cz),top+2-y,y-287)/4
  )
  const room=Math.max(hall(-53.5,0,18,11.5,317),hall(36,25,24.5,10,319),hall(-14,48.5,28,5.5,309)*.59)
  const night=clamp((Math.abs(f.hour-12)-4.5)/2.5)
  const agl=clamp((y-surface(x,z)-21)/100)
  const high=Math.max(agl*.85,clamp((y-335)/390))
  const forest=(parseInt(woodland[Math.floor(U(x)/8)+Math.floor(V(z)*128/985)*192]||'0',16)/15)*(1-high)
  const wet=water.gain+.4*lake.gain+1.6*cascade.gain
  const side=(water.pan*water.gain+.4*lake.pan*lake.gain+1.6*cascade.pan*cascade.gain)/(.14+wet)
  const bolt=f.bolt||0
  const speed=.83*clamp(Math.abs(f.speed)/42)+.17*clamp(Math.abs(f.speed)/510)
  return {
    ...levels, speed, night, high, forest, tower, room, water:wet, side, town, bell,
    wind:f.wind, rain:f.rain*(1-.82*f.snow), snow:f.snow, flash:f.flash,
    bolt, time:f.time, thunderDistance:f.thunderDistance??0,
    strikeAge:bolt?playbackTime(f.time-strikeTimes[bolt-1]):0,
    strikePan:bolt?thunderPan(bolt,f.camera.position,rx,ry,rz):0,
    veil:clamp(f.mist+Math.max(0,f.fog-.6)*.23),
    fire:closest(flames,24), flock:closest(pasture,23), mill:closest(mill,62), gate:closest(gate,52),
    bog:closest(marsh,160).gain,
    throttle: (f as Frame & {throttle?:number}).throttle ?? speed
  }
}
type Field=ReturnType<typeof field>

// This function is self-contained so Vite can inline the synthesizer in a
// worklet module. All delays, envelopes and oscillator rates use the audio clock.
function mixer(rate:number) {
  const {sin,cos,exp,min,max,sqrt,PI,tanh}=Math, tau=2*PI, dt=1/rate
  let seed=1200589
  function rand() { seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296 }
  const noise=()=>2*rand()-1
  const smooth=(f:number)=>1-exp(-tau*dt*f)
  const env=(t:number,a:number,d:number)=>min(1,t/a)*exp(-t/d)
  const bellPartials=[.501,.999,1.003,1.19,1.51,2.01,2.74,3.015,4.27,5.32]
  const bellWeights=[.34,.4,.37,.19,.09,.22,.094,.084,.035,.01]
  type Kind='bell'|'cowbell'|'raven'|'owl'|'wolf'|'dog'|'creak'|'chain'|'thunder'|'peal'|'piano'
  type Voice={kind:Kind,age:number,span:number,level:number,freq:number,phase:number,pan:number,last:number}
  const playing:Voice[]=[]
  function cue(kind:Kind,freq:number,level:number,pan:number,span:number,delay=0){
    if(level>.0003&&playing.length<32) playing.push({kind,freq,level,pan,span,age:-delay,phase:0,last:0})
  }
  // Diffuse the returns with a four-tap orthogonal delay network. The feedback
  // is lower outdoors and rises inside the castle's long stone chambers.
  const taps=[.0533,.0717,.0889,.1063].map(sec=>new Float32Array(Math.round(rate*sec)|1))
  const [a,b,c,d]=taps
  let ia=0,ib=0,ic=0,id=0,va=0,vb=0,vc=0,vd=0
  let clock=0,nextBird=3,nextHowl=16,nextCreak=5,nextPiano=8,nextBell=18
  let nextGraze=1,nearBell=0,nearTown=0,nearGate=0,lastThunder=-5,lastBolt=0,lastWorldTime=0
  let gust=0,windL=0,windR=0,bassL=0,bassR=0,midL=0,midR=0,waterL=0,waterR=0
  let rainL=0,rainR=0,rustle=0,drop=0,drip=0,spark=0,crackle=0
  let phase=0,cello=0,choir=0,whistle=0,muffledL=0,muffledR=0,thrust=0
  let ambient=0,music=0,motor=0,master=0,water=0,pan=0,fire=0,rain=0,wind=0
  let tower=0,room=0,shelter=0,muffle=0,noiseFloor=0,snow=0
  const alpha=smooth(2.4), ctl=smooth(6), low=smooth(110), mid=smooth(460)
  const motion=smooth(.75), pink=smooth(1550), rush=smooth(2900), air=smooth(6600)
  const phrase=[293.665,220,174.614,164.814,146.832,0,220,233.082,164.814,0]
  let key=0
  return function process(p:Field,left:Float32Array,right:Float32Array) {
    const t=clock*dt
    const {forest,night,high,gate,bell,town}=p
    // A seek must not bring a delayed rumble from a future shot along.
    if(p.time<lastWorldTime-.05||p.time>lastWorldTime+1){
      for(let j=playing.length-1;j>=0;j--)if(playing[j].kind==='peal')playing.splice(j,1)
      lastBolt=0
    }
    lastWorldTime=p.time
    if(p.bolt&&p.bolt!==lastBolt&&p.thunderDistance>0){
      const seconds=max(0,p.thunderDistance/343-max(0,p.strikeAge))
      const gain=1.16/(1+p.thunderDistance/1900)
      const side=p.strikePan*.86
      // Only one thunderclap per channel, including multiple return strokes.
      // Later, darker reflections arrive from opposite mountain walls.
      cue('peal',1,gain,side,6.4,seconds)
      cue('peal',.49,.46*gain,-.62-.13*side,5.6,seconds+.39+.07*p.bolt)
      cue('peal',.25,.27*gain,.67+.08*side,4.1,seconds+1.12-.06*p.bolt)
      lastThunder=t
    }
    lastBolt=p.bolt
    if (!p.bolt&&p.flash>.12&&t-lastThunder>2.8) {
      lastThunder=t
      const metres=Math.hypot(p.tower.distance,310)
      cue('thunder',40,.96/(1+metres/3800),p.tower.pan*.77,8,metres/343)
    }
    if(t>nextGraze && p.flock.distance<72){
      // A loose clapper may catch twice as a grazing animal lifts its head.
      const hz=568+119*noise(), gain=.029*p.flock.gain*(1-.53*night)
      cue('cowbell',hz,gain,p.flock.pan,1.35)
      if(rand()<.58)cue('cowbell',hz*.993,gain*.58,p.flock.pan,1.18,.19+.22*rand())
      nextGraze=t+3.1+rand()*7.2
    }
    if(t>nextBird||gate.gain>.16&&t>nearGate) {
      const byGate=gate.gain>.16
      const pan=byGate?gate.pan:noise()*.78
      if(byGate){nearGate=t+38;cue('chain',1740,.036,pan,1.7)}
      if(night>.6){
        cue('owl',351,.032*forest,pan,.75)
        cue('owl',321,.039*forest,pan,1.72,1.45)
      } else {
        const gain=(.011+.04*forest+.03*gate.gain+.025*bell.gain)*(1-high)
        cue('raven',343+noise()*48,gain,pan,.57)
        cue('raven',318+noise()*50,gain*.84,pan-.12,.6,.78)
        if(byGate)cue('raven',357,gain*.64,pan*.5,.68,1.61)
      }
      nextBird=t+9+rand()*22
    }
    if(t>nextHowl){
      cue('wolf',282,.024*(.3+.7*forest+.55*night)*(1-high),noise()*.83,4.7)
      nextHowl=t+44+rand()*53
    }
    if(t>nextCreak){
      const blade=p.mill.gain>.09
      cue('creak',blade?107:181+noise()*54,.031*(forest+town.gain+1.6*p.mill.gain+p.tower.gain*.63),blade?p.mill.pan:noise()*.86,1.65)
      if(blade)cue('chain',1810,.02*p.mill.gain,p.mill.pan,1.5,.4)
      nextCreak=t+(blade?2.8:5+rand()*13)
    }
    if(town.gain>.41&&t>nearTown){
      cue('dog',163,.048,town.pan,.56,.67)
      cue('dog',172,.035,town.pan,.49,1.28)
      nearTown=t+33+rand()*13
    }
    if(t>nextBell||bell.distance<95&&t>nearBell) {
      const close=bell.distance<95
      const strength=close?.145:.016+.09*bell.gain
      const travel=bell.distance/343
      cue('bell',226,strength,bell.pan,13,travel)
      if(close){
        cue('bell',225.4,strength*.81,bell.pan,12,travel+3.45)
        for(let i=0;i<5;i++)cue('raven',299+rand()*113,.041,noise()*.73,.52,travel+i*.31+.5)
        nearBell=t+38
      }
      nextBell=t+41+rand()*21
    }
    if(t>nextPiano){
      const pitch=phrase[key++%phrase.length]
      if(pitch)cue('piano',pitch,.096,.27*noise(),7)
      nextPiano=t+3.4+rand()*6.2
    }
    const targetWind=(.28+.57*p.wind+.52*p.speed)*(.82+.13*sin(.48*t)+.06*sin(.8*t)+.1*sin(.18*t))*(1-.4*high)
    const targetShelter=forest*(1-.6*high)
    const targetMusic=p.music*(.16+.42*p.tower.gain+.22*bell.gain+.16*town.gain+.26*night+.19*p.bog)
    const targetThrust=122+168*p.throttle+61*p.speed
    const targetFloor=(.27*night+.14*p.bog)*(1-high)
    for(let i=0;i<left.length;i++,clock++) {
      const now=clock*dt
      ambient+=ctl*(p.ambient-ambient); motor+=ctl*(p.motor-motor); master+=ctl*(p.master-master)
      thrust+=ctl*(targetThrust-thrust); wind+=alpha*(targetWind-wind)
      music+=motion*(targetMusic-music); water+=alpha*(p.water-water); pan+=alpha*(p.side-pan)
      rain+=alpha*(p.rain-rain); snow+=alpha*(p.snow-snow); fire+=alpha*(p.fire.gain-fire)
      tower+=motion*(p.tower.gain-tower); room+=alpha*(p.room-room)
      shelter+=motion*(targetShelter-shelter); muffle+=alpha*(p.veil-muffle)
      noiseFloor+=motion*(targetFloor-noiseFloor)
      const n=noise(),m=noise()
      gust+=.000094*(n-gust)
      bassL+=low*(n-bassL);bassR+=low*(m-bassR)
      windL+=mid*(n-windL);windR+=mid*(m-windR)
      midL+=pink*(n-midL);midR+=pink*(m-midR)
      rustle+=.00066*(m-rustle)
      const bluster=wind*(.92+gust*13)*(1-.83*room)
      const fringe=(.038+shelter*.26)*(1+rustle*12)
      let l=bluster*(1.6*bassL+.51*bassR+.26*windL+fringe*(midL-windL))
      let r=bluster*(1.6*bassR+.51*bassL+.26*windR+fringe*(midR-windR))

      // Independently excited turbulence, higher-frequency spray and droplets.
      const w1=noise(),w2=noise()
      waterL+=rush*(w1-waterL);waterR+=rush*(w2-waterR)
      const wash=water*(.235+.034*sin(1.33*now)+.02*sin(now*2.7))
      l+=wash*(1-.64*pan)*(waterL+.33*midL+.08*w2)
      r+=wash*(1+.64*pan)*(waterR+.33*midR+.08*w1)
      rainL+=air*(n-rainL);rainR+=air*(m-rainR)
      if(n>.997)drop=m
      if(m>.997)drip=n
      drop*=.989;drip*=.986
      const shower=rain*(1-.9*room)
      l+=shower*(rainL*.112+drop*(.12*waterL+.085*sin(5839*now)))
      r+=shower*(rainR*.112+drip*(.12*waterR+.081*sin(6116*now)))
      // Driven sleet softens the bright rain hiss and carries low gusts
      // across the pass. The lake gets the sharper scattered impacts.
      const spindrift=snow*bluster*(.36+.56*high)*(1-.9*room)
      const squall=shower*wind*(.62+6*gust)
      l+=spindrift*(.86*bassR+.31*windL+.13*midR)+squall*(.085*waterL+.041*rainR)
      r+=spindrift*(.86*bassL+.31*windR+.13*midL)+squall*(.085*waterR+.041*rainL)
      if(rand()<.00033){spark=noise();crackle=noise()}
      spark*=.988;crackle*=.979
      const flame=fire*(.18*spark*midL+.19*crackle*n+.48*bassR)
      l+=flame*(1-.72*p.fire.pan)
      r+=flame*(1+.72*p.fire.pan)
      whistle+=tau*dt*(252+12*sin(.9*now)+440*gust)
      const draft=tower*bluster*(.008+.005*sin(1.4*now))*(sin(whistle)+.58*sin(2.03*whistle))
      const insects=noiseFloor*.016*max(0,sin(now*2.2))*max(0,sin(now*29))*sin(now*25131)
      l+=draft+.6*insects;r+=draft*.6+insects

      // Sparse notes with long rests. A bowed bass and a detuned open fifth
      // gradually exchange prominence on a non-repeating pulse.
      cello+=tau*dt*(73.416+.14*sin(23.1*now)+.06*sin(.41*now))
      choir+=tau*dt*(110+.19*cos(2.4*now))
      const bow=(.5+.5*sin(.126*now+.42*sin(.311*now)))**2
      const hum=music*bow*(sin(cello)*.184+sin(2.001*cello)*.065+sin(3*cello)*.043+sin(5*cello)*.023+.026*midR)
      const vowel=music*max(0,.27+.68*sin(.181*now-1.6))
      let ml=hum+vowel*(.082*sin(choir*2)+.087*sin(choir*3.007)+.034*sin(choir*6.02))
      let mr=hum+vowel*(.087*sin(choir*2.004)+.079*sin(choir*2.999)+.028*sin(choir*6.018))

      for(let j=playing.length-1;j>=0;j--){
        const e=playing[j], age=e.age
        e.age+=dt
        if(age<0)continue
        if(age>e.span){playing.splice(j,1);continue}
        const x=age/e.span, freq=e.freq
        let v=0
        if(e.kind==='bell'){
          for(let k=0;k<bellPartials.length;k++){
            v+=bellWeights[k]*sin(tau*age*freq*bellPartials[k])*exp(-age*(.38+.044*k*k))
          }
          v*=min(1,age*180)
        }else if(e.kind==='piano'){
          const u=tau*freq*age
          v=env(age,.006,1.75)*(sin(u)+sin(u*1.0019)*.58+exp(-age*1.4)*(.55*sin(2.003*u)+.29*sin(3.008*u)+.17*sin(5.019*u)))
        }else if(e.kind==='peal'){
          // Short, noisy attack followed by a descending low-frequency
          // roll. The two reflected arrivals lose their bright transients.
          e.last+=dt*(213+223*freq)*(m-e.last)
          e.phase+=dt*(102+242*freq)*(e.last-e.phase)
          const slap=env(age,.008,.103)*freq*(1.9*midR+1.64*windL+2.9*bassL)
          const shudder=1+.22*sin(14.82*age)+.17*sin(27.29*age)+.29*sin(5.41*age)
          const lowRoll=e.phase*6.86+e.last*1.52+bassL*1.77
          v=slap+lowRoll*shudder*env(age,.041,1.63)
        }else if(e.kind==='thunder'){
          const roll=.66+.24*sin(5.63*age)+.14*sin(11.7*age)+.22*sin(14*age)
          e.last+=.0031*(m-e.last)
          v=(roll*(e.last*6+bassL*2.7)+exp(-age*3)*windL)*env(age,.054,2.1)
        }else if(e.kind==='wolf'||e.kind==='owl'){
          const owl=e.kind==='owl'
          const f0=freq*(.94+.23*min(1,age*2)-.22*x*x+.007*sin(age*34))
          e.phase+=tau*dt*f0
          v=sin(PI*x)**.72*(sin(e.phase)+.27*sin(2*e.phase)+.077*sin(3*e.phase))
        }else if(e.kind==='cowbell'){
          const u=tau*freq*age
          v=env(age,.0016,.24)*(sin(u)+.59*sin(1.476*u)+exp(-age*5)*(.62*sin(2.77*u)+.39*sin(4.05*u)))
        }else if(e.kind==='chain'){
          const u=tau*freq*age, t=age%.186
          v=env(t,.003,.053)*exp(-age*2.3)*(sin(u)+sin(1.243*u)*.63+sin(2.043*u)*.21)
        }else if(e.kind==='creak'){
          e.phase+=tau*dt*freq*(.8+.46*x+.05*sin(age*23)+.1*n)
          v=sin(PI*x)**2*(.68+.26*sin(age*77))*(sin(e.phase)+.57*sin(2.041*e.phase)+.35*sin(5.02*e.phase)+.56*midL)
        }else{
          const crow=e.kind==='raven'
          e.phase+=tau*dt*freq*(.88+.34*sin(4.5*x)+.21*n)
          const u=e.phase+.39*sin(203*age)
          const grit=.51*sin(u)+sin(2*u)+.72*sin(3*u)+.46*sin(4*u)+.19*sin(6*u)+1.62*midL
          v=grit*(crow?sin(PI*x)**.74*(.77+.22*sin(age*226)):env(age,.033,.125))
        }
        v*=e.level*min(1,(e.span-age)*50)
        if(e.kind==='piano'){ml+=music*v*(1-e.pan);mr+=music*v*(1+e.pan)}
        else{
          const side=e.kind==='bell'?bell.pan:e.pan
          l+=v*sqrt(max(.08,1-.87*side))
          r+=v*sqrt(max(.08,1+.87*side))
        }
      }
      phase+=tau*dt*(thrust+1.6*sin(.39*now)+.85*sin(16.42*now))
      const motors=motor*.052*(sin(phase)+sin(phase*1.027)+.31*sin(phase*3.07)+.48*sin(phase*2)+.6*midR)
      l=l*ambient+ml+motors;r=r*ambient+mr+motors
      const feedback=.27+.158*room
      va+=.32*(a[ia]-va);vb+=.32*(b[ib]-vb);vc+=.32*(c[ic]-vc);vd+=.32*(d[id]-vd)
      a[ia]=l+feedback*(va+vb+vc+vd)
      b[ib]=r+feedback*(va-vb+vc-vd)
      c[ic]=.7*l+feedback*(va+vb-vc-vd)
      d[id]=.7*r+feedback*(va-vb-vc+vd)
      if(++ia===a.length)ia=0
      if(++ib===b.length)ib=0
      if(++ic===c.length)ic=0
      if(++id===d.length)id=0
      const depth=.11+.06*tower+.19*room
      const cutoff=.86-.81*muffle
      muffledL+=cutoff*(l+(va+vc)*depth-muffledL)
      muffledR+=cutoff*(r+(vb+vd)*depth-muffledR)
      const gain=master*(1-.64*muffle)*min(1,now*1.7)
      left[i]=.92*tanh(muffledL*gain)
      right[i]=.92*tanh(muffledR*gain)
    }
  }
}

export class Sound {
  levels=defaults()
  private ctx?:AudioContext
  private node?:AudioWorkletNode
  private scheduled?:number
  private state?:Field
  private last=-10
  private lastFlash=0
  start(){
    if(!window.AudioContext)return
    if(!this.ctx){
      this.ctx=new AudioContext()
      void this.install(this.ctx)
    }
    if(this.ctx.state==='suspended')void this.ctx.resume().catch(()=>{})
  }
  private async install(ctx:AudioContext){
    if(ctx.audioWorklet) {
      const src='const audioMixer='+mixer.toString()+';'+`
      class BaroviaProcessor extends AudioWorkletProcessor {
        constructor() {
          super()
          this.mix=audioMixer(sampleRate)
          this.port.onmessage=e=>{this.state=e.data}
        }
        process(inputs,outputs) {
          if(this.state&&outputs[0]?.length===2)this.mix(this.state,outputs[0][0],outputs[0][1])
          return true
        }
      }
      registerProcessor('barovia',BaroviaProcessor)`
      const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}))
      try {
        await ctx.audioWorklet.addModule(url)
        const node=this.node=new AudioWorkletNode(ctx,'barovia',{numberOfInputs:0,outputChannelCount:[2]})
        node.onprocessorerror=()=>{node.disconnect();this.node=undefined;this.fallback(ctx)}
        node.connect(ctx.destination)
        if(this.state)node.port.postMessage(this.state)
        return
      }catch{ /* Restricted origins may disallow worklet modules. */ }
      finally{URL.revokeObjectURL(url)}
    }
    this.fallback(ctx)
  }
  private fallback(ctx:AudioContext) {
    if(this.scheduled!==undefined)return
    const mix=mixer(ctx.sampleRate)
    let next=ctx.currentTime
    this.scheduled=window.setInterval(()=>{
      if(!this.state||ctx.state!=='running')return
      next=Math.max(next,ctx.currentTime+.006)
      while(next<ctx.currentTime+.16){
        const buffer=ctx.createBuffer(2,2048,ctx.sampleRate)
        mix(this.state,buffer.getChannelData(0),buffer.getChannelData(1))
        const src=ctx.createBufferSource()
        src.buffer=buffer
        src.connect(ctx.destination)
        src.start(next)
        next+=buffer.duration
      }
    },35)
  }
  update(f:Frame) {
    if(!this.ctx)return
    const now=this.ctx.currentTime
    if(now-this.last<1/32&&f.flash<=this.lastFlash+.1)return
    this.last=now;this.lastFlash=f.flash
    this.state=field(f,this.levels)
    this.node?.port.postMessage(this.state)
  }
  dispose(){
    if(this.scheduled!==undefined)clearInterval(this.scheduled)
    this.node?.disconnect()
    void this.ctx?.close()
  }
}

/** Offline, 48 kHz stereo WAV. The camera callback is sampled in ascending
 * order, independent of GPU speed, tab focus and the real-time audio clock. */
export function renderWav(seconds:number,frameAt:(time:number)=>Frame,levels:Levels=defaults()):Uint8Array {
  const rate=48000, samples=Math.round(rate*seconds), stride=rate/30
  if(!Number.isFinite(samples)||samples<1||samples>0x3fffffe0)throw new RangeError('Invalid WAV duration')
  const wav=new Uint8Array(44+4*samples), view=new DataView(wav.buffer)
  const ascii=(offset:number,s:string)=>{for(let i=0;i<s.length;i++)wav[offset+i]=s.charCodeAt(i)}
  ascii(0,'RIFF');view.setUint32(4,wav.length-8,true);ascii(8,'WAVEfmt ')
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,2,true)
  view.setUint32(24,rate,true);view.setUint32(28,rate*4,true)
  view.setUint16(32,4,true);view.setUint16(34,16,true)
  ascii(36,'data');view.setUint32(40,samples*4,true)
  const mix=mixer(rate), left=new Float32Array(stride),right=new Float32Array(stride)
  for(let offset=0;offset<samples;offset+=stride){
    mix(field(frameAt(offset/rate),levels),left,right)
    for(let j=0;j<stride&&offset+j<samples;j++){
      const i=offset+j, scale=32767*Math.min(1,(samples-i-1)/(rate*.7))
      view.setInt16(44+4*i,Math.round(left[j]*scale),true)
      view.setInt16(46+4*i,Math.round(right[j]*scale),true)
    }
  }
  return wav
}
