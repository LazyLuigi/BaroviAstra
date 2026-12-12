import {cueLengths as lengths,playbackTime} from './timing'
import * as T from 'three'
import {X,Z,collide} from './geo'
import {surface} from './land'
const {sin,cos,PI,max,min}=Math
const {smoothstep,lerp,degToRad}=T.MathUtils
// u v in coordinates of the supplied map. All y fields are absolute metres.
export const placeNames=[
 ['Château de Ravenloft','Castle Ravenloft'],['Village de Barovie','Village of Barovia'],['Portes de Barovie','Gates of Barovia'],['Bois de Svalich','Svalich Woods'],['Étang de Tser','Tser Pool'],['Chutes de Tser','Tser Falls'],['Vieux moulin','Old Bonegrinder'],['Vallaki','Vallaki'],['Lac Zarovich','Lake Zarovich'],['Krezk','Krezk'],['Abbaye Sainte-Markovia','Abbey of Saint Markovia'],['Ruines de Berez','Ruins of Berez'],['Argynvostholt','Argynvostholt'],['Le Magicien des Vins','Wizard of Wines'],['Colline d’Antan','Yester Hill'],['Mont Baratok','Mount Baratok'],['Mont Ghakis','Mount Ghakis'],['Col de Tsolenka','Tsolenka Pass'],['Temple d’Ambre','Amber Temple'],['Lac Baratok','Lake Baratok'],['Lac Luna','Lake Luna'],['Rivière Ivlis','Ivlis River']
]
export const places=[
 [1095,501,1130,527,271,336,47],[1208,608,1226,613,34,32,63],[1428,540,1433.6,540,65.6,68,61],[1410,543,1418,540,65.2,63,69],
 [1047,605,1043.8,607.7,34,28.5,53],[938,551,946.4,557,59,64,61],[772,389,769.4,393.1,203,205,53],[617,316,642,342,216,150,55],[675,241,612.85,288.6,121.3,124,58],
 [157,291,164,309,288,238,54],[147,263,147,269.4,328,320,58],[544,525,545,529,98.8,96.8,64],[497,445,500.3,450,205,193,63],[193,460,198,466,229,217,54],[111,602,115,598,301,299,57],
 [1030,90,1011,181,1012,896,61],[671,840,639,725,1110,876,61],[409,734,403,755,492,468,49],[587,908,585,901,637,631,52],[359,272,348,264,172,174,61],[349,788,300,786,68,58,66],[1158,665,1149,658,27,22,57]
]
// Optional close approaches for the interactive map, separate from the 22 tour stops.
// The manual pilot, the map pins and the still renderer all use these same poses.
export const encounters:{key:string,name:string[],view:[number,number,number,number,number,number,number]}[]=[
 {key:'southwall',name:['Chemin de ronde','Rampart walk'],view:[1432,539,104,1427.8,566,73,55]},
 {key:'camp',name:['Veillée de Barovie','Barovian campfire'],view:[1234.45,612.41,31.72,1234,611.6,28.88,45]},
 {key:'cattle',name:['Pré des vaches','Cattle pasture'],view:[1223.37,603.59,29.28,1223,603,28.75,41]},
 {key:'sheep',name:['Agneaux de l’Ivlis','Ivlis lambs'],view:[1231.90,611.29,28.99,1231.6,610.9,28.51,42]},
 {key:'millFlock',name:['Brebis du moulin','Mill flock'],view:[776.79,388.18,196.01,775.87,388.13,196.68,65]},
 {key:'farmer',name:['Charretier du moulin','The carter'],view:[771.17,391.72,195.6,770.75,390.95,195,52]},
 {key:'vallakicamp',name:['Halte de Vallaki','Vallaki camp'],view:[641.7,329.59,144.1,641.25,328.75,143,48]},
 {key:'undead',name:['Les morts debout','The restless dead'],view:[496.4,450.68,186.72,496,450,186,52]},
 {key:'apparition',name:['Dame des brumes','Lady of the mists'],view:[501.88,443.63,186.58,501.5,443,186,52]},
 {key:'market',name:['Marché de Barovie','Barovian market'],view:[1227.1,613.05,29.52,1226.46,612.32,29.21,51]},
 {key:'stalls',name:['Étal de Vallaki','Vallaki stall'],view:[612,321.52,143.84,612.65,320.94,143.27,49]},
 {key:'krezk',name:['Marchands de Krezk','Merchants of Krezk'],view:[156.91,292.76,227.74,157.7,292.0,227.13,52]},
 {key:'waterfall',name:['Sous les chutes','Below the falls'],view:[941.82,554.30,48,937.2,550.8,56,66]},
 {key:'nearface',name:['Paroi de Ravenloft','Ravenloft cliff'],view:[1118.2,512.8,197,1108.6,513.2,219,65]}
]
export function pose(c:T.PerspectiveCamera,u:number,v:number,h:number,tu:number,tv:number,th:number,fov=60,bank=0){
  c.position.set(X(u),h,Z(v));c.lookAt(X(tu),th,Z(tv))
  c.rotateZ(degToRad(bank))
  if(c.fov!==fov){c.fov=fov;c.updateProjectionMatrix()}
}
export function visit(c:T.PerspectiveCamera,i:number){
  const [a,b,u,v,y,aim,fov]=places[i]
  if(i===8){pose(c,u,v,y,612.36,286,119.82,59);return}
  let py=max(y,surface(X(u),Z(v))+(i===2?3.5:i===8||i===3?2.5:5))
  const p=new T.Vector3(X(u),py,Z(v))
  for(let n=0;n<65&&collide(p,.8);n++){p.set(X(u),py+=1,Z(v))}
  pose(c,u,v,py,a,b,max(aim,surface(X(a),Z(b))+2),fov)
}
export function hero(c:T.PerspectiveCamera,t:number,menu=true){
 const mobile=c.aspect<1
 let u=1134.5+.84*sin(t*.067),v=529+1.23*sin(t*.052)
 pose(c,u,v,257+1.15*sin(t*.115),1095,501,menu&&mobile?278:337,menu&&mobile?79:46)
 if(menu&&!mobile)c.rotateOnWorldAxis(new T.Vector3(0,1,0),Math.atan(c.aspect*.166))
}
// Position, target, roll and lens have independent tangents. Overshoot limited on short keys.
export const keys=[
 [0,1448,540,67.1,1428,540,67,-1,65],[3,1438,540,64.7,1428,540,67.8,1,65],
 [5.9,1428,540,66,1418,540,65,0,66],[8,1419,540,65,1409,543,63.5,6,66],
 [10.5,1410,543,64,1404,549,64,11,66],[11.3,1407,545,65,1402,551,63,7,67],
 [14.3,1398,560,71,1384,562,48,-10,66],[17.7,1384,562,48,1382,576,45,9,65],
 [21,1382,577,45,1374,584,41,-11,68],[23.3,1374,584,42,1366,592,41,-5,68],
 [27.9,1358,600,39.35,1348,613,39,4,63],[30,1352,607.7,39,1347,614,39,0,67],
 [31.45,1348,613,38.85,1344,618,38,0,70],[32.8,1344,618,38.4,1334,620,37,-9,67],
 [37.4,1322,620,35.6,1306,623,35,3,67],[41.4,1304,623,35.7,1298,624,24,7,65],
 [43.2,1296,624.2,26.5,1282,626,23.5,-4,67],[46.8,1280,627,35,1238,613,42,11,63],
 [51.1,1258,620,59,1210,607,35,4,58],[55.2,1236,613,51,1215,613,30,-4,63],
 [57.7,1225,613,34,1211,613,33,-1,64],[60.9,1212,613,31.7,1200,613,34,0,64],
 [63.6,1201.5,613,40,1200,600,33,12,65],[64.6,1200,610,37,1200,595,35,7,66],
 [67.8,1200,596,33.8,1199.6,589,50,0,66],[69.5,1197,590.7,50,1192,582,67,8,61],
 [71,1195,584,77,1179,571,95,11,59],[75.2,1167,560,165,1128,527,252,4,57],
 [79.7,1136,535,265,1096,502,374,-6,57],[82.4,1119,523,337,1095,501,385,-9,60],
 [84.9,1103,515,391,1095,501,406,-10,66],[87.9,1091,511,432,1095,501,417,-4,66],
 [90,1088,508,448,1096,502,424,0,66]
]
function sample(k:number[][],time:number){
 let i=0;while(i<k.length-2&&time>k[i+1][0])i++
 const a=k[max(0,i-1)], b=k[i],c=k[i+1],d=k[min(i+2,k.length-1)]
 const span=c[0]-b[0],t=T.MathUtils.clamp((time-b[0])/span,0,1)
 return b.slice(1).map((v,j)=>{
   const m=(c[j+1]-a[j+1])*span/(c[0]-a[0])
   const n=(d[j+1]-b[j+1])*span/(d[0]-b[0])
   return lerp(v,c[j+1],t*t*(3-2*t))+t*(1-t)*((1-t)*m-t*n)
 })
}
export const routeNames=[
 ['À travers les brumes','Through the Mists'],['Les portes de Barovie','The Gates of Barovia'],['Au cœur de Svalich','Through Svalich Woods'],['Le village sous le château','The Village Beneath the Castle'],['Les tours de Ravenloft','The Towers of Ravenloft'],['Sur les eaux de Zarovich','Waters of Lake Zarovich'],['Les ruines de Berez','Forgotten Ruins of Berez'],['La route de Vallaki','The Road to Vallaki'],['Au-dessus de Krezk','The Abbey Above Krezk'],['Les cimes enneigées','The Snowbound Mountains'],['L’ascension du temple','Ascent to the Amber Temple'],['Orage sur Ravenloft','Thunderstorm Over Ravenloft'],['La Barovie sous la lune','Barovia by Moonlight'],['La grande traversée · 22 lieux','The Grand Tour · 22 landmarks']
]
export {lengths}
export const climates=[0,1,9,2,0,2,1,0,3,7,8,4,5,0]
const paths:Record<number,number[][]>={
 5:[[0,515,241,162,560,242,120,-4,56],[20,571,247,126,665,266,126,-6,70],[48,670,259,120.4,789,233,125,1,66],[68,755,237,136,843,241,152,8,63],[84,813,238,202,742,277,157,2,52]],
 7:[[0,852,337,244,815,360,190,-6,57],[22,791,343,234,738,341,175,8,58],[47,723,348,202,665,330,155,-2,60],[69,654,330,204,617,316,151,3,57],[90,605,306,211,619,323,144,6,56]],
 9:[[0,363,671,786,410,756,705,3,52],[31,452,722,1010,541,761,921,8,64],[69,595,765,1300,663,825,1100,-3,61],[100,687,880,1510,710,679,593,1,62]],
 10:[[0,398,733,555,445,754,544,1,59],[23,455,798,712,484,844,624,7,58],[51,498,856,732,553,900,676,-4,67],[74,560,893,738,587,908,653,5,55],[93,586,896,664,587,908,634,0,51]],
 12:[[0,1244,658,118,1208,611,43,0,64],[29,1202,597,102,1095,501,376,6,61],[67,1108,521,387,1095,496,364,-7,61],[79,1084,497,412,1096,503,313,-8,64],[87,1067,470,455,1095,501,333,-8,56],[108,1039,513,392,1095,501,310,2,56]]
}
// The main 90s flight gets its own spline. Keep the two slower local routes
// on the original camera rail. Each key sets eye, target, bank trim and lens.
const rush=[
 // Follow the ruts, drift half a metre either side of the puddles, then
 // trade forward speed for height, cresting the conifers over the bend.
 [0,1448,540.08,66.1,1429,540,67,-5,71],
 [2.4,1438,539.9,63.15,1428,540,66,2,70],
 [4.6,1428,540,63.49,1417,540,63.5,1,73],
 [6.25,1419,540.1,63.12,1412,542,63,5,74],
 [8.2,1410,543,62.12,1405,547,64,7,72],
 [9.4,1406,546,65,1401,555,75,3,71],
 [11.4,1400,557.5,87,1392,562,65,-10,69],
 [12.5,1396,561,79,1386,562,48,-8,69],
 [14.2,1387.9,561.6,53,1383,566,43,9,73],
 [15.15,1384,562.9,45.55,1382.7,571,42.6,12,74],
 // Follow the brook through the arch. These shallow linked banks put
 // alternating gravel banks and reflections at the edge of the frame.
 [16.4,1382.8,569,44.1,1382,577,43,6,71],
 [18.1,1381.9,577,43.04,1375,583,40,-9,73],
 [20.1,1373.8,583.84,40.12,1368,590,41,12,72],
 [21.15,1370,588.26,41.19,1365,593,39,-11,70],
 [22.3,1365.08,592.37,42.23,1359,599,38.2,15,68],
 [23.9,1358.14,600.17,39.1,1351,609,39,-12,71],
 [25.6,1352,607.7,38.39,1347,614,38,-5,71],
 [26.9,1348,613,37.14,1343,618.1,36.5,-4,76],
 [27.68,1346.45,616.4,37.65,1341,618.7,36,-8,75],
 [28.35,1344,618,36.7,1334,619.6,36,-10,74],
 [30,1334,619.2,35.6,1320,620,36,6,71],
 [31.9,1323,620,37.6,1314,621.3,33,10,69],
 [33.7,1313,621.5,35,1304,623,32.4,-7,71],
 [35.3,1304.1,623,34.9,1299,624,21,-4,74],
 [36.9,1296,623.7,22,1286,626,22.2,2,74],
 [38.3,1288,624.62,21.46,1278,625,23,3,73],
 // Climb out of the gorge. Pass the new grazing fields, roll over the
 // rooftops and thread the bend from the inn into the northbound lane.
 [40,1279,626.8,28,1269,621,35,14,71],
 [42.8,1263.1,620.8,38,1248,612,32,12,68],
 [45.7,1246,614.9,32,1235,613,30,-5,69],
 [47.6,1236,613.1,29.52,1224,613,30,-4,73],
 [50,1225,613,31.7,1212,613,29,-1,69],
 [52.9,1212,613,29.44,1202,613,30,0,73],
 [54.5,1205,613,30.23,1200,611,31,-12,74],
 [55.5,1201.15,612.67,32.4,1200,607,31,-18,74],
 [56.4,1200,609.85,31.21,1200,601,29,-9,71],
 [58,1200,602,29.42,1200,591,34,2,72],
 [59.3,1200,596,30.74,1200,590.2,46,9,69],
 // Rising ellipse, close enough to read the tower. Look back across
 // the tombs from the far side before leading the exit towards the peak.
 [60.2,1198.6,593.25,38,1200,590.1,47,19,69],
 [61.1,1196.8,591.28,44,1200,590.1,49,-4,68],
 [62,1196.8,588.24,49,1200,590.1,52,-4,68],
 [62.9,1198.67,586.06,54,1200,590.1,53,-4,68],
 [63.8,1201.33,586.06,58,1200,590.1,54,-4,68],
 [64.7,1203.2,588.24,62,1200,590.1,55,-4,68],
 [65.6,1203.2,591.28,66,1200,590.1,56,-4,68],
 [66.5,1201.33,593.25,69,1197,588.4,63,-4,67],
 [67.4,1198.3,593.24,70,1192,586,68,9,67],
 // Race along the ridge at crown height, then push up the face of the
 // Pillarstone. Preserve the final pass and deceleration above the keep.
 [68.7,1193,589.4,64,1184,578,61,3,66],
 [70.5,1184.5,579.6,66,1176,570,75,-4,69],
 [72.3,1175.8,568.4,92,1164,560,107,-7,70],
 [74.6,1161,558.6,109,1149,551,121,-7,68],
 [76.7,1147.2,549.1,127,1135,535,173,9,64],
 [79.7,1130,530,214,1098,502,374,4,59],
 [82.4,1119,523,337,1095,501,385,-9,60],
 [84.9,1103,515,391,1095,501,406,-10,66],
 [87.9,1091,511,432,1095,501,417,-4,66],
 [90,1088,508,448,1096,502,424,0,66]
]
const orbits:Record<number,number[]>={
  3:[1,25,95,34,1],4:[0,26,366,347,-1],6:[11,23,149,97,-1],
  8:[10,30,397,324,1],11:[0,38,412,363,1]
}
function staging(id:number,t:number){
 const s=t/lengths[id]
 if(id===0)return sample(rush,t)
 if(id<=2||paths[id]){
  const sec=id===1?10.4*s:id===2?9+31*s:t
  const cue=sample(paths[id]||keys,sec)
  if(id<=2){
    // After clearing the bridge, drift across the current. Rise just enough
    // to see over the lip and drop with the water at the next bend.
    const move=smoothstep(sec,32.8,34.8)*(1-smoothstep(sec,37.5,40.5))
    cue[2]+=move*4.4
    cue[1]+=.22*move*sin((sec-33)*1.13)
    cue[6]+=move*8*cos((sec-33)*1.13)
    cue[5]-=move*6
  }
  return cue
 }
 const [idx,rad,base,aim,turn]=orbits[id]
 const [u,v]=places[idx],a=.75+turn*s*PI*1.72,d=rad*(1.17-.39*sin(s*PI))
 return [u+cos(a)*d,v+sin(a)*d,base+sin(2*PI*s)*rad*1.05,u,v,
         idx===0?aim:surface(X(u),Z(v))+9,turn*6*sin(PI*s),51+3*cos(s*5)]
}

