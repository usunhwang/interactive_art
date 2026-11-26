export type PumpPoint = { x: number; y: number }
export type PumpHand = { id: string; palm: PumpPoint; open: boolean }
export type PumpTarget = { x: number; y: number; width: number; travel: number }

export function isOpenPalm(hand: PumpPoint[]) {
  if (hand.length < 21) return false
  const distance = (a: number,b: number) => Math.hypot(hand[a]!.x-hand[b]!.x,hand[a]!.y-hand[b]!.y)
  let extended = 0
  for (const tip of [8,12,16,20]) if (distance(tip,0)>distance(tip-2,0)*1.12) extended++
  if (distance(4,17)>distance(2,17)*1.12) extended++
  return extended >= 4
}

export class PumpGame {
  target = 8
  count = 0
  air = 0
  pressure = 0
  popped = false
  active = false
  private owner?: string
  private startY = 0
  private peak = 0
  private counted = false
  private strokeBase = 0
  private lastSeen = 0
  private lastTick = 0
  private random: () => number
  constructor(random: () => number = Math.random) { this.random = random }
  reset() {
    this.target = this.random()<.5 ? 7 : 8
    this.count=0;this.air=0;this.pressure=0;this.popped=false;this.active=false
    this.owner=undefined;this.peak=0;this.counted=false;this.lastTick=0
  }
  start() { this.reset();this.active=true }
  release() { this.owner=undefined }
  hands(hands: PumpHand[], target: PumpTarget, now: number) {
    if(!this.active||this.popped)return
    let hand = this.owner ? hands.find(h=>h.id===this.owner&&h.open) : undefined
    if(this.owner&&!hand) {this.release();return}
    if(!this.owner) {
      if(this.pressure>.08)return
      hand=hands.find(h=>h.open&&Math.abs(h.palm.x-target.x)<target.width*.7&&Math.abs(h.palm.y-target.y)<Math.max(55,target.width*.48))
      if(!hand)return
      this.owner=hand.id;this.startY=hand.palm.y;this.peak=0;this.counted=false;this.strokeBase=this.count
    }
    if(!hand)return
    if(Math.abs(hand.palm.x-target.x)>target.width*1.25) {this.release();return}
    this.lastSeen=now
    this.pressure=Math.max(0,Math.min(1,(hand.palm.y-this.startY)/target.travel))
    if(this.pressure>this.peak) {
      this.air=Math.min(1,Math.max(this.air,(this.strokeBase+this.pressure)/this.target))
      this.peak=this.pressure
    }
    if(this.pressure>=.9&&!this.counted){this.count++;this.counted=true;this.air=Math.max(this.air,this.count/this.target)}
    if(this.count>=this.target) {this.air=1;this.popped=true;this.release();return}
    // A return to the top begins the next stroke, even if the same palm stays nearby.
    if(this.peak>.15&&this.pressure<.08){this.release()}
  }
  tick(now: number) {
    const dt=this.lastTick?Math.min(.1,(now-this.lastTick)/1000):1/60;this.lastTick=now
    if(this.owner&&now-this.lastSeen>250)this.release()
    if(!this.owner){this.pressure*=Math.exp(-dt*15);if(this.pressure<.001)this.pressure=0}
  }
}
