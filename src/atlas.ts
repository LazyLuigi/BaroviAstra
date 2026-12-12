import { sample } from './topography'
import { tracks, roads, shores, rivers } from './hydrography'

let cached = ''

/** Draw the valley in the same coordinate system as the HTML flight pins.
 * Only needed on the first visit to the map in a source-only build. */
export function terrainChart() {
  if (cached) return cached
  const page = document.createElement('canvas')
  const w = page.width = 1536, h = page.height = 985
  const ctx = page.getContext('2d')!
  const relief = ctx.createImageData(w, h)
  const {min, max, floor} = Math
  for (let v=0, p=0; v<h; ++v) {
    for (let u=0; u<w; ++u) {
      const z=sample(u,v), nw=sample(u-1,v-1), se=sample(u+1,v+1)
      const slope=max(-42,min(42,(se-nw)*1.5))
      const ridge=min(1,z/850)
      const contour=floor(nw/60)!==floor(z/60) ? 18 : 0
      const grain=((Math.imul(u+v*w,1597334677)>>>27)-16)*.45
      const light=slope-contour+grain
      relief.data[p++]=169+71*ridge+light
      relief.data[p++]=177+52*ridge+light
      relief.data[p++]=142+66*ridge+light
      relief.data[p++]=255
    }
  }
  ctx.putImageData(relief,0,0)
  ctx.lineJoin=ctx.lineCap='round'
  function lines(paths:number[][][], ink:string, width:number, fill=false) {
    ctx.strokeStyle=ctx.fillStyle=ink
    ctx.lineWidth=width
    for (const path of paths) {
      ctx.beginPath()
      for (const [x,y] of path) ctx.lineTo(x,y)
      if (fill) ctx.fill()
      ctx.stroke()
    }
  }
  lines(shores,'#364c50',5)
  lines(shores,'#66868a',2,true)
  lines(rivers,'#45666d',3)
  lines(tracks,'#f3e5bc',6)
  lines(tracks.slice(0,roads.length),'#804834',3.5)
  ctx.setLineDash([6,5])
  lines(tracks.slice(roads.length),'#804834',2)
  ctx.setLineDash([])

  // Keep the chart language-neutral. Localised landmark names belong
  // to the interactive markers and list displayed over the chart.
  ctx.strokeStyle=ctx.fillStyle='#35362d'
  ctx.lineWidth=3
  ctx.strokeRect(12,12,w-24,h-24)
  ctx.lineWidth=1
  ctx.strokeRect(19,19,w-38,h-38)
  ctx.font='bold 28px Georgia, serif'
  ctx.textAlign='center'
  ctx.fillText('N',w-81,68)
  ctx.beginPath()
  ctx.moveTo(w-81,76)
  ctx.lineTo(w-62,145)
  ctx.lineTo(w-81,131)
  ctx.lineTo(w-100,145)
  ctx.fill()
  const km=1000/8.5
  ctx.fillRect(56,h-60,km,5)
  ctx.fillRect(56,h-68,3,13)
  ctx.fillRect(53+km,h-68,3,13)
  ctx.font='23px Georgia, serif'
  ctx.fillText('1 km',56+km/2,h-75)
  return cached=page.toDataURL('image/webp',.9)
}