// A symmetric filter anticipates bends without lagging when playing forward.
// Extend each end linearly so the first frame is already moving.
const hz=20
function dampTrack(arr:number[],sigma:number) {
 const end=arr.length-1,span=Math.ceil(3*sigma*hz)
 const weights=Array.from({length:span+1},(_,i)=>Math.exp(-.5*(i/(hz*sigma))**2))
 const total=weights.reduce((a,b)=>a+b)*2-1
 const first=arr[1]-arr[0],last=arr[end]-arr[end-1]
 return arr.map((v,i)=>{
  let sum=v
  for(let n=1;n<=span;n++){
   const a=i<n?arr[0]+(i-n)*first:arr[i-n]
   const b=i+n>end?arr[end]+(i+n-end)*last:arr[i+n]
   sum+=(a+b)*weights[n]
  }
  return sum/total
 })
}
const wrap=(angle:number)=>Math.atan2(sin(angle),cos(angle))
// Preflight the complete terrain profile. Pointwise height clamps used to make
// the aircraft bounce against every stone on a ridge. Build a rounded upper
// envelope in advance instead. This also makes random-access capture stable.
function preflight(id:number){
 if(id===13)return planTraverse()
 const n=lengths[id]*hz
 const cues=Array.from({length:n+1},(_,i)=>staging(id,i/hz))
 const fpv=id<=2,skim=id===5
 const intro=id===0
 const sx=intro?.27:fpv?.39:.48
 const x=dampTrack(cues.map(k=>X(k[0])),sx)
 const z=dampTrack(cues.map(k=>Z(k[1])),sx)
 const floors=cues.map((_,i)=>surface(x[i],z[i])+(intro?.97:fpv?1.42:skim?1:orbits[id]?43:38))
 const horizon=intro?19:fpv?12:skim?26:116
 const rawHeight=cues.map((k,i)=>{
   let bottom=k[2]
   for(let j=max(0,i-horizon);j<=min(n,i+horizon);j++){
     const dt=(j-i)/hz
     bottom=max(bottom,floors[j]-dt*dt*(intro?11.2:fpv?6:skim?2:1.55))
   }
   return bottom
 })
 const h=dampTrack(rawHeight,intro?.184:fpv?.25:skim?.57:1.2)
 const pan:number[]=[],pitch:number[]=[]
 const lead=intro?9:fpv?16:28
 for(let i=0;i<=n;i++){
  const cue=cues[i],dx=X(cue[3])-x[i],dz=Z(cue[4])-z[i]
  let heading=Math.atan2(-dx,-dz)
  if(fpv){
    // Through the woods, align the lens with the next opening between trees.
    // Once the church appears, let the composed point of interest take over.
    const blend=intro?.79*(1-smoothstep(i/hz,58.4,60)):.68*smoothstep(cue[0],1198,1205)
    const a=max(0,i-3),b=min(n,i+lead)
    const facing=Math.atan2(x[a]-x[b],z[a]-z[b])
    heading+=wrap(facing-heading)*blend
  }
  pan[i]=i?pan[i-1]+wrap(heading-pan[i-1]):heading
  pitch.push(Math.atan2(cue[5]-h[i],Math.hypot(dx,dz)))
 }
 const yaw=dampTrack(pan,intro?.4:fpv?.77:1.04)
 const tilt=dampTrack(pitch,intro?.28:fpv?.44:.97)
 const roll=dampTrack(cues.map((k,i)=>{
   const a=max(0,i-4),b=min(n,i+7)
   const rate=(yaw[b]-yaw[a])*hz/(b-a)
   if(intro){
     // Bank into the change of velocity, independently of the lens during
     // the orbital move, then unwind before arriving at the tower.
     const i0=max(0,i-8),i1=min(n,i+8)
     const turn=wrap(Math.atan2(x[i]-x[i1],z[i]-z[i1])-Math.atan2(x[i0]-x[i],z[i0]-z[i]))
     const amount=i>0&&i<n?Math.tanh(turn*3.1):0
     return (k[6]*.67+amount*26)*(1-smoothstep(i/hz,87,89.5))
   }
   return fpv?k[6]*.41+12*Math.tanh(rate*2.7):k[6]
 }),intro?.275:.42)
 const lens=dampTrack(cues.map(k=>k[7]),.55)
 // Distribute time by a blend of cue timing and distance. Broadening the
 // fast segments keeps the climb smooth without rushing the final orbit.
 const travelled=[0]
 for(let i=1;i<=n;i++)travelled.push(travelled[i-1]+Math.hypot(x[i]-x[i-1],z[i]-z[i-1],h[i]-h[i-1]))
 const weight=id===0?.37:id===9?.65:id===5?.26:id===12?.4:0
 const clock=travelled.map((d,i)=>lerp(i,n*d/travelled[n],weight))
 const index=[0]
 for(let i=1,j=1;i<=n;i++){
  while(j<n&&clock[j]<i)j++
  index.push(j-1+(i-clock[j-1])/(clock[j]-clock[j-1]))
 }
 return [x,h,z,tilt,yaw,roll,lens].map(channel=>index.map(p=>hermite(channel,p)))
}
function hermite(line:number[],tick:number){
 const end=line.length-1
 const i=min(end-1,Math.floor(tick)),f=tick-i
 const a=line[i],b=line[i+1]
 const m=i?(b-line[i-1])*.5:b-a,n=i+2<=end?(line[i+2]-a)*.5:b-a
 return a+(b-a)*f*f*(3-2*f)+f*(1-f)*((1-f)*m-f*n)
}
const tracks:Record<number,number[][]>={}
const orientation=new T.Euler(0,0,0,'YXZ')
export function route(c:T.PerspectiveCamera,id:number,t:number){
 const lines=tracks[id]??=preflight(id)
 const end=lines[0].length-1
 const now=T.MathUtils.clamp(t,0,lengths[id])
 // A cosine brake brings the aircraft into a hover before control transfers.
 const brake=id===0?2.45:4.7
 const left=lengths[id]-now
 const raw=left<brake?lengths[id]-.5*(brake+left-brake/PI*sin(PI*left/brake)):now
 // The tour uses its exact chapter clock and already eases into a hover.
 const tick=id===13?min(end,now*hz):min(end,raw*hz*lengths[id]/(lengths[id]-brake*.5))
 const read=(channel:number)=>hermite(lines[channel],tick)
 c.position.set(read(0),read(1),read(2))
 c.quaternion.setFromEuler(orientation.set(read(3),read(4),degToRad(read(5))))
 const fov=read(6)
 if(c.fov!==fov){c.fov=fov;c.updateProjectionMatrix()}
}

