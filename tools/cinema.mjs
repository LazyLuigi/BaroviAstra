#!/usr/bin/env node
// Recording entry point for the portable edition. No server, npm ci or rebuild.
import { existsSync, statSync, chmodSync } from 'node:fs'
import { mkdir, readFile, statfs } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { join, dirname, resolve, delimiter } from 'node:path'
import { parseArgs } from 'node:util'
import { settings, openStudio, frames, encode, save, log, root } from './render.mjs'
import { durations, playbackTime } from '../src/timing.ts'
import { chapterArgs } from './chapters.mjs'

const win = process.platform === 'win32'
const env = process.env
const ff = win ? 'ffmpeg.exe' : 'ffmpeg'
const ffHome = join(root, '.runtime', 'ffmpeg')
const arch = win && process.arch==='arm64' ? 'x64' : process.arch
const installer = join(ffHome, 'node_modules', '@ffmpeg-installer', process.platform+'-'+arch, ff)
const help = [
  'BAROVIA • The Grand Tour • 22 landmarks • 3 min 26 s',
  'node tools/cinema.mjs             1080p60 film, Cinematic quality, automatic resume',
  '  --test                         Three-second preview over the lake',
  '  --width 2560                   Width in pixels (16:9). Default 1920',
  '  --original-mix                 Use the original score even if a song mix is present',
  '  --samples 3                    Three time samples per frame, slower',
  '  --headless                     Hide the browser window',
  '  --offline                      Skip the FFmpeg download',
  '  --cpu                          Force software rendering, extremely slow',
  '  --frames N                     Limit the number of preview frames',
  '  --encode                       Re-encode an existing frame sequence',
  '  --help                         Show this help',
  'Set CHROME_PATH and FFMPEG_PATH to choose the executables.'
].join('\n')
const binaryOnPath = name => (env.PATH || '').split(delimiter)
  .filter(Boolean).map(p=>join(p.replace(/^"|"$/g,''),name)).find(f=>existsSync(f))
