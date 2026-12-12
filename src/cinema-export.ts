import {durations,frameCount} from './timing'
/** Offline WebM export. Frame timestamps always follow the flight clock, never wall time. */
export type FilmFormat=VideoEncoderConfig & {framerate:number}
type Capture=(width:number,height:number,route:number)=>{canvas:HTMLCanvasElement,render:(t:number)=>void,wav:()=>Uint8Array,restore:()=>void}
const audio:AudioEncoderConfig={codec:'opus',sampleRate:48000,numberOfChannels:2,bitrate:160000}
export async function filmFormats():Promise<FilmFormat[]>{
 const formats:FilmFormat[]=[]
 if(!window.VideoEncoder||!window.VideoFrame||!window.AudioEncoder||!window.AudioData)return formats
 if(!await AudioEncoder.isConfigSupported(audio).then(v=>v.supported).catch(()=>false))return formats
 for(const height of [720,1080]){
   for(const codec of [height===720?'vp09.00.31.08':'vp09.00.41.08','vp8']){
     const format:FilmFormat={codec,width:height*16/9,height,bitrate:height===720?8e6:18e6,framerate:height===720?30:60,latencyMode:'quality'}
     if(await VideoEncoder.isConfigSupported(format).then(v=>v.supported).catch(()=>false)){
       formats.push(format)
       break
     }
   }
 }
 return formats
}

// Small EBML writer for the fixed VP8/VP9 + Opus track pair. Treat media bytes
// as Blob parts so we never have to allocate a contiguous copy of a whole film.
function uint(n:number,size=0){
 const bytes=new Uint8Array(size||Math.max(1,Math.ceil(Math.log2(n+1)/8)))
 for(let i=bytes.length-1;i>=0;i--){bytes[i]=n%256;n=Math.floor(n/256)}
 return bytes
}
function element(id:number,...parts:(Uint8Array<ArrayBuffer>|Blob)[]){
 const payload=new Blob(parts)
 let width=1
 while(payload.size>=2**(7*width)-1)width++
 return new Blob([uint(id),uint(payload.size+2**(7*width),width),payload])
}
const num=(id:number,n:number)=>element(id,uint(n))
const str=(id:number,s:string)=>element(id,new TextEncoder().encode(s))
function real(id:number,n:number){
 const b=new Uint8Array(8)
 new DataView(b.buffer).setFloat64(0,n)
 return element(id,b)
}
function packet(chunk:EncodedVideoChunk|EncodedAudioChunk){
 const data=new Uint8Array(chunk.byteLength)
 chunk.copyTo(data)
 return {time:Math.round(chunk.timestamp/1000),key:chunk.type==='key',data}
}
function muxer(format:FilmFormat,seconds:number){
 const header=element(0x1a45dfa3,num(0x4286,1),num(0x42f7,1),num(0x42f2,4),num(0x42f3,8),str(0x4282,'webm'),num(0x4287,4),num(0x4285,2))
 const info=element(0x1549a966,num(0x2ad7b1,1e6),real(0x4489,seconds*1000),str(0x4d80,'Barovia'),str(0x5741,'Barovia'))
 const sounds:ReturnType<typeof packet>[]=[]
 const clusters:Blob[]=[],cues:Blob[]=[]
 let tracks:Blob,offset=0,base=0,nextSound=0,delay=0,trim=0
 let blocks:Blob[]=[]
 function seal(){
   const cluster=element(0x1f43b675,num(0xe7,base),...blocks)
   cues.push(element(0xbb,num(0xb3,base),element(0xb7,num(0xf7,1),num(0xf1,offset))))
   offset+=cluster.size
   clusters.push(cluster)
   blocks=[]
 }
 function block(p:ReturnType<typeof packet>,track:number,padding=0){
   const t=p.time-base
   const prefix=new Uint8Array([128+track,t>>8,t,p.key&&!padding?128:0])
   blocks.push(padding
     ?element(0xa0,element(0xa1,prefix,p.data),element(0x75a2,uint(padding,4)))
     :element(0xa3,prefix,p.data))
 }
 function interleave(before:number){
   while(nextSound<sounds.length&&sounds[nextSound].time<before){
     block(sounds[nextSound],2,nextSound===sounds.length-1?trim:0)
     nextSound++
   }
 }
 return {
   sound(c:EncodedAudioChunk,m?:EncodedAudioChunkMetadata){
     if(!tracks){
       const desc=m?.decoderConfig?.description
       if(!desc)throw Error('Missing OpusHead')
       const head=ArrayBuffer.isView(desc)?new Uint8Array(desc.buffer,desc.byteOffset,desc.byteLength).slice():new Uint8Array(desc).slice()
       delay=Math.round(new DataView(head.buffer).getUint16(10,true)*1e9/48000)
       tracks=element(0x1654ae6b,
         element(0xae,num(0xd7,1),num(0x73c5,1),num(0x83,1),num(0x9c,0),str(0x86,format.codec==='vp8'?'V_VP8':'V_VP9'),
           num(0x23e383,Math.round(1e9/format.framerate)),element(0xe0,num(0xb0,format.width),num(0xba,format.height))),
         element(0xae,num(0xd7,2),num(0x73c5,2),num(0x83,2),num(0x9c,0),str(0x86,'A_OPUS'),
           element(0x63a2,head),num(0x56aa,delay),num(0x56bb,80000000),element(0xe1,real(0xb5,48000),num(0x9f,2))))
       offset=info.size+tracks.size
     }
     sounds.push(packet(c))
     trim=Math.max(0,(c.timestamp+(c.duration||20000)-seconds*1e6)*1000-delay)
   },
   video(c:EncodedVideoChunk){
     if(!tracks)throw Error('No audio')
     const p=packet(c)
     interleave(p.time)
     if(p.key&&blocks.length){seal();base=p.time}
     block(p,1)
   },
   finish(){
     interleave(Infinity)
     seal()
     const segment=element(0x18538067,info,tracks,...clusters,element(0x1c53bb6b,...cues))
     return new Blob([header,segment],{type:'video/webm'})
   }
 }
}

