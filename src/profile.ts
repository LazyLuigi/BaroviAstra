import * as T from 'three'
// Approximation from actual uploaded buffers, resident texture dimensions,
// main HDR target + depth, atmospheric pass, directional and mirror maps.
export function memoryMiB(scene:T.Scene,width:number,height:number,q:number){
 const buffers=new Set<ArrayBufferLike>(),textures=new Set<any>()
 let n=0
 function attr(a:any){
   const b=a?.array?.buffer
   if(!b||buffers.has(b))return
   buffers.add(b);n+=b.byteLength
 }
 const tex=(t:any)=>{
   if(!t?.isTexture||textures.has(t.source))return
   textures.add(t.source);n+=4*(t.image?.width||1)*(t.image?.height||1)*(t.generateMipmaps?4/3:1)
 }
 scene.traverse((object:any)=>{
   const g=object.geometry
   if(g){attr(g.index);for(const a of Object.values(g.attributes))attr(a)}
   attr(object.instanceColor);attr(object.instanceMatrix)
   if(object.material)for(const m of Array.isArray(object.material)?object.material:[object.material]){
     tex(m.map);tex(m.normalMap);tex(m.alphaMap)
     if(m.uniforms)for(const u of Object.values(m.uniforms) as any[])tex(u.value)
   }
 })
 n+=width*height*(12+(q>=2?4:0)+8/([5,4,3,2,2][q]**2))+(q?2048**2*8:0)+448*256*12
 return Math.round(n/1048576)
}
