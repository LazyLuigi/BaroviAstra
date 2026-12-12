import * as T from 'three'
import { solid, type Frame } from './geo'
import { height, smooth, noise } from './topography'
import { fadeBand } from './meadows'
import { folkObjects, type Kind } from './folk-sites'
export { folkFires, folkObjects } from './folk-sites'

const { PI, sin, cos, abs, min, max }=Math
const TAU=2*PI
type XYZ=[number,number,number]
type Row=[height:number,rx:number,rz:number,x?:number,z?:number]
const side=[-1,1]
const umber=0x573d2c, timber=0x896142, straw=0xad814b, iron=0x313337, cord=0xb48c5e, boot=0x372a25

// One seamless, mipmapped dirt layer. Damp blotches, fine fibres and grit
// share the same sample on wood, stone and canvas.
export function patina(){
  const w=256, data=new Uint8Array(w*w*4)
  let seed=414
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  const grain=Float32Array.from({length:w*w},()=>random()-.5)
  function octave(x:number,y:number,n:number){
    x*=n/w;y*=n/w
    const i=Math.floor(x),j=Math.floor(y),p=(i+1)%n,q=(j+1)%n
    x-=i;y-=j
    return (grain[i+w*j]*(1-x)+grain[p+w*j]*x)*(1-y)+(grain[i+w*q]*(1-x)+grain[p+w*q]*x)*y
  }
  for(let y=0;y<w;y++)for(let x=0;x<w;x++){
    const f=octave(x,y,4)+.79*octave(x,y,9)+.63*octave(x,y,24)+.59*octave(x,y,62)
    const dirt=smooth(.08,.75,f+.43*octave(x,y,97))
    const val=225-98*dirt+105*grain[x+y*w]+69*octave(x,y,128)
    const k=4*(x+y*w)
    data[k]=min(255,max(0,val))
    data[k+1]=min(255,max(0,val-18*dirt))
    data[k+2]=min(255,max(0,val-22*dirt))
    data[k+3]=255
  }
  const map=new T.DataTexture(data,w,w)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// A small indexed modeller. Loft rings can fold, pleat and fray at the hem.
// Faces share normals along a cloth panel, with hard edges on cut timbers.
export class Fabric {
  p:number[]=[]
  rgb:number[]=[]
  ix:number[]=[]
  joint:number[]=[]
  bone=0
  seed=3449
  rand(){return (this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0)/4294967296}
  point(c:T.Color,x:number,y:number,z:number,k=1){
    this.p.push(x,y,z)
    this.rgb.push(c.r*k,c.g*k,c.b*k)
    this.joint.push(this.bone)
  }
  link(a:number,b:number,c:number,d:number){this.ix.push(a,b,c,c,d,a)}
  loft(color:number,rows:Row[],n=16,flute=0,fray=0){
    const c=new T.Color(color)
    for(let i=0;i<rows.length;i++){
      const [y,rx,rz,x=0,z=0]=rows[i],base=this.joint.length
      for(let j=0;j<n;j++){
        const a=TAU*j/n
        const fold=flute*(sin(7*a+.84*y)+.45*sin(5*a+2.17*y))
        const irregularY=fray*(i===0?1:i===1?.4:0)*this.rand()
        const shade=(.56+.52*min(1,(i+1)/3))*(.92+.19*this.rand()+fold*1.41)
        this.point(c,x+rx*sin(a)*(1+fold),y+irregularY,z+rz*cos(a)*(1+fold),shade)
        if(i>0){
          const q=base+j,k=base+(j+1)%n
          this.link(q-n,k-n,k,q)
        }
      }
    }
  }
  egg(col:number,x:number,y:number,z:number,a:number,b:number,c:number,n=10){
    const rows:Row[]=[]
    for(let i=0;i<7;i++){
      const t=PI*i/6
      rows.push([y-b*cos(t),max(.0001,a*sin(t)),max(.0001,c*sin(t)),x,z])
    }
    this.loft(col,rows,n)
  }
  // Polygon section beams, rods and ropes, in arbitrary directions.
  beam(col:number,a:XYZ,b:XYZ,ra:number,rb=ra,n=7){
    const dir=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize()
    const u=new T.Vector3().crossVectors(dir,abs(dir.y)<.96?new T.Vector3(0,1,0):new T.Vector3(0,0,1)).normalize()
    const v=new T.Vector3().crossVectors(dir,u)
    const c=new T.Color(col),base=this.joint.length
    for(const k of [0,1]){
      const p=k?b:a,r=k?rb:ra
      for(let j=0;j<n;j++){
        const t=TAU*(j+.5)/n,l=r*sin(t),w=r*cos(t)
        this.point(c,p[0]+u.x*w+v.x*l,p[1]+u.y*w+v.y*l,p[2]+u.z*w+v.z*l,.78+.3*this.rand())
        const i=base+j,h=base+(j+1)%n
        if(k)this.link(i,h,h+n,i+n)
        if(j>=2)k?this.ix.push(base+n,i+n-1,i+n):this.ix.push(base,i,i-1)
      }
    }
  }
  box(col:number,x:number,y:number,z:number,dx:number,dy:number,dz:number){
    const c=new T.Color(col)
    for(let axis=0;axis<3;axis++)for(const s of side){
      const base=this.joint.length,k=(axis+1)%3,l=(axis+2)%3
      for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        const p=[0,0,0]
        p[axis]=s;p[k]=a*s;p[l]=b
        this.point(c,x+p[0]*dx*.5,y+p[1]*dy*.5,z+p[2]*dz*.5,.92+.15*this.rand())
      }
      this.link(base,base+1,base+2,base+3)
    }
  }
  build(id:number){
    const g=new T.BufferGeometry()
    // Generate UVs on the rest pose so grime stays attached while walking.
    const uv=new Float32Array(this.joint.length*2)
    for(let i=0;i<this.joint.length;i++){
      const k=i*3,x=this.p[k],y=this.p[k+1],z=this.p[k+2]
      uv[2*i]=.56*x+.81*z+.139*id
      uv[2*i+1]=.8*y-.42*x+.061*z
      const mud=1-smooth(-.04,.42,y+.16*noise(x*7,z*7))
      this.rgb[k]*=1.09-.59*mud
      this.rgb[k+1]*=1.09-.67*mud
      this.rgb[k+2]*=1.09-.71*mud
    }
    g.setAttribute('uv',new T.BufferAttribute(uv,2))
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3))
    g.setIndex(this.ix)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}