const yieldUI=()=>new Promise<void>(resolve=>setTimeout(resolve,0))
export async function exportFilm(capture:Capture,format:FilmFormat,signal:AbortSignal,progress:(frame:number)=>void,seconds=durations[0],route=0){
 const mux=muxer(format,seconds)
 const session=capture(format.width,format.height,route)
 let failure:unknown,frames=0
 const error=(e:unknown)=>{failure=e}
 const check=()=>{signal.throwIfAborted();if(failure)throw failure}
 let a:AudioEncoder|undefined,v:VideoEncoder|undefined
 try{
   // Paint the status panel before starting synchronous soundtrack synthesis.
   await new Promise<void>(resolve=>setTimeout(resolve,80))
   check()
   const wav=session.wav()
   const samples=Math.round(seconds*48000)
   if(wav.length<44+samples*4)throw Error('Short soundtrack')
   a=new AudioEncoder({output:(c,m)=>{try{mux.sound(c,m)}catch(e){error(e)}},error})
   a.configure(audio)
   // renderWav supplies a 44-byte WAV header and interleaved stereo PCM16.
   for(let i=0;i*960<samples;i++){
     if(i%50===0||a.encodeQueueSize>64)do{await yieldUI();check()}while(a.encodeQueueSize>64)
     const data=new AudioData({numberOfFrames:Math.min(960,samples-i*960),numberOfChannels:2,format:'s16',sampleRate:48000,timestamp:i*20000,data:wav.slice(44+i*3840,44+(i+1)*3840)})
     try{a.encode(data)}finally{data.close()}
   }
   await a.flush()
   check()
   a.close()
   const fps=format.framerate,total=frameCount(seconds,fps),stamp=(i:number)=>Math.round(i*1e6/fps)
   v=new VideoEncoder({output:c=>{try{mux.video(c);frames++}catch(e){error(e)}},error})
   v.configure(format)
   let last=0
   for(let i=0;i<total;i++){
     check()
     session.render(i/fps)
     const frame=new VideoFrame(session.canvas,{timestamp:stamp(i),duration:stamp(i+1)-stamp(i)})
     try{v.encode(frame,{keyFrame:i%(fps*2)===0})}finally{frame.close()}
     if(performance.now()-last>50||v.encodeQueueSize>4){
       progress(i+1)
       do{await yieldUI();check()}while(v.encodeQueueSize>4)
       last=performance.now()
     }
   }
   await v.flush()
   check()
   if(frames!==total)throw Error('Incomplete video')
   progress(frames)
   return mux.finish()
 }finally{
   if(a&&a.state!=='closed')a.close()
   if(v&&v.state!=='closed')v.close()
   session.restore()
 }
}
