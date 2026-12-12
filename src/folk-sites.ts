import { X, Z } from './geo'
import { height, smooth } from './topography'

const {PI}=Math
export type Kind='traveller'|'watchman'|'villager'|'wanderer'|'ghost'|'zombie'|'cart'|'wagon'|'tent'|'fire'|'hay'|'scarecrow'|'barrel'|'sacks'|'shrine'|'bier'|'woodpile'
type Item=[kind:Kind,dx:number,dz:number,yaw:number]
type Site=[u:number,v:number,...items:Item[]]

// Survey points use the parchment grid, individual offsets are in metres.
// Gaps along the road, clear of the tree and building collision volumes.
const sites:Site[]=[
  [1234,611.6,['fire',0,0,0],['tent',-2.8,-2.36,.41],['wagon',2.52,-2.91,1.34],
    ['traveller',-1.57,.14,1.57],['watchman',1.64,-.42,-1.1],['sacks',-3.5,.7,.2],['barrel',3.31,-.42,.51]],
  [641.25,328.75,['fire',0,0,0],['tent',2.05,-2.86,-.5],['cart',-2.74,-2.5,-.4],
    ['villager',1.58,.44,-1.9],['traveller',-.81,-1.3,.42],['barrel',-2.1,.64,.76],['woodpile',4.04,-.2,.7]],
  [167.25,300.5,['fire',0,0,0],['wagon',-3,-1.82,.33],['woodpile',-.3,-2.3,.16],
    ['watchman',-1.47,.37,1.91],['tent',3.4,-1.22,-.76],['traveller',1,-1.21,-.51]],
  [1184.75,624.5,['fire',0,0,0],['cart',-2.6,.38,.43],['traveller',1.43,.34,-1.65],['sacks',2.7,.74,.5],['woodpile',.6,-2,.2]],
  [1261,614.3,['wagon',0,0,1.43],['wanderer',.3,-2.82,-1.62],['traveller',-2.47,1.1,-.77]],
  [1194,614.25,['shrine',0,.91,PI],['villager',-.68,-.54,.55]],
  [1214.18,613.54,['traveller',0,0,2.1]],
  [1227,616.25,['hay',-.93,.65,.14],['hay',1.47,-1.42,.35],['scarecrow',-2.5,-1.68,.74]],
  [1304,616.5,['cart',0,-.69,1.12],['sacks',1.44,.75,1.42],['scarecrow',-2.53,.1,2.1]],
  [770.75,390.95,['cart',-1,-.2,.34],['villager',.79,.93,-1.76],['sacks',1.83,-.82,-.73]],
  [496,450,['zombie',-1.46,0,.7],['zombie',1.86,.19,.3],['bier',-.08,-2.38,1.21]],
  [501.5,443,['ghost',0,0,1.05]],
  [547,514.75,['zombie',1.21,.38,.12],['zombie',-1.54,-1.06,2.1]],
  [540.25,534.75,['ghost',-.7,.45,.37]],
  [114,600,['ghost',0,0,-1.4]],
  [1201,592,['ghost',0,0,-.75]],
  [637.5,332.25,['hay',2,-1,.21],['hay',-1.4,-.14,.91],['scarecrow',.08,2.87,.55]],
  [144.25,306.5,['shrine',-2.61,.12,1.17],['wanderer',.76,-.77,-1.61]],
  [186,444,['cart',-1.4,-.19,1.73],['barrel',1.17,-.76,.46],['barrel',1.62,.08,.28],['villager',.37,1.18,-.3]],
  [757.5,328.25,['shrine',.56,-2,2.56],['wanderer',-.13,.94,1.87]]
]
export const folkObjects=sites.flatMap(([u,v,...items])=>items.map(([kind,dx,dz,yaw])=>{
  const x=X(u)+dx,z=Z(v)+dz
  return {kind,x,y:height(x,z),z,yaw}
}))
export const folkFires=folkObjects.filter(o=>o.kind==='fire').map(({x,y,z})=>({x,y:y+.63,z}))


// Flatten ground cover where people pitch canvas or unload a cart. Skip all
// distance checks outside the handful of cells containing a campsite.
type Patch={x:number,z:number,radius:number}
const footprints=new Map<number,Patch[]>()
for(const {x,z,kind} of folkObjects){
  const radius=kind==='fire'?4.4:kind==='tent'?2.9:kind==='cart'||kind==='wagon'?2.64:0
  if(!radius)continue
  for(let i=Math.floor((x-radius)/32);i<=Math.floor((x+radius)/32);i++){
    for(let j=Math.floor((z-radius)/32);j<=Math.floor((z+radius)/32);j++){
      const id=i+2048*j
      if(!footprints.has(id))footprints.set(id,[])
      footprints.get(id)!.push({x,z,radius})
    }
  }
}

export function campCover(x:number,z:number){
  const nearby=footprints.get(Math.floor(x/32)+2048*Math.floor(z/32))
  if(!nearby)return 1
  let cover=1
  for(const p of nearby){
    const d2=(x-p.x)**2+(z-p.z)**2
    if(d2<p.radius*p.radius)cover=Math.min(cover,.19+.81*smooth(.28,1,d2/(p.radius*p.radius)))
  }
  return cover
}