// A continuous layered bonnet, spoke wheels and hand-stitched canopy.
function wagon(g:Fabric,covered:boolean,shade:number){
  const n=20
  for(const s of side){
    g.box(umber,s*.53,.67,0,.135,.18,2.77)
    g.beam(timber,[s*.57,.73,.77],[s*.46,.26,2.79],.084,.055)
    for(const z of [-.86,.86]){
      const x=s*.86
      g.beam(iron,[0,.547,z],[1.04*s,.547,z],.081)
      g.beam(umber,[s*.71,.547,z],[s*.975,.547,z],.124)
      for(let j=0;j<n;j++){
        const point=(k:number,r:number):XYZ=>[x,.547+r*sin(TAU*k/n),z+r*cos(TAU*k/n)]
        if(j%2===0)g.beam(timber,point(j,.084),point(j,.51),.031,.02,6)
        g.beam(umber,point(j,.495),point(j+1,.495),.053,.053,6)
        g.beam(iron,point(j,.543),point(j+1,.543),.026,.026,6)
      }
    }
    for(let i=0;i<5;i++){
      const colour=[0x806248,0x76513b,0x90694e,0x684d3c,0x977153][i]
      g.box(colour,s*(.659+i*.032),.86+i*.114,0,.062,.105,2.61)
      g.box(colour,0,.86+i*.114,s*1.31,1.31+.068*i,.105,.055)
    }
    for(const z of [-1.24,0,1.24]){
      g.beam(umber,[s*.658,.77,z],[s*.84,1.53,z],.071,.06,5)
      g.egg(iron,s*.824,1.26,z,.035,.038,.038,6)
    }
  }
  g.box(umber,0,.76,0,1.39,.14,2.56)
  if(covered){
    const c=new T.Color(shade)
    for(let j=0;j<=32;j++){
      const z=2.78*(j/32-.5),f=(j%8)/8
      const base=g.joint.length
      for(let i=0;i<=24;i++){
        const a=PI*i/24
        const y=1.28+1.31*sin(a)-sin(f*PI)*.084-.026*sin(z*18+a*9)
        const x=(.89-.064*sin(f*PI))*cos(a)
        const run=.53*noise(z*8,y*.71)+.31*noise(z*17,y*1.05)+.26*noise(z*4,y*6)
        const stain=.53*smooth(.02,.58,run)*(1-.48*sin(a))
        g.point(c,x,y,z,(.46+.67*sin(a))*(.88+.24*g.rand()-stain))
        if(i>0&&j){const q=base+i;g.link(q-26,q-25,q,q-1)}
      }
    }
    for(let j=0;j<=4;j++)for(let i=0;i<16;i++){
      const p=(n:number):XYZ=>[.906*cos(n*PI/16),1.296+1.319*sin(n*PI/16),1.39*(j*.5-1)]
      g.beam(j===0||j===4?umber:cord,p(i),p(i+1),.023)
    }
    // A stitched repair in the weather side of the bonnet.
    for(const s of side){
      for(let j=0;j<3;j++){
        const z=1.014-j*.69
        g.beam(umber,[s*.85,1.321,z],[s*.824,1.566,z+.014],.009)
        for(let l=0;l<5;l++)g.beam(cord,[s*.852,1.32+l*.048,z-.047],[s*.848,1.345+l*.048,z+.051],.006)
      }
    }
    g.box(0x392c22,0,1.675,-.97,1.27,.77,.1)
    g.box(0x512e20,0,1.28,.72,1.19,.55,.72)
    for(const s of side)g.box(iron,s*.4,1.28,.72,.061,.567,.742)
  }else{
    for(let j=0;j<12;j++){
      const x=(j%4-1.5)*.291,y=.935+.238*Math.floor(j/4)
      g.beam(0x6f4a32,[x,y,-1.34],[x+.036,y,1.3+g.rand()*.13],.141,.124,8)
    }
  }
}
function shelter(g:Fabric,hue:number){
  const c=new T.Color(hue)
  for(const s of side){
    for(let j=0;j<=14;j++)for(let i=0;i<=11;i++){
      const u=i/11,v=j/14
      const x=s*(.038+u*1.55-.176*sin(PI*u)+.025*cos(j*2.7+u))
      const y=2.084-2.24*u-.128*sin(PI*v)*(1-u)
      const n=g.joint.length
      g.point(c,x,y,(v-.5)*3.4,(1-.49*u)*(.91+.15*g.rand()))
      if(i&&j)g.link(n-13,n-12,n,n-1)
    }
    g.beam(umber,[0,-.17,1.68*s],[0,2.27,1.68*s],.055,.046)
    for(const e of side){
      g.beam(cord,[0,2.07,s*1.68],[2.038*e,-.12,s*1.95],.011)
      g.beam(umber,[2*e,-.16,s*1.93],[2.028*e,.176,s*1.945],.031)
    }
    const a=g.joint.length
    g.point(c,0,2.02,-1.68,.7);g.point(c,s*1.6,-.08,-1.68,.41);g.point(c,0,-.09,-1.68,.49)
    g.ix.push(a,a+1,a+2)
    const b=g.joint.length
    g.point(c,0,2.05,1.68,.68);g.point(c,s*1.56,-.11,1.68,.57)
    g.point(c,s*.92,-.06,1.68,.49);g.point(c,s*.53,.81,1.77,.89)
    g.link(b,b+1,b+2,b+3)
    g.egg(0x513b2c,s*.54,.13,.28,.37,.145,.69)
  }
  g.beam(umber,[0,2.07,-1.88],[0,2.07,1.88],.06)
}
export function farm(g:Fabric,kind:Kind,id:number){
  if(kind==='tent')shelter(g,[0xb19c79,0x876052,0x97805f][id%3])
  if(kind==='cart'||kind==='wagon')wagon(g,kind==='wagon',[0x998365,0x8c644b,0xc0ad8e][id%3])
  if(kind==='barrel'){
    g.loft(0x784f32,[[-.12,.28,.28],[.09,.301,.301],[.46,.337,.337],[.89,.29,.29],[.9,.001,.001]],18)
    for(let j=0;j<18;j++){
      const a=j*TAU/18
      const p=(y:number,r:number):XYZ=>[r*cos(a),y,r*sin(a)]
      g.beam(0x492f20,p(0,.294),p(.46,.336),.008)
      g.beam(0x492f20,p(.46,.336),p(.89,.289),.008)
    }
    for(const [y,r] of [[.13,.32],[.422,.348],[.79,.315]])g.loft(iron,[[y-.024,r,r],[y+.024,r,r]],18)
  }
  if(kind==='sacks'){
    for(let i=0;i<4;i++){
      const x=.29*(i%2*2-1),z=.28*(i<2?-1:1)
      const h=.71+g.rand()*.31
      g.loft([0x84644a,0xac9670,0x856445,0xa27d56][i],[[-.14,.21,.23,x,z],[.09,.31,.294,x,z],[h*.62,.28,.29,x,z],[h*.89,.093,.092,x+.044,z],[h,.146,.14,x+.049,z],[h-.01,.01,.012,x+.049,z]],18,.078)
      g.loft(umber,[[h*.87,.122,.129,x+.047,z],[h*.9,.122,.129,x+.047,z]],12)
      for(let j=0;j<10;j++){
        const v=j/10,dx=x+.018*sin(j)
        const dz=z+.29-.018*v
        g.beam(0x563e29,[dx-.023,v*h*.62,dz],[dx+.016,(v+.051)*h*.62,dz],.008,.006,5)
      }
    }
  }
  if(kind==='woodpile'){
    for(let y=0;y<5;y++)for(let i=0;i<7-y;i++){
      const x=(i-(6-y)*.5)*.219
      const a:XYZ=[x,.076+y*.196,-.51+g.rand()*.12],b:XYZ=[x,.086+y*.196,.49+g.rand()*.17]
      g.beam(umber,a,b,.124,.107)
      g.beam(straw,b,[x,b[1],b[2]+.012],.091)
    }
  }
  if(kind==='hay'){
    const c=new T.Color(0x9b713b)
    g.loft(0x987040,[[-.23,1.32,1.16],[.27,1.39,1.32],[1.11,1.24,1.19],[1.88,.92,.84],[2.54,.25,.19],[2.61,.01,.01]],32,.072)
    g.beam(timber,[0,1.2,0],[.09,2.99,0],.068)
    for(let i=0;i<540;i++){
      const a=g.rand()*TAU,h=g.rand()*2.58
      const r=1.4-1.1*(h/2.63)**3+g.rand()*.19
      const n=g.joint.length
      g.point(c,r*sin(a),h-.318,r*cos(a),.62+g.rand()*.48)
      g.point(c,r*sin(a+.053),h-.269,r*cos(a+.053),1.08+g.rand()*.31)
      g.point(c,(r-.183)*sin(a),h+.14,(r-.183)*cos(a),1.56)
      g.ix.push(n,n+1,n+2)
    }
  }
  if(kind==='scarecrow'){
    g.beam(umber,[0,-.32,0],[.09,2.54,0],.083,.054)
    g.beam(timber,[-1.07,1.76,0],[1.04,1.94,0],.048)
    g.loft(0x50342b,[[.68,.44,.28],[1.56,.23,.17],[1.88,.36,.19],[1.932,.12,.08]],26,.128,.39)
    for(const s of side){
      const a:XYZ=[s*.69,1.85+s*.054,0]
      g.beam(0x624337,[0,1.82,0],a,.197,.114,10)
      for(let i=0;i<14;i++)g.beam(straw,a,[s*(.87+.28*g.rand()),1.75+s*.062+g.rand()*.2,g.rand()*.16-.08],.021,.001,4)
    }
    g.egg(0x998060,.04,2.087,0,.175,.242,.194)
    g.loft(0x2d2925,[[2.201,.362,.35],[2.23,.35,.34],[2.244,.177,.167],[2.44,.13,.132],[2.456,.01,.01]],19,.078)
  }
  if(kind==='shrine'){
    g.box(0x69625b,0,.1,0,1.13,.49,.79)
    g.box(0x5d554c,0,.471,0,.91,.32,.6)
    g.box(umber,0,1.61,0,.199,2.79,.185)
    g.box(umber,0,2.37,0,1.32,.16,.213)
    g.box(timber,0,1.93,.11,.08,1.98,.034)
    for(const s of side){
      g.beam(iron,[s*.738,2.993,.28],[0,3.54,.28],.059)
      g.beam(iron,[s*.738,2.993,-.28],[0,3.54,-.28],.059)
      for(let j=0;j<9;j++)g.beam(0x605045,[s*.084*j,3.55-j*.061,.29],[s*.084*j,3.55-j*.061,-.29],.074,.074,5)
    }
    g.egg(0x846a40,0,2.37,.15,.115,.115,.054)
    for(let i=0;i<12;i++){
      const x=.86*(g.rand()-.5),z=.3*g.rand(),h=.72+g.rand()*.12
      g.beam(0xbb9f7c,[x,.61,z],[x,h,z],.029)
      g.beam(0x2b221e,[x,h,z],[x+.005,h+.024,z],.006)
    }
  }
  if(kind==='bier'){
    for(const s of side){
      g.box(umber,s*.34,.43,0,.081,.132,2.54)
      for(const q of side)g.box(umber,s*.34,.19,q*.89,.12,.65,.16)
    }
    for(let j=0;j<6;j++)g.box(timber,0,.55,j*.36-.89,.89,.075,.32)
    g.egg(0x927c6a,0,.71,.64,.19,.16,.2)
    g.egg(0x948979,0,.731,-.184,.259,.196,.754)
    for(const z of [-.65,.21])g.beam(0x402c24,[-.27,.913,z],[.27,.913,z],.028)
  }
  if(kind==='fire'){
    for(let i=0;i<18;i++){
      const a=TAU*i/18
      const x=.813*sin(a),z=.813*cos(a),h=.17+g.rand()*.175
      const c=[0x554d40,0x423e37,0x5c5148,0x69625a,0x393132][i%5]
      g.loft(c,[[-.092,.131,.126,x,z],[.044,.18,.179,x,z],[h*.77,.172,.158,x+.032,z],[h,.096,.07,x,z-.025],[h+.018,.002,.002,x,z]],7,.16)
      for(let j=0;j<2;j++){
        const r=.51+.55*g.rand(),b=a+.19*g.rand()
        g.egg(c,r*sin(b),.028,r*cos(b),.037,.048,.061,5)
      }
    }
    for(let i=0;i<7;i++){
      const a=TAU*i/7
      g.beam(0x33231c,[.64*sin(a),.14,.64*cos(a)],[-.51*sin(a+.4),.292+.165*g.rand(),-.51*cos(a+.4)],.113,.098)
    }
    for(const s of side)g.beam(umber,[s*.96,-.09,0],[s*.89,1.71,.04],.045,.025)
    g.beam(umber,[-1.09,1.52,0],[1.09,1.52,.04],.042,.034)
    g.beam(iron,[0,1.52,0],[0,1.061,0],.012)
    g.loft(0x302a29,[[.815,.013,.013],[.835,.177,.177],[.969,.243,.243],[1.092,.217,.217],[1.126,.243,.243],[1.127,.012,.012]],16)
  }
}

