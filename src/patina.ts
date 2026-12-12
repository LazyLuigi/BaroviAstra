// One linear mask for the whole valley. Channels are independent of the
// albedo, so wet drip marks and moss can have different specular responses.
import * as T from 'three'

function patinaMask(){
  const n=512, data=new Uint8ClampedArray(n*n*4)
  let seed=931673
  function rnd(){seed=Math.imul(seed,1664525)+1013904223|0;return (seed>>>0)/4294967296}
  const index=(x:number,y:number)=>((x&511)+(y&511)*512)*4
  // Tileable value noise. Stretch the runoff along gravity.
  const grid=Float32Array.from({length:256*256},rnd)
  function noise(x:number,y:number,w:number,h:number){
    x*=w/n;y*=h/n
    const ix=x|0,iy=y|0,j=(ix+1)%w,k=((iy+1)%h)*256
    x-=ix;y-=iy
    x*=x*(3-2*x);y*=y*(3-2*y)
    return ((1-x)*grid[ix+iy*256]+x*grid[j+iy*256])*(1-y)+((1-x)*grid[ix+k]+x*grid[j+k])*y
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=index(x,y)
    data[i]=noise(x,y,5,4)*136+noise(x,y,17,19)*76+noise(x,y,59,61)*53
    data[i+1]=noise(x,y,44,4)*164+noise(x,y,153,8)*102
    data[i+2]=noise(x,y,14,12)*106+noise(x,y,49,46)*83+noise(x,y,155,158)*52+rnd()*24
  }
  // Split hairlines are grown directly in the mask so they mip out cleanly.
  function fissure(x:number,y:number,a:number,length:number,branch:boolean){
    for(let i=0;i<length;i++){
      const v=(1-i/length)*245
      a+=rnd()*.45-.225
      const dx=Math.cos(a),dy=Math.sin(a)
      for(let j=0;j<4;j++){
        x+=dx*.62+rnd()*.6-.3;y+=dy*.62+rnd()*.6-.3
        const k=index(Math.floor(x),Math.floor(y))+3
        data[k]=Math.max(data[k],v)
      }
      if(!branch&&rnd()<.06)fissure(x,y,a+(rnd()<.5?1:-1),length*.33,true)
    }
  }
  for(let i=0;i<14;i++)fissure(rnd()*n,rnd()*n,rnd()*6.28,24+rnd()*55,false)
  const map=new T.DataTexture(new Uint8Array(data.buffer),n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true;map.anisotropy=4
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.needsUpdate=true
  return map
}

export function patina(day:{value:number}){
  const mask={value:patinaMask()}
  return (material:T.Material,kind:number)=>{
    material.customProgramCacheKey=()=> 'barovian-wear-'+kind
    if(kind===4){
      // The glass batch includes lit and unlit windows. An uneven reflection
      // of the horizon stays visible on both when the drone passes at a rake.
      material.onBeforeCompile=(shader)=>{
        shader.uniforms.patinaMask=mask
        shader.uniforms.glassDay=day
        const vary='varying vec3 paneNormal, paneWorld; varying vec2 paneUV;\n'
        shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          paneNormal=mat3(modelMatrix)*normal;
          paneWorld=(modelMatrix*vec4(position,1.)).xyz;
          paneUV=uv;
        `)
        shader.fragmentShader=vary+'uniform sampler2D patinaMask; uniform float glassDay;\n'+shader.fragmentShader
          .replace('#include <color_fragment>',`
            #include <color_fragment>
            vec2 grainUV=vec2(dot(paneWorld.xz,vec2(.34,.36)),paneWorld.y*.31);
            vec4 dirt=texture2D(patinaMask,grainUV);
            vec3 eye=normalize(cameraPosition-paneWorld);
            vec3 glassN=normalize(paneNormal);
            float edge=pow(clamp(1.-abs(dot(eye,glassN)),.0,1.),4.);
            float mirror=smoothstep(-.05,.26,reflect(-eye,glassN).y+.29*(dirt.r-.5));
            vec2 glowOffset=(paneUV-vec2(.46,.36))*vec2(1.7,1.48);
            float bloom=exp(-dot(glowOffset,glowOffset)*2.);
            if(vColor.b>vColor.r*1.12&&vColor.r<.05) diffuseColor.rgb=vec3(.006,.009,.012);
            else diffuseColor.rgb*=(.47+1.14*bloom)*(.51+.94*dirt.r)*(.84+.33*dirt.b);
            diffuseColor.rgb+=glassDay*vec3(.71,.83,.94)*(.042+.28*edge)*(.11+mirror)*(.46+dirt.g);
          `)
      }
      return
    }
    material.onBeforeCompile=(shader)=>{
      shader.uniforms.patinaMask=mask
      shader.vertexShader='varying vec3 patinaPos;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\npatinaPos=position;')
      shader.fragmentShader='varying vec3 patinaPos; uniform sampler2D patinaMask;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',`
          #include <map_fragment>
          vec2 rainAxis=vec2(dot(patinaPos.xz,vec2(.153,.119)),patinaPos.y*.185);
          vec4 wear=texture2D(patinaMask,rainAxis);
          vec4 mortar=texture2D(patinaMask,vMapUv*1.14+wear.rr*.029);
          float runoff=smoothstep(.57,.84,wear.g*.66+wear.r*.34);
          float growth=smoothstep(.55,.73,wear.b*.59+mortar.r*.23+wear.r*.18);
          float splits=${kind===1?'.0':kind===2?'1.':'0.68'}*max(wear.a,mortar.a*.41);
          diffuseColor.rgb*=mix(vec3(.79,.76,.72),vec3(1.39,1.35,1.28),wear.r);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.39,.46,.53),runoff)* (1.-.86*splits);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.49,.65,.31),growth);
        `)
        .replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          roughnessFactor=clamp(roughnessFactor-.17*runoff+.14*growth+.14*splits+.21*(mortar.b-.5),.26,1.);
        `)
    }
  }
}