function browsers(){
  if(env.CHROME_PATH) return [resolve(env.CHROME_PATH)]
  const list = win ? ['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe',
    'BraveSoftware/Brave-Browser/Application/brave.exe','Chromium/Application/chrome.exe']
    .flatMap(file=>[env.ProgramFiles,env['ProgramFiles(x86)'],env.LOCALAPPDATA].filter(Boolean).map(d=>join(d,file))) :
    process.platform === 'darwin' ? ['Google Chrome','Microsoft Edge','Chromium','Brave Browser']
    .flatMap(name=>['/Applications',join(env.HOME||'','Applications')].map(d=>join(d,name+'.app','Contents/MacOS',name))) :
    ['google-chrome','google-chrome-stable','chromium','chromium-browser','microsoft-edge'].map(binaryOnPath)
  return [...new Set(list.filter(f=>f && existsSync(f)))]
}
function ffWorks(exe){
  if(!exe || !existsSync(exe)) return false
  const p = spawnSync(exe,['-hide_banner','-encoders'],{encoding:'utf8',timeout:15000,windowsHide:true})
  return p.status===0 && /\blibx264\b/.test(p.stdout) && /\baac\b/.test(p.stdout)
}
async function encoder(offline){
  const found=[env.FFMPEG_PATH,join(root,'bin',ff),join(root,ff),binaryOnPath(ff),installer].find(ffWorks)
  if(found) return found
  const message='FFmpeg with libx264 and AAC is required. Put '+ff+' in the project folder or set FFMPEG_PATH.'
  if (offline) throw Error(message)
  log('FFmpeg missing. Downloading via npm to .runtime/ffmpeg…')
  const candidates = [env.npm_execpath,join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js'),
    join(dirname(process.execPath),'../lib/node_modules/npm/bin/npm-cli.js')]
  const cli=candidates.find(p=>p && /npm-cli\.js$/i.test(p) && existsSync(p))
  if (!cli && win) throw Error(message)
  await mkdir(ffHome,{recursive:true})
  // Fetch only a binary package. No post-install scripts or change to the user's PATH.
  const pkg=process.platform+'-'+arch
  const dep=pkg==='win32-x64' ? '@ffmpeg-installer/win32-x64@4.1.0' : '@ffmpeg-installer/ffmpeg@1.1.0'
  const result=spawnSync(cli?process.execPath:'npm',[...(cli?[cli]:[]),'install','--prefix',ffHome,
    '--no-save','--no-fund','--no-audit','--ignore-scripts','--package-lock=false',
    ...(pkg==='win32-x64' && process.arch==='arm64'?['--cpu=x64']:[]),dep],
    {cwd:ffHome,stdio:'inherit',timeout:300000})
  if(result.status===0 && existsSync(installer)) {
    if(!win) chmodSync(installer,0o755)
    if(ffWorks(installer))return installer
  }
  throw Error(message)
}
async function launch(c,opts){
  const paths=browsers()
  if(!paths.length) throw Error('Install Chrome or Edge, or set CHROME_PATH to the browser executable.')
  const silent=opts.headless||opts.cpu||(!win&&process.platform!=='darwin'&&!env.DISPLAY&&!env.WAYLAND_DISPLAY)
  for(const path of paths){
    for(const headless of silent?[true]:[false,true]){
      log('Opening',path,headless?'(headless)':'')
      try{
        return await openStudio({...c,executablePath:path,headless,requireGPU:!opts.cpu},opts.cpu)
      }catch(e){console.warn(String(e.message).split('Call log:')[0].trim().slice(0,600))}
    }
  }
  throw Error(opts.cpu ? 'Software rendering failed.' :
    'Hardware WebGL 2 unavailable. Check your drivers and graphics acceleration in Chrome or Edge. CPU fallback requires --cpu.')
}
function ready(c){
  if(!existsSync(join(c.out,'places.json'))) return false
  for(let i=c.first;i<c.limit;i++) {
    if((statSync(c.frame(i),{throwIfNoEntry:false})?.size || 0)<101) return false
  }
  return true
}
async function main(){
  const {values:v}=parseArgs({options:{
    help:{type:'boolean',short:'h'},test:{type:'boolean'},cpu:{type:'boolean',default:false},
    headless:{type:'boolean'},offline:{type:'boolean'},encode:{type:'boolean'},'original-mix':{type:'boolean'},
    width:{type:'string',default:'1920'},samples:{type:'string',default:'1'},frames:{type:'string'}
  }})
  if(v.help){console.log(help);return}
  if(v.frames!==undefined && (!v.test || !Number.isInteger(+v.frames) || +v.frames<1 || +v.frames>180))
    throw Error('Use --test --frames N with N between 1 and 180.')
  const media=join(root,'media')
  const start=v.test ? Math.round(playbackTime(114.5)*60)/60 : 0
  const end=v.test ? start+(+(v.frames??180))/60 : durations[13]
  const out=join(media,v.test?'cache-essai':'cache-cinema')
  const c=await settings({out,start,end,mode:'movie',route:13,quality:4,width:v.width,
    fps:60,samples:v.samples,resume:true,cinema:true})
  const songMix=join(media,'barovia-tour-mix.wav')
  const useSong=!v['original-mix'] && existsSync(songMix)
  c.wav=useSong?songMix:join(media,'barovia-master5.wav')
  if(!existsSync(c.wav)) throw Error('Missing stereo master. See audio-master5/README.md to create one, or use npm run film -- --route 13 for procedural audio.')
  log('Stereo mix',c.wav)
  c.mp4=join(media,v.test?'Essai.mp4':'Barovia-Cinema.mp4')
  if(!useSong && createHash('sha256').update(await readFile(c.wav)).digest('hex')!=='11990b4ba54b9df4b5547adc4e281091f601379c1293ecc352c186716258439d')
    log('Warning, this stereo mix differs from the one supplied with the project.')
  const total=c.limit-c.first
  log('BAROVIA •',v.test?'Lake preview':'The Grand Tour • 22 landmarks',
      '• '+c.width+' × '+c.height+' • 60 fps • Cinematic • '+total+' frames')
  if(v.cpu) log('Software rendering selected. This may take a long time.')
  const done=ready(c)
  if(v.encode && !done) throw Error('Incomplete sequence. Run again without --encode to resume.')
  env.FFMPEG_PATH=await encoder(v.offline)
  log('FFmpeg',env.FFMPEG_PATH)
  if(!done){
    const disk=await statfs(out).catch(()=>null)
    if(disk) log('Available disk space '+(disk.bavail*disk.bsize/1073741824).toFixed(1)+' GiB.')
    const studio=await launch(c,v)
    try{
      const stops=await studio.page.evaluate(()=>window.studio.stops.map(s=>({
        ...s,fr:window.studio.names[s.id][0],en:window.studio.names[s.id][1]
      })))
      await save(join(c.out,'places.json'),JSON.stringify(stops,null,2))
      await chapterArgs(c.out)
      log('Flight verified. Keep the rendering window open. To resume, run the same command.')
      await frames(studio,c)
    }finally{await studio.browser.close().catch(()=>{})}
  }else log('Found all frames. Resuming at encoding.')
  log('Encoding H.264 and stereo AAC on the CPU…')
  await encode(c)
  console.log('\nFilm saved to '+c.mp4+'\nAfter checking your film, you can delete '+out+' to free up space.')
}
main().catch(e=>{console.error('\nRecording interrupted. '+e.message);process.exitCode=1})
