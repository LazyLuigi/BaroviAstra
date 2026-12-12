// Compare paired, deterministic 768x432 tests. The top 280 rows contain
// only the sky. Verify both the longitude cut and the texture seam.
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import {strict as assert} from 'node:assert'
const dir=process.argv[2]??'media'
const width=768, height=432, rows=280
const load=name=>{
  const img=join(dir,'stills','view-'+name+'.png')
  const result=spawnSync(process.env.FFMPEG_PATH||'ffmpeg',['-v','error','-i',img,'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],{maxBuffer:width*height*4})
  if(result.error)throw result.error
  assert.equal(result.status,0,String(result.stderr))
  assert.equal(result.stdout.length,width*height*3,'Expected 768x432 RGB frames')
  return result.stdout
}
for(const label of ['seam','wrap','pole']){
  const a=load(label+'left'),b=load(label+'right')
  let max=0,total=0
  for(let i=0;i<rows*width*3;i++){
    const d=Math.abs(a[i]-b[i])
    max=Math.max(max,d);total+=d
  }
  const mean=total/(rows*width*3)
  console.log(label,'mean',mean.toFixed(5),'max',max)
  assert.ok(mean<.2 && max<14,'Inspect sky around '+label)
}