// Eight groups per figure. Torso and head have separate pivots, each boot
// follows its own ankle, knee and hip. The source mesh is kept immutable.
const people=['traveller','villager','watchman','wanderer','zombie','ghost']
export function outfit(g:Fabric,kind:Kind,id:number,apron=false){
  const dead=kind==='zombie',pale=kind==='ghost',farmer=kind==='villager'
  const cape=dead?0x4d4839:pale?0xadbac1:farmer?0x886749:[0x732f2b,0x354446,0x3c4740,0x5c4236,0x644633][id%5]
  const coat=dead?[0x504738,0x504239,0x463d39,0x40473f][id%4]:pale?0x939fa1:[0x584334,0x4d5244,0x754533,0x604630][id%4]
  const skin=pale?0x9ca4a6:dead?0x847e69:0xbb8465
  const hair=pale?0x748289:dead?0x3e3730:0x39281f
  const belt=pale?0x707777:boot
  g.loft(coat,[[pale?.041:dead?.56:.69,.267,.208],[.895,.215,.159],[1.046,.181,.133],[1.28,.222,.153],[1.378,.241,.124],[1.456,.117,.091],[1.462,.003,.003]],27,.044,dead||pale?.159:.026)
  g.loft(belt,[[1,.204,.149],[1.078,.201,.147]],17)
  g.box(dead?iron:0x987342,0,1.034,.149,.063,.055,.019)
  g.beam(skin,[0,1.374,0],[0,1.55,.006],.075,.07,12)
  if(dead){
    // Narrow, uneven remnants of a frayed surcoat below the belt.
    const cloth=new T.Color(coat)
    for(let i=0;i<19;i++){
      const a=i/19*TAU
      const n=g.joint.length
      const h=.318+.29*g.rand()
      g.point(cloth,.226*sin(a),.943,.168*cos(a),.93)
      g.point(cloth,.305*sin(a),h,.237*cos(a),.47)
      g.point(cloth,.296*sin(a+.153),h+.097,.217*cos(a+.153),.72)
      g.point(cloth,.215*sin(a+.31),.918,.167*cos(a+.31),1.31)
      g.link(n,n+1,n+2,n+3)
    }
    g.loft(0x5d483e,[[1.319,.239,.159],[1.439,.169,.135],[1.479,.101,.099]],18,.09,.062)
  }
  if(!dead){
    // Full wool mantle, split in front, with an overhanging shoulder yoke.
    const c=new T.Color(cape)
    for(let i=0;i<6;i++)for(let j=0;j<=32;j++){
      const a=PI+(j/16-1)*[1.99,2.1,2.3,2.44,2.53,2.57][i]
      const r=[.386,.331,.312,.329,.301,.144][i]+.024*sin(a*12+i*.48)
      const y=[pale?-.052:.434,.762,1.039,1.24,1.387,1.486][i]+(i===0?g.rand()*(pale?.218:.071):0)
      const n=g.joint.length
      g.point(c,sin(a)*r,y,cos(a)*r*.77-.102*(1-i*.2),(.58+.43*i/5)*(1+.13*cos(a*12+i*.48)))
      if(i&&j)g.link(n-34,n-33,n,n-1)
    }
    g.loft(cape,[[1.287,.311,.192],[1.375,.307,.189],[1.461,.229,.147],[1.509,.12,.115]],24,.061,.041)
    g.egg(pale?0x8e999e:0xbf8e4f,.075,1.367,.176,.032,.034,.014)
    if(!pale){
      g.beam(umber,[.147,1.381,.152],[-.194,1.011,.133],.028,.028,5)
      g.box(umber,-.185,.961,.115,.152,.181,.124)
      g.box(0x92663d,-.185,1.014,.183,.156,.085,.014)
      g.egg(0xa38852,-.185,.99,.191,.011,.011,.005,6)
    }
    if(kind==='traveller'||kind==='wanderer'){
      g.box(0x755136,0,1.164,-.275,.396,.436,.256)
      g.box(0x5a3f30,0,1.273,-.419,.409,.21,.066)
      g.beam(0x9a896c,[-.27,1.46,-.291],[.27,1.46,-.291],.107,.11,15)
      for(const s of side){
        g.box(boot,s*.133,1.209,-.457,.042,.354,.016)
        g.beam(boot,[s*.136,1.46,-.291],[s*.165,1.46,-.291],.116,.116,14)
      }
    }
  }
  g.bone=1
  g.loft(skin,[[1.469,.033,.039,0,.074],[1.512,.077,.091,0,.036],[1.587,.098,.111,0,.018],[1.663,.1,.104,0,.009],[1.723,.088,.096],[1.764,.01,.01]],16,.009)
  g.egg(skin,0,1.572,.128,.018,.036,.023,7)
  for(const s of side){
    g.egg(0x392f2a,s*.037,1.61,.12,dead?.027:.018,dead?.017:.009,.006,7)
    g.beam(hair,[s*.023,1.619,.119],[s*.067,1.627,.099],.006)
    g.egg(skin,s*.091,1.59,0,.017,.041,.018,7)
  }
  if(!dead&&!pale&&!apron){
    g.loft(hair,[[1.419,.037,.047,0,.082],[1.502,.092,.093,0,.04],[1.559,.097,.083,0,.038]],17,.05,.024)
  }
  if(dead){
    g.egg(hair,0,1.656,-.031,.109,.106,.102)
    g.egg(0x3e2f2c,0,1.534,.124,.035,.017,.011)
  }else if(farmer){
    g.loft(0x654730,[[1.638,.213,.241],[1.655,.22,.232],[1.67,.126,.133],[1.795,.104,.11],[1.821,.001,.001]],19,.043)
  }else{
    // Sculpted cowl curves around both temples and hangs clear of the face.
    const c=new T.Color(cape)
    for(let i=0;i<7;i++)for(let j=0;j<=23;j++){
      const a=PI+(2*j/23-1)*[2.62,2.51,2.441,2.53,3.1416,3.1416,3.1416][i]
      const r=[.143,.161,.152,.141,.129,.09,.003][i]
      const n=g.joint.length
      g.point(c,sin(a)*r,1.45+[0,.07,.149,.207,.239,.31,.344][i],cos(a)*r*1.35-(i===6?.059:.006),.58+.46*i/6+g.rand()*.13)
      if(i&&j)g.link(n-25,n-24,n,n-1)
    }
  }
  for(const s of side){
    const j=s<0?0:1
    g.bone=2+j
    const a:XYZ=[s*.213,1.334,0],b:XYZ=[s*.297,1.062,.025],d:XYZ=[s*.304,.876,dead?.163:.2]
    g.beam(coat,a,b,.092,.073,12)
    g.egg(coat,...b,.075,.078,.073)
    g.beam(coat,b,d,.081,.05,12)
    g.beam(belt,[d[0],.913,d[2]-.043],d,.061,.057,10)
    const glove=dead?skin:belt
    g.egg(glove,d[0],.848,d[2]+.025,.047,.058,.034)
    g.beam(glove,[s*.273,.864,d[2]+.014],[s*.246,.798,d[2]+.036],.019,.011,5)
    for(let k=0;k<4;k++){
      const dx=(k-1.5)*.021
      const hand:XYZ=[d[0]+dx,.822,d[2]+.035]
      const bend:XYZ=[d[0]+dx*1.22,.774+abs(dx)*.46,d[2]+.054]
      const tip:XYZ=[d[0]+dx*1.26,bend[1]-(dead?.048:.024),d[2]+(dead?.048:.084)]
      g.beam(glove,hand,bend,.013,.011,5)
      g.beam(glove,bend,tip,.011,.008,5)
    }
    if(!pale){
      g.bone=4+j
      const hip:XYZ=[s*.097,.894,0],knee:XYZ=[s*.108,.483,.016],ankle:XYZ=[s*.111,.102,0]
      g.beam(0x493934,hip,knee,.108,.075,12)
      g.egg(0x493934,...knee,.081,.079,.081)
      g.bone=6+j
      g.beam(0x4c3a2f,knee,ankle,.079,.051,12)
      g.beam(boot,[s*.108,.39,.01],ankle,.088,.06,13)
      g.egg(boot,s*.111,.064,.043,.074,.082,.148)
    }
  }
}

