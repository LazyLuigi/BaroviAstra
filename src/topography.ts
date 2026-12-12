import { unzlibSync } from 'three/addons/libs/fflate.module.js'
import { relief } from './elevations'
import { terraces, shores, rivers, tracks, roads, streams } from './hydrography'
import { U, V, X, Z } from './geo'

// Static base relief is decoded once; sampling terrain, tracks, shore or
// collision height never allocates and uses the same functions as the mesh.
const {floor, max,min,abs,sqrt} = Math
const field = (() => {
  const raw = atob(relief)
  const codes = new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++)codes[i]=raw.charCodeAt(i)
  const d = new Uint16Array(unzlibSync(codes).buffer)
  for(let i=1;i<d.length;i++) d[i]+=d[i-1]
  return d
})()
export function smooth(a:number,b:number,x:number){
  const n=min(1,max(0,(x-a)/(b-a)))
  return n*n*(3-2*n)
}
export function sample(u:number,v:number){
  u=min(1534.999,max(0,u));v=min(983.999,max(0,v))
  const i=floor(u),j=floor(v),l=i+1536*j
  u-=i;v-=j
  return ((field[l]*(1-u)+field[l+1]*u)*(1-v)+(field[l+1536]*(1-u)+field[l+1537]*u)*v)*.05 - 100
}
const vals=new Float32Array(65536)
let seed=746237
for(let i=0;i<65536;i++){
  seed=Math.imul(seed,1664525)+1013904223|0
  vals[i]=seed/2147483648
}
export function noise(x:number,z:number){
  const u=floor(x),v=floor(z),i=(u&255)+256*(v&255),j=((1+u)&255)+256*(v&255)
  x-=u;z-=v
  x*=x*(3-2*x);z*=z*(3-2*z)
  return (vals[i]*(1-x)+vals[j]*x)*(1-z)+(vals[(i+256)&65535]*(1-x)+vals[(j+256)&65535]*x)*z
}
type Span={x:number,z:number,y:number,dx:number,dz:number,dy:number,id:number,inv:number,w:number}
type Cell={tracks:Span[],shores:Span[],lakes:number[],terraces:number[]}
const size=85, stride=1024, cells:Cell[]=[]
function idx(x:number,z:number){ return (floor(x/size)+128)+(floor(z/size)+64)*stride }
function fill(l:number,r:number,t:number,b:number,fn:(c:Cell)=>void){
  for(let i=idx(l,t);i<=idx(l,b);i+=stride)
    for(let j=0;j<=idx(r,b)-idx(l,b);j++)fn(cells[i+j]??={tracks:[],shores:[],lakes:[],terraces:[]})
}
function insert(s:number[][],id:number,w:number,kind:'tracks'|'shores'){
  const pad=kind==='tracks'?35:46+w
  for(let i=1;i<s.length;i++){
    const [u,v,y]=s[i-1],[u1,v1,y1]=s[i],x=X(u),z=Z(v),dx=X(u1)-x,dz=Z(v1)-z
    const l=dx*dx+dz*dz
    if(l<1e-6)continue
    const q={x,z,y,dx,dz,dy:y1-y,id,w,inv:1/l}
    fill(x+min(0,dx)-pad,x+max(0,dx)+pad,z+min(0,dz)-pad,z+max(0,dz)+pad,c=>c[kind].push(q))
  }
}
tracks.forEach((s,i)=>insert(s,i,i<roads.length?3.5:1.55,'tracks'))
rivers.forEach((s,i)=>insert(s,i,streams[i].width*.5,'shores'))
const lakePolygons=shores.map((s,i)=>{
  insert(s,-i-1,0,'shores')
  const xs=s.map(p=>X(p[0])),zs=s.map(p=>Z(p[1]))
  fill(min(...xs),max(...xs),min(...zs),max(...zs),c=>c.lakes.push(i))
  return {xs,zs,y:s[0][2]}
})
const lots=terraces.map(([u,v,r,y,extra],i)=>{
  const x=X(u),z=Z(v)
  fill(x-r-extra,x+r+extra,z-r-extra,z+r+extra,c=>c.terraces.push(i))
  return {x,z,r,y,extra}
})
export type Soil = {road:number,stream:number,water:number,width:number,across:number,id:number}
const plain:Soil={road:60,water:-1e4,width:3.5,across:60,stream:60,id:-1}
export const soil:Soil={...plain}
function survey(x:number,z:number){
  const c=cells[idx(x,z)]
  if(!c){
    soil.road=soil.stream=soil.across=60;soil.water=-1e4;soil.width=3.5;soil.id=-1
    return
  }
  let d=3600,ry=0,rw=3.5,sign=1,rid=-1
  for(let k=0;k<c.tracks.length;k++){
    const q=c.tracks[k],dx=x-q.x,dz=z-q.z,a=min(1,max(0,(dx*q.dx+dz*q.dz)*q.inv))
    const ox=dx-q.dx*a,oz=dz-q.dz*a,e=ox*ox+oz*oz
    if(e<d){
      d=e; ry=q.y+q.dy*a;rw=q.w;sign=dx*q.dz>dz*q.dx?1:-1;rid=q.id
    }
  }
  soil.road=sqrt(d)-rw
  soil.width=rw;soil.across=sqrt(d)*sign;soil.id=rid
  roadY=ry
  let shore=60,wy=-1e4
  for(let k=0;k<c.shores.length;k++){
    const q=c.shores[k],dx=x-q.x,dz=z-q.z,a=min(1,max(0,(dx*q.dx+dz*q.dz)*q.inv))
    const ox=dx-q.dx*a,oz=dz-q.dz*a,d2=ox*ox+oz*oz
    if(d2<(shore+q.w)*(shore+q.w)&&shore+q.w>0){shore=sqrt(d2)-q.w;wy=q.y+q.dy*a}
  }
  for(let k=0;k<c.lakes.length;k++){
    const {xs,zs,y}=lakePolygons[c.lakes[k]]
    let inside=false
    for(let i=1;i<xs.length;i++)if((zs[i]>z)!==(zs[i-1]>z)&&(x<(xs[i-1]-xs[i])*(z-zs[i])/(zs[i-1]-zs[i])+xs[i])) inside=!inside
    if(inside){
      shore=-abs(shore);wy=y
      break
    }
  }
  soil.stream=shore;soil.water=wy
}
let roadY=0
export function clearance(x:number,z:number){
  survey(x,z)
  return max(0,min(soil.road,soil.stream))
}
export function height(x:number,z:number){
  const u=U(x),v=V(z)
  let h=sample(u,v)
  survey(x,z)
  if(h>192){
    const freq=smooth(192,598,h)*smooth(24,118,Math.min(soil.road*2.6,soil.stream*2.6))
    const fold=noise(x*.0158,z*.014)
    const crinkle=.43-abs(noise(x*.028,z*.031+fold*.61))
    h+=freq*(fold*17+crinkle*21+noise(x*.084,z*.072)*3.1)
  }
  const c=cells[idx(x,z)]
  if(c)for(let k=0;k<c.terraces.length;k++){
    const l=lots[c.terraces[k]],dx=x-l.x,dz=z-l.z
    const dist=sqrt(dx*dx+dz*dz)
    h+=(l.y-h)*(1-smooth(l.r,l.r+l.extra*.76,dist))
  }
  const wav=noise(x*.105,z*.105)+.47*noise(x*.22,z*.22)+.19*noise(x*.85,z*.85)
  h+=wav*(.128+smooth(148,605,h)*1.44)+noise(x*1.7,z*1.7)*.036
  if(soil.road<26){
    const rw=soil.width, t=abs(soil.across)
    const yt=roadY-.12*(1-smooth(.09,.38,abs(t-rw*.395)))+.041*wav
    h+=(yt-h)*(1-smooth(rw+1,rw+18,t))*smooth(1,16,soil.stream)
  }
  if(soil.stream<36){
    const d=soil.stream+wav*.82+noise(x*.047,z*.047)*.67,y=soil.water
    const bed=y+max(-6,d*(d<0?.46:.23))-.32
    h+=(bed-h)*(1-smooth(.55,20,d))
    if(d>2)h=max(h,y+.15)
    if(d<3)soil.road=soil.across=60
  }
  // At Tsolenka the road crosses the river on a 44 m half-span arch.
  // Its grade must not fill the gorge. Carve the narrowed throat into
  // both the rendered relief and the collision field up to the abutments.
  if(abs(u-409)<9&&abs(v-734.2)<11){
    const dx=x-X(409),dz=z-Z(734.2),along=abs(dz+.04*dx)
    const span=abs(dx-.04*dz)+noise(x*.084,z*.059)*2.1
    const depth=smooth(2,60,along)
    const opening=(1-smooth(36.-depth*17,46.-depth*12,span))*(1-smooth(29,82,along))
    if(opening>0){
      const rock=124+noise(x*.084,z*.055)*8+noise(x*.022,z*.06)*33
      const floor=max(46,rock+span*3.1-smooth(24,62,along)*88)
      h+=(min(h,floor)-h)*opening
      if(opening>.15)soil.road=soil.across=60
    }
  }
  if(abs(u-544)<14&&abs(v-525)<14){
    // A flooded peat basin with a low enclosing lip. The same datum is
    // shared by surface(), the landing tables and the water material.
    const dx=x-X(544),dz=z-Z(525),r=sqrt(dx*dx+dz*dz)
    if(r<105){
      const bog=93.92+noise(dx*.046,dz*.046)*1.25+wav*.29
        +1.94*smooth(72,88,r+.8*wav)
      h+=(bog-h)*(1-smooth(88,105,r))
      if(r<=86){soil.stream=-1;soil.water=94.46;soil.road=soil.across=60}
    }
  }
  // The Pillarstone is a truncated eroded spur, with a sheer eastern face,
  // western bridge cleft and rubble apron rather than a radial cone.
  if(u>1060&&u<1130&&v>466&&v<536){
    const dx=x-X(1095), dz=z-Z(501),rad=sqrt(dx*dx+dz*dz)
    const shelf=max(abs(dx),abs(dz))*0.26+rad*.74
    const edge=max(111,116+noise(x*.035,z*.035)*9+wav*3)
    const face=smooth(edge,edge+17+11*noise(x*.053,z*.053),shelf)
    const talus=smooth(136,220+noise(x*.022,z*.022)*35,rad)
    const platform=290+(119+wav*10-290)*face
    h+= (platform-h)*(1-talus)
    if(dx<-126){
      const throat=abs(dz)+wav*1.2
      const cleft=1-smooth(24,73,throat)
      h+=(78+wav*4-h)*cleft*smooth(126,139,-dx)*(1-smooth(160,177,-dx))
      h+=(290-h)*(1-smooth(17,54,throat))*smooth(160,178,-dx)*(1-smooth(197,218,-dx))
    }
    if(dx<-85&&dx>-111)h-=6*smooth(85,92,-dx)*(1-smooth(8,15,abs(dz)))
    if(dx<-111&&dx>-178&&abs(dz)<50)soil.road=soil.across=60
  }
  return h
}
export function surface(x:number,z:number){
  const h=height(x,z)
  return soil.stream<.9 ? max(h,soil.water) : h
}
