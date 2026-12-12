/** The choice is a UI preference. A measured fallback never overwrites it.
 * 0 = Auto, 1..5 = fixed Low..Cinematic. Auto always opens at Ultra.
 * Measurements use real frame intervals, not the clamped flight clock. */
export const initialLevel=(choice:number)=>choice===0?3:choice-1
export function qualityChoice(parameter:string|null, saved=0){
  if(parameter==='auto')return 0
  if(parameter!==null&&/^[0-4]$/.test(parameter))return 1+Number(parameter)
  return Number.isInteger(saved)&&saved>=0&&saved<=5?saved:0
}

export type PerformanceWindow={fps:number,ms:number,level:number,scale:number}
export class AutoQuality {
  private duration=0
  private count=0
  private worst=0
  private down=0
  private up=0
  private lock=0
  private retries=[0,0,0,0]
  private sincePromotion=Infinity
  private skip=2
  // Reset after seeks, tab changes or panel interactions. Paused frames
  // are not evidence of good performance, nor is a stalled tab overload.
  interrupt(){
    this.duration=this.count=this.worst=this.down=this.up=0
    this.skip=2
  }
  reset(){
    this.interrupt()
    this.retries.fill(0)
    this.lock=0
    this.sincePromotion=Infinity
  }
  push(delta:number,goal:number,level:number,scale:number,auto:boolean,dynamic:boolean):PerformanceWindow|null{
    if(!(delta>0)||!Number.isFinite(delta))return null
    if(this.skip){this.skip--;return null}
    this.duration+=delta
    this.count++
    this.worst=Math.max(delta,this.worst)
    if(this.duration<1100||this.count<2)return null
    // Omit just the slowest frame from control decisions to absorb one
    // compilation or garbage collection spike. Report untrimmed FPS.
    const ms=this.duration/this.count
    const ratio=1000*(this.count-1)/(goal*(this.duration-this.worst))
    for(let i=0;i<4;i++)this.retries[i]=Math.max(0,this.retries[i]-this.duration)
    this.lock=Math.max(0,this.lock-this.duration)
    this.sincePromotion+=this.duration
    this.duration=this.count=this.worst=0
    this.down=ratio<.86?this.down+1:0
    this.up=ratio>.964?this.up+1:0
    const before=level,oldScale=scale
    if(ratio<.56||this.down>=2){
      if(auto&&level>0&&(ratio<.71||!dynamic||scale<=.92)){
        level--
        // When an upgrade fails, wait before trying it again.
        if(this.sincePromotion<11000)this.retries[level+1]=35000
        this.lock=8000
        this.sincePromotion=Infinity
      }else if(dynamic){
        scale=Math.max(.68,+(scale-(ratio<.56?.16:.08)).toFixed(2))
      }
    }else if(this.up>=4&&this.lock===0){
      if(dynamic&&scale<1)scale=Math.min(1,+(scale+.08).toFixed(2))
      else if(auto&&level<3&&!this.retries[level+1]){
        level++
        this.sincePromotion=0
      }
    }
    if(level!==before||oldScale!==scale){
      this.up=this.down=0
      this.skip=1
    }
    return {fps:Math.round(1000/ms),ms:+ms.toFixed(1),level,scale}
  }
}
