/** Spatial regression suite, rasterization disabled. Node 22+. */
import {build} from 'vite'
import {resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {writeFile,rm} from 'node:fs/promises'
import * as T from 'three'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const entry='export * from "./src/'
const files=['geo','land','director','villages','woods','castle','banks','audio','encampment','wetland','grading','ramparts','herds','folk','townlife','strike']
const testFile=resolve('.probe.mjs'),runtime=resolve('.runtime.mjs')
await writeFile(testFile,files.map(n=>entry+n+'.ts"').join('\n'))
try{
 const {output}=await build({configFile:false,publicDir:false,logLevel:'error',build:{write:false,target:'esnext',minify:false,rollupOptions:{preserveEntrySignatures:'strict',input:testFile,external:id=>id==='three'||id.startsWith('three/')}}})
 await writeFile(runtime,output[0].code)
 const api=await import(pathToFileURL(runtime).href)
 const {X,Z,U,V,route,placeNames,lengths,places,visit,collide,surface,routeProbes}=api
 T.TextureLoader.prototype.load=()=>new T.Texture()
 globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})}
 const c=new T.PerspectiveCamera(),s=new T.Scene()
 api.land(s);api.castle(s);api.villages(s);api.ramparts(s);api.banks(s);api.encampment(s);api.wetland(s)
 const stock=api.herds(s),people=api.folk(s),town=api.townlife(s)
 assert.equal(api.townPeople.length,58)
 assert.equal(api.townProps.length,32)
 const towns=[...api.townPeople,...api.townProps]
 assert.ok(towns.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)))
 const start=s.children.length,lightning=api.strikes(s)
 const bolts=s.children.slice(start)
 assert.equal(bolts.length,api.strikeTimes.length)
 assert.equal(bolts.length,3)
 const trunk=routeProbes()
 const life=[...api.herdAnimals,...api.folkObjects]
 const count=kind=>life.filter(item=>item.kind===kind).length
 assert.equal(life.length,116)
 assert.equal(new Set(life.map(i=>i.x+','+i.z)).size,life.length)
 assert.deepEqual(['cattle','sheep','zombie','ghost','fire'].map(count),[26,30,4,4,4])
 assert.equal(new Set(api.encounters.map(row=>row.key)).size,api.encounters.length)
 for(const {kind,x,y,z} of life){
   assert.ok(Number.isFinite(y)&&Math.abs(surface(x,z)-y)<.12,kind+' ground')
   const pos=new T.Vector3(x,y+.66,z)
   assert.ok(!trunk(pos,.25),kind+' trunk')
 }
 const frame={camera:c,time:0,dt:1/60,windTime:0,wind:.25,rain:0,fog:.45,flash:0,hour:14,clouds:.8,quality:2,snow:0,speed:0,mist:0}
 for(const {key,view} of api.encounters){
   api.pose(c,...view)
   const pos=c.position.clone()
   assert.ok(pos.y>surface(pos.x,pos.z)+.35&&!collide(pos,.35)&&!trunk(pos,.35),'Blocked start '+key)
   for(const time of [0,1.3,25,48.55,144,0]){
     frame.time=frame.windTime=time
     stock(frame);people(frame);town(frame);lightning(frame)
   }
   if(key==='cattle'||key==='camp'){
     const wav=api.renderWav(2,t=>({...frame,time:t}))
     assert.equal(wav.length,44+48000*4*2)
     assert.ok(wav.slice(44).some(b=>b!==0))
     assert.deepEqual(wav,api.renderWav(2,t=>({...frame,time:t})))
   }
 }
 for(const [i,t] of api.strikeTimes.entries()){
   const bolt=i+1
   route(c,13,t)
   assert.ok(api.thunderDistance(bolt,c.position)>0)
   for(const age of [-.01,0,.57,0]){
     lightning({...frame,bolt,time:t+age})
     assert.equal(api.strikePulse(bolt,age)>0,age===0)
     assert.deepEqual(bolts.filter(mesh=>mesh.visible).map(mesh=>mesh.id),age===0?[bolts[i].id]:[])
   }
 }
 lightning(frame)
 assert.ok(bolts.every(mesh=>!mesh.visible))
 console.log(life.length,'rural elements,',api.townPeople.length,'townspeople,',api.townProps.length,'town props,',
   api.encounters.length,'approaches,',bolts.length,'lightning channels and repeatable stereo audio verified')
 for(let i=0;i<places.length;i++){
   const [u,v]=places[i]
   assert.equal(U(X(u)),u);assert.equal(V(Z(v)),v)
   visit(c,i)
   const p=c.position.clone()
   assert.ok(p.y>=surface(p.x,p.z)+.21,placeNames[i][0])
   if(collide(p,.35)||trunk(p,.35))console.log('Spawn hit',i,placeNames[i][0],p)
 }
 const {grandStops,gradeWeights}=api
 assert.equal(grandStops.length,22)
 assert.deepEqual(grandStops.map(s=>s.id).sort((a,b)=>a-b),places.map((_,i)=>i))
 const coverage=grandStops.map(({id,t},i)=>{
   assert.ok(t>(grandStops[i-1]?.t??0)&&t<lengths[13])
   return {id,t,nearest:Infinity}
 })
 const grading=new Float32Array(7),prior=new Float32Array(7),maxima=new Float32Array(7)
 let maxShift=0,maxGradient=0
 // Fraction of each 1/60 s interval below a threshold. Integrating between
 // adjacent clearances avoids counting the last pose as an extra frame.
 const fractionBelow=(a,b,h)=>{
   if(a<h&&b<h)return 1
   if(a>=h&&b>=h)return 0
   return (h-Math.min(a,b))/Math.abs(b-a)
 }
 const prev=new T.Vector3(),q=new T.Quaternion(),report=[]
 for(let id=0;id<lengths.length;id++){
   let hits=0,len=0,speed=0,spin=0,alt=Infinity,previousHeight=0,low=0,skim=0
   const threshold=id===13?5:3
   for(let j=0;j<=60*lengths[id];++j){
    const t=j/60
    route(c,id,t)
    const p=c.position
    assert.ok([...p,...c.quaternion].every(Number.isFinite))
    if(id===13){
      for(const stop of coverage){
        if(Math.abs(stop.t-t)>3.5)continue
        const [u,v]=places[stop.id]
        stop.nearest=Math.min(stop.nearest,Math.hypot(X(u)-p.x,Z(v)-p.z))
      }
      gradeWeights(p,grading)
      assert.ok(Math.abs(grading.reduce((a,b)=>a+b,0)-1)<1e-6)
      const meters=p.distanceTo(prev)
      for(let k=0;k<grading.length;k++){
        assert.ok(grading[k]>=0&&grading[k]<=1)
        maxima[k]=Math.max(maxima[k],grading[k])
        if(!j)continue
        const change=Math.abs(grading[k]-prior[k])
        maxShift=Math.max(maxShift,change)
        if(meters>.001)maxGradient=Math.max(maxGradient,change/meters)
      }
      prior.set(grading)
    }
    if(j){
     const ds=p.distanceTo(prev)
     len+=ds;speed=Math.max(speed,ds*60)
     spin=Math.max(spin,q.angleTo(c.quaternion)*60*180/Math.PI)
    }
    prev.copy(p);q.copy(c.quaternion)
    const clearance=p.y-surface(p.x,p.z)
    alt=Math.min(alt,clearance)
    if(j&&(id===0||id===13)){
      low+=fractionBelow(previousHeight,clearance,threshold)/60
      skim+=fractionBelow(previousHeight,clearance,2)/60
    }
    previousHeight=clearance
    if(collide(p,.35)||trunk(p,.35)){
     if(++hits===1)console.log('First contact',id,t,U(p.x),V(p.z),p.y)
    }
   }
   if(id===0||id===13){
     console.log('Route',id,'seconds below',threshold+' m',low.toFixed(2),'and below 2 m',skim.toFixed(2))
     const target=id===13?25:35
     assert.ok(low>target,`Route ${id} must spend over ${target} s below ${threshold} m`)
   }
   report.push({id,hits,samples:60*lengths[id]+1,length_m:Math.round(len),speed_max_kmh:Math.round(speed*3.6),deg_per_sec:Math.round(spin),clearance_m:+alt.toFixed(2)})
 }
 console.table(report)
 console.log('Nearest horizontal distances to each marker within 3.5 s of its cue (metres)',coverage.map(s=>Math.round(s.nearest)).join(', '))
 console.log('LUT peaks',Array.from(maxima,v=>v.toFixed(2)).join(', '),'max change per frame',maxShift.toFixed(4),'per metre',maxGradient.toFixed(4))
 assert.ok(maxima.every(v=>v>.5))
 assert.ok(maxGradient<.05)
 assert.ok(coverage.every(s=>s.nearest<140))
 assert.ok(report.every(r=>!r.hits&&r.clearance_m>.21))
 console.log('Verified',report.reduce((a,r)=>a+r.samples,0),'positions')
}finally{
 await Promise.all([testFile,runtime].map(file=>rm(file,{force:true})))
}
