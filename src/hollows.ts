import * as T from 'three'
import { X,Z } from './geo'
import { height, soil } from './topography'
// Encode local ground altitude and residual humidity in a coarse field so
// that the volume fills hollows without an extra terrain lookup per pixel.
export function hollows(){
 const w=384,h=246,data=new Uint8Array(w*h*4)
 for(let i=0;i<w;i++) for(let j=0;j<h;j++){
   const k=4*(i+w*j),x=X(4*i+2),z=Z(4*j+2)
   const m=height(x,z)
   const y=Math.max(0,Math.round((Math.max(m,soil.water)+60)*16))
   data[k]=y>>8;data[k+1]=y&255
   data[k+2]=Math.round(255*Math.exp(-Math.max(0,soil.stream)/34))
   data[k+3]=255
 }
 const t=new T.DataTexture(data,w,h,T.RGBAFormat)
 t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true
 return t
}