export type Errand={stride:number,gait:number,bow:number,reach:number}
export function rig(g:Fabric,mesh:T.Mesh< T.BufferGeometry,T.MeshLambertMaterial>,kind:Kind,id:number,errand?:Errand){
  const pos=mesh.geometry.getAttribute('position') as T.BufferAttribute,norm=mesh.geometry.getAttribute('normal') as T.BufferAttribute
  const rests=pos.array.slice(),axes=norm.array.slice()
  pos.setUsage(T.DynamicDrawUsage);norm.setUsage(T.DynamicDrawUsage)
  const pose=Array.from({length:8},()=>new T.Matrix4())
  const pivot=new T.Matrix4(),euler=new T.Euler()
  const dead=kind==='zombie',ghost=kind==='ghost',walk=kind==='wanderer'||dead
  const {x,y,z,yaw}=folkObjects[id]??{x:0,y:0,z:0,yaw:0},phase=id*1.392
  const radius=dead?.678:1.074
  function rotate(i:number,parent:number,p:XYZ,pitch:number,angle=0,roll=0){
    const m=pose[i].makeRotationFromEuler(euler.set(pitch,angle,roll,'YXZ'))
    m.setPosition(...p)
    m.multiply(pivot.makeTranslation(-p[0],-p[1],-p[2]))
    if(parent>=0)m.premultiply(pose[parent])
  }
  return (time:number,dist:number)=>{
    const t=time+phase,wave=sin(t*.72),n=sin(t*1.24)
    const pace=(dead?.371:.862)/radius
    const step=errand?errand.gait:t*(dead?3.5:5.22)
    const stride=errand?errand.stride:walk?1:0
    const swing=stride?sin(step)*(dead?.236:.357)*stride:.085
    if(walk&&!errand){
      const theta=t*pace+yaw
      const cx=x+radius*sin(theta),cz=z+radius*cos(theta)
      mesh.position.set(cx,height(cx,cz)-.025,cz)
      mesh.rotation.y=theta+PI*.5
    }else if(ghost){
      mesh.position.set(x+sin(.217*t)*.48,y+.32+wave*.131,z+cos(.227*t)*.47)
      mesh.rotation.y=yaw+.36*n
      mesh.material.opacity=(.28+.07*wave+.084*sin(t*.4))*(.12+.88*smooth(1.7,6,dist))*(1-smooth(88,157,dist))
    }
    if(dist>148)return
    rotate(0,-1,[0,.929,0],(dead?.35:.049)+.031*n+(errand?.bow??0),stride?.061*sin(step)*stride:.037*wave,dead?.16*wave:.016*wave)
    pose[0].elements[13]+=(stride?.027*abs(sin(step))*stride:.01*n)
    rotate(1,0,[0,1.472,.016],(dead?.12:.082)+.053*wave,.22*cos(t*.384),dead?-.19:0)
    for(const s of side){
      const j=s<0?0:1
      const reach=(errand?.reach??0)*(j===0?.36:1)
      rotate(2+j,0,[s*.213,1.334,0],dead?-1.13+s*.37*n:-s*swing*.75-.082+.044*wave-reach,dead?s*.13:-s*.38,s*(dead?.205:.03))
      if(!ghost){
        rotate(4+j,-1,[s*.097,.894,0],s*swing-.069)
        rotate(6+j,4+j,[s*.108,.483,.016],.117+(stride?.471*max(0,-s*cos(step))*stride:0))
      }
    }
    for(let i=0;i<pos.count;i++){
      const m=pose[g.joint[i]].elements,k=3*i
      const ax=rests[k],ay=rests[k+1],az=rests[k+2],nx=axes[k],ny=axes[k+1],nz=axes[k+2]
      const flutter=g.joint[i]===0&&ay<.849?(ghost?.211:.053)*(.85-ay)*sin(2.94*t+ax*8+az*6):0
      pos.setXYZ(i,m[0]*ax+m[4]*ay+m[8]*az+m[12],m[1]*ax+m[5]*ay+m[9]*az+m[13],m[2]*ax+m[6]*ay+m[10]*az+m[14]+flutter)
      norm.setXYZ(i,m[0]*nx+m[4]*ny+m[8]*nz,m[1]*nx+m[5]*ny+m[9]*nz,m[2]*nx+m[6]*ny+m[10]*nz)
    }
    pos.needsUpdate=norm.needsUpdate=true
  }
}

