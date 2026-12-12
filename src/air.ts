import * as T from 'three'
import {gradeAtlas,gradeWeights,gradeShader} from './grading'
import {cameraGlass,glassShader} from './lens'
import {solarDirection} from './journey'
import {hollows} from './hollows'
import type {Frame} from './geo'
export const presets:[string,string,number,number,number,number,number,number,number][]=[
 ['Barovie','Barovia',15.8,.52,.65,0,.33,0,0],
 ['Les brumes éternelles','The Endless Mist',8.4,1.88,.97,0,.22,0,0],
 ['Mélancolie d’automne','Autumn Melancholy',16.65,.4,.47,0,.24,0,0],
 ['La dernière lueur','The Last Light of Day',17.72,.45,.5,0,.38,0,0],
 ['Orage sur Ravenloft','Ravenloft Thunderstorm',16,.78,.99,.87,.94,.87,0],
 ['Vallée au clair de lune','Moonlit Valley',1.6,.6,.35,0,.15,0,0],
 ['Pluie de novembre','Cold November Rain',12.4,.85,.94,.53,.73,.11,0],
 ['Au cœur de l’hiver','The Dead of Winter',11,.82,.77,0,.47,0,.95],
 ['Au-dessus des nuages','Above the Clouds',10,.21,.33,0,.43,0,0],
 ['La forêt noire','The Black Forest',16.9,1.05,.93,.12,.17,0,0]]
