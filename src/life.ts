import * as T from 'three'
import {squall} from './squall'
import {X,Z,type Frame} from './geo'
const {cos,sin,PI}=Math
export function living(scene:T.Scene){
 let seed=139
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
 const birds=new T.BufferGeometry(),positions=new T.BufferAttribute(new Float32Array(66*60*3),3)
 birds.setAttribute('position',positions)
 const flock=new T.Mesh(birds,new T.MeshBasicMaterial({side:T.DoubleSide,color:0x101415}))
 flock.frustumCulled=false;scene.add(flock)
 const roosts=[[1095,501,384,100,17],[1124,523,291,22,9],[1427,540,76,15,12],[1200,589,61,14,18],[613,317,177,23,10]]
 const info=roosts.flatMap(([u,v,y,r,n])=>Array.from({length:n},()=>[X(u),Z(v),y,r*(.5+rand()),rand()*6.28,rand(),rand()]))
 const precipitation=squall(scene)
 return (f:Frame)=>{
  const p=f.camera.position,t=f.time
  let ix=0
  for(const [x,z,y,r,a,v,k] of info){
   if(Math.hypot(p.x-x,p.z-z)>950)continue
   const spd=7+4*v,theta=t*spd/r+a
   const launch=T.MathUtils.smoothstep(82-Math.hypot(p.x-x,p.z-z),0,72)
   const phase=2*PI*t*(2.45+k*.49)+r
   const lift=Math.max(0,Math.min(1,cos(t*.86+a)*2+.7))
   const da=cos(theta),db=sin(theta)
   const cx=x+r*da,cz=z+r*db,cy=y+sin(a)*6+4*sin(t*.7+a)+launch*(11+v*14)+lift*sin(phase)*.07
   const scale=1.+k*.52
   function point(u:number,w:number,l:number){
     positions.setXYZ(ix++,cx+(da*u-db*l)*scale,cy+(w+.24*u)*scale,cz+(db*u+da*l)*scale)
   }
   for(const side of [-1,1]){
    const bend=.09+.19*lift*cos(phase)
    const tip=.04+.35*lift*cos(phase-.9)
    point(0,0,.28);point(.083*side,0,.06);point(0,0,-.35)
    point(0,0,.07);point(.29*side,bend,.105);point(0,0,-.15)
    point(.29*side,bend,.105);point(.34*side,bend,-.115);point(0,0,-.15)
    for(let i=0;i<5;i++){
      point(.28*side,bend,.105);point(.34*side,bend,-.115);point((.65-.014*i*i)*side,tip,.04-i*.07)
    }
    point(0,0,.16);point(.052*side,.093,.11);point(0,0,-.25)
    point(0,0,-.14);point(.1*side,.015,-.32);point(0,0,-.36)
   }
  }
  birds.setDrawRange(0,ix);positions.needsUpdate=true
  precipitation(f)
 }
}