// Timestamps in the continuous tour at which each subject is in frame.
export const grandStops=[
 [2,2],[3,5.5],[1,12],[21,17],[4,22],[5,27.5],[6,34],[12,41.5],
 [11,46],[16,54],[18,60],[17,67],[20,72],[14,80],[13,86],[9,92],
 [10,96],[19,103],[7,110],[8,115],[15,124],[0,139]
].map(([id,t])=>({id,t}))
export const chapters=grandStops.map(({id,t})=>({id,t:playbackTime(t)}))

// This is a time-compressed, single flight. Coordinates remain in the
// survey frame. Each row specifies time, eye, subject, bank, vertical field
// of view and (optionally) the clearance for a pass inside the canopy.
// Close keys give us a few seconds with each subject. The broad approaches
// between them are where the clock speeds up.
// Sweep an elliptical arc looking inward and slightly ahead. A short set of
// authored orbit keys leaves the transitions to the same spline as the run-in.
function sweep(start:number,end:number,cx:number,cz:number,rx:number,rz:number,
  from:number,to:number,low:number,rise:number,target:number,lead:number,fov:number,roll:number){
 const n=Math.ceil((end-start)*4)
 return Array.from({length:n+1},(_,i)=>{
   const s=i/n,a=degToRad(lerp(from,to,s)),dir=Math.sign(to-from)
   const arc=sin(PI*s)
   // Release the subject before the exit. Pan with the tangent as the
   // drone accelerates out of the turn, avoiding a late whip on the horizon.
   const carry=smoothstep(s,.42,1)
   return [lerp(start,end,s),cx+rx*cos(a),cz+rz*sin(a),low+rise*s*s,
     cx-dir*lead*sin(a)+carry*(.51*rx*cos(a)-dir*lead*.54*sin(a)),cz+dir*lead*cos(a)+carry*(.51*rz*sin(a)+dir*lead*.54*cos(a)),target+rise*.22*s,
     roll*(.63+.37*arc),fov+3*arc,1.35+rise*.17*s*s]
 })
}