export const weather={hour:15.8,fog:.52,clouds:.65,rain:0,wind:.33,lightning:0,snow:0}
export function preset(i:number){
 const [,,hour,fog,clouds,rain,wind,lightning,snow]=presets[i]
 Object.assign(weather,{hour,fog,clouds,rain,wind,lightning,snow})
}
export function flash(t:number,amount:number){
 const n=t%17.3,s=t%27.1
 return Math.min(1,amount*3)*(Math.exp(-n*12)+.48*Math.exp(-Math.abs(n-.32)*25)+.6*Math.exp(-Math.abs(s-5.8)*14))
}
export function day(h:number){return T.MathUtils.smoothstep(Math.sin((h-6)*Math.PI/12),-.19,.28)}
export const optics={ev:1,grading:1,shafts:1,blur:.25,drops:true,depth:0}
const vert=`varying vec2 at;
void main(){at=uv; gl_Position=vec4(position.xy,0.,1.);}`
const common=`varying vec2 at;
uniform highp sampler2D col,dep,sky,air,noiseMap,altitudes,shade;
uniform mat4 prev,shutterEnd,shadowView;
uniform bool cinematic;
uniform mat3 viewAxes;
uniform vec2 aperture;
uniform float drift,sunShadow,dawn;
uniform vec3 eye,sun;
uniform vec2 size,cell;
uniform float time,rain,wind,cloud,fog,flash,day,dusk,edge,ev,blur,snow,focus,drops,adaptive;
uniform int steps,beamSteps;
uniform float shafts;
float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float zAt(vec2 uv){return texture2D(dep,uv).r;}
float viewDepth(float z){return .16/((1.-z)+z*(.16/12500.));}
vec3 worldRay(vec2 uv){return viewAxes*vec3((uv*2.-1.)*aperture,-1.);}
vec3 pointAt(vec2 uv,float z){return eye+worldRay(uv)*viewDepth(z);}
float tex(vec3 p){
 vec3 l=floor(p); vec3 f=fract(p); f=f*f*(3.-2.*f);
 vec2 a=l.xy+f.xy+l.z*vec2(37.,17.);
 vec2 r=texture2D(noiseMap,(a+.5)/256.).rg;
 return mix(r.x,r.y,f.z);
}
vec3 fogColor(vec3 d){
 float s=pow(max(0.,dot(d,sun)),5.);
 vec3 skyc=mix(vec3(.021,.038,.071),vec3(.42,.542,.656),day);
 skyc=mix(skyc,vec3(.86,.518,.253),dawn*(.55+s*.39));
 skyc=mix(skyc,vec3(.74,.136,.049),dusk*(.56+s*.29));
 vec3 lit=skyc*(.92-.33*cloud-.18*rain+.16*s);
 lit+=vec3(.25,.189,.111)*s*day*(1.-rain)*(.94-.59*cloud);
 return lit*(1.+flash*2.)+flash*vec3(.27,.29,.41);
}
`
// March through slow valley inversions and low-level patches, with a second stratum at the castle.
const volume=common+`
void main(){
 float z=zAt(at);
 vec3 delta=worldRay(at)*viewDepth(z);
 float dist=min(length(delta),8500.);
 vec3 ray=normalize(delta);
 float optical=0.,light=0.,last=0.;
 float jitter=.5+.09*(hash(gl_FragCoord.xy)-.5);
 float shaft=0.;
 // Integrate in two domains. Local visibility needs a dense, fixed set of
 // samples even when the background is infinity. Otherwise a single distant
 // sample switches the entire sky beam on/off as the camera moves.
 if(shafts>.0001 && sunShadow>.0 && day>.001){
   float len=min(dist,153.);
   float ds=len/float(beamSteps);
   vec3 base=(shadowView*vec4(eye,1.)).xyz;
   vec3 grad=(shadowView*vec4(ray,0.)).xyz;
   for(int j=0;j<24;j++){
     if(j>=beamSteps)break;
     float travel=ds*(float(j)+.5+.55*(hash(gl_FragCoord.xy+float(j))-.5));
     vec3 sh=base+travel*grad;
     float valid=1.-smoothstep(.392,.493,max(abs(sh.x-.5),abs(sh.y-.5)));
     float sd=dot(texture2D(shade,clamp(sh.xy,0.,1.)),vec4(.99609375,.003890991,.000015199,.0000000596));
     float visible=smoothstep(sh.z-.00097,sh.z-.00013,sd);
     vec3 sampleAt=eye+ray*travel;
     vec3 windDrift=vec3(drift*28.,0.,drift*14.);
     float pool=tex(vec3(sampleAt.xz-sun.xz*sampleAt.y/max(.22,sun.y),7.8)*vec3(.024,.024,1.)+windDrift);
     float humidity=.52+.84*tex(sampleAt*.043+windDrift);
     float strata=mix(.28,1.08,smoothstep(.31,.77,pool));
     shaft+=visible*valid*humidity*strata*ds*exp(-travel*(.009+.008*fog))*.0128;
   }
 }

 float march=min(dist,4700.);
 float stepsF=float(steps);
 for(int i=0;i<32;i++){
   if(i>=steps)break;
   float t=(float(i)+1.)/stepsF;
   float end=march*t*(.24+.76*t);
   vec3 p=eye+ray*mix(last,end,.25+.5*jitter);
   vec3 q=p*vec3(.004,.012,.004)+vec3((time*.002+drift*56.25),0.,-.002*time);
   float n=tex(q)*.55+tex(q*2.35)*.27+tex(q*5.7)*.13+tex(q*15.3)*.05;
   float h=p.y+(n-.5)*140.;
   float low=1.-smoothstep(20.,245.,h);
   float layer=exp(-abs(h-221.)*.025);
   float vapour=smoothstep(.35,.76,n);
   float body=.000105+(.00043+vapour*.00142)*low+(.00018+vapour*.0026)*layer*cloud;
   body+=exp(-abs(h-65.)*.052)*vapour*.006;
   body+=smoothstep(970.,1380.,h)*vapour*cloud*.001;
   body+=.030*exp(-abs(h-206.)*.044)*smoothstep(.26,.64,n)*exp(-length(p.xz-vec2(2779.5,76.5))*.002);
   body+=.009*exp(-abs(h-189.)*.04)*smoothstep(.2,.64,n)*exp(-length(p.xz-vec2(3350.,578.))*.0055);
   vec3 field=texture2D(altitudes,p.xz/vec2(13056.,8364.)+.5).rgb;
   float relief=dot(field.rg,vec2(4080.,15.9375))-60.;
   float above=p.y-relief;
   // Thin streamers follow wet depressions, breaking in the breeze.
   float sheet=exp(-abs(above-6.+(n-.5)*17.)*.11)*smoothstep(.38,.69,n);
   body+=sheet*(.004+.011*field.b+.003*rain)*(1.-smoothstep(470.,880.,p.y));
   float ceiling=p.y+225.*(n-.5)-825.;
   body+=cloud*cloud*exp(-abs(ceiling)*.012)*smoothstep(.33,.72,n)*.009;
   // The stagnant air directly over the flooded meadows at Berez.
   float marsh=1.-smoothstep(66.,275.,length(p.xz-vec2(-1904.,280.5)));
   body+=marsh*(.007+.084*vapour)*exp(-abs(p.y-96.+(n-.5)*8.)*.26);
   // Wind-carved veils of spindrift, thicker alongside the relief.
   if(snow>.01){
     float eddy=tex(vec3(q.x*4.+drift*230.,q.y*2.,q.z*3.1-drift*130.));
     body+=snow*smoothstep(.34,.81,n*.4+eddy*.6)*(.0014+.016*exp(-abs(above-10.)*.031));
   }
   float wall=smoothstep(.84,1.,max(abs(p.x)/6450.,abs(p.z)/4150.));
   body+=wall*wall*(.003+n*.022);
   // Broad shafts travel through gaps in the cloud deck above the valley.
   vec2 path=p.xz-sun.xz*p.y/max(.215,sun.y);
   float clearing=tex(vec3(path*.00285+drift*vec2(23.,-31.),3.71));
   float sunBreak=smoothstep(.48,.82,clearing)*smoothstep(80.,315.,last);
   float depth=(end-last)*body*max(.025,fog);
   if(shafts>.001 && sunShadow>.0 && last<155.){
     // Sample the shadow cone in air, not just at the receiving surface.
     vec3 sh=(shadowView*vec4(p,1.)).xyz;
     float f=1.-smoothstep(.4,.5,max(abs(sh.x-.5),abs(sh.y-.5)));
     float sd=dot(texture2D(shade,clamp(sh.xy,0.,1.)),vec4(.99609375,.003890991,.000015199,.0000000596));
     float open=step(sh.z-.0004,sd);
     depth*=1.-f*(1.-open)*.28*min(shafts,1.);
   }
   float sunlit=shafts*sunBreak*day*(1.-rain*.91)*(.28+.73*pow(max(0.,dot(ray,sun)),6.));
   light+=depth*(.44+n*.87+max(ray.y,0.)*.12+sunlit);
   optical+=depth;
   last=end;
 }
 // Distant suspended moisture and a denser supernatural boundary.
 optical+=max(0.,dist-march)*.00046*fog;
 float opacity=1.-exp(-optical-dist*(.000065+rain*.00022)-edge*edge*5.);
 gl_FragColor=vec4(opacity,mix(.92,light/max(optical,.0001),smoothstep(.05,.4,optical)),shaft,0.09*log(1.+dist));
}
`
const combine=common+gradeShader+glassShader+`
float zmetres(vec2 uv){ return viewDepth(zAt(uv)); }
vec3 cloudSky(vec3 d){
 // Ray directions are independent of depth, longitude wraps and the pole
 // converges to the same value no matter which direction the camera faces.
 float tilt=asin(clamp(d.y,-1.,1.));
 float turn=atan(d.z,abs(d.x)<1e-7?1e-7:d.x)/6.28318530718;
 vec2 uv=vec2(turn+.675+drift, .5+tilt/3.14159265359);
 float n=textureLod(sky,uv,0.).r;
 // Small wind shear at the lower edge of the storm, with no projected
 // noise discontinuity along the longitude cut.
 vec3 p=d*vec3(6.,15.,6.)+vec3(drift*56.25,0.,drift*25.);
 float wisps=tex(p)*.61+tex(p*2.83)*.26+tex(p*8.15)*.13;
 float s=max(0.,dot(d,sun));
 // At low altitude the distant ridge and the adjacent cloud bank are
 // behind the same veil. Do not cut white silhouettes out of a dark sky.
 float valley=1.-smoothstep(305.,930.,eye.y);
 float haze=smoothstep(-.032,.21+.17*valley,tilt);
 float shelf=smoothstep(.33,.78,wisps+.12*cloud-.14*tilt);
 n=clamp(n+.12*(wisps-.49)-shelf*cloud*.125,.05,1.);
 float k=.024+pow(n,2.95)*3.58;
 vec3 tint=mix(vec3(.29,.40,.56),vec3(.91,.97,1.02),n)*(.96-.45*cloud-.39*rain);
 tint=mix(vec3(.014,.028,.064),tint,day);
 float fire=dusk*(1.-.67*rain);
 vec3 sunColor=mix(vec3(1.,.806,.555),vec3(1.,.46,.158),dawn);
 sunColor=mix(sunColor,vec3(1.,.174,.043),fire);
 float firelight=clamp(.24+.78*exp(-abs(d.y-.12)*2.65)+.36*pow(s,9.),0.,1.);
 tint=mix(tint,vec3(1.13,.602,.263)*(.59+.61*n),firelight*dawn*.86);
 tint=mix(tint,mix(vec3(.35,.15,.23),vec3(1.35,.248,.082),firelight)*(.62+.52*n),fire*.82);

 float light=day*(1.-rain*.84)*(1.-shelf*.84);
 float opening=smoothstep(.18,.67,n)*light;
 float aureole=.51*pow(s,19.)+.64*pow(s,105.)+.9*pow(s,540.);
 vec3 skyCol=tint*k*.80+sunColor*(.14*fire+.06*dawn+(.46+.83*fire+.59*dawn)*opening*aureole*(1.38-.88*cloud));
 skyCol+=mix(vec3(.76,.87,1.),sunColor,day)*smoothstep(.99991,.999983,s)*mix(.53,opening*.65,day);
 skyCol=skyCol*(1.+flash*2.)+vec3(.64,.73,1.)*flash*(.26+1.3*wisps);
 return mix(fogColor(d),skyCol,haze);
}
void main(){
 vec4 lens=lensField(at);
 vec2 uv=clamp(at+lens.xy,vec2(.0001),vec2(.9999));
 float z=zAt(uv);
 vec3 p=pointAt(uv,z),d=normalize(worldRay(uv));
 float dist=min(length(p-eye),8500.);
 bool beyond=z>=1.;
 vec4 old=prev*vec4(p,1.);
 // A circular shutter limit keeps the streak along the projected motion
 // vector, including around the roll axis. Soften the limit on close passes.
 vec2 endUV=uv;
 if(cinematic){
   vec4 nextClip=shutterEnd*vec4(p,1.);
   if(nextClip.w>.001)endUV=nextClip.xy/nextClip.w*.5+.5;
 }
 vec2 flow=old.w>.001 ? (endUV-(old.xy/old.w*.5+.5))*size*blur : vec2(0.);
 float limit=max(8.,size.y*.038);
 vec2 vel=flow*inversesqrt(1.+dot(flow,flow)/(limit*limit))/size;
 vec2 px=1./size;
 vec3 rgb=texture2D(col,uv).rgb;
 float dz=zmetres(uv);
 float coc=focus*abs(clamp((dz-32.)/max(8.,dz),-1.,1.));
 if(!beyond && (dot(vel*size,vel*size)>.24 || focus>.01)){
    float accepted=1.;
    // Interleave exposure samples along long streaks. Reject the opposite
    // side of a depth break so dark branches do not bleed across the sky.
    float jitter=(hash(gl_FragCoord.xy)-.5)*.064*smoothstep(4.,15.,length(vel*size));
    for(int i=0;i<12;i++){
      float a=float(i)*2.3999;
      float dt=(float(i)-5.5)/12.+jitter;
      vec2 tap=clamp(uv+vel*dt+vec2(sin(a),cos(a))*coc*px*5.,px*.5,1.-px*.5);
      float w=(1.-smoothstep(.14,.46,abs(zmetres(tap)-dz)/max(.4,dz)))*(1.-.72*dt*dt);
      rgb+=texture2D(col,tap).rgb*w;
      accepted+=w;
    }
    rgb/=accepted;
 }
 if(beyond){
   rgb=cloudSky(d)+rgb;
 } else{
    float ao=0.;
    float rad=clamp(size.y*.14/dz,1.35,18.);
    for(int i=0;i<6;i++){
      float a=float(i)*2.39996;
      vec2 off=vec2(cos(a),sin(a))*px*rad*(.45+.32*float(i));
      float delta=dz-zmetres(uv+off);
      ao+=smoothstep(.01,.27,delta)*(1.-smoothstep(.56,3.8,delta));
    }
    float shadow=tex(vec3((p.xz-sun.xz*p.y)*.0035+vec2(43.75,-25.)*drift,6.61));
    rgb*= (1.-.112*ao)*(.58+smoothstep(.28,.725,shadow)*.83);
    rgb+=rgb*vec3(.31,.175,.038)*smoothstep(.55,.81,shadow)*day;
    rgb*=1.-rain*.18;
    rgb+=snow*smoothstep(.05,.8,normalize(cross(dFdx(p),dFdy(p))).y)*.38*day;
 }
 // Depth-aware reconstruction keeps tree needles and rooflines legible.
 vec2 base=floor(uv/cell-.5)*cell+.5*cell;
 vec4 haze=vec4(0.);
 float target=.09*log(1.+dist);
 for(int i=0;i<4;i++){
    vec2 q=base+vec2(float(i%2),float(i/2))*cell;
    vec4 a=texture2D(air,q);
    vec2 s=1.-abs((uv-q)/cell);
    float w=(max(0.,s.x*s.y)+.001)/(1.+abs(a.a-target)*120.);
    haze+=vec4(a.xyz,1.)*w;
 }
 haze.xyz/=max(.00001,haze.w);
 haze.x=mix(haze.x,1.-exp(-(.00053+.00014*rain)*dist*fog),.19);
 float veil=(1.-smoothstep(305.,930.,eye.y))*smoothstep(.06,.68,fog);
 if(beyond) haze.x*=1.-smoothstep(-.076+.092*veil,.185+.19*veil,d.y)*.994;
 float phase=pow(max(0.,dot(sun,d)),7.);
 float scatter=shafts*day*(1.-.78*rain)*sunShadow*(.53*phase+.073)*min(fog*1.61,1.3);
 scatter*=1.-.41*smoothstep(78.,245.,eye.y)-.59*smoothstep(385.,680.,eye.y);
 vec3 beamColor=mix(vec3(.87,.721,.507),vec3(1.24,.64,.19),dawn);
 beamColor=mix(beamColor,vec3(1.17,.239,.074),dusk);
 scatter*=1.+.93*dawn+.62*dusk;

 vec3 scatterCol=fogColor(d)*haze.y;
 if(!beyond&&dist>650.){
   float farMist=smoothstep(650.,3100.,dist)*smoothstep(.32,.98,haze.x);
   float cover=smoothstep(.04,.33,d.y)*farMist;
   vec3 zenith=cloudSky(d);
   scatterCol=mix(scatterCol,min(zenith,scatterCol),.83*cover);
   scatterCol*=1.-.24*farMist;
 }
 rgb=mix(rgb,scatterCol,clamp(haze.x,0.,1.));
 rgb+=beamColor*scatter*haze.z*(1.-.67*haze.x);
 rgb=mix(rgb,fogColor(d),edge*edge*.94);
 // Subtle bloom only from emissive warm sources.
 vec3 bloom=vec3(0.);
 for(int i=0;i<6;i++){
   float a=float(i)*2.4;
   vec3 tap=texture2D(col,at+px*(1.+float(i))*vec2(cos(a),sin(a))).rgb;
   bloom+=max(tap-vec3(.77,.54,.32),vec3(0.))*.035;
 }
 rgb=(rgb+bloom*1.84)*ev*adaptive;
 float brightness=dot(rgb,vec3(.22,.67,.11));
 vec3 warm=vec3(1.09,1.017,.931);
 vec3 cool=vec3(.91,1.017,1.116);
 rgb*=mix(cool,warm,smoothstep(.026,.38,brightness)*day);
 rgb+=vec3(.0044,.006,.0072)*(1.-smoothstep(.0,.16,brightness))*day;
 rgb=max(rgb,vec3(0.));
 rgb=(rgb*(2.51*rgb+.03))/(rgb*(2.43*rgb+.59)+.14);
 rgb=pow(max(vec3(.00001),rgb),vec3(.4545));
 float luma=dot(rgb,vec3(.26,.65,.09));
 rgb=mix(vec3(luma),rgb,.89);
 rgb=smoothstep(vec3(-.055),vec3(1.075),rgb)*vec3(.974,.991,.996)+vec3(.018,.022,.029)*(1.-luma);
 rgb=localGrade(rgb);
 rgb+=lens.z*vec3(.87,.92,1.)*(.29+.18*day)/(1.+flash*.82);
 rgb=mix(rgb,vec3(.138,.083,.045)+.105*rgb,clamp(lens.w*.79,0.,.81));
 float vig=dot(at-.5,at-.5);
 rgb*=1.-vig*.46;
 rgb+=(hash(gl_FragCoord.xy+fract(time)*53.)-.5)*.012;
 gl_FragColor=vec4(rgb,1.);
}
`
export function createAir(renderer:T.WebGLRenderer,scene:T.Scene){
 const hasHalf=renderer.extensions.has('EXT_color_buffer_float')
 const rt=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),type:hasHalf?T.HalfFloatType:T.UnsignedByteType})
 const vt=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
 const filtered=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
 const depthPass=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
 const plane=new T.PlaneGeometry(2,2),screen=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const hemi=new T.HemisphereLight(0xdce9f2,0x6f695b,1.35)
 const key=new T.DirectionalLight(0xffedcd,1)
 key.shadow.mapSize.setScalar(2048)
 key.shadow.bias=-.0002;key.shadow.normalBias=.072
 key.castShadow=true
 key.shadow.camera.near=8;key.shadow.camera.far=1080
 scene.add(hemi,key,key.target)
 const img=new T.TextureLoader().load('./sky.webp')
 img.wrapS=T.RepeatWrapping
 const data=new Uint8Array(256*256*2)
 let seed=11
 for(let i=0;i<data.length;i+=2){seed=Math.imul(seed,1664525)+1013904223|0;data[i]=seed>>>24}
 for(let i=0;i<data.length;i+=2)data[i+1]=data[(((i/2+37)&255)+256*(((i>>9)+17)&255))*2]
 const nm=new T.DataTexture(data,256,256,T.RGFormat)
 nm.minFilter=nm.magFilter=T.LinearFilter;nm.wrapS=nm.wrapT=T.RepeatWrapping;nm.needsUpdate=true
 const wetGlass=cameraGlass()
 const u:Record<string,{value:any}>={dawn:{value:0},glass:{value:new T.Vector4()},zone:{value:new Float32Array(7)},looks:{value:gradeAtlas()},beamSteps:{value:12}}
 for(const [k,v] of Object.entries({sky:img,noiseMap:nm,altitudes:hollows(),col:rt.texture,dep:rt.depthTexture,air:vt.texture,shade:null,shadowView:key.shadow.matrix,viewAxes:new T.Matrix3(),aperture:new T.Vector2(),drift:0,sunShadow:0,prev:new T.Matrix4(),shutterEnd:new T.Matrix4(),cinematic:false,eye:new T.Vector3(),sun:new T.Vector3(),size:new T.Vector2(),cell:new T.Vector2(),...weather,...optics,edge:0,time:0,flash:0,steps:14,day:1,dusk:0,cloud:0,adaptive:1,focus:0}))u[k]={value:v}
 const pass=(source:string)=>new T.Mesh(plane,new T.ShaderMaterial({vertexShader:vert,fragmentShader:source,depthTest:false,depthWrite:false,uniforms:u}))
 const march=pass(volume),compose=pass(combine)
 // Resolve silhouettes in display space. This pass only looks at the current
 // frame, so seeking, entering a room or rolling cannot leave a history trail.
 const resolved=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
 u.displayImage={value:resolved.texture}
 const finish=pass(`
 varying vec2 at;
 uniform sampler2D displayImage;
 uniform vec2 size;
 float baroviaLuma(vec3 c){return dot(c,vec3(.27,.65,.08));}
 void main(){
    vec2 px=1./size;
    vec3 base=texture2D(displayImage,at).rgb;
    float m=baroviaLuma(base);
    vec3 nw=texture2D(displayImage,at+px*vec2(-.84,.84)).rgb;
    vec3 ne=texture2D(displayImage,at+px*vec2(.84,.84)).rgb;
    vec3 sw=texture2D(displayImage,at+px*vec2(-.84,-.84)).rgb;
    vec3 se=texture2D(displayImage,at+px*vec2(.84,-.84)).rgb;
    vec4 values=vec4(baroviaLuma(nw),baroviaLuma(ne),baroviaLuma(sw),baroviaLuma(se));
    float low=min(m,min(min(values.x,values.y),min(values.z,values.w)));
    float high=max(m,max(max(values.x,values.y),max(values.z,values.w)));
    float range=high-low;
    vec3 mean=(nw+ne+sw+se)*.25;
    float strength=smoothstep(.04,.084+.14*high,range);
    vec3 detail=clamp(base-mean,vec3(-.052),vec3(.052));
    vec3 result=base+.23*detail;
    if(strength>.001){
      vec2 grad=vec2(dot(values,vec4(-1.,1.,-1.,1.)),dot(values,vec4(1.,1.,-1.,-1.)));
      vec2 axis=vec2(-grad.y,grad.x)/max(.001,length(grad));
      vec2 along=axis*px;
      vec3 nearTap=(texture2D(displayImage,at+.47*along).rgb+texture2D(displayImage,at-.47*along).rgb)*.5;
      vec3 farTap=(texture2D(displayImage,at+1.32*along).rgb+texture2D(displayImage,at-1.32*along).rgb)*.5;
      vec3 edge=mix(nearTap,farTap,.33);
      float y=baroviaLuma(edge);
      if(y<low||y>high)edge=nearTap;
      float isolated=smoothstep(.36,.86,abs(baroviaLuma(mean)-m)/max(.01,range));
      edge=mix(edge,mean,.28*isolated);
      result=mix(result,edge,.86*strength);
    }
    gl_FragColor=vec4(result,1.);
 }`)
 const filter=pass(common+`
 void main(){
   vec4 center=texture2D(air,at);
   vec3 color=vec3(0.);
   float total=0.;
   for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){
     vec2 o=vec2(float(x),float(y));
     vec4 tap=texture2D(air,at+cell*o);
     float k=abs(tap.a-center.a)*57.;
     float weight=(1.-.235*dot(o,o))/(1.+k*k);
     color+=weight*tap.xyz;
     total+=weight;
   }
   gl_FragColor=vec4(color/total,center.a);
 }`)
 const encodeDepth=pass(common+`
 void main(){
   float z=clamp(log2(viewDepth(zAt(at))/.16)/16.26,0.,1.);
   float q=floor(z*65535.+.5);
   gl_FragColor=vec4(floor(q/256.),mod(q,256.),0.,255.)/255.;
 }`)
 const extractDepth=()=>{
    const w=rt.width,h=rt.height
    depthPass.setSize(w,h)
    renderer.setRenderTarget(depthPass);renderer.render(encodeDepth,screen)
    const raw=new Uint8Array(w*h*4)
    renderer.readRenderTargetPixels(depthPass,0,0,w,h,raw);renderer.setRenderTarget(null)
    return raw
 }
 const pv=new T.Matrix4()
 let first=true
 function render(f:Frame,alt:number,still=false,shutter?:[T.Matrix4,T.Matrix4]){
   const {camera:cam,quality:q}=f
   renderer.getDrawingBufferSize(u.size.value)
   const {x:w,y:h}=u.size.value,div=[5,4,3,2,2][q]
   rt.setSize(w,h)
   vt.setSize(Math.ceil(w/div),Math.ceil(h/div))
   filtered.setSize(vt.width,vt.height)
   u.cell.value.set(1/vt.width,1/vt.height)
   const light=day(f.hour)
   const warm=(1-.92*f.rain)*(1-.88*f.snow)
   const dusk=T.MathUtils.smoothstep(f.hour,16.75,18.16)*(1-T.MathUtils.smoothstep(f.hour,18.37,19.36))*warm
   const dawn=T.MathUtils.smoothstep(f.hour,5.51,6.83)*(1-T.MathUtils.smoothstep(f.hour,7,9.43))*warm
   const sun:T.Vector3=u.sun.value
   const drift=(f.windTime??f.time*f.wind)*.00016
   u.drift.value=drift
   solarDirection(sun,f.hour,f.windTime??f.time*f.wind)
   u.glass.value.copy(wetGlass(f,optics.drops))
   key.position.copy(cam.position).addScaledVector(sun,500)
   const span=q>2?180:125
   key.target.position.copy(cam.position)
   key.target.position.y-=Math.min(alt*.55,70)
   // Snap the light camera in light space to keep sub-texel shifts from
   // making the same branches shimmer across successive movie frames.
   const ax=new T.Vector3(sun.z,0,-sun.x).normalize()
   const ay=new T.Vector3().crossVectors(sun,ax)
   const grid=span*2/2048
   for(const axis of [ax,ay]){
      const offset=axis.dot(key.target.position)
      const delta=Math.round(offset/grid)*grid-offset
      key.target.position.addScaledVector(axis,delta)
      key.position.addScaledVector(axis,delta)
   }
   const sc=key.shadow.camera
   if(sc.right!==span){Object.assign(sc,{left:-span,right:span,top:span,bottom:-span});sc.updateProjectionMatrix()}
   renderer.shadowMap.enabled=q>0
   renderer.shadowMap.type=T.PCFSoftShadowMap
   key.intensity=(.21+light*(3.46-1.62*f.clouds))*(1.-f.rain*.48)+f.flash*4.4
   key.color.set(0x9bb7df).lerp(new T.Color(0xffdeb6),light).lerp(new T.Color(0xffb05b),dawn).lerp(new T.Color(0xff5426),dusk).lerp(new T.Color(0xd3e0ff),Math.max(f.rain,f.snow)*.85)
   key.intensity*=1+.59*dawn+1.23*dusk
   hemi.intensity=(.27+light*(1.97-.48*f.clouds))*(1.-f.rain*.19)+f.flash*2.
   hemi.color.set(0x8db1db).lerp(new T.Color(0xd3e5ff),light).lerp(new T.Color(0xffcf9a),dawn*.63).lerp(new T.Color(0xffad8a),dusk*.43)
   gradeWeights(cam.position,u.zone.value)
   hemi.intensity+=.38*dusk
   const params={beamSteps:[5,9,13,18,24][q],grading:optics.grading,shafts:optics.shafts,wind:f.wind,rain:f.rain,time:f.time,flash:f.flash,day:light,dusk,edge:f.mist,
     dawn,fog:f.fog,cloud:f.clouds,snow:f.snow,steps:[6,10,14,20,30][q],ev:optics.ev,
     // At the default 25% slider, expose 75–90% of a 60 Hz film frame.
     cinematic:!!shutter,blur:still&&!shutter?0:optics.blur*(shutter?3+.6*T.MathUtils.smoothstep(f.speed,18,105):Math.min(2.4,1.+f.speed*.0027)),focus:optics.depth,drops:+optics.drops}
   for(const [k,v] of Object.entries(params))u[k].value=v
   const aim=1.03+.23*(1.-T.MathUtils.smoothstep(alt,2,22))
   u.adaptive.value=still?aim:T.MathUtils.damp(u.adaptive.value,aim,1.1,f.dt)
   cam.updateMatrixWorld()
   pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
   u.viewAxes.value.setFromMatrix4(cam.matrixWorld)
   u.aperture.value.set(1/cam.projectionMatrix.elements[0],1/cam.projectionMatrix.elements[5])
   u.eye.value.copy(cam.position)
   if(first||still){u.prev.value.copy(pv);first=false}
   if(shutter){u.prev.value.copy(shutter[0]);u.shutterEnd.value.copy(shutter[1])}
   renderer.setClearColor(0,1)
   renderer.setRenderTarget(rt);renderer.render(scene,cam)
   u.shade.value=q&&key.shadow.map?key.shadow.map.texture:null
   u.sunShadow.value=u.shade.value?1:0
   renderer.setRenderTarget(vt);renderer.render(march,screen)
   u.air.value=vt.texture
   renderer.setRenderTarget(filtered);renderer.render(filter,screen)
   u.air.value=filtered.texture
   const finalAA=q>=2
   if(finalAA)resolved.setSize(w,h)
   renderer.setRenderTarget(finalAA?resolved:null);renderer.render(compose,screen)
   if(finalAA){renderer.setRenderTarget(null);renderer.render(finish,screen)}
   u.prev.value.copy(pv)
 }
 return Object.assign(render,{extractDepth})
}
