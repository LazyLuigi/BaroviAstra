import './style.css'
import * as T from 'three'
import {X,Z,U,V,type Frame} from './geo'
import {land,surface} from './land'
import {villages} from './villages'
import {castle} from './castle'
import {woods,woodlandInfo} from './woods'
import {Pilot} from './pilot'
import {Sound,renderWav} from './audio'
import {createAir,weather,preset,flash,optics} from './air'
import {encounters,pose,visit,hero,route,placeNames,climates,chapters} from './director'
import {cueTime,playbackTime,durations,frameCount} from './timing'
import {banks} from './banks'
import {encampment} from './encampment'
import {wetland} from './wetland'
import {living} from './life'
import {ramparts} from './ramparts'
import {herds} from './herds'
import {folk} from './folk'
import {memoryMiB} from './profile'
import {interfaceFor} from './ui'
import {townlife} from './townlife'
import {journey} from './journey'
import {strikes,strikeTimes,strikePulse,thunderDistance} from './strike'
import {AutoQuality,qualityChoice,initialLevel} from './quality'
T.Cache.enabled=true
const params=new URLSearchParams(location.search),record=params.has('record'),clean=params.get('hud')==='0'
const mobile=matchMedia('(pointer:coarse)').matches
const loader=document.querySelector<HTMLElement>('#loader')!, progress=loader.querySelector('progress')!
function error(message:string){loader.style.display='grid';loader.style.opacity='1';loader.innerHTML='<p></p>';loader.querySelector('p')!.textContent=message}
const canvas=document.querySelector<HTMLCanvasElement>('#world')!
const context=canvas.getContext('webgl2',{alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'})
if(!context)error('WebGL 2 is unavailable. Enable graphics acceleration and restart your browser.')
else run(context).catch(e=>{console.error(e);error('Loading interrupted · '+e.message)})
async function run(context:WebGL2RenderingContext){
 const renderer=new T.WebGLRenderer({canvas,context,preserveDrawingBuffer:true})
 renderer.info.autoReset=false
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(63,1,.16,12500)
 const pilot=new Pilot(camera,canvas),sound=new Sound()
 const budget=new AutoQuality()
 const explicit=params.get('quality')
 const initialChoice=qualityChoice(explicit,record||clean?4:0)
 const f:Frame={...weather,velocity:new T.Vector3(),treeRange:0,quality:initialLevel(initialChoice),mist:0,speed:0,camera,dt:0,time:0,flash:0}
 const state={
   mode:record?'capture':clean?'tour':'menu',hidden:clean,dialog:'',time:0,id:0,paused:false,preset:0,photo:false,
   directed:true,cycle:false,forecast:false,lang:1,fov:66,stats:false,scale:1,qualityChoice:initialChoice,goal:mobile?0:1,dynamic:initialChoice===0,spawn:-1,encounter:-1,message:'',snap:false,
   report:{fps:0,ms:0,calls:0,tris:0,tile:0,stems:0,geometries:0,memory:0,width:0,height:0}}
 let capturing=false,fixed=false,rate=1,last=0,stale=true
 let pendingResize=false
 function queueResize(){pendingResize=true;budget.interrupt()}
 function setQuality(){
   budget.reset()
   state.report.fps=state.report.ms=0
   f.quality=initialLevel(state.qualityChoice)
   state.scale=1
   queueResize()
 }
 function resize(){
  pendingResize=false
  if(capturing)return
  camera.aspect=innerWidth/innerHeight
  camera.updateProjectionMatrix()
  // Start at Ultra even on high-DPI screens, keeping the initial colour and
  // depth buffers within a practical mobile/desktop pixel budget.
  const ceiling=state.qualityChoice===0?Math.sqrt((mobile?1770000:4200000)/(innerWidth*innerHeight)):Infinity
  const ratio=record?1:Math.min(ceiling,devicePixelRatio,[1,1,1.25,1.5,2][f.quality])*state.scale
  renderer.setDrawingBufferSize(innerWidth,innerHeight,ratio)
  stale=true
 }
 addEventListener('resize',queueResize);resize()
 const url=(src:string)=>(window as any).__pack?.[src]||src
 T.DefaultLoadingManager.setURLModifier(url)
 let complete!:()=>void
 const textures=new Promise<void>(r=>complete=r)

 T.DefaultLoadingManager.onProgress=(_,a,b)=>{progress.value=52+40*a/b}
 T.DefaultLoadingManager.onLoad=()=>complete()
 T.DefaultLoadingManager.onError=url=>console.error('Missing asset',url)
 T.DefaultLoadingManager.itemStart("valley")
 const drawAir=createAir(renderer,scene)
 const untilPaint=()=>new Promise(r=>setTimeout(r,16))
 const systems:((f:Frame)=>void)[]=[]
 for(const fn of [land,castle,villages,ramparts,woods,living,banks,encampment,wetland,herds,folk,townlife,strikes]){
   systems.push(fn(scene));progress.value=10+systems.length*5;await untilPaint()
 }
 T.DefaultLoadingManager.itemEnd("valley")
 await Promise.all([textures,document.fonts.ready])
 const eye=new T.Vector3(),workCam=new T.PerspectiveCamera(),workEye=new T.Vector3()
 const a={state,pilot,sound,frame:f,weather,optics,setQuality,resize:queueResize,captureFilm,redraw:()=>{},refresh:()=>{},suggestStar:()=>{},play,fly,discover,reset,setMode,home,take,selectClimate,holdWeather,hide,save,show,photograph,seek:(v:number)=>{state.time=v;f.time=cueTime(v);f.windTime=f.time*f.wind;stale=true}}
 function selectClimate(i:number,all=false){preset(i);state.preset=i;if(all)Object.assign(f,weather)}
 function setMode(mode:string){pilot.hud=!state.hidden;state.mode=mode;state.paused=false;state.photo=pilot.photo=false;state.dialog='';fixed=false;pilot.active=mode==='fly';a.redraw()}
 function home(){pilot.hud=true;setMode('menu');state.hidden=false;state.spawn=state.encounter=-1;selectClimate(0,true);hero(camera,f.time);stale=true;a.redraw()}
 function play(i:number){sound.start();state.directed=true;state.spawn=state.encounter=-1;state.id=i;state.time=f.time=0;f.windTime=0;selectClimate(climates[i],true);setMode('tour');route(camera,i,0);stale=true}
 function holdWeather(){
     // Inherit the actual light at takeover, including a mid-storm takeover.
     for(const k of ['hour','wind','rain','clouds','fog','snow'] as const)weather[k]=f[k]
     weather.lightning=f.rain>.7?.59:0
 }
 function take(){
   if(state.mode==='tour'&&f.journey)holdWeather()
   sound.start();setMode('fly');pilot.sync();a.redraw()
 }
 function reset(){
   if(state.encounter>=0)pose(camera,...encounters[state.encounter].view)
   else if(state.spawn<0)hero(camera,f.time,false)
   else visit(camera,state.spawn)
   pilot.sync();stale=true
 }
 function discover(i:number){
   if(!encounters[i])return
   state.spawn=-1;state.encounter=i
   reset();setMode('fly')
 }
 function fly(i=-1,point?:number[]){
   state.encounter=-1
   state.spawn=i
   if(point){
     const x=X(point[0]),z=Z(point[1]),y=surface(x,z)+68
     camera.position.set(x,y,z);camera.lookAt(x,y-48,z-112);stale=true
   }else reset()
   take()
 }
 function hide(){if(state.mode==='menu')return;state.hidden=!state.hidden;pilot.hud=!state.hidden;a.redraw()}
 function show(which:string){
   state.dialog=which;if(which)pilot.hud=true
   pilot.active=!which&&state.mode==='fly';if(state.dialog)state.hidden=false
   a.redraw()
 }
 function photograph(){
   if(state.mode==='tour')take()
   if(state.mode!=='fly')return
   state.photo=pilot.photo=!pilot.photo
   if(!state.photo)optics.depth=0
   state.hidden=false;pilot.hud=true;a.redraw()
 }
 function save(){
   const w=canvas.width,h=canvas.height
   const ratio=Math.max(1,1920/Math.max(w,h))
   renderer.setSize(innerWidth*ratio,innerHeight*ratio,false)
   draw(true)
   const link=document.createElement('a');link.download='Barovia-'+Math.round(f.time*10)+'.png';link.href=canvas.toDataURL();link.click();resize();draw(true)}
 pilot.onControl=()=>{if(!fixed&&!state.dialog&&state.mode==='tour')take()}
 if(!record&&!clean){
   Object.assign(a,interfaceFor(a))
   if(explicit!==null){
     state.qualityChoice=qualityChoice(explicit)
     state.dynamic=state.qualityChoice===0
   }
   setQuality();resize()
 }
 function setPose(){
   if(fixed)return
   if(state.mode==='tour')route(camera,state.id,f.time)
   if(state.mode==='menu')hero(camera,f.time)
 }
 function illumination(frame:Frame,t:number,id:number){
   frame.flight=id;frame.bolt=0;frame.thunderDistance=undefined
   frame.journey=(id===0||id===13)&&(record||capturing||state.directed)
   if(frame.journey){
     journey(frame,id,t)
     frame.flash=0
     if(id===13){
       for(let i=0;i<strikeTimes.length;i++){
         const age=t-strikeTimes[i]
         if(age<0||age>=.56)continue
         frame.bolt=i+1
         frame.flash=strikePulse(frame.bolt,age)
         frame.thunderDistance=thunderDistance(frame.bolt,frame.camera.position)
       }
     }else if(t>=81)frame.flash=.56*(Math.exp(-(t-81)*7)+.62*Math.exp(-Math.abs(t-81.27)*22))
   }else frame.flash=flash(t,weather.lightning)
 }
 function draw(still=false,shutter?:[T.Matrix4,T.Matrix4]){
   const alt=camera.position.y-surface(camera.position.x,camera.position.z)
   // Follow a new budget gradually. Offline frames and explicit quality
   // selections must be independent of any previous camera position.
   f.woodQuality=record||capturing||state.qualityChoice!==0||f.woodQuality===undefined?
     f.quality:T.MathUtils.damp(f.woodQuality,f.quality,3.8,f.dt)
   if(Math.abs(f.woodQuality-f.quality)<.004)f.woodQuality=f.quality
   renderer.info.reset()
   for(const system of systems)system(f)
   drawAir(f,alt,still,shutter)
   if(!record&&!capturing)sound.update(f)
   else if(still&&record)state.report.memory=memoryMiB(scene,canvas.width,canvas.height,f.quality)
   Object.assign(state.report,{calls:renderer.info.render.calls,tris:renderer.info.render.triangles,tile:woodlandInfo.tiles,stems:woodlandInfo.stems,close:woodlandInfo.close,intermediate:woodlandInfo.intermediate,distant:woodlandInfo.distant,geometries:renderer.info.memory.geometries,width:canvas.width,height:canvas.height})
 }
 // Sample both sides of the exposure from the spline. Dropped frames,
 // direct seeks and out-of-order export never contribute stale motion.
 const exposure:[T.Matrix4,T.Matrix4]=[new T.Matrix4(),new T.Matrix4()]
 const shutterCam=new T.PerspectiveCamera()
 function filmMotion(seconds:number){
   shutterCam.copy(camera,false)
   for(let i=0;i<2;i++){
     route(shutterCam,state.id,cueTime(seconds+(i-.5)/60))
     shutterCam.updateMatrixWorld()
     exposure[i].multiplyMatrices(shutterCam.projectionMatrix,shutterCam.matrixWorldInverse)
     if(!i)f.velocity!.copy(shutterCam.position)
   }
   f.speed=f.velocity!.subVectors(shutterCam.position,f.velocity!).multiplyScalar(60).length()
   return exposure
 }
 function film(seconds:number,pad=1,blur=true){
   const id=state.id,t=cueTime(seconds)
   state.time=seconds;f.time=t;f.windTime=t*f.wind;f.dt=cueTime(1/60)
   camera.zoom=1/pad;camera.updateProjectionMatrix()
   route(camera,id,t)
   const shutter=filmMotion(seconds)
   illumination(f,t,id)
   draw(true,blur?shutter:undefined)
 }
 function captureFilm(width:number,height:number,id=0){
   if(capturing)throw new Error('Recording already in progress')
   const savedCamera=camera.clone(),savedWeather={...weather},savedFrame={...f,velocity:f.velocity!.clone()},savedOptics={...optics}
   const previous={id:state.id,preset:state.preset,time:state.time}
   const restore=()=>{
     if(!capturing)return
     capturing=false
     camera.copy(savedCamera)
     Object.assign(f,savedFrame);Object.assign(weather,savedWeather)
     Object.assign(optics,savedOptics);Object.assign(state,previous)
     resize();draw(true);stale=true;last=0
   }
   capturing=true
   try{
     state.id=id;selectClimate(climates[id],true)
     f.mist=0;f.throttle=undefined
     Object.assign(optics,{depth:0,ev:1})
     renderer.setDrawingBufferSize(width,height,1)
     camera.aspect=width/height;camera.updateProjectionMatrix()
     return {canvas,render:(t:number)=>film(t),wav,restore}
   }catch(e){restore();throw e}
 }
 function poses(){
   const out=[]
   for(let i=0;i<=frameCount(durations[state.id],60);i++){
      route(workCam,state.id,cueTime(i/60));workCam.updateMatrixWorld()
      out.push([...workCam.matrixWorld.elements,Math.tan(workCam.fov*Math.PI/360)])
   }
   return out
 }
 function wav(){
  return renderWav(durations[state.id],seconds=>{
    const t=cueTime(seconds)
    route(workCam,state.id,t);const speed=t===0?27:workEye.distanceTo(workCam.position)*30;workEye.copy(workCam.position)
    const b={...f,camera:workCam,time:t,speed,dt:cueTime(1/30)}
    illumination(b,t,state.id);return b
  })
 }
 function staticFrame(){
   Object.assign(f,weather,{time:0,windTime:0,flight:-1,journey:false,bolt:0,flash:0,speed:0,thunderDistance:undefined})
   f.velocity!.set(0,0,0)
   draw(true)
 }
 function stillFor(i:number){visit(camera,i);staticFrame()}
 const skyview=(a:number,b:number)=>{
   camera.position.set(2850,1720,80)
   camera.rotation.set(b,a,0,'YXZ')
   camera.fov=83;camera.updateProjectionMatrix()
 }
 const stills:any={
   facades:()=>pose(camera,1217.0,613,30.35,1215.6,612.18,30.9,62),
   awnings:()=>pose(camera,1213.8,613,30,1211.4,612.2,31,61),
   berez:()=>pose(camera,543.75,524.7,96.7,550,527,96,62),
   wreck:()=>pose(camera,543.75,524.7,96.7,544,532,96,58),
   manor:()=>pose(camera,497,451.1,190.5,497,448,191,66),
   gorge:()=>pose(camera,943,555.2,68,938.05,551.38,70,62),
   undercut:()=>pose(camera,1101.3,526.1,181,1096.1,522.4,212,69),
   street:()=>pose(camera,1213.91,613,29.72,1205,613.01,29.8,53),
   cliff:()=>pose(camera,1128,527,164,1107,513,216,57),
   escarpment:()=>pose(camera,1126,507,189,1109,515,205,64),
   ridge:()=>pose(camera,1091,548,185,1097,516,217,55),
   cataract:()=>pose(camera,943,554,47.5,937,549.4,53.75,62),
   spray:()=>pose(camera,940,552.37,46.6,937,549.4,52.4,60),
   ramparts:()=>pose(camera,1437.4,540,95,1428,540,71,56),
   northwall:()=>pose(camera,1431,541,109,1427.8,515,112,54),
   rampartvista:()=>pose(camera,1436,548,185,1428,500,130,54),
   wrapLeft:()=>skyview(Math.PI/2-.00001,.48),
   wrapRight:()=>skyview(Math.PI/2+.00001,.48),
   seamLeft:()=>skyview(Math.PI*.85-.00001,.48),
   seamRight:()=>skyview(Math.PI*.85+.00001,.48),
   poleLeft:()=>skyview(.21,Math.PI*.499999),
   poleRight:()=>skyview(.21,Math.PI*.500001),
   zenith:()=>skyview(.21,Math.PI*.499999),west:()=>skyview(Math.PI/2,.46),east:()=>skyview(-Math.PI/2,.38),seam:()=>skyview(-.48,.5),hero:()=>hero(camera,0,false),wide:()=>visit(camera,7),forest:()=>pose(camera,1445,540,66,1420,540,65,58),ground:()=>pose(camera,1219,613,30,1194,613,32,63),water:()=>visit(camera,8),motion:()=>visit(camera,6),bridge:()=>pose(camera,1075.4,501,300,1095,501,318,58),chapel:()=>pose(camera,1095,503.94,298,1100,503.94,302,68)}
 for(const {key,view} of encounters)stills[key]=()=>pose(camera,...view)
 function jump(name:string){if(Object.hasOwn(stills,name)){fixed=true;stills[name]();stale=true}}
 const win=window as any
 win.__worldTaste={ready:Promise.resolve(),cameras:Object.keys(stills),setCamera:jump,setTimeScale:(r:number)=>{rate=r}}
 for(const key of ['grading','shafts','blur'] as const)if(params.has(key)){
    const value=Number(params.get(key))
    if(Number.isFinite(value))optics[key]=T.MathUtils.clamp(value,0,key==='grading'?1.5:key==='blur'?1:2)
 }
 if(!clean&&!record&&params.has('start')&&!params.has('route')){
   const i=encounters.findIndex(row=>row.key===params.get('start'))
   if(i>=0){
     discover(i)
     const resume=()=>{sound.start();window.removeEventListener('keydown',resume);window.removeEventListener('pointerdown',resume)}
     window.addEventListener('keydown',resume);window.addEventListener('pointerdown',resume)
   }
 }
 if(params.get('cam'))jump(params.get('cam')!)
 if(params.has('place')){fixed=true;visit(camera,T.MathUtils.clamp(parseInt(params.get('place')!)||0,0,placeNames.length-1))}
 if(params.has('weather'))selectClimate(T.MathUtils.clamp(parseInt(params.get('weather')!)||0,0,9),true)
 if(params.has('route')){
   state.id=T.MathUtils.clamp(parseInt(params.get('route')!)||0,0,durations.length-1)
   state.mode='tour';selectClimate(climates[state.id],true)
   const start=Number(params.get('t'))
   if(!record&&Number.isFinite(start)&&start>0){
     state.time=Math.min(durations[state.id]-.05,start)
     f.time=cueTime(state.time)
     f.windTime=f.time*f.wind
     illumination(f,f.time,state.id)
   }
 }
 setPose()
 if(record)hero(camera,0)
 else if(!fixed&&state.mode==='tour')illumination(f,f.time,state.id)
 draw(true)
 if(record){
   win.studio={poses,strikeTimes:strikeTimes.map(playbackTime),terrain:surface,stops:chapters,duration:durations[state.id],id:state.id,depth:drawAir.extractDepth,names:placeNames,render:film,pose:stillFor,hero:(menu:boolean)=>{hero(camera,0,menu);staticFrame()},wav,view:(n:string)=>{jump(n);staticFrame()},report:state.report}
 }
 progress.value=100;loader.style.opacity='0';loader.style.pointerEvents='none'
 loader.remove()
 a.redraw()
 let reportAt=0,forecast=100
 document.addEventListener('visibilitychange',()=>{last=0;stale=true;budget.interrupt()})
 let priorFilmTime=0
 let flightMsLeft=5*60*1000

 function tick(stamp:number){
    if(capturing){requestAnimationFrame(tick);return}
    if(pendingResize)resize()
    const interval=last?stamp-last:0
    const wall=Math.min(.1,interval/1000);last=stamp
    const measure=!stale&&!fixed&&!clean&&!document.hidden&&!state.dialog&&!state.paused&&!state.photo
    // A map or itinerary is a still overlay. Preserve the last framebuffer
    // while browsing and keep the expensive world out of the input loop.
    if(!stale&&(state.dialog==='map'||state.dialog==='routes')){
      budget.interrupt();a.refresh();requestAnimationFrame(tick);return
    }
    const dt=(state.paused||state.photo||state.dialog?0:wall)*rate
    f.dt=state.mode==='tour'&&!fixed?cueTime(dt):dt
    f.time+=f.dt
    if(state.mode==='fly'&&dt>0){
      // Count foreground time in free flight once per page, independent of simulation speed.
      if(!fixed&&!document.hidden&&flightMsLeft>0){
        flightMsLeft-=interval
        if(flightMsLeft<=0)a.suggestStar()
      }
      if(state.forecast){
        forecast-=dt
        if(forecast<0){
          forecast=100+60*Math.sin(f.time*.17)
          const hour=weather.hour
          a.selectClimate([0,2,6,1,4,0][Math.floor(f.time*.014)%6])
          weather.hour=hour
        }
      }
      if(state.cycle){
        weather.hour=(weather.hour+dt*.035)%24
        if(f.hour-weather.hour>12)f.hour=weather.hour
      }
    }
    for(const k of ['hour','wind','rain','clouds','fog','snow'] as const) f[k]=T.MathUtils.damp(f[k],weather[k],.8,state.dialog?wall:dt)
    eye.copy(camera.position)
    if(state.mode==='tour'&&!fixed&&!state.dialog&&!clean&&!state.paused&&pilot.wantsControl())take()
    if(state.mode==='tour'&&!fixed){
      if(Math.abs(state.time-priorFilmTime)>.18)stale=true
      state.time+=dt;f.time=cueTime(state.time)
      if(state.time>=durations[state.id]){
        if(clean){state.time=f.time=0;f.windTime=0;stale=true}
        else {state.time=durations[state.id];f.time=cueTime(state.time);setPose();take();a.suggestStar()}

      }
    }
    f.windTime=(f.windTime??0)+f.dt*f.wind
    priorFilmTime=state.time
    if(state.mode==='fly'){
      pilot.update(wall)
      const want=state.fov+(state.photo||pilot.acro?0:Math.min(pilot.speed*.12,5))
      if(Math.abs(camera.fov-want)>.01){
        camera.fov=T.MathUtils.damp(camera.fov,want,4,wall);camera.updateProjectionMatrix()
      }
    }
    setPose()
    f.speed=state.mode==='fly'?pilot.speed:Math.min(state.id===13?1750:110,eye.distanceTo(camera.position)/(dt||1))
    f.throttle=state.mode==='fly'?pilot.throttle:undefined
    f.mist=state.mode==='fly'?pilot.mist:0
    illumination(f,f.time,!fixed&&state.mode==='tour'?state.id:-1)
    // Freeze the streak direction as well as particle positions during a pause.
    const filmView=state.mode==='tour'&&!fixed?filmMotion(state.time):undefined
    const shutter=dt>0&&!stale?filmView:undefined
    if(!filmView){
      if(!stale&&dt>0)f.velocity!.subVectors(camera.position,eye).multiplyScalar(1/dt)
      else f.velocity!.set(0,0,0)
    }
    draw(stale,shutter);stale=false
    if(!measure)budget.interrupt()
    else {
      const reading=budget.push(interval,state.goal===0?30:60,f.quality,state.scale,state.qualityChoice===0,state.dynamic)
      if(reading){
        state.report.fps=reading.fps;state.report.ms=reading.ms
        if(reading.level!==f.quality||reading.scale!==state.scale){
          f.quality=reading.level;state.scale=reading.scale
          pendingResize=true
        }
      }
    }
    if(state.stats&&stamp>reportAt){
      state.report.memory=memoryMiB(scene,canvas.width,canvas.height,f.quality);reportAt=stamp+2700
    }
    a.refresh()
    requestAnimationFrame(tick)
 }
 if(!record)requestAnimationFrame(tick)
}