const traverse=[
 // Skim the ruts, slip through the arch and roll up over the highest firs.
 [0,1445,540,63,1428,540,67,-6,72,1.15],
 [1,1439,540.13,63.4,1428,540,67,6,70,1.1],
 [2,1433.6,539.97,63.2,1428,540,67,0,63,1.02],
 [3,1428,540,63.04,1418,540,63.1,-3,72,1],
 [4,1422,539.93,63.3,1410,542.9,62.9,8,74,1.12],
 [5.4,1413.5,541.35,62.2,1405.8,546.1,62.7,16,69,1.12],
 [6.05,1408.6,544.15,63.4,1399,558,71,9,71,1.65],
 [6.95,1394,562,79,1378,591,72,-14,77,24],
 [7.85,1371,593,66,1331,606,58,-23,76,23],
 [8.9,1327,609,62,1264,614,41,-5,75,24],
 [9.65,1281,612.8,52,1244,613,30,7,75,13],
 [10.5,1244,613,31.4,1223,613,28.7,0,70,2.1],
 [11.5,1228,612.92,29.3,1210,613,30,-5,70,1.2],
 [12.4,1216,613.1,29.43,1204,613,32,5,64,1.26],
 [13.35,1205,613,29.3,1197,613,34,2,70,1.16],
 [13.95,1198,613.8,43,1182,648,43,21,76,10],
 // Cross the Ivlis under the arch, then catch the embers of the Tser camp.
 [14.9,1183,660,58,1169,675,16,18,76,22],
 [15.65,1171.2,675.5,22,1164,669.5,16.8,-19,69,3],
 [16.4,1164,669.5,17.1,1158.6,664.3,18.3,-13,70,1.3],
 [17,1159.2,665.05,17.5,1154,661.6,17.9,6,68,1.1],
 [17.12,1158.35,664.48,17.45,1153,661.2,17.5,7,72,1.1],
 [17.95,1151,660,18.3,1138,651,22,5,74,1.4],
 [18.7,1134,648,32,1092,633,43,-12,77,13],
 [19.9,1089,630,74,1047,605,30,-9,73,28],
 [20.9,1057,613,34,1047,605,30,-9,66,5.6],
 [22,1048,611.2,30,1047,605,29.7,-19,65,2.7],
 [22.9,1040,609,27,1032,597,28,12,72,2.5],
 [24,1015,589,61,980,575,35,18,77,24],
 [24.9,982,575,51,953,561,34,7,72,17],
 [25.95,959,565.1,37.22,943,554,44,-7,68,1.55],
 [26.8,950,559.42,39.6,940,553,47.5,9,69,1.17],
 [27.5,944,555.52,42.5,938,551,55.8,4,63,1.45],
 [28,941.25,553.86,45.55,937.2,550.8,55.4,-8,68,2],
 [28.45,938.53,551.97,53,935,548,66,-12,75,4],
 [28.8,936.48,550.15,62,932,543,72,9,77,4],
 [29.16,934.15,546.84,69,918,530,99,19,73,6],
 [29.65,928,534,107,914,490,164,9,74,29],
 // Bank through the barley, hold the mill in the crook of the turn.
 [31.15,838,414,234,789,389,191,-16,75,31],
 [32.15,791,390,204,772,389,199,-12,70,7],
 ...sweep(32.65,35.65,772,389,6.65,4.35,20,167,196.35,10,203,2.4,64,-28),
 [36.18,751,388,229,702,399,240,12,76,25],
 [37.4,665,402,216,600,413,226,11,77,25],
 [38.5,583,416,179,551,426,141,-15,75,23],
 [39.5,534,434,165,497,445,194,12,73,25],
 [40.3,515,444,223,497,445,199,7,64,22],
 [41.5,503,451,196,500,442,197,-19,61,8],
 [42.45,493,452,199,492,466,237,-18,72,9],
 [43.12,494,463,277,525,514,197,17,79,25],
 [44,515,493,223,544,525,99,16,73,27],
 [44.85,534,516,139,544,525,95,-10,66,18],
 [45.7,539,521,106,544,525,96,-14,71,2.4],
 [46.5,543.75,524.7,96.7,551,527,96,-11,72,1.3],
 [47.17,547.6,529.22,105.6,554,540,109,19,74,1.5],
 [47.8,554,545,124,578,604,226,21,78,24],
 [48.35,559,564,245,600,708,713,13,76,29],
 // Nose down the Ghakis couloir. Slip sideways along the temple forecourt.
 [50.3,598,681,875,671,840,1150,5,73,30],
 [52.7,648,788,1100,671,840,1170,9,64,22],
 [54,666,831,1175,671,840,1200,18,70,17],
 [55.3,677,851,1280,651,876,1001,22,74,20],
 [56.8,642,879,935,587,908,636,9,77,28],
 [58.8,600,890,699,587,908,637,-12,68,14],
 [59.55,592,900.6,644,587,909,630,-17,64,8],
 [60,588.5,903.5,625.9,587,910,631,-19,66,4.5],
 [60.75,583.5,904.6,622.7,581,908,630,-7,68,2.35],
 [61.4,579.3,900.8,650,564,893,674,19,72,15],
 [62.3,568,892,665,489,841,645,17,73,23],
 // A high crossing, then pitch down towards the surface of Luna.
 [64.4,477,801,693,409,734,468,-1,74,27],
 [65.8,419,758,536,409,734,470,-8,57],
 [67,408,749,467,409,734,463,-10,57],
 [68.1,398,746,432,384,737,431,21,69],
 [69.15,383,763,226,349,788,60,28,78,24],
 [70.2,369,782,65,349,788,52,-10,75,9],
 [71,358,786,54,340,789,53,-17,73,1.3],
 [72,349,788,53.05,337,785,53.5,-8,69,.9],
 [73.3,330,784,53.5,308,785,55,14,76,1.18],
 [74,307,782,66,273,759,217,12,78,9],
 [75.2,264,751,273,178,678,257,-10,76,25],
 [77.1,174,653,398,111,602,298,1,69,28],
 [78.65,124,612,314,111,602,296,-13,64,14],
 ...sweep(79.4,81.65,111,602,6.15,4.92,37,-110,291.5,7,294,1.65,69,27),
 [82.45,125,555,313,173,490,256,7,76,23],
 [83.9,169,490,285,193,460,223,-9,63,26],
 [84.9,185,474,222,193,460,220,-16,63,6],
 [85.64,190,469,216.43,193,460,216.5,-12,68,3.2],
 [86.35,195,465,216.56,194,460,217.2,14,70,3.1],
 [87.2,200,458,220,196,432,214,21,76,5.6],
 [88.1,195,429,246,173,361,197,7,77,23],
 [89,184,378,276,157,291,226,-6,72,24],
 [90.8,164,317,251,157,291,232,-8,62,24],
 [92,159,300,244,157,291,233,-9,66,17],
 [93.1,154,289,245,147,263,293,-17,67,18],
 [94.9,148,274,332,147,263,321,-17,59,16],
 [96,142,268,320,147,263,323,-20,61,9],
 [97.2,144,260,337,157,260,307,-25,67,22],
 // The islet and the eastern approach to Vallaki.
 [99.2,221,251,332,359,272,169,6,74,25],
 [100.8,302,258,198,359,272,169,9,76,23],
 [101.6,333,262,163.4,359,272,173,-4,69,1.2],
 [102.35,343,263,163.45,359,272,182,-12,65,1.16],
 [103,348,260,184,359,272,183,-15,56,4.2],
 [103.75,357,256,206,359,272,176,-22,66,8],
 [104.53,370,256,212,398,293,179,-12,72,18],
 [105.5,419,287,194,587,316,150,16,77,25],
 [106.5,471,304,193,617,316,150,7,76,24],
 [108.7,582,321,183,617,316,150,-7,68,29],
 [110,607,322,165,617,316,150,10,67,21],
 [111.3,620,315,167,638,300,152,19,67,24],
 [112.7,645,284,141,669,253,122,12,74,18],
 [113.68,656,263,121,682,233,121,11,73,1.7],
 [115,674,243,120.17,695,235,121,-13,70,1.07],
 [116.5,707,234,120.36,778,228,127,-18,76,1.15],
 [117.63,752,243,122.4,825,230,136,18,79,2.7],
 [118.4,798,227,149,890,171,308,24,76,22],
 // Northern snowpack, descent through cloud and a climbing arc of Ravenloft.
 [119,850,205,269,1030,90,1100,-6,72],
 [121.8,968,157,768,1030,90,1110,4,68,28],
 [124,1012,101,1082,1030,90,1142,12,58,17],
 [125.6,1038,86,1179,1058,110,1060,25,72,17],
 [127.7,1065,144,741,1085,241,465,9,74,27],
 [130.2,1092,295,509,1095,501,362,3,72,25],
 [132.8,1120,429,230,1095,501,355,13,67,26],
 [134.2,1127,480,264,1095,504,297,-10,63,21],
 [135,1121.32,501,207,1111,514,235,-18,70,12],
 [135.84,1118.26,511.94,196,1107,519,234,-24,74,9],
 [136.65,1110.15,521.63,237,1097,516,280,-21,71,7],
 [137.5,1098,524.3,296,1090,502,330,-14,67],
 [138.2,1085.8,519.5,344,1092,501,343,-17,61],
 [139,1081,507,394,1095,501,346,-23,62],
 [140.6,1082,492,416,1095,501,346,-21,64],
 [142,1090,485,431,1095,501,353,-16,66],
 [143.35,1097.8,482,445,1095,501,354,-4,65],
 [144,1098.8,481.8,446,1095,501,355,0,64]
]

