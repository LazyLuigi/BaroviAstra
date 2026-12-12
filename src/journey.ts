import { MathUtils, type Vector3 } from 'three'
import type { Frame } from './geo'

// Seconds, solar hour, valley moisture, cloud, rain, wind, falling snow.
// Keep the eye of each storm just off the main subject. A pale clearing
// above the Amber Temple and a still interval at Luna punctuate the route.
type Cue=[number,number,number,number,number,number,number]
const tour:Cue[]=[
 [0,6.94,.39,.39,0,.16,0],
 [12,7.23,.42,.35,0,.22,0],
 [28,8.07,.45,.43,0,.3,0],
 [38,9.15,.42,.55,0,.36,0],
 [46.3,10.15,.7,.76,0,.51,0],
 [49.1,10.77,.57,.79,0,.78,.08],
 [52.7,11.06,.96,.96,0,1,.97],
 [54.6,11.23,.87,.96,0,.96,.79],
 [56.4,11.33,1.08,.96,0,1,1],
 [60,11.58,.46,.74,0,.69,.34],
 [63.45,11.8,.91,.94,0,.99,.96],
 [67,12.05,.55,.72,0,.8,.39],
 [69.15,12.3,.46,.63,0,.56,.05],
 [70.9,12.58,.44,.55,0,.39,0],
 [81,13.43,.34,.44,0,.33,0],
 [91,14.48,.46,.68,0,.48,0],
 [98.6,15.14,.6,.87,0,.66,0],
 [101.85,15.5,.58,.91,.28,.69,0],
 [105.8,15.74,.64,.97,.58,.78,0],
 [110.3,16,.55,.91,.42,.65,0],
 [113.9,16.28,.75,1,.94,.92,0],
 [117.2,16.37,.68,1,1,.97,0],
 [119.5,16.57,.72,.95,.69,.95,0],
 [121.4,16.81,.73,.85,.11,.86,.54],
 [123.6,17.05,.7,.76,0,.9,.72],
 [125.5,17.17,.54,.75,0,.83,.43],
 [128.8,17.41,.4,.59,0,.58,.03],
 [132.2,17.63,.43,.48,0,.29,0],
 [136.6,17.95,.36,.39,0,.28,0],
 [140.1,18.13,.37,.38,0,.21,0],
 [144,18.29,.43,.43,0,.17,0]
]
const intro:Cue[]=[
 [0,6.98,.49,.42,0,.2,0],[24,7.53,.48,.42,0,.34,0],
 [41,9.3,.44,.6,0,.46,0],[56,15.55,.47,.71,.13,.5,0],
 [72,16.98,.92,.89,.31,.72,0],[78.55,17.43,.7,.67,.04,.57,0],
 [82,17.71,.42,.52,0,.39,0],[90,18.22,.37,.36,0,.2,0]
]
export function journey(f:Frame,id:number,time:number){
  const stops=id===13?tour:intro
  // Integral of smoothstep wind, exact for any playback order. Wind-driven
  // textures cannot run backwards as a squall loses intensity.
  let distance=0,i=0
  while(i<stops.length-2&&time>stops[i+1][0]){
    const a=stops[i],b=stops[i+1]
    distance+=(b[0]-a[0])*(a[5]+b[5])*.5
    i++
  }
  const a=stops[i],b=stops[i+1],span=b[0]-a[0]
  const u=MathUtils.clamp((time-a[0])/span,0,1),t=u*u*(3-2*u)
  f.hour=MathUtils.lerp(a[1],b[1],t)
  f.fog=MathUtils.lerp(a[2],b[2],t)
  f.clouds=MathUtils.lerp(a[3],b[3],t)
  f.rain=MathUtils.lerp(a[4],b[4],t)
  f.wind=MathUtils.lerp(a[5],b[5],t)
  f.snow=MathUtils.lerp(a[6],b[6],t)
  f.windTime=distance+span*(a[5]*u+(b[5]-a[5])*u*u*u*(1-.5*u))
}
export function solarDirection(out:Vector3,h:number,windTime:number){
  // The warm light skirts the tree crowns at both ends of the day. The
  // standard overcast afternoon retains its established direction.
  const dawn=1-MathUtils.smoothstep(h,7,10)
  const dusk=MathUtils.smoothstep(h,16,18.26)
  const angle=(.229-.675-windTime*.00016)*2*Math.PI+.48*dawn-1.81*dusk
  const lift=.237+.21*Math.cos((h-12)*.307)
  return out.set(Math.cos(angle),Math.max(.052,lift-.116*dawn-.118*dusk),Math.sin(angle)).normalize()
}
