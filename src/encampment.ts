import * as T from 'three'
import { fadeBand } from './meadows'
import {solid, X, Z, type Frame} from './geo'
import {height} from './topography'

// Tser Pool. All local offsets follow the same camp ring as the tents in
// villages.ts. The frames face the fire, positive z points towards the centre.
type V=T.Vector3
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const {sin,cos,PI}=Math
const TAU=2*PI
const wood=0,cloth=1,hot=2,dirt=3
function batch(){return {p:[] as number[],c:[] as number[],uv:[] as number[],i:[] as number[]}}
export function encampment(scene:T.Scene){
 const originX=X(1047),originZ=Z(605)
 const site=new T.Group()
 site.name='Tser · travelers'
 site.position.set(originX,0,originZ)
 scene.add(site)
 let seed=81257
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
 const earth=(x:number,z:number)=>height(originX+x,originZ+z)
 const batches=[batch(),batch(),batch(),batch()]
 const brown=0x8e7563,honey=0xc09766,silver=0x665d51,iron=0x342e2c,black=0x171719
 let x0=0,y0=0,z0=0,az=0,C=1,S=0
 function frame(x:number,z:number,a=0){
   x0=x;z0=z;y0=earth(x,z);az=a;C=cos(a);S=sin(a)
 }
 const p=(x:number,y:number,z:number)=>v(x0+C*x+S*z,y0+y,z0+C*z-S*x)
 const low=(x:number,z:number)=>{const a=p(x,0,z);return earth(a.x,a.z)-y0}
 function block(x:number,z:number,w:number,d:number,h:number){
   const o=p(x,0,z)
   solid(originX+o.x,originZ+o.z,w*.5,d*.5,o.y-.19,o.y+h,az)
 }
 const tint=new T.Color()
 function quad(group:number,colour:number,a:V,b:V,c:V,d:V,gain=1){
   const out=batches[group],base=out.p.length/3,scale=group===dirt?1:group===wood?.85:.45
   const u=group===dirt?1:a.distanceTo(b)*scale,w=group===dirt?1:b.distanceTo(c)*scale
   tint.setHex(colour).multiplyScalar(gain)
   for(const point of [a,b,c,d]){
     out.p.push(point.x,point.y,point.z)
     out.c.push(tint.r,tint.g,tint.b)
   }
   out.uv.push(0,0,u,0,u,w,0,w)
   out.i.push(base,base+1,base+2,base,base+2,base+3)
 }
 function box(x:number,y:number,z:number,w:number,h:number,d:number,k:number,m=wood){
   const f=(i:number,j:number,l:number)=>p(x+w*i/2,y+h*j/2,z+d*l/2)
   const a=f(-1,-1,1),b=f(1,-1,1),c=f(1,1,1),e=f(-1,1,1),
         g=f(-1,-1,-1),j=f(1,-1,-1),l=f(1,1,-1),n=f(-1,1,-1)
   quad(m,k,a,b,c,e);quad(m,k,j,g,n,l);quad(m,k,g,a,e,n);quad(m,k,b,j,l,c)
   quad(m,k,e,c,l,n,1.08);quad(m,k,g,j,b,a,.52)
 }
 // Tapered sticks, curved pot staves and metal hoops. Work in a local
 // frame orthogonal to the line so no post becomes a paper-thin ribbon.
 function rod(a:V,b:V,r:number,colour:number,end=r,m=wood,n=6,cap=false){
   const axis=b.clone().sub(a).normalize()
   const left=axis.clone().cross(Math.abs(axis.y)>.94?v(1):v(0,1)).normalize()
   const up=axis.clone().cross(left)
   const radial=(q:V,d:number,t:number)=>q.clone().addScaledVector(left,d*cos(t)).addScaledVector(up,d*sin(t))
   let bot=radial(a,r,0),top=radial(b,end,0)
   for(let i=1;i<=n;i++){
     const next=radial(a,r,TAU*i/n),roof=radial(b,end,TAU*i/n)
     quad(m,colour,bot,next,roof,top,m===hot?1:.76+.34*rnd())
     if(cap)quad(m,colour,top,roof,b,b)
     bot=next;top=roof
   }
 }
 const stick=(a:V,b:V,r=.046,col=brown)=>rod(a,b,r,col,r*.82,wood,5)
 const cyl=(x:number,y:number,z:number,r:number,h:number,k:number,top=r,m=wood,n=10)=>
   rod(p(x,y,z),p(x,y+h,z),r,k,top,m,n,true)
 function occlude(x:number,z:number,r:number,d=r){
   const q=(a:number,b:number)=>p(x+a,low(x+a,z+b)+.071,z+b)
   quad(dirt,0xffffff,q(-r,d),q(r,d),q(r,-d),q(-r,-d))
 }
 function lantern(x:number,y:number,z:number){
   cyl(x,y,z,.129,.054,iron,.129,wood,6)
   cyl(x,y+.05,z,.095,.24,0xffb051,.095,hot,6)
   cyl(x,y+.285,z,.156,.118,iron,.039,wood,6)
   for(const s of [-1,1])box(x+s*.092,y+.17,z,.02,.26,.022,iron)
 }
 function barrel(x:number,z:number,h=1.05){
   const y=low(x,z)-.048,r=.33*h
   occlude(x,z,r*1.94)
   cyl(x,y,z,r,h*.51,honey,r*1.18,wood,13)
   cyl(x,y+h*.51,z,r*1.18,h*.49,0xad875a,r,wood,13)
   for(const u of [.09,.29,.71,.91]){
     const rr=r*(1.025+.36*Math.min(u,1-u))
     cyl(x,y+h*u,z,rr,.051,iron,rr,wood,13)
   }
   block(x,z,2*r,2*r,h)
 }
 function crate(x:number,z:number,w=.92,dy=0){
   const h=w*.75,y=low(x,z)+dy-.032
   if(!dy)occlude(x,z,w*.94,w*.79)
   box(x,y+h/2,z,w,h,.84*w,0x695a4a)
   for(const s of [-1,1]){
     for(let i=0;i<4;i++)box(x,y+h*(i+.48)/4,z+s*.427*w,w*.98,h*.212,.042,i%2?honey:brown)
     for(const t of [-1,1])box(x+t*.47*w,y+h*.51,z+s*.43*w,.08,h*1.07,.08,0xb9a37e)
     stick(p(x-.46*w,y,z+s*.456*w),p(x+.46*w,y+h,z+s*.456*w),.062,0xc0ad8e)
   }
   block(x,z,w,.84*w,h+dy)
 }
 function bench(x:number,z:number,width:number,y=.5){
   const ground=low(x,z)
   occlude(x,z,width*.72,.55)
   for(const e of [-1,1])for(const side of [-1,1]){
     const u=x+e*width*.38
     stick(p(u,ground+y-.06,z+side*.11),p(u+e*.047,low(u,z+side*.2)-.08,z+side*.2),.061)
   }
   box(x,ground+y,z,width,.103,.42,honey)
   block(x,z,width,.4,y)
 }
 function feast(x:number,z:number,a:number){
   frame(x,z,a)
   occlude(0,0,2.4,1.25)
   for(const s of [-1,1]){
     for(const q of [-1,1])stick(p(q*1.17,-.23,s*.46),p(q*1.02,.91,s*.36),.084,brown)
     box(s*1.08,.54,0,.098,.15,1,brown)
   }
   for(let k=-2;k<=2;k++)box(0,.92,k*.22,2.94+.08*rnd(),.081,.213,k%2?honey:0xa48d71)
   const tablecloth=0x914446
   box(-.8,.973,0,.69,.018,1.14,tablecloth,cloth)
   box(-.8,.749,.567,.69,.459,.021,tablecloth,cloth)
   for(const s of [-1,1])box(-.8+s*.282,.757,.58,.025,.454,.012,0xd3ac68,cloth)
   for(const u of [-.35,.9]){
     cyl(u,.96,.08,.113,.1,0x95614c,.18,cloth)
     cyl(u,1.061,.08,.145,.01,0x412b22,.145,cloth)
   }
   cyl(.37,.96,-.08,.118,.24,0x996046,.18,cloth)
   cyl(.37,1.2,-.08,.18,.11,0xac7754,.06,cloth)
   cyl(.37,1.31,-.08,.065,.114,0x996046,.067,cloth)
   lantern(-.87,.98,.18)
   block(0,0,2.94,1.11,1)
   bench(.1,1.06,2.36)
   bench(.62,-1.06,1.47)
 }

 for(let i=0;i<10;i++){
   const a=i*PI/5
   frame(sin(a)*18,cos(a)*15,a+PI)
   if(i%2){
     occlude(0,0,3.8,3.63)
     for(const s of [-1,1]){
       // Stitched seams, tensioned ropes pegged into the soil and a rolled
       // shade at the peak break up the large uniform faces of each tent.
       for(const t of [-1,1]){
         const foot=p(2.69*s,.15,2.72*t),top=p(1.71*s,3.39,0)
         stick(foot,top,.039,0x9e825d)
         const u=3.63*s,w=t*2.7
         stick(top,p(u,low(u,w)+.23,w),.019,0xcdb283)
         stick(p(u,low(u,w)-.08,w),p(u+.09*s,low(u,w)+.35,w),.056)
         stick(p(s*.84,.145,2.75*t),p(s*.81,3.38,0),.017,0x725742)
       }
       // Reinforced, parted canvas flap over the gable.
       const flap=(u:number,h:number)=>p((2.83-h*.315)*s,h,u)
       quad(cloth,0x1d1c19,flap(-.8,.11),flap(.8,.11),flap(.046,2.33),flap(-.046,2.33))
       for(const t of [-1,1]){
         quad(cloth,0x9e795c,flap(1.24*t,.12),flap(.82*t,.12),flap(.04*t,2.35),flap(.49*t,2.36))
         stick(flap(.86*t,.1),flap(.029*t,2.37),.029,honey)
       }
     }
     if(i===9||i===3){
       crate(-3.42,-.01,.92);crate(-3.76,-.88,.75);barrel(-3.29,1.11,.96)
       crate(-3.42,-.01,.63,.695)
     }
   }else{
     occlude(0,0,2.12,2.42)
     block(0,0,1.92,2.67,2.95)
     // Iron-rimmed painted wagons with corner posts, a rear door,
     // timber skirting, little shuttered side lights and stove pipes.
     for(const s of [-1,1]){
       for(const t of [-1,1])box(s*.972,1.74,t*1.35,.123,2.25,.148,brown)
       for(const y of [.72,1.44,2.53,2.76]){
         box(s*.978,y,0,.068,.103,2.74,y===2.53?honey:brown)
         box(0,y,-1.39,1.91,.094,.069,y===2.53?honey:brown)
       }
       box(s*.996,2.023,-.15,.095,.89,1.05,0x372721)
       box(s*1.055,2.02,-.15,.038,.696,.89,i===4?0x292a28:0xdb8140,i===4?cloth:hot)
       box(s*1.092,2.02,-.15,.047,.7,.052,iron)
       box(s*1.092,2.02,-.15,.05,.05,.89,iron)
       for(const t of [-1,1])box(s*1.031,2.02,-.15+t*.76,.096,.89,.397,0x9b7758)
       box(s*.461,1.55,-1.43,.107,1.88,.088,honey)
       for(const yy of [.81,1.46,2.34])box(s*.58,yy,-1.457,.198,.056,.055,iron)
     }
     box(0,1.51,-1.405,.842,1.72,.068,0x755848)
     for(let j=0;j<4;j++)box(0,.14+j*.157,-2.36+j*.26,.99,.102,.34,honey)
     block(0,-1.94,1.02,1.18,.66)
     cyl(.53,3.05,.82,.096,.92,iron)
     cyl(.53,3.97,.82,.16,.12,silver,.066)
     const side=i===8?-1:1
     stick(p(side*1.15,2.67,-1.35),p(side*1.73,2.67,-1.35),.051)
     lantern(side*1.62,2.26,-1.35)
     if(i===0||i===4||i===8){
       barrel(1.88,-1.38);barrel(2.57,-1.07,.83)
       crate(2.04,-.24,.87)
     }
   }
 }
 // The cooking pot just covers the tip of the existing cone of embers.
 frame(0,0)
 occlude(0,0,2.21)
 for(let i=0;i<3;i++){
   const a=TAU*i/3+.26
   stick(p(sin(a)*1.57,-.15,cos(a)*1.57),p(-sin(a)*.127,3.22,-cos(a)*.127),.076)
 }
 for(let i=0;i<4;i++)cyl(0,2.844+i*.056,0,.133,.049,0xb38554,.13,wood,7)
 stick(p(0,2.98,0),p(0,1.97,0),.029,iron)
 for(const s of [-1,1])stick(p(s*.54,1.55,0),p(0,2.01,0),.024,iron)
 cyl(0,1.043,0,.338,.25,iron,.555,cloth,16)
 cyl(0,1.293,0,.555,.267,black,.502,cloth,16)
 cyl(0,1.56,0,.547,.042,iron,.548,cloth,16)
 for(let i=0;i<16;i++){
   const a=rnd()*TAU,r=.19+.42*rnd()
   rod(p(sin(a)*r,.426,cos(a)*r),p(sin(a+.18)*r,.54+.66*rnd(),cos(a+.18)*r),.09+.071*rnd(),i%2?0xdc5d19:0xffae38,.006,hot,5)
 }
 for(const a of [-1.22,1.1,2.64,.18,4.27]){
   frame(3.21*sin(a),3.21*cos(a),a)
   bench(0,0,.53+1.24*rnd(),.43)
 }
 feast(-14.76,12.69,-.8)
 feast(4.7,4.38,.68)
 frame(-6.34,-3.22,-.28)
 barrel(0,0);barrel(.89,.59,.78);crate(1.5,-.51)
 for(let j=0;j<3;j++)for(let i=0;i<5-j;i++){
   const x=(i+j*.44)*.227
   rod(p(x,.099+j*.182,1.37),p(x,.099+j*.182,2.45+.17*rnd()),.104,brown,.112,wood,7,true)
 }
 occlude(.45,1.91,1.39,.9)
 // Unevenly sagged lines between timber stakes with pieced and folded
 // cloth. The second runs behind the fire, leaving the central flight open.
 function line(x:number,z:number,angle:number,l:number){
   frame(x,z,angle)
   const rope=(t:number)=>p((t-.5)*l,2.92-.43*sin(t*PI),.19*sin(t*PI))
   for(const s of [-1,1]){
     const u=s*l*.5
     stick(p(u,-.19,0),p(u,3.19,0),.068)
     block(u,0,.134,.134,3.17)
   }
   for(let j=0;j<22;j++)stick(rope(j/22),rope((j+1)/22),.022,honey)
   for(let i=0;i<6;i++){
     const k=[0xb49978,0x76504d,0x857663,0x506660,0xb1a190,0x7f5a46][i]
     const a=.063+i*.151,w=.072+.052*rnd(),h=.72+rnd()*.98
     const panel=(t:number,down:number)=>{
       const q=rope(a+w*t),s=sin(t*16.1+i)*.047+down*.158
       q.x+=S*s;q.z+=C*s;q.y-=down*(h+.068*sin(t*6+i))
       return q
     }
     for(let j=0;j<9;j++){
       const u=j/9,r=(j+1)/9
       quad(cloth,k,panel(u,0),panel(r,0),panel(r,1),panel(u,1),.92+.19*sin(i+17*u))
       if(i%2===0)quad(cloth,0xcdb58b,panel(u,.84).add(v(S*.014,0,C*.014)),panel(r,.84).add(v(S*.014,0,C*.014)),panel(r,.88).add(v(S*.014,0,C*.014)),panel(u,.88).add(v(S*.014,0,C*.014)))
     }
   }
 }
 line(-12.15,-4.04,-1.06,6.65)
 line(8.82,-6.86,-.52,8.35)
 // A sagging linen shelter over the front wagon, a second over the far
 // stall. Its aged woven strips share the same batch as the drying line.
 for(const i of [8,2,6]){
   const a=i*PI/5
   frame(sin(a)*18,cos(a)*15,a+PI)
   const s=i===8?-1:1
   const clothAt=(u:number,t:number)=>p(s*(1.05+2.7*t),2.68-.71*t-.23*sin(PI*t)-.078*sin(u*PI),3.1*u-1.55)
   for(let j=0;j<15;j++)for(let k=0;k<6;k++){
     const dye=j===1||j===13?0x704445:i===8?0xb38a5b:0x958565
     quad(cloth,dye,clothAt(j/15,k/6),clothAt((j+1)/15,k/6),clothAt((j+1)/15,(k+1)/6),clothAt(j/15,(k+1)/6),.82+.13*rnd())
   }
   for(const k of [0,1]){
     const end=clothAt(k,1)
     stick(p(s*3.75,-.16,(k-.5)*3.1),end,.058)
     stick(end,p(s*4.44,.012,(k-.5)*4.1),.018,honey)
     block(s*3.75,(k-.5)*3.1,.12,.12,2)
   }
   stick(clothAt(0,1),clothAt(1,1),.047)
   crate(s*2.67,-.61,.91);barrel(s*2.74,.35,.93)
 }
 const patina=new T.TextureLoader().load('./village/medieval_wood.webp')
 patina.wrapS=patina.wrapT=T.RepeatWrapping;patina.colorSpace=T.SRGBColorSpace
 const timber=new T.MeshLambertMaterial({vertexColors:true,map:patina,side:T.DoubleSide})
 const fabric=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
 fabric.onBeforeCompile=s=>{
   s.vertexShader='varying vec3 fold;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n fold = position;')
   s.fragmentShader='varying vec3 fold;\n'+s.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   diffuseColor.rgb*=.78+.115*sin(fold.x*18.+fold.z*13.+fold.y*.6)+.09*cos(dot(fold,vec3(3.7,5.8,4.3)));
   `)
 }
 const embers=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
 const shadow=new Uint8Array(64*64*4)
 for(let j=0;j<64;j++)for(let i=0;i<64;i++){
   const d=((i-31.5)**2+(j-31.5)**2)/1024
   shadow[(i+j*64)*4+3]=255*Math.max(0,1-d)**2
 }
 const spot=new T.DataTexture(shadow,64,64)
 spot.magFilter=spot.minFilter=T.LinearFilter;spot.needsUpdate=true
 const ao=new T.MeshBasicMaterial({map:spot,transparent:true,opacity:.77,side:T.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2})
 const mats=[timber,fabric,embers,ao]
 batches.forEach((b,i)=>{
   const g=new T.BufferGeometry()
   g.setAttribute('position',new T.Float32BufferAttribute(b.p,3))
   g.setAttribute('color',new T.Float32BufferAttribute(b.c,3))
   g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2))
   g.setIndex(b.i);g.computeVertexNormals()
   fadeBand(mats[i],500,790)
   const m=new T.Mesh(g,mats[i])
   m.castShadow=m.receiveShadow=i<hot
   site.add(m)
 })
 return (f:Frame)=>{
   const pos=f.camera.position
   site.visible=(pos.x-originX)**2+(pos.z-originZ)**2+(pos.y-27)**2<880*880
   if(!site.visible)return
   const k=1.54+.12*sin(11.9*f.time)+.097*sin(22.7*f.time)
   embers.color.setRGB(k,k*.85,k*.71)
 }
}
