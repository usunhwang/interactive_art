export type PhotoPoint = {x:number;y:number}
export type PhotoHand = {thumb:PhotoPoint;index:PhotoPoint;pinch:boolean;victory:boolean;scale:number}
export type PhotoRect = {x:number;y:number;width:number;height:number}
const distance=(a:PhotoPoint,b:PhotoPoint)=>Math.hypot(a.x-b.x,a.y-b.y)
export function photoHand(points:PhotoPoint[]):PhotoHand | undefined {
  if(points.length<21 || points.some(p=>!Number.isFinite(p.x+p.y)))return
  const scale=distance(points[0]!,points[9]!)
  if(scale<2)return
  const extended=(base:number)=>distance(points[base+3]!,points[0]!)>distance(points[base+1]!,points[0]!)*1.18 && distance(points[base+3]!,points[base]!)>scale*.7
  const folded=(base:number)=>distance(points[base+3]!,points[0]!)<distance(points[base+1]!,points[0]!)*1.12
  return {thumb:points[4]!,index:points[8]!,scale,pinch:distance(points[4]!,points[8]!)<scale*.4,
    victory:extended(5)&&extended(9)&&folded(13)&&folded(17)&&distance(points[8]!,points[12]!)>scale*.35}
}
export class PhotoGame {
  state:'WAITING'|'SIZING'|'READY'|'COUNTDOWN'|'CAPTURED'='WAITING'
  rect:PhotoRect | undefined
  deadline=0
  private gathered:number | undefined
  private victorySince:number | undefined
  private lastInput=-Infinity
  private target:PhotoRect | undefined
  private freshPair=false
  reset(){this.state='WAITING';this.rect=undefined;this.target=undefined;this.deadline=0;this.release()}
  release(){this.gathered=undefined;this.victorySince=undefined;this.freshPair=false;this.lastInput=-Infinity}
  cancelCountdown(){if(this.state==='COUNTDOWN'){this.state='READY';this.deadline=0}this.release()}
  input(hands:PhotoHand[],now:number,width:number,height:number){
    if(now-this.lastInput>250)this.release()
    this.lastInput=now
    if(this.state==='COUNTDOWN')return
    const pair=hands.length===2
    const together=pair && hands.every(h=>h.pinch) && distance(hands[0]!.index,hands[1]!.index)<(hands[0]!.scale+hands[1]!.scale)*.85
    if(together){
      this.gathered??=now
      if(now-this.gathered>=180 && this.state!=='SIZING'){
        this.state='SIZING';this.rect=undefined;this.target=undefined;this.victorySince=undefined
      }
    }else this.gathered=undefined
    if(this.state==='WAITING'||this.state==='CAPTURED')return
    const victory=hands.some(h=>h.victory)
    if(this.state==='READY' && victory){
      this.victorySince??=now
      if(now-this.victorySince>=250){this.state='COUNTDOWN';this.deadline=now+3000;this.target=undefined}
      return
    }
    this.victorySince=undefined;this.freshPair=pair&&!victory
    if(!this.freshPair)return
    const points=hands.flatMap(h=>[h.thumb,h.index])
    const left=Math.max(0,Math.min(...points.map(p=>p.x))),right=Math.min(width,Math.max(...points.map(p=>p.x)))
    const top=Math.max(0,Math.min(...points.map(p=>p.y))),bottom=Math.min(height,Math.max(...points.map(p=>p.y)))
    if(right-left<Math.min(100,width*.22)||bottom-top<Math.min(85,height*.16))return
    this.target={x:left/width,y:top/height,width:(right-left)/width,height:(bottom-top)/height}
    this.rect??={...this.target};this.state='READY'
  }
  tick(now:number,dt:number){
    if(now-this.lastInput>250)this.release()
    if(this.state==='READY'&&this.freshPair&&this.rect&&this.target){
      const alpha=1-Math.exp(-Math.min(dt,.05)*12)
      for(const key of ['x','y','width','height'] as const)this.rect[key]+=(this.target[key]-this.rect[key])*alpha
    }
    if(this.state==='COUNTDOWN'&&now>=this.deadline){this.state='CAPTURED';return true}
    return false
  }
}