// A shape-preserving velocity law. In particular a long, compressed transit
// must not lend its very large tangents to the much slower neighbouring orbit.
function through(values:number[],t:number){
  let j=0
  while(j<traverse.length-2&&traverse[j+1][0]<t)j++
  const step=(i:number)=>traverse[i+1][0]-traverse[i][0]
  const slope=(i:number)=>(values[i+1]-values[i])/step(i)
  const tangent=(i:number)=>{
    if(!i)return slope(0)
    if(i===values.length-1)return 0
    const a=slope(i-1),b=slope(i)
    return a*b<=0?0:2*a*b/(a+b)
  }
  const span=step(j),f=(t-traverse[j][0])/span
  return lerp(values[j],values[j+1],f*f*(3-2*f))+
    span*f*(1-f)*((1-f)*tangent(j)-f*tangent(j+1))
}

function planTraverse(){
  const n=lengths[13]*hz
  const channel=(values:number[],radius=.15)=>dampTrack(
    Array.from({length:n+1},(_,i)=>through(values,i/hz)),radius)
  const pan:number[]=[],pitch:number[]=[]
  for(const [,u,v,y,tu,tv,h] of traverse){
    const dx=X(tu)-X(u),dz=Z(tv)-Z(v)
    const head=Math.atan2(-dx,-dz)
    const previous=pan[pan.length-1]
    pan.push(pan.length?previous+wrap(head-previous):head)
    pitch.push(Math.atan2(h-y,Math.hypot(dx,dz)))
  }
  const x=channel(traverse.map(k=>X(k[1]))),z=channel(traverse.map(k=>Z(k[2])))
  const base=channel(traverse.map(k=>k[3]))
  const clearance=channel(traverse.map(k=>k[9]??43))
  // Check intermediate points as well: the drone can travel over 45 metres
  // in one rail sample during a speed ramp. Anticipate isolated rocky spurs.
  const floor=base.map((_,i)=>{
    const j=min(i+1,n),dx=x[j]-x[i],dz=z[j]-z[i]
    const count=max(1,Math.ceil(Math.hypot(dx,dz)/5))
    let floor=-1e6
    for(let k=0;k<count;k++)floor=max(floor,surface(x[i]+dx*k/count,z[i]+dz*k/count))
    return floor+clearance[i]
  })
  const raw=base.map((y,i)=>{
    const radius=hz*1.65
    for(let j=max(0,i-radius);j<=min(n,i+radius);j++){
      const dt=(i-j)/hz
      y=max(y,floor[j]-dt*dt*260)
    }
    return y
  })
  const y=dampTrack(raw,.17)
  const bank=channel(traverse.map(k=>k[7]),.27)
  const lens=channel(traverse.map(k=>k[8]),.31)
  const heading=channel(pan,.49),tilt=channel(pitch,.26)
  // Ease the exit from an orbit on both sides of the fastest turn.
  // Unwrapped headings make the bound independent of crossing north.
  const forward=heading.slice(),back=heading.slice(),limit=1.76/hz
  for(let i=1;i<=n;i++){
    forward[i]=T.MathUtils.clamp(heading[i],forward[i-1]-limit,forward[i-1]+limit)
    const j=n-i
    back[j]=T.MathUtils.clamp(heading[j],back[j+1]-limit,back[j+1]+limit)
  }
  const yaw=dampTrack(forward.map((angle,i)=>(angle+back[i])*.5),.09)
  return [x,y,z,tilt,yaw,bank,lens]
}
