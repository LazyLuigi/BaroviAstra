import {U,V} from './geo'
import {terrainChart} from './atlas'
import {encounters,places,placeNames,routeNames,chapters} from './director'
import {durations,frameCount,playbackTime} from './timing'
import {presets} from './air'
import {surface} from './land'
import {treeBands} from './woods'
import {defaultKeys} from './pilot'
import {Vector3} from 'three'
import {filmFormats,exportFilm,type FilmFormat} from './cinema-export'
const grandTour=13
const paths:Record<string,string>={
 star:'M12 2.5l2.9 6.1 6.7.9-4.9 4.7 1.2 6.7-5.9-3.2-5.9 3.2 1.2-6.7-4.9-4.7 6.7-.9Z',
 play:'M6 4v16l13-8Z',pause:'M8 5v14m8-14v14',
 more:'M3 6h18M3 12h18M3 18h18',
 save:'M4 14v6h16v-6M12 3v12m-5-5 5 5 5-5',
 camera:'M3 7h5l2-3h4l2 3h5v13H3Z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
 sound:'M3 10v4h4l5 4V6l-5 4H3m13-2q3 4 0 8m3-11q6 7 0 14',
 mute:'M3 10v4h4l5 4V6l-5 4H3m13 0 5 5m0-5-5 5',
 map:'M2 5l6-2 8 3 6-2v15l-6 2-8-3-6 2Zm6-2v15m8-12v15',
 full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 shrink:'M3 8h5V3m8 0v5h5m0 8h-5v5m-8 0v-5H3',
 close:'M5 5l14 14m0-14L5 19',reticle:'M12 2l8 19-8-5-8 5Z',
 fly:'M12 21V10m-9 5L12 3l9 12-9-5-9 5Z',
 settings:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8M7 4h4v4H7ZM13 10h4v4h-4ZM9 16h4v4H9Z',
 eye:'M2 12Q12-2 22 12 12 26 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M3 3l18 18'
}
const icon=(id:string)=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[id]+'"/></svg>'
const clock=(s:number)=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
const fancy=(name:string)=>'<i class="rule"></i>'+name+'<i class="rule"></i>'
const root=document.querySelector<HTMLElement>('#ui')!
export function interfaceFor(a:any){
 const {pilot:p,sound,frame:f,weather:w,state:s,optics:o}=a
 const opt=p.settings,levels=sound.levels
 const tr=(fr:string,en:string)=>s.lang?en:fr
 const name=(row:any[])=>row[s.lang]
 let scenes=false,selected=0,point:number[]|null=null,tab=0,changing='',began=0,started=false
 const direction=new Vector3()
 const vars={w,o,s,f,opt,levels,p}
 const local='barovia.controls.1'
 const levelsLabel=()=>s.lang?['Low','Medium','High','Ultra','Cinematic']:['Basse','Moyenne','Haute','Ultra','Cinéma']
 const settingsSchema=[
   [s,'qualityChoice',0,5],[s,'goal',0,1],[s,'fov',35,105],
   [opt,'inputMode',0,2],[opt,'rate',.1,3],[opt,'curve',.5,2],[opt,'tilt',0,60]
 ] as const
 try{
  const prefs=JSON.parse(localStorage.getItem(local)||'{}')
  if(prefs.lang===0||prefs.lang===1)s.lang=prefs.lang
  document.documentElement.lang=s.lang?'en':'fr'
  for(const [obj,k,lo,hi] of settingsSchema){
    const value=prefs.flight?.[k]
    if(Number.isFinite(value)&&value>=lo&&value<=hi&&
      (!['qualityChoice','goal','inputMode'].includes(k)||Number.isInteger(value)))obj[k]=value
  }
  if(typeof prefs.flight?.dynamic==='boolean')s.dynamic=prefs.flight.dynamic
  for(const k of ['invertPitch','invertThrottle','assist']){
    if(typeof prefs.flight?.[k]==='boolean')opt[k]=prefs.flight[k]
  }
  if(Number.isInteger(prefs.treeRange)&&prefs.treeRange>=0&&prefs.treeRange<=treeBands.length)f.treeRange=prefs.treeRange
  for(const [k,max] of [['grading',1.5],['shafts',2],['blur',1]] as const){
    const value=prefs.image?.[k]
    if(Number.isFinite(value)&&value>=0&&value<=max)o[k]=value
  }
  if(typeof prefs.image?.drops==='boolean')o.drops=prefs.image.drops
  Object.assign(p.bindings,prefs.keys||{})
  if(prefs.levels)Object.assign(levels,prefs.levels)
 }catch{}
 const physical: Record<string,string> = {}
 const legends: Record<string,string> = {KeyW:'Z',KeyA:'Q',KeyQ:'A',KeyZ:'W'}
 const keyboard = (navigator as any).keyboard
 keyboard?.getLayoutMap?.().then((map:Map<string,string>)=>{
   for(const [code,key] of map)if(key.length===1) physical[code]=key.toUpperCase()
   if(s.dialog==='settings'&&tab===4)redraw()
 }).catch(()=>{})
 const keyName=(code:string)=>physical[code]||(!s.lang?legends[code]:'')||code.replace('Key','')
 const save=()=>{
   const flight={...Object.fromEntries(settingsSchema.map(([obj,key])=>[key,obj[key]])),
     dynamic:s.dynamic,invertThrottle:opt.invertThrottle,invertPitch:opt.invertPitch,assist:opt.assist}
   const prefs={lang:s.lang,keys:p.bindings,levels,flight,treeRange:f.treeRange,
     image:{grading:o.grading,shafts:o.shafts,blur:o.blur,drops:o.drops}}
   try{localStorage.setItem(local,JSON.stringify(prefs))}catch{}
 }
 function btn(cmd:string,label:string,id='',show=true,cl=''){
   return '<button class="'+cl+'" data-act="'+cmd+'" title="'+label+'" aria-label="'+label+'">'+(id?icon(id):'')+(show?label:'')+'</button>'
 }
 const ic=(cmd:string,label:string,id:string)=>btn(cmd,label,id,false)
 function panel(title:string,html:string,style=''){
   return '<div class="layer"><section class="panel '+style+'" role="dialog" aria-modal="true" aria-label="'+title+'"><h2>'+title+'</h2>'+ic('close',tr('Fermer','Close'),'close').replace('class=""','class="close"')+html+'</section></div>'
 }
 const val=(path:string)=>{let [group,k]=path.split('.');return vars[group][k]}
 function format(k:string,v:number){
   if(k==='w.hour')return clock(v*60)
   if(['s.fov','opt.tilt'].includes(k))return Math.round(v)+'°'
   if(k==='opt.cruise')return Math.round(v*3.6)+' km/h'
   if(['opt.rate','opt.curve'].includes(k))return v.toFixed(2)
   return Math.round(v*100)+' %'
 }
 function slider(path:string,fr:string,en:string,min=0,max=1,step=.01){
   const v=val(path),label=tr(fr,en)
   return '<label class="row">'+label+'<span class="spaced"><input type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+v+'" data-path="'+path+'"><span class="val">'+format(path,v)+'</span></span></label>'
 }
 function flag(path:string,fr:string,en:string){
   return '<label class="row">'+tr(fr,en)+'<input type="checkbox" data-path="'+path+'" '+(val(path)?'checked':'')+'></label>'
 }
 function list(k:string,fr:string,en:string,opts:string[]){
   return '<label class="row">'+tr(fr,en)+'<select data-path="'+k+'">'+opts.map((t,i)=>'<option value="'+i+'" '+(i===val(k)?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'
 }
 function specs(){
   const automatic=s.qualityChoice===0
   const target=automatic||s.dynamic?list('s.goal','Fluidité cible','Target frame rate',
     ['30 '+tr('images/s','fps'),'60 '+tr('images/s','fps')]):''
   return list('s.qualityChoice','Qualité','Quality',['Auto',...levelsLabel()])+
     (automatic?'<div class="budget"><span>'+tr('Niveau actif','Active preset')+'</span><b>'+levelsLabel()[f.quality]+'</b>'+
     '<span>'+(s.report.ms?(s.report.fps||'&lt;1')+' '+tr('i/s','fps'):tr('Mesure en cours','Measuring'))+'</span></div>':'')+target
 }
 function stickLegend(){
   const diagram=(first:boolean)=>'<div><strong>'+ (first?tr('Gauche','Left'):tr('Droite','Right')) +'</strong>'+
      '<div class="channels"><span class="stickplot"><i id="'+(first?'leftDot':'rightDot')+'"></i></span>'+
      '<div><span>↕　'+(first?tr('Gaz','Throttle'):tr('Tangage','Pitch'))+'</span>'+
      '<span>↔　'+(first?tr('Lacet','Yaw'):tr('Roulis','Roll'))+'</span></div></div></div>'
   return '<div class="transmitter">'+diagram(true)+diagram(false)+'</div><p class="rx" id="padStatus"></p>'
 }
 function updateSticks(){
   const input=p.previewChannels()
   const status=root.querySelector<HTMLElement>('#padStatus')
   if(!status)return
   const throttle=input?Math.round(input.throttle*100):0
   const label=input?tr('Manette détectée · Gaz ','Connected · Throttle ')+throttle+' %':
    tr('Bouge les manches pour tester la manette.','Move the sticks to test your controller.')
   if(status.textContent!==label)status.textContent=label
   const position=(id:string,x:number,y:number)=>{
     const dot=root.querySelector<HTMLElement>(id)!
     dot.style.left=(50+38*x)+'%';dot.style.top=(50-38*y)+'%'
     dot.classList.toggle('live',!!input)
   }
   position('#leftDot',input?.yaw??0,input?2*input.throttle-1:0)
   position('#rightDot',input?.roll??0,input?.pitch??0)
 }
 function flightOptions(){
    const switcher=flag('p.acro','Acro FPV · Mode 2','Acro FPV · Mode 2')
    const assisted=slider('opt.cruise','Vitesse de croisière','Cruising speed',1,41.7,.1)+
      slider('opt.stabilization','Stabilisation','Stabilization')+flag('opt.follow','Suivi du terrain','Terrain following')+
      flag('opt.avoid','Évitement des obstacles','Obstacle avoidance')
    const fpv=stickLegend()+list('opt.inputMode','Commande','Controller',s.lang?
      ['Gamepad','RC · Mode 2','USB · AETR']:['Manette','Radio · Mode 2','USB · AETR'])+
      slider('s.fov','Angle de vue','Field of view',35,105,1)+slider('opt.tilt','Inclinaison caméra','Camera tilt',0,60,1)+
      slider('opt.rate','Vitesse angulaire','Rotation rate',.1,3)+slider('opt.curve','Courbe des gaz','Throttle curve',.5,2)+
      flag('opt.invertThrottle','Inverser les gaz','Reverse throttle')+flag('opt.invertPitch','Inverser le tangage','Reverse pitch')+
      flag('opt.assist','Assistance au vol','Flight assist')+
      '<p class="rx">'+tr('Le manche gauche revient au point de vol stationnaire sur une manette à ressort. En mode radio, il couvre toute la plage des gaz.','A spring-loaded gamepad hovers at centre. Radio mode maps the entire throttle travel.')+'</p>'
    return switcher+(p.acro?fpv:assisted)
 }
 function settings(){
   const tabs=[tr('Météo','Weather'),tr('Image','Video'),tr('Vol','Flight'),tr('Son','Sound'),tr('Touches','Keys')]
   const scripted=s.mode==='tour'&&(s.id===0||s.id===grandTour)
   const weatherSwitch=scripted?flag('s.directed','Météo du voyage','Journey weather'):''
   const report='<p class="rx">'+clock(Math.round(f.hour*60))+'　·　'+tr('Pluie ','Rain ')+Math.round(f.rain*100)+' %　·　'+tr('Neige ','Snow ')+Math.round(f.snow*100)+' %</p>'+
     '<p class="rx">'+tr('La lumière et le temps suivent le vol. Désactive cette option pour régler la météo à la main.','Light and weather follow your flight. Turn this off for manual weather controls.')+'</p>'
   const inputs=[
    weatherSwitch+(scripted&&s.directed?report:list('s.preset','Ambiance','Atmosphere',presets.map(name))+slider('w.hour','Heure','Time',0,23.99)+slider('w.fog','Brume','Mist',0,2)+slider('w.clouds','Nuages','Cloud cover')+slider('w.wind','Vent','Wind')+slider('w.rain','Pluie','Rain')+slider('w.lightning','Éclairs','Lightning')+slider('w.snow','Neige','Snow')+flag('s.cycle','Cycle jour et nuit','Day and night cycle')+flag('s.forecast','Météo évolutive','Evolving weather')),
    specs()+
    list('f.treeRange','Portée des arbres','Tree distance',['Auto',...treeBands.map(([, ,lo,hi])=>lo+'–'+hi+' m')])+
    slider('s.fov','Angle de vue','Field of view',35,105,1)+slider('o.ev','Exposition','Exposure',.25,2.1)+slider('o.grading','Couleurs régionales','Regional colours',0,1.5)+slider('o.shafts','Lumière volumétrique','Volumetric light',0,2)+slider('o.blur','Flou de mouvement','Motion blur')+flag('o.drops','Projections sur la lentille','Lens splashes')+flag('s.dynamic','Résolution adaptative','Dynamic resolution')+flag('s.stats','Performances','Performance'),
    flightOptions(),
    slider('levels.master','Volume général','Master')+slider('levels.ambient','Environnement','Environment')+slider('levels.music','Musique','Music')+slider('levels.motor','Moteurs','Motors'),
    bindings()
   ]
   return panel(tr('Réglages','Settings'),'<div class="tabs">'+tabs.map((t,i)=>btn('tab'+i,t,'',true,tab===i?'on':'')).join('')+'</div><div class="scroll">'+inputs[tab]+'</div>'+ (s.mode!=='menu'?'<div class="spaced" style="margin-top:15px;justify-content:space-between">'+btn('close',tr('Reprendre','Resume'),'play',true,'tiny gold')+btn('home',tr('Accueil','Main menu'),'',true,'tiny')+'</div>':''))
 }
 function bindings(){
   const keys=p.acro?(s.lang?
     'More throttle|Less throttle|Yaw left|Yaw right|More throttle (alt.)|Less throttle (alt.)|Fast trim|Precision|Roll left (alt.)|Roll right (alt.)|Roll left|Roll right|Nose down|Nose up':
     'Augmenter les gaz|Réduire les gaz|Lacet gauche|Lacet droit|Gaz + (bis)|Gaz − (bis)|Réglage rapide|Précision|Roulis gauche (bis)|Roulis droit (bis)|Roulis gauche|Roulis droit|Piquer|Cabrer').split('|'):(s.lang?'Forward|Backward|Left|Right|Climb|Descend|Boost|Precision|Roll left|Roll right|Look left|Look right|Look up|Look down':'Avancer|Reculer|Gauche|Droite|Monter|Descendre|Accélérer|Précision|Roulis gauche|Roulis droit|Regarder à gauche|Regarder à droite|Regarder en haut|Regarder en bas').split('|')
   return '<p>'+(p.acro?tr('Mode 2 · Gaz et lacet à gauche, tangage et roulis à droite. La souris règle le tangage et le roulis, la molette affine les gaz.','Mode 2 · Left stick for throttle and yaw, right for pitch and roll. The mouse handles pitch and roll. The wheel trims throttle.'):tr('AZERTY ou QWERTY selon ton clavier. Glisse pour regarder autour de toi. Double-clic pour capturer la souris.','AZERTY or QWERTY depending on your layout. Drag to look. Double-click to lock the mouse.'))+'</p>'+
    Object.keys(defaultKeys).map((k,i)=>'<div class="row">'+keys[i]+btn('bind'+k,changing===k?'…':keyName(p.bindings[k]),'',true,'key'+(changing===k?' pressed':''))+'</div>').join('')+
    btn('defaults',tr('Rétablir les touches','Restore keys'),'',true,'tiny gold')+
    '<p>'+tr('M · Carte　 P · Photo　 H · Masquer　 F · Acro　 C · Cinéma　 R · Retour　 Échap · Réglages','M · Map　 P · Photo　 H · Hide　 F · Acro　 C · Cinema　 R · Reset　 Esc · Settings')+'</p>'
 }
 function map(){
   const pos=f.camera.position
   const chart=import.meta.env.BAROVIA_PARCHMENT?'./map.webp':terrainChart()
   const style=(u:number,v:number)=>'left:'+u/15.36+'%;top:'+v/9.85+'%;'
   f.camera.getWorldDirection(direction)
   const targets=scenes?encounters.map(row=>row.view):places
   const labels=scenes?encounters.map(row=>row.name):placeNames
   const controls='<div class="tabs locations">'+btn('landmarks',tr('Lieux','Places'),'',true,scenes?'':'on')+
     btn('encounters',tr('Scènes','Scenes'),'',true,scenes?'on':'')+'</div>'
   const pins=targets.map(([u,v],i)=>'<button class="spot '+(selected===i?'on':'')+'" title="'+name(labels[i])+'" aria-label="'+name(labels[i])+'" data-act="pin'+i+'" style="'+style(u,v)+'"></button>').join('')
   const here='<div id="here" title="'+tr('Ta position','Your position')+'" style="'+style(U(pos.x),V(pos.z))+'transform:translate(-50%,-50%) rotate('+Math.atan2(direction.x,-direction.z)+'rad)">'+icon('reticle')+'</div>'
   return panel(tr('Carte de Barovie','Map of Barovia'),'<div class="mapbody"><div class="mapwrap"><img src="'+chart+'" alt="Barovia">'+pins+here+(point?'<span class="spot on" style="'+style(point[0],point[1])+'"></span>':'')+'</div><div class="mapinfo">'+controls+'<div class="scroll">'+(point?'<p class="gold">'+tr('Point choisi','Custom waypoint')+'</p>':'')+labels.map((place,i)=>btn('pin'+i,name(place),'',true,'item '+(selected===i?'on':''))).join('')+'</div><button class="travel" data-act="travel">'+fancy(tr('S’y rendre','Fly here'))+'</button></div></div>','map')
 }
 let formats:FilmFormat[]=[],exportView=false,exportRoute=grandTour,exportChoice=0,frame=0,filmUrl='',filmSize=0,filmError=false
 let rendering:AbortController|null=null
 filmFormats().then(available=>{
   formats=available
   if(formats.length&&s.dialog==='routes')redraw()
 }).catch(()=>{})
 function closeExport(){
   const url=filmUrl
   if(url)setTimeout(()=>URL.revokeObjectURL(url),30000)
   filmUrl=''
   filmError=false
   exportView=false
   redraw()
 }
 const filmTitle=()=>tr('Enregistrer le film','Save the film')
 function progressText(){
   if(rendering?.signal.aborted)return tr('Annulation…','Cancelling…')
   if(!frame)return tr('Préparation de la bande-son…','Preparing the soundtrack…')
   const count=frameCount(durations[exportRoute],formats[exportChoice].framerate)
   return tr('Image ','Frame ')+frame+' / '+count+'　'+Math.floor(100*frame/count)+' %'
 }
 function filmPanel(){
   const config=formats[exportChoice]
   const label=(v:FilmFormat)=>v.height+'p · '+v.framerate+tr(' i/s',' fps')
   const title=name(routeNames[exportRoute])
   const download=exportRoute===grandTour?'barovia-grand-tour':'barovia-intro'
   const routePicker='<label class="row">'+tr('Vol','Flight')+'<select id="filmRoute">'+[grandTour,0].map(id=>
     '<option value="'+id+'" '+(id===exportRoute?'selected':'')+'>'+name(routeNames[id])+'</option>'
   ).join('')+'</select></label>'
   let content='<div class="scroll">'+(rendering||filmUrl?'<p>'+title+'</p>':routePicker)
     +'<div class="val">WebM · <span id="filmDuration">'+clock(Math.round(durations[exportRoute]))+'</span> · '+tr('Stéréo','Stereo')+'</div>'
   if(rendering){
     content+='<p id="encoding">'+progressText()+'</p><progress aria-labelledby="encoding" max="'+frameCount(durations[exportRoute],config.framerate)+'" value="'+frame+'"></progress>'
       +btn('cancelFilm',tr('Annuler','Cancel'),'',true,'tiny gold')
   }else if(filmUrl){
     content+='<video controls playsinline preload="metadata" src="'+filmUrl+'" aria-label="'+title+'"></video><p>'+label(config)+' · '+filmSize+tr(' Mo',' MB')+'</p><a href="'+filmUrl+'" download="'+download+'-'+config.height+'p'+config.framerate+'.webm" class="tiny gold">'+icon('save')+tr('Télécharger le film','Download film')+'</a>'
   }else{
     content+='<p>'+tr('Garde cet onglet ouvert pendant le calcul du film sur ton appareil.','Keep this tab open while your device renders the film.')+'</p>'
       +'<label class="row">'+tr('Définition','Resolution')+'<select id="filmQuality">'+formats.map((v,i)=>'<option value="'+i+'" '+(i===exportChoice?'selected':'')+'>'+label(v)+'</option>').join('')+'</select></label>'
       +(filmError?'<p role="alert">'+tr('L’encodage a échoué. Essaie une définition plus basse ou un autre navigateur.','Encoding failed. Try a lower resolution or another browser.')+'</p>':'')
       +btn('startFilm',tr('Lancer le rendu','Render film'),'play',true,'tiny gold')
   }
   if(!rendering)content+=btn('close',tr('Retour aux vols','Back to flights'),'',true,'tiny')
   return panel(filmTitle(),content+'</div>','export'+(rendering?' busy':''))
 }
 async function startExport(){
   const controller=rendering=new AbortController()
   frame=0;filmError=false;redraw()
   try{
     const movie=await exportFilm(a.captureFilm,formats[exportChoice],controller.signal,i=>{
       frame=i
       const text=root.querySelector('#encoding'),bar=root.querySelector('progress')
       if(text)text.textContent=progressText()
       if(bar)bar.value=i
     },durations[exportRoute],exportRoute)
     filmUrl=URL.createObjectURL(movie)
     filmSize=Math.ceil(movie.size/1e6)
   }catch(e){
     if(!controller.signal.aborted){console.error(e);filmError=true}
   }finally{
     rendering=null
     redraw()
   }
 }
 function routes(){
  if(exportView)return filmPanel()
  const saveFilm=formats.length?btn('film',filmTitle(),'save',true,'tiny gold export-link'):''
  const order=[grandTour,...routeNames.map((_,i)=>i).filter(i=>i!==grandTour)]
  const rows=order.map(i=>'<button class="item'+(i===grandTour?' grand':'')+'" data-act="route'+i+'">'+name(routeNames[i])+'<small>'+clock(Math.round(durations[i]))+icon('play')+'</small></button>').join('')
  return panel(tr('Vols cinématiques','Cinematic flights'),'<div class="scroll">'+rows+'</div>'+saveFilm)
 }
 function opts(){
    return '<div class="spaced">'+ic('map',tr('Carte','Map')+' · M','map')+ic('photo',tr('Mode photo','Photo mode')+' · P','camera')+ic('settings',tr('Réglages','Settings')+ ' · Esc','settings')+'</div>'
 }
 function suggestStar(){
   if(s.hidden||s.photo||s.dialog||s.mode!=='fly'||root.querySelector('.star-toast'))return
   const toast=document.createElement('aside')
   toast.className='star-toast'
   toast.innerHTML='<a href="https://github.com/LazyLuigi/BaroviAstra" target="_blank" rel="noopener noreferrer">'+
     icon('star')+'<span><span role="status">'+tr('La balade vous a plu ?','Enjoying the flight?')+'</span><strong>'+
     tr('Une étoile sur GitHub','Star on GitHub')+' ↗</strong></span></a>'+
     '<button aria-label="'+tr('Fermer','Dismiss')+'">'+icon('close')+'</button>'
   toast.addEventListener('click',()=>toast.remove())
   toast.addEventListener('animationend',event=>{if(event.animationName==='star-exit')toast.remove()})
   root.append(toast)
 }
 function about(){
   const book='<a href="https://marketplace.dndbeyond.com/adventures/curse-of-strahd" target="_blank" rel="noopener noreferrer"><em>Curse of Strahd</em></a>'
   const policy='<a href="https://company.wizards.com/'+tr('fr','en')+'/legal/fancontentpolicy" target="_blank" rel="noopener noreferrer">'+
     tr('Politique des contenus de fans','Fan Content Policy')+'</a>'
   return panel(tr('À propos de BaroviAstra','About BaroviAstra'),'<div class="scroll"><p>'+
     tr('BaroviAstra est un simulateur de vol créé par des fans pour explorer la Barovie en trois dimensions.',
        'BaroviAstra is a fan-made drone flight simulator that lets you explore Barovia in 3D.')+'</p><p>'+
     tr('La visite vous a plu ? Procurez-vous le livre officiel '+book+' et réunissez vos amis pour jouer la campagne autour de la table.',
        'Enjoyed the flight? Pick up the official '+book+' adventure book and gather your friends to play the campaign together.')+'</p><p class="notice">'+
     tr('BaroviAstra est un contenu de fan non officiel présenté dans le cadre de la '+policy+'. Wizards ne l’a ni approuvé ni soutenu. Une partie des éléments utilisés appartient à Wizards of the Coast.',
        'BaroviAstra is unofficial fan content under the '+policy+'. Wizards has neither approved nor endorsed this project. Portions of the materials used are property of Wizards of the Coast.')+
     ' © Wizards of the Coast LLC.</p></div>','about')
 }
 const title='<h1>BAROVIA</h1><p class="sub">Through the Mists</p>'
 function redraw(){
   let html=''
   const muted=levels.master===0, soundOn=started&&!muted
   if(s.dialog)html=s.dialog==='map'?map():s.dialog==='settings'?settings():s.dialog==='about'?about():routes()
   else if(s.hidden)html=''
   else if(s.mode==='menu'){
    html='<div class="shade"></div><div class="menu"><img class="seal" src="./seal.svg" alt="">'+title+'<nav><button data-act="enter">'+fancy(tr('Entrer en Barovie','Enter Barovia'))+'</button>'+btn('routes',tr('Vols cinématiques','Cinematic flights'))+btn('map',tr('Explorer les lieux','Explore locations'))+btn('settings',tr('Réglages','Settings'))+'</nav></div>'+
     '<div class="foot"><div class="spaced">'+ic('audio',soundOn?tr('Couper le son','Mute'):tr('Activer le son','Enable sound'),soundOn?'sound':'mute')+
     btn('about',tr('Projet de fans non officiel','Unofficial fan project'),'',true,'fan-link')+'</div>'+
     '<div class="spaced"><div class="lang">'+btn('fr','FR','',true,s.lang?'':'gold')+btn('en','EN','',true,s.lang?'gold':'')+'</div><div class="sep"></div>'+ic('full',tr('Plein écran','Full screen'),document.fullscreenElement?'shrink':'full')+'</div></div>'
   }else if(s.mode==='tour'){
    const grand=s.id===grandTour
    const location=grand?'<div id="landmark"><small></small><span></span></div>':''
    const endTitle=grand?'<h1>BAROVIA</h1><p class="sub">'+tr('La grande traversée','The Grand Tour')+'</p>':title
    const picker=grand?'<label class="chapters">'+icon('map')+'<span>'+tr('22 lieux','22 places')+'</span>'+
      '<select id="flightChapter" aria-label="'+tr('Aller à un lieu','Jump to a place')+'"><option value="" disabled selected>'+tr('Choisir un lieu','Choose a place')+'</option>'+
      chapters.map(({t,id})=>'<option value="'+t+'">'+clock(t)+'　'+name(placeNames[id])+'</option>').join('')+'</select></label>':''
    const audio=ic('audio',soundOn?tr('Couper le son','Mute'):tr('Activer le son','Enable sound'),soundOn?'sound':'mute')
    html=location+'<div class="top tourbar"><div class="spaced">'+btn('routes',grand?tr('La grande traversée','The Grand Tour'):name(routeNames[s.id]),'more')+picker+'</div><div class="spaced">'+audio+ic('settings',tr('Réglages','Settings'),'settings')+ic('home',tr('Quitter le vol','Close flight'),'close')+'</div></div><div id="filmTitle">'+endTitle+'</div><div class="timebar">'+ic('pause',s.paused?tr('Reprendre','Resume'):'Pause',s.paused?'play':'pause')+'<input aria-label="'+tr('Temps','Time')+'" id="scrub" type="range" min="0" max="'+durations[s.id]+'" value="'+s.time+'" step=".1"><span class="telemetry" id="time"></span>'+ic('hide',tr('Masquer','Hide')+' · H','eye')+btn('take',tr('Piloter','Take control'),'fly')+'</div>'
   }else{
    html='<div class="top"><div class="spaced">'+ic('home',tr('Accueil','Main menu'),'more')+btn('mode',p.acro?'Acro FPV':tr('Cinéma','Cinematic'))+'</div>'+opts()+'<span class="touchHide">'+ic('hide',tr('Masquer','Hide'),'eye')+'</span></div>'
    if(s.photo)html+='<div class="photo">'+btn('photo',tr('Retour','Back'),'close')+slider('o.depth','Flou','Blur')+btn('save',tr('Capturer','Capture'),'save')+'</div>'
    else html+='<div class="bottom"><span id="meter" class="telemetry"></span><span class="help">'+(p.acro?tr('Z / S · gaz　Q / D · lacet　↑ / ↓ · tangage　← / → · roulis','W / S · throttle　A / D · yaw　↑ / ↓ · pitch　← / → · roll'):tr('ZQSD / WASD · vol　Glisser · regard　Espace / Ctrl · altitude　Maj · accélérer','WASD · fly　Drag · look　Space / Ctrl · altitude　Shift · boost'))+'</span>'+ic('hide',tr('Masquer','Hide')+' · H','eye')+'</div>'
   }
   if(s.stats&&!s.dialog&&!s.hidden&&s.mode!=='menu')html+='<span class="stats"></span>'
   const wasOpen=!!root.querySelector('.layer')
   root.innerHTML=html
   const layer=root.querySelector<HTMLElement>('.layer')
   if(wasOpen&&layer)layer.style.animation='none'
   if(s.dialog==='map')root.querySelector('.item.on')?.scrollIntoView({block:'nearest'})
   if(s.dialog==='settings'&&changing)root.querySelector('.pressed')?.scrollIntoView({block:'center'})
   began=performance.now();refresh()
 }
 // Time-based envelopes also work during seeks and when playback is paused.
 function showLandmark(t:number){
   const el=root.querySelector<HTMLElement>('#landmark')
   if(!el||!chapters.length)return
   let i=0
   while(i+1<chapters.length&&t>(chapters[i].t+chapters[i+1].t)*.5)i++
   const point=chapters[i]
   const left=Math.max(point.t-playbackTime(2.2),i?(point.t+chapters[i-1].t)*.5:-.6)
   const right=Math.min(point.t+playbackTime(2.1),i+1<chapters.length?(point.t+chapters[i+1].t)*.5:Infinity)
   const alpha=Math.max(0,Math.min(1,(t-left)/playbackTime(.58),(right-t)/playbackTime(.55)))
   el.style.opacity=String(alpha)
   if(el.dataset.stop!==String(i)){
     el.dataset.stop=String(i)
     el.querySelector('small')!.textContent=String(i+1).padStart(2,'0')+' / '+chapters.length
     el.querySelector('span')!.textContent=name(placeNames[point.id])
   }
 }
 function refresh(){
  if(s.dialog==='settings'&&tab===2&&p.acro)updateSticks()
  if(s.hidden||s.dialog)return
  const setText=(selector:string,value:string)=>{const el=root.querySelector(selector);if(el&&el.textContent!==value)el.textContent=value}
  if(s.mode==='tour'){
    const scrub=root.querySelector<HTMLInputElement>('#scrub')
    if(scrub&&document.activeElement!==scrub)scrub.value=s.time
    setText('#time',clock(s.time)+' / '+clock(Math.round(durations[s.id])))
    const el=root.querySelector<HTMLElement>('#filmTitle')
    const ending=s.id===0||s.id===grandTour?Math.min(1,Math.max(0,(s.time-durations[s.id]+playbackTime(4))/playbackTime(1/.7))):0
    if(el)el.style.opacity=String(ending)
    if(s.id===grandTour)showLandmark(s.time)
  }
  if(s.mode==='fly'){
    const pos=f.camera.position
    setText('#meter',Math.round(f.speed*3.6)+' km/h　'+Math.round(pos.y-surface(pos.x,pos.z))+' m'+(p.acro?'　'+tr('Gaz ','Throttle ')+Math.round(p.sticks.throttle*100)+' %':''))
    const help=root.querySelector<HTMLElement>('.help')
    if(help&&performance.now()-began>9400)help.style.opacity='0'
  }
  if(s.stats&&s.mode!=='menu'){
    const z=s.report,label=(s.qualityChoice===0?'Auto · ':'')+levelsLabel()[f.quality]
    setText('.stats',label+' · '+z.fps+' '+tr('i/s','fps')+' · '+z.ms+' ms · '+z.width+' × '+z.height+' · '+z.calls+' '+tr('appels','calls')+' · '+Math.round(z.tris/1000)+'k tris · '+z.tile+' '+tr('zones','tiles')+' · '+z.stems+' '+tr('arbres','trees')+' · ~'+z.memory+' MiB')
  }
 }
 function toggle(which:string){changing='';a.show(s.dialog===which?'':which)}
 function toggleAudio(){if(!started||!levels.master){sound.start();started=true;levels.master=1}else levels.master=0;save();redraw()}
 function handle(cmd:string){
   if(rendering){
     if(cmd==='cancelFilm'){
       rendering.abort()
       const el=root.querySelector('#encoding')
       if(el)el.textContent=progressText()
     }
     return
   }
   if(exportView){
     if(cmd==='startFilm'&&!filmUrl)void startExport()
     if(cmd==='close')closeExport()
     return
   }
   if(cmd==='film'&&formats.length){
     exportRoute=s.mode==='tour'&&s.id===0?0:grandTour
     exportView=true;redraw();return
   }
   if(cmd==='audio'){toggleAudio();return}
   if(cmd==='about'){toggle(cmd);root.querySelector<HTMLButtonElement>('.about .close')?.focus();return}
   if(cmd==='close'&&s.dialog==='about'){a.show('');root.querySelector<HTMLButtonElement>('.fan-link')?.focus();return}
   if(!started&&cmd!=='fr'&&cmd!=='en'&&cmd!=='full'){started=true;sound.start()}
   switch(cmd){
    case 'enter':a.fly();break
    case 'map':case 'settings':case 'routes':toggle(cmd);break
    case 'close':changing='';a.show('');break
    case 'home':a.home();break
    case 'landmarks':case 'encounters':
      scenes=cmd==='encounters'
      selected=Math.max(0,scenes?s.encounter:s.spawn)
      point=null;redraw();break
    case 'travel':if(scenes&&!point)a.discover(selected);else a.fly(selected,point);break
    case 'fr':case 'en':s.lang=+(cmd==='en');document.documentElement.lang=cmd;save();redraw();break
    case 'full':if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.().catch(()=>{});break
    case 'pause':s.paused=!s.paused;redraw();break
    case 'take':a.take();break
    case 'mode':p.acro=!p.acro;redraw();break
    case 'photo':a.photograph();break
    case 'save':a.save();break
    case 'hide':a.hide();break
    case 'defaults':p.bindings={...defaultKeys};changing='';save();redraw();break
    default:
      if(cmd.startsWith('route'))a.play(+cmd.slice(5))
      if(cmd.startsWith('pin')){selected=+cmd.slice(3);point=null;redraw()}
      if(cmd.startsWith('tab')){tab=+cmd.slice(3);changing='';redraw()}
      if(cmd.startsWith('bind')){changing=cmd.slice(4);redraw()}
   }
 }
 root.addEventListener('click',e=>{
   const el=e.target as HTMLElement,cmd=el.closest<HTMLElement>('[data-act]')?.dataset.act
   if(cmd)handle(cmd)
   else if(el.classList.contains('layer'))handle('close')
   else if(el.classList.contains('mapwrap')){
     const b=el.getBoundingClientRect()
     point=[Math.max(55,Math.min(1479,(e.clientX-b.left)/b.width*1536)),Math.max(42,Math.min(941,(e.clientY-b.top)/b.height*985))]
     selected=-1;redraw()
   }
 })
 root.addEventListener('input',e=>{
   const el=e.target as HTMLInputElement
   if(rendering)return
   if(el.id==='filmRoute'){
     exportRoute=+el.value
     root.querySelector('#filmDuration')!.textContent=clock(Math.round(durations[exportRoute]))
     return
   }
   if(el.id==='filmQuality'){exportChoice=+el.value;return}
   if(el.id==='scrub'){a.seek(+el.value);return}
   const path=el.dataset.path;if(!path)return
   const [key,k]=path.split('.')
   vars[key][k]=el.type==='checkbox'?el.checked:+el.value
   if(el.type==='range'&&el.nextElementSibling)el.nextElementSibling.textContent=format(path,+el.value)
   if(path==='s.directed'){
     if(!s.directed)a.holdWeather()
     redraw()
   }
   if(path==='s.preset'){a.selectClimate(+el.value);redraw()}
   if(path==='s.qualityChoice'){
     a.setQuality()
     redraw()
   }
   if(path==='s.dynamic'||path==='s.goal'){
     if(!s.dynamic){s.scale=1;a.resize()}
     const scroll=root.querySelector('.scroll')?.scrollTop||0
     redraw()
     root.querySelector('.scroll')!.scrollTop=scroll
   }
   if(path==='p.acro')redraw()
   if(key==='levels'||key==='o'||key==='opt'||key==='s'||path==='f.treeRange')save()
 })
 root.addEventListener('change',e=>{
   const el=e.target as HTMLSelectElement
   if(el.id==='flightChapter'&&el.value!==''){
     if(!started){sound.start();started=true}
     a.seek(Number(el.value))
     el.blur();redraw()
   }
   if(el.id==='scrub')el.blur()
 })
 document.addEventListener('fullscreenchange',redraw)
 const commands:Record<string,string>={KeyH:'hide',KeyM:'map',KeyP:'photo',KeyF:'mode',KeyC:'routes',Escape:'settings',KeyR:'reset'}
 window.addEventListener('keydown',e=>{
   if(exportView){
     e.stopImmediatePropagation()
     if(e.code==='Escape'&&!e.repeat){e.preventDefault();handle(rendering?'cancelFilm':'close')}
     return
   }
   if(e.metaKey||e.repeat)return
   if((e.target as HTMLElement)?.id==='flightChapter')return
   const shortcut=e.key.toLowerCase()==='m'?'KeyM':e.code
   if(changing){
     e.stopImmediatePropagation();e.preventDefault()
     if(e.code!=='Escape'&&!commands[shortcut]){
       const other=Object.keys(p.bindings).find(key=>p.bindings[key]===e.code)
       if(other)p.bindings[other]=p.bindings[changing]
       p.bindings[changing]=e.code;save()
     }
     changing='';redraw();return
   }
   if(e.code==='Escape'){handle(s.dialog?'close':'settings');return}
   if(s.dialog){if(shortcut==='KeyM'&&s.dialog==='map')handle('close');return}
   if(e.code==='Enter'&&s.mode==='menu'&&document.activeElement===document.body){handle('enter');return}
   if(e.code==='Space'&&s.mode==='tour'){e.preventDefault();e.stopImmediatePropagation();handle('pause');return}
   const cmd=commands[shortcut]
   if(!cmd)return
   if(cmd==='reset'&&s.mode==='fly')a.reset()
   else if(s.mode!=='menu'||cmd==='map'||cmd==='routes')handle(cmd)
 },true)
 let fingers=0
 window.addEventListener('touchstart',()=>{if(!s.dialog&&s.hidden&&++fingers>=2)a.hide()})
 window.addEventListener('touchend',()=>{fingers=0})
 return {redraw,refresh,suggestStar}
}
