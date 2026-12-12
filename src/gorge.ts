import * as T from 'three'
import { X, Z, solid } from './geo'
import { noise, height, smooth } from './topography'

const {sin,cos,min,max,abs}=Math
const cx=X(938.3),cz=Z(550.7)
// Projection on the bridge normal, and across the arch. The stream enters
// obliquely from the NW. Distances and elevations are in metres.
const ex=14/Math.hypot(14,10),ez=10/Math.hypot(14,10)
const channel=(d:number)=>7.47-.019*max(0,d-38)+.069*min(0,d-8.5)+.305*min(0,d+15.74)
const world=(d:number,w:number,y:number)=>new T.Vector3(cx+ex*d-ez*w,y,cz+ez*d+ex*w)

// Triplanar rock. The first field follows the strike of the beds, the
// smaller field crosses it. Both continue across adjacent, tilted faces.
function shale(boulder:T.Texture){
  const texture=new T.TextureLoader().load('./ground/cliff_side.webp')
  texture.wrapT=texture.wrapS=T.RepeatWrapping
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=4
  const stone=new T.MeshStandardMaterial({map:texture,roughness:.83,side:T.DoubleSide})
  stone.onBeforeCompile=s=>{
    s.uniforms.scree={value:boulder}
    const head='varying vec3 gougeP,gougeN; varying vec4 stratum;\n'
    s.vertexShader=head+'attribute vec4 geology;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      gougeP=position-vec3(${cx.toFixed(5)},42.,${cz.toFixed(5)});
      gougeN=normal;
      stratum=geology;
    `)
    s.fragmentShader=head+'uniform sampler2D scree;\n'+s.fragmentShader.replace('#include <map_fragment>',`
      vec3 n=normalize(gougeN);
      vec3 w=n*n;w=w*w;w/=dot(w,vec3(1.));
      vec3 p=gougeP;
      p.y+=dot(p.xz,vec2(.127,-.084));
      float brk=texture2D(map,vec2(.73*p.x+.58*p.z,p.y+.13*p.x)*.019).g;
      vec3 f=p+vec3(brk*2.7,1.04*brk,1.47*brk);
      vec3 chip=texture2D(scree,f.zy*.144).rgb*w.x+
                texture2D(scree,f.xz*.169).rgb*w.y+
                texture2D(scree,f.xy*.194).rgb*w.z;
      vec3 coarse=texture2D(map,f.zy*vec2(.047,.094)).rgb*w.x+
                  texture2D(map,f.xz*.069).rgb*w.y+
                  texture2D(map,f.xy*vec2(.053,.081)).rgb*w.z;
      mat2 oblique=mat2(.887,.462,-.462,.887);
      vec3 fine=texture2D(map,oblique*f.zy*.25).rgb*w.x+
                texture2D(map,oblique*f.xz*.32).rgb*w.y+
                texture2D(map,oblique*f.xy*.29).rgb*w.z;
      float cracks=dot(coarse,vec3(.3,.57,.13));
      float facet=dot(fine,vec3(.34,.55,.11));
      float sediment=smoothstep(.042,.25,cracks+.24*brk-.13*facet+.16*chip.r);
      float streak=texture2D(map,vec2((p.x+p.z)*.37,p.y*.037)).g;
      float seep=clamp(stratum.z*(.68+1.4*streak)+.43*streak,0.,1.);
      float lichen=smoothstep(.31,.77,stratum.y+.82*facet+.71*streak);
      vec3 mineral=mix(vec3(.076,.082,.084),vec3(.349,.298,.23),sediment);
      mineral*=.36+1.96*facet+.74*brk+1.18*chip;
      mineral*=mix(.48,1.17,smoothstep(.043,.185,chip.r+cracks*.21));
      vec3 moss=mix(vec3(.035,.065,.022),vec3(.166,.176,.052),smoothstep(.043,.33,facet));
      float relief=.62*cracks+.43*facet+.24*brk+.71*chip.r;
      // At the buried edges use the surrounding slope's blue-grey mineral.
      vec3 exposed=mix(mineral*.80,moss,lichen*.92)*stratum.x*(1.-.39*seep);
      float rim=smoothstep(.04,.90,stratum.w+.38*(chip.r-.24));
      vec3 slope=chip*vec3(.29,.375,.435)*(.56+.44*stratum.x);
      diffuseColor.rgb*=mix(slope,exposed,rim);
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(.88,.31,seep*(1.-.78*lichen));
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 ax=dFdx(-vViewPosition),ay=dFdy(-vViewPosition);
      vec3 rx=cross(ay,normal),ry=cross(normal,ax);
      float detR=dot(ax,rx);
      vec3 dd=sign(detR)*(dFdx(relief)*rx+dFdy(relief)*ry);
      float strength=mix(.072,.197,smoothstep(5.,38.,vViewPosition.z));
      normal=normalize(normal-strength*dd/max(abs(detR),1.e-7));
    `)
  }
  return stone
}

type Face={p:number[],params:number[],ids:number[]}
function geometry({p,params,ids}:Face,attribute:string){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute(attribute,new T.Float32BufferAttribute(params,attribute==='geology'?4:3))
  g.setIndex(ids)
  g.computeVertexNormals()
  return g
}

// Stratigraphic column. A new plane of weakness starts at each contact.
// The heights are deliberately unequal, from thin shaly seams to resistant
// 9 m thick units. Erosion progresses laterally along each bedding plane.
const beds=[34,39,42,46.6,48.2,52.8,58.4,61.1,69.9,74,75.8,82.3,88.4,91,99.2,107,114]
const cuts=[0,.062,.14,.27,.54,.79,.91,.973,1]
const protrusion=[.04,.36,.95,1.05,.94,1.04,1.,.51,.04]
const shade=[.32,.42,.76,.93,.97,1.,1.18,.89,.32]
export function gorge(scene:T.Scene,boulder:T.Texture){
  let seed=10257259
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  const rock:Face={p:[],params:[],ids:[]},leaf:Face={p:[],params:[],ids:[]}
  const up=new T.Vector3(0,1,0)
  function scrub(base:T.Vector3,side:number,s:number){
    const tint=.73+.58*rnd()
    for(let i=0;i<18;i++){
      const a=i*2.39996+rnd()*.41,lean=.24+1.17*rnd(),r=s*(.47+.71*rnd())
      const lx=cos(a),lz=sin(a),stem=base.clone().addScaledVector(up,-.18*s)
      const k=leaf.p.length/3,green=(.73+.54*rnd())*tint
      for(let j=0;j<=2;j++){
        const f=j*.5,w=r*(j===1?.049:.006)
        const x=stem.x+r*(lx*lean+.32*ez*side)*f,z=stem.z+r*(lz*lean-.32*ex*side)*f
        const y=stem.y+r*(1.79*f-(.66+lean)*f*f)
        const light=green*(j===0?.26:j===1?.77:1.21)
        leaf.p.push(x-w*lz,y,z+w*lx,x+w*lz,y-.05*r,z-w*lx)
        for(let l=0;l<2;l++)leaf.params.push(.148*light,.208*light,.041*light)
      }
      leaf.ids.push(k,k+1,k+2,k+1,k+3,k+2,k+2,k+3,k+4,k+3,k+5,k+4)
    }
  }

  for(const side of [-1,1]){
    const rows=(beds.length-1)*(cuts.length-1)+1
    let previous:number[]=[]
    // Each two-column interval contributes one local collider per exposed bed.
    const shells=beds.map(()=>({near:Infinity,far:0,lo:Infinity,hi:-Infinity}))
    for(let i=0;i<=224;i++){
      const d=-56+i*.625
      const center=channel(d),phase=side*37
      const toe=42+max(0,min(19,-(d-6)*.52))
      // Invert the sampled valley slope to attach the new skin to the actual
      // terrain on both banks. Use its upper envelope across small gullies.
      const rise:number[]=[]
      let cap=0
      for(let w=10;w<=62;w++){
        const pt=world(d,center+side*w,0)
        rise.push(cap=max(cap,height(pt.x,pt.z)))
      }
      cap=min(cap-1.6,103.1+min(0,11-abs(d))*.8+2.7*noise(d*.082,side))
      const weight=smooth(-56,-36,d)*(1-smooth(48,84,d))
      const heave=.075*d+2.61*noise(d*.034,phase)+.47*noise(d*.23,phase)
      let last=0
      const contacts=beds.map((y,k)=>last=max(last+1.24,y+heave+
        1.77*noise(d*.048,phase+k*.17)+.91*noise(d*.11,k+phase)+.19*noise(d*.68,k+phase)))
      const portal=smooth(7,38,38-abs(d))
      const column:number[]=[]
      let j=0
      for(let row=0;row<rows;row++){
        const k=min(beds.length-2,Math.floor(row/8)),line=row-k*8
        const t=cuts[line],a=contacts[k],b=contacts[k+1]
        if(b<toe-5)continue
        const rough=noise(d*.72+phase,row*.71)
        const y=min(cap,a+(b-a)*t+.39*rough*sin(Math.PI*t)*min(1,(b-a)/3))
        while(j<rise.length-1&&rise[j]<y)j++
        const w0=j?9+j+(y-rise[j-1])/max(.02,rise[j]-rise[j-1]):10
        const inwall=weight*smooth(0,4.7,cap-y)
        // The tall, slightly raked joints split several beds at a time.
        // Narrow slots and chipped corners break up the individual layers.
        const joint=d+.24*y+noise(d*.051,y*.07+phase)*1.6
        const fissure=1-smooth(.012,.205,abs(noise(joint*.091,phase+y*.012)))
        const chips=1-smooth(.004,.19,abs(noise(joint*.224,k+phase)))
        const mass=noise(d*.11+phase,y*.095)
        const apron=5.3+3.1*noise(d*.071+phase,y*.048)+2.2*noise(d*.028+.2,y*.021+phase)+2.23*mass
        const loss=smooth(-.86,.52,noise(d*.054+phase,y*.065+7))
        const tongue=3.63+2.51*noise(d*.082,k*3.1+phase)+.83*noise(d*.29,k*7.+phase)
        const edge=protrusion[line]*max(.14,tongue-2.37*chips)*loss
        const throwOut=apron+edge-2.26*fissure+.5*rough+.98*noise(.57*d,.49*y)
        const arch=portal*smooth(49,92,y)*(side<0?6.6:1.55)
        const core=10.78+.054*max(0,y-toe)+1.15*noise(d*.32,y*.21+phase)+1.49*mass-.93*protrusion[line]*loss
        const w=max(10.27,core,w0+3-(3+throwOut)*inwall)+arch
        const p=world(d,center+side*w,y)
        const vein=noise(d*.21,y*.13)
        const sun=(shade[line]*loss+.88*(1-loss))*(1-.59*fissure)*(.91+.24*rough+.41*vein+.32*noise(k,phase))
        const perched=smooth(.52,.92,t)*(.4+.37*noise(d*.31,k))+.26*vein
        const wet=1-smooth(0,23,y-toe-2)+.18*vein
        if(!column.length){
          // Close the hidden lower edge without allocating submerged rows.
          for(let l=0;l<row;l++)column.push(rock.p.length/3)
        }
        column.push(rock.p.length/3)
        rock.p.push(p.x,y,p.z)
        const exposure=weight*smooth(0,14,cap-y)*smooth(-.2,5.6,w0-w)
        rock.params.push(max(.11,sun),max(0,perched),max(0,wet),exposure)
        if(i&&line===6&&y>toe+1.6&&y<cap-2.3&&perched>.45&&inwall>.5&&rnd()<.41&&abs(d)>5.2){
          scrub(p,side,.38+1.16*rnd())
        }
        if(w<w0&&y>toe-1){
          const shell=shells[k]
          shell.near=min(shell.near,w)
          shell.far=max(shell.far,w0)
          shell.lo=min(shell.lo,max(a,toe-.95))
          shell.hi=max(shell.hi,min(cap,b)-.12)
        }
        if(y===cap){
          // Close the upper edge against the hillside, using a fan where
          // neighbouring columns cap at different stratigraphic levels.
          while(column.length<rows)column.push(column[row])
          break
        }
      }
      if(i)for(let row=1;row<rows;row++){
        const a=previous[row-1],b=previous[row],e=column[row-1],f=column[row]
        if(a!==b)rock.ids.push(a,side>0?b:e,side>0?e:b)
        if(e!==f)rock.ids.push(e,side>0?b:f,side>0?f:b)
      }
      if(i%2===1){
        const mid=d-.3125
        for(const shell of shells){
          const {near,far,lo,hi}=shell
          if(near>far)continue
          const depth=max(.25,far-near)*.5
          const c=world(mid,channel(mid)+side*(near+depth+.05),0)
          solid(c.x,c.z,.638,depth,lo-.07,hi+.09,-Math.atan2(ez,ex))
          shell.near=shell.lo=Infinity
          shell.far=shell.hi=0
        }
      }
      previous=column
    }
  }
  const strata=new T.Mesh(geometry(rock,'geology'),shale(boulder))
  const foliage=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  // Wet fronds transmit some skylight even when the visible face turns away.
  foliage.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
      #if NUM_HEMI_LIGHTS > 0
        outgoingLight+=diffuseColor.rgb*hemisphereLights[0].skyColor*vec3(.148,.134,.078);
      #endif
      #include <opaque_fragment>
    `)
  }
  const herbs=new T.Mesh(geometry(leaf,'color'),foliage)
  strata.name='Tser • layered cliffs'
  herbs.name='Tser • wet ledges'
  strata.receiveShadow=strata.castShadow=herbs.receiveShadow=true
  scene.add(strata,herbs)
  return (distance2:number)=>{
    strata.visible=distance2<1420*1420
    herbs.visible=distance2<490*490
  }
}