// A soft, turbulent plume and rising embers are drawn on view-facing planes.
// Their world size remains fixed. Actual point illumination is shared by the
// nearest hearth so unrelated areas of the valley never gain more lights.
function hearth(scene:T.Scene,x:number,y:number,z:number){
  const uniform={clock:{value:0},wind:{value:0},veil:{value:1}}
  const shader=`
    uniform float clock,wind,veil;
    varying vec2 uv0;
    float hash(vec2 p){
      vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float grain(vec2 p){
      vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
    }
    void main(){
      vec2 p=uv0;
      float t=clock;
      float n=grain(vec2(p.x*7.,p.y*4.-t));
      float m=grain(vec2(p.x*15.+n,p.y*8.-t*1.65));
      float v=.56*n+.44*m;
      #ifdef SMOKE
        float off=p.x-.38-.19*p.y*wind-.08*sin(p.y*8.-t*.52);
        float edge=1.-smoothstep(.0,.072+p.y*.29,abs(off+.161*(v-.5)));
        float alpha=edge*(1.-smoothstep(.31,1.,p.y))*smoothstep(.0,.11,p.y);
        gl_FragColor=vec4(mix(vec3(.062,.061,.057),vec3(.314,.287,.251),v),alpha*(.32+.41*v)*veil);
      #else
        float u=p.x-.5-.131*p.y*wind;
        float fall=abs(u+.207*(v-.5));
        float r=.45*(1.-p.y)+.41*(v-.54);
        float plume=(1.-smoothstep(r-.19,r+.065,fall))*smoothstep(.0,.128,p.y)*(1.-smoothstep(.58,1.,p.y));
        float heat=max(.0,1.-1.42*p.y-.97*fall+.32*(n-.5));
        vec3 fire=mix(vec3(1.48,.105,.009),vec3(3.43,1.56,.32),heat*heat);
        vec2 spark=vec2(p.x*24.,p.y*11.-clock*4.);
        float cinder=step(.931,hash(floor(spark)))*(1.-smoothstep(.05,.18,length(fract(spark)-.5)));
        gl_FragColor=vec4(fire,(plume+.61*cinder*(1.-p.y))*veil);
      #endif
    }`
  function layer(smoke:boolean){
    const material=new T.ShaderMaterial({
      uniforms:uniform,transparent:true,depthWrite:false,side:T.DoubleSide,
      blending:smoke?T.NormalBlending:T.AdditiveBlending,defines:smoke?{SMOKE:1}:{},
      vertexShader:`varying vec2 uv0; void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:shader
    })
    material.forceSinglePass=true
    const mesh=new T.Mesh(new T.PlaneGeometry(smoke?3.05:1.324,smoke?5.7:1.29),material)
    mesh.position.set(x,y+(smoke?3.19:.76),z);mesh.renderOrder=smoke?2:3
    scene.add(mesh);return mesh
  }
  const fire=layer(false),smoke=layer(true)
  return (f:Frame,d:number)=>{
    const p=f.camera.position
    fire.visible=smoke.visible=d<373
    if(!fire.visible)return
    const t=f.time+x
    uniform.clock.value=t*.89
    uniform.wind.value=f.wind
    uniform.veil.value=(1-smooth(242,373,d))*(1-.38*f.rain)
    fire.rotation.y=smoke.rotation.y=Math.atan2(p.x-x,p.z-z)
    fire.scale.y=.975+.095*sin(t*9.85)+.041*sin(t*22)
    fire.rotation.x=-min(1.28,Math.atan2(p.y-y,Math.hypot(p.x-x,p.z-z)))*.65
    smoke.position.x=x+.366*cos(smoke.rotation.y)
    smoke.position.z=z-.366*sin(smoke.rotation.y)
  }
}

export function folk(scene:T.Scene){
  const dark=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map:patina()})
  fadeBand(dark,233,369)
  const light=new T.PointLight(0xff8134,0,9.3,2)
  scene.add(light)
  const items=folkObjects.map(({kind,x,y,z,yaw},id)=>{
    const actor=people.includes(kind),ghost=kind==='ghost'
    const g=new Fabric()
    g.seed=1739+id*4187
    if(actor)outfit(g,kind,id)
    else farm(g,kind,id)
    const material=ghost?new T.MeshLambertMaterial({vertexColors:true,transparent:true,depthWrite:false,
       emissive:0x5d747d,side:T.FrontSide}):dark
    const mesh=new T.Mesh(g.build(id),material)
    mesh.name='Barovia / '+kind
    mesh.position.set(x,y-(actor?.018:0),z)
    mesh.rotation.y=yaw
    if(actor)mesh.scale.setScalar(.944+.109*g.rand())
    mesh.receiveShadow=true
    scene.add(mesh)
    const move=actor?rig(g,mesh,kind,id):null
    const burn=kind==='fire'?hearth(scene,x,y,z):null
    if(kind==='tent')solid(x,z,1.34,1.6,y-.24,y+1.91,yaw)
    if(kind==='hay')solid(x,z,1.11,1.03,y-.25,y+2.25,yaw)
    if(kind==='wagon'||kind==='cart')solid(x,z,.83,1.27,y+.23,y+(kind==='wagon'?2.43:1.47),yaw)
    if(kind==='barrel')solid(x,z,.286,.286,y-.18,y+.91)
    if(kind==='shrine')solid(x,z,.18,.18,y-.19,y+3.46,yaw)
    if(kind==='fire')solid(x,z,.734,.723,y-.09,y+.184)
    return {mesh,move,burn,x,y,z,ghost}
  })
  return (f:Frame)=>{
    const p=f.camera.position
    let nearest=33
    for(const o of items){
      const d=Math.hypot(o.x-p.x,o.z-p.z,o.y-p.y)
      o.mesh.visible=d<(o.ghost?159:375)
      o.mesh.castShadow=!o.ghost&&d<105
      if(o.burn){
        o.burn(f,d)
        if(d<nearest){
          nearest=d
          light.position.set(o.x,o.y+.91,o.z)
        }
      }
      if(o.mesh.visible&&o.move)o.move(f.time,d)
    }
    light.intensity=(1-smooth(19,33,nearest))*(29+2.07*sin(f.time*10.4)+3.41*sin(f.time*19.86))*(1-.38*f.rain)
  }
}
