import type { Vector3,PerspectiveCamera } from "three"
export const X=(u:number)=>(u-768)*8.5, Z=(v:number)=>(v-492)*8.5
export const U=(x:number)=>x/8.5+768, V=(z:number)=>z/8.5+492
export interface Frame {
  camera:PerspectiveCamera; time:number;dt:number; windTime?:number; wind:number;rain:number;fog:number;flash:number;
  velocity?:Vector3; flight?:number; bolt?:number; thunderDistance?:number; journey?:boolean;
  hour:number;clouds:number;quality:number;woodQuality?:number;treeRange?:number;snow:number;speed:number;throttle?:number;mist:number
}
// Oriented bounding boxes, hashed in 32m cells. Dimensions in local frame.
type Box={x:number,z:number,w:number,d:number,lo:number,hi:number,c:number,s:number}
const index=new Map<number,Box[]>()
export function solid(x:number,z:number,halfWidth:number,halfDepth:number,minY:number,maxY:number,yaw=0) {
  const box={x,z,w:halfWidth,d:halfDepth,lo:minY,hi:maxY,c:Math.cos(yaw),s:Math.sin(yaw)}
  const r=Math.hypot(halfWidth,halfDepth)+2
  for(let i=Math.floor((x-r)/32);i<=(x+r)/32;i++) for(let j=Math.floor((z-r)/32);j<=(z+r)/32;j++){
    const key=i+2048*j
    if(!index.has(key))index.set(key,[])
    index.get(key)!.push(box)
  }
}
export function collide(p:Vector3,r:number) {
  const items=index.get(Math.floor(p.x/32)+2048*Math.floor(p.z/32))
  if(!items) return false
  let hit=false
  for(const b of items){
    if(p.y<=b.lo-r||p.y>=b.hi+r)continue
    const u=(p.x-b.x)*b.c-(p.z-b.z)*b.s,v=(p.x-b.x)*b.s+(p.z-b.z)*b.c
    const a=b.w+r-Math.abs(u),c=b.d+r-Math.abs(v),bottom=p.y-b.lo+r,top=b.hi+r-p.y
    if(a<=0||c<=0)continue
    hit=true
    const min=Math.min(a,c,bottom,top)
    if(min===bottom)p.y-=bottom
    else if(min===top)p.y+=top
    else if(min===a){const sx=u<0?-a:a;p.x+=b.c*sx;p.z-=b.s*sx}
    else {const sz=v<0?-c:c;p.x+=b.s*sz;p.z+=b.c*sz}
  }
  return hit
}
