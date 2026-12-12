// Extract a cyclic luminance lookup from the CC0 Approaching Storm radiance probe.
// Input: the original 2k .hdr from Poly Haven. Output: full sphere, north pole first.
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {FloatType} from 'three'
const source=readFileSync(process.argv[2])
const {data,width:w,height:h}=new HDRLoader().setDataType(FloatType).parse(source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength))
const light=Buffer.alloc(w*h)
const ramp=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)}
for(let j=0;j<h;j++){
  const t=(j+.5)/(h/2)
  // Trees in the probe begin at row 427. Feather a level cloud bank below them.
  const row=Math.min(0.411*h,t*h*.456), r=Math.floor(row)
  const blend=ramp((t-.815)/.105)
  const pole=ramp(t/.059)
  for(let i=0;i<w;i++){
    const u=(i+Math.round(.37*w))%w
    const sample=y=>data[4*(y*w+u)+1]
    let value=sample(r)+(sample(r+1)-sample(r))*(row-r)
    value=.57+(value-.57)*pole
    const tone=.145+.685*Math.pow(Math.max(.001,value)/(1.46+value),.86)
    light[i+j*w]=Math.round(255*(tone*(1-blend)+blend*.57))
  }
}
const args=['-size',w+'x'+h,'-depth','8','gray:-','-quality','97','public/sky.webp']
const result=spawnSync('convert',args,{input:light})
if(result.status!==0)throw new Error(String(result.stderr))
