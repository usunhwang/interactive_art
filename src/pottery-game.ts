export type ClayPoint = { x: number; y: number; z?: number }
export type ClayHand = { x: number; y: number; fist: boolean }
export type PotteryState = 'IDLE' | 'SHAPING' | 'DONE' | 'RESTART'
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

// Distances and joint angles work even when the hand rotates in the camera.
export function isFist(points: ClayPoint[]) {
  if (points.length < 21) return false
  const distance = (a: ClayPoint, b: ClayPoint) => Math.hypot(a.x-b.x, a.y-b.y, (a.z??0)-(b.z??0))
  const wrist = points[0]!, scale = distance(wrist, points[9]!)
  if (scale < .0001) return false
  const curled = [5,9,13,17].every(mcp => {
    const base=points[mcp]!, pip=points[mcp+1]!, tip=points[mcp+3]!
    const dot=(base.x-pip.x)*(tip.x-pip.x)+(base.y-pip.y)*(tip.y-pip.y)+((base.z??0)-(pip.z??0))*((tip.z??0)-(pip.z??0))
    return dot > 0 && distance(tip,wrist)<distance(pip,wrist)*1.12 && distance(tip,base)<scale*.85
  })
  // An extended thumb is a thumbs-up, rather than a closed fist.
  return curled && distance(points[4]!, points[9]!) < scale*.95
}

export class PotteryGame {
  state: PotteryState = 'IDLE'
  readonly radii = Array<number>(49).fill(.64)
  private offsets = Array<number>(49).fill(0)
  private offsetScratch = new Float64Array(49)
  height = 1.65
  speed = 0
  opening = 0
  contact = false
  contactY = .5
  fistProgress = 0
  private hands: ClayHand[] = []
  private lastHands = -Infinity
  private fistSince: number | undefined
  private restartSince: number | undefined
  stateSince = 0

  reset(now=0) {
    this.state='IDLE'; this.stateSince=now; this.height=1.65; this.speed=0; this.opening=0
    this.offsets.fill(0); this.radii.fill(.64); this.release()
  }
  release() {
    this.hands=[]; this.lastHands=-Infinity; this.contact=false
    this.fistSince=undefined; this.restartSince=undefined; this.fistProgress=0
  }
  input(hands: ClayHand[], now: number) {
    // No hold may bridge a tracking outage, even if inference resumes before tick().
    if(now-this.lastHands>220) { this.fistSince=undefined; this.restartSince=undefined }
    this.hands=hands; this.lastHands=now
  }
  private transition(state: PotteryState, now: number) {
    this.state=state; this.stateSince=now; this.fistSince=undefined; this.fistProgress=0
  }
  tick(now: number, dt: number) {
    dt=clamp(dt,0,.05)
    if(now-this.lastHands>220) this.release()
    const both=this.hands.length===2
    const touching=both && this.hands.every(h=>Math.abs(h.x)<Math.max(...this.radii)+.65 && h.y>-.2 && h.y<this.height+.3)
    const open=both && this.hands.every(h=>!h.fist)
    this.contact=false
    if(this.state==='IDLE' && touching && open) this.transition('SHAPING',now)
    if(this.state==='DONE') {
      if(now-this.stateSince>1600 && touching && open) {
        this.restartSince??=now
        if(now-this.restartSince>=250) this.transition('RESTART',now)
      } else this.restartSince=undefined
    } else if(this.state==='RESTART') {
      if(now-this.stateSince>=450) {
        const hands=this.hands, last=this.lastHands
        this.reset(now); this.hands=hands; this.lastHands=last
        this.transition('SHAPING',now)
      }
    } else if(this.state==='SHAPING') {
      if(both && this.hands.every(h=>h.fist)) {
        this.fistSince??=now; this.fistProgress=clamp((now-this.fistSince)/500,0,1)
        if(this.fistProgress===1) this.transition('DONE',now)
      } else { this.fistSince=undefined; this.fistProgress=0 }
      if(this.state==='SHAPING' && touching && open) {
        this.contact=true
        const [a,b]=this.hands as [ClayHand,ClayHand]
        const distance=Math.hypot(a.x-b.x,a.y-b.y)
        const targetHeight=clamp(.85+(distance-.35)*.86,.85,2.9)
        this.height+=(targetHeight-this.height)*(1-Math.exp(-dt*3.4))
        this.contactY=clamp((a.y+b.y)*.5/this.height,.05,.98)
        const baseRadius=.64*Math.sqrt(1.65/this.height)
        const targetRadius=clamp(Math.abs(a.x-b.x)*.5,.23,1.03)
        for(let i=1;i<this.offsets.length;i++) {
          const y=i/(this.offsets.length-1)
          const influence=Math.exp(-(((y-this.contactY)/.15)**2))
          this.offsets[i]!+=(targetRadius-baseRadius-this.offsets[i]!)*influence*(1-Math.exp(-dt*3))
        }
        // A small Laplacian keeps neighboring rings soft and avoids pinched edges.
        const old=this.offsetScratch
        old.set(this.offsets)
        for(let i=1;i<old.length-1;i++) this.offsets[i]!+=((old[i-1]!+old[i+1]!)*.5-old[i]!)*dt*2
        this.opening+=(1-this.opening)*(1-Math.exp(-dt*1.5))
      }
    }
    const targetSpeed=this.state==='SHAPING' && this.contact ? 3.4 : 0
    this.speed+=(targetSpeed-this.speed)*(1-Math.exp(-dt*(targetSpeed?1.5:2.4)))
    if(this.state==='SHAPING') {
      const base=.64*Math.sqrt(1.65/this.height), alpha=1-Math.exp(-dt*7)
      this.radii.forEach((r,i)=>{this.radii[i]=r+(clamp(base+this.offsets[i]!,.22,1.08)-r)*alpha})
    }
  }
}
