import * as T from 'three'
import { U, V } from './geo'

// Trilinear 25³ look-up tables in one WebGL 2 volume. The blue axis of
// each cube stops at its last texel centre before the next cube begins.
// Shadow bias, highlight bias, saturation, contrast, paper white, foliage hue.
const looks = [
  [[-.009,.009,.017],[.027,.007,-.021],.995,1.055,.019,-.14], // Svalich — spruce & copper
  [[-.021,.001,.025],[.031,.003,-.012],.765,1.145,-.013,-.27], // Ravenloft — slate & candlelight
  [[.003,.009,.001],[.064,.024,-.032],1.076,1.033,.038,-.18], // firelit timber
  [[-.018,.009,.022],[-.028,.018,.037],.835,1.046,.026,-.09], // lakes — silver
  [[.010,.018,-.003],[.034,.017,-.048],.726,.978,-.028,.08], // peat & olive
  [[-.005,.002,.025],[.008,.020,.051],.816,1.082,.04,-.23], // alpine daylight
  [[.007,.001,.008],[.067,.005,-.033],1.073,1.071,.009,-.31], // burgundy hills
] as const
const side=25
const {smoothstep,clamp}=T.MathUtils
export function gradeAtlas(){
  const data = new Uint8Array(side**3*4*looks.length)
  let n=0
  for(const [dark,bright,sat,contrast,exposure,hue] of looks)
    for(let b=0;b<side;b++)for(let g=0;g<side;g++)for(let r=0;r<side;r++){
      const red=r/(side-1),green=g/(side-1),blue=b/(side-1)
      const y=.26*red+.65*green+.09*blue
      const lift=smoothstep(y,.018,.21)*(1-smoothstep(y,.24,.63))
      const shoulder=smoothstep(y,.20,.71)*(1-.91*smoothstep(y,.76,1))
      const vegetation=Math.max(0,green-Math.max(red,blue))
      const warm=smoothstep(red-blue,.11,.44)*smoothstep(red-green,.03,.24)
      const chroma=sat+(1.15-sat)*warm
      const tone=y+4*y*(1-y)*((y-.42)*(contrast-1)+exposure*.66)
      const rgb=[red-vegetation*hue,green,blue+vegetation*hue*.28]
      for(let j=0;j<3;j++){
        const c=tone+(rgb[j]-y)*chroma+dark[j]*lift+bright[j]*shoulder
        data[n++]=Math.round(255*clamp(c,0,1))
      }
      data[n++]=255
    }
  const texture=new T.Data3DTexture(data,side,side,side*looks.length)
  texture.magFilter=texture.minFilter=T.LinearFilter
  texture.needsUpdate=true
  return texture
}

// World-space envelopes are deterministic both during flight and on a seek.
// Independent weights are normalized together. The original forest look
// provides the continuous base, including between neighbouring settlements.
export function gradeWeights(p:T.Vector3,w:Float32Array){
  const u=U(p.x),v=V(p.z)
  const region=(x:number,z:number,rx:number,rz:number)=>{
    const d=Math.hypot((u-x)/rx,(v-z)/rz)
    return 1-smoothstep(d,.29,1)
  }
  const alpine=smoothstep(p.y,324,728)
  const fortress=region(1095,501,115,102)*smoothstep(p.y,61,243)
  const village=Math.max(region(1208,608,72,61),region(617,316,92,55),
    region(157,291,70,53),region(1047,605,46,46))
  const water=Math.max(region(675,236,255,86),region(356,265,80,74),
    region(350,786,131,69),region(935,543,78,62),region(1158,665,165,47))
  const bog=region(544,525,109,137)
  const west=Math.max(region(192,463,111,132),region(111,602,110,93),region(770,389,62,68))
  const low=1-alpine
  w[1]=fortress*3.1*low
  w[2]=village*2.85*low
  w[3]=water*3.1*low
  w[4]=bog*3.2*low
  w[5]=alpine*3.4
  w[6]=west*2.8*low
  w[0]=1-.8*Math.max(alpine,Math.max(fortress,village,water,bog,west)*low)
  let total=0
  for(let i=0;i<w.length;i++)total+=w[i]
  for(let i=0;i<w.length;i++)w[i]/=total
  return w
}
export const gradeShader=`
uniform highp sampler3D looks;
uniform float zone[7],grading;
vec3 localGrade(vec3 rgb){
  if(grading<.001)return rgb;
  vec3 uvw=(clamp(rgb,0.,1.)*24.+.5)/25.;
  vec3 result=vec3(0.);
  for(int j=0;j<7;j++){
    if(zone[j]>.0001){
      result+=texture(looks,vec3(uvw.xy,(uvw.z+float(j))/7.)).rgb*zone[j];
    }
  }
  float preserve=smoothstep(.02,.155,dot(rgb,vec3(.26,.65,.09)));
  return mix(rgb,result,grading*(.55+.45*preserve)*mix(.57,1.,day));
}
`
