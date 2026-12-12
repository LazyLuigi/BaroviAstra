/** Add navigation and switchable location names to the complete Grand Tour. */
import { durations, frameCount, playbackTime } from '../src/timing.ts'
import { readFile,writeFile } from 'node:fs/promises'
import { join,resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { strict as assert } from 'node:assert'

function timestamp(ms){
  return new Date(ms).toISOString().slice(11,23).replace('.',',')
}
function metadata(text){
  return text.replace(/[=;#\\]/g,m=>'\\'+m).replace(/[\r\n]/g,' ')
}

export async function chapterArgs(dir, seconds=frameCount(durations[13],60)/60) {
  const cues=JSON.parse(await readFile(join(dir,'places.json'),'utf8'))
  assert.equal(cues.length,22)
  assert.equal(new Set(cues.map(c=>c.id)).size,22)
  const time=cues.map(c=>Math.round(c.t*1000))
  const starts=time.map((t,i)=>i?t-Math.round(playbackTime(1600)):0)
  const half=Math.round(playbackTime(1350))
  const titles=[';FFMETADATA1','title=BAROVIA — The Grand Tour']
  const srt={fr:[],en:[]}
  for(const [i,p] of cues.entries()){
    const t=time[i],end=starts[i+1]??Math.round(seconds*1000)
    assert.ok(starts[i]>=0&&starts[i]<=t&&t+half<end)
    titles.push('[CHAPTER]','TIMEBASE=1/1000','START='+starts[i],'END='+end,'title='+metadata(p.en))
    for(const lang of Object.keys(srt)){
      assert.ok(p[lang])
      srt[lang].push(String(i+1),timestamp(t-half)+' --> '+timestamp(t+half),p[lang],'')
    }
  }
  const ff=join(dir,'chapters.ffmeta'),fr=join(dir,'places.fr.srt'),en=join(dir,'places.en.srt')
  await Promise.all([[ff,titles],[fr,srt.fr],[en,srt.en]].map(([path,data])=>writeFile(path,data.join('\n')+'\n')))
  return {
    inputs:['-f','ffmetadata','-i',ff,'-i',en,'-i',fr],
    tracks:(offset)=>['-map_metadata',String(offset),'-map_chapters',String(offset),
      '-map',(offset+1)+':s:0','-map',(offset+2)+':s:0','-c:s','mov_text',
      '-metadata:s:s:0','language=eng','-metadata:s:s:0','handler_name=Places',
      '-metadata:s:s:1','language=fra','-metadata:s:s:1','handler_name=Lieux',
      '-disposition:s:0','0','-disposition:s:1','0']
  }
}

// A native complete export automatically includes the same tracks. This path
// is for a separate offline render with the exact same 60 Hz playback clock.
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [dir,input,output]=process.argv.slice(2)
  assert.ok(dir&&input&&output&&resolve(input)!==resolve(output),
    'node tools/chapters.mjs <capture-dir> <grand-tour-source.mp4> <output.mp4>')
  const {inputs,tracks}=await chapterArgs(dir)
  const {status,error}=spawnSync(process.env.FFMPEG_PATH||'ffmpeg',
    ['-hide_banner','-loglevel','error','-y','-i',input,...inputs,'-map','0:v:0','-map','0:a:0',
      '-c:v','copy','-c:a','copy',...tracks(1),'-movflags','+faststart',output],{stdio:'inherit'})
  if(error)throw error
  process.exitCode=status??1
}
