export type RubberPoint = { x: number; y: number }
export type RubberHand = { id: string; point: RubberPoint; ratio: number }
export const faceOval = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]

export function containsPoint(point: RubberPoint, polygon: RubberPoint[]) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!, b = polygon[j]!
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x) inside = !inside
  }
  return inside
}

// The widening Gaussian keeps even long pulls smooth and prevents mesh folds.
export function rubberRadius(faceWidth: number, x: number, y: number) {
  return Math.max(24, faceWidth * .48 + Math.hypot(x, y))
}
export function rubberWeight(point: RubberPoint, anchor: RubberPoint, radius: number) {
  return Math.exp(-((point.x-anchor.x)**2+(point.y-anchor.y)**2)/(radius*radius))
}

export class RubberGame {
  anchor: RubberPoint = { x: 0, y: 0 }
  offset: RubberPoint = { x: 0, y: 0 }
  velocity: RubberPoint = { x: 0, y: 0 }
  target: RubberPoint = { x: 0, y: 0 }
  heldBy: string | undefined
  private closed = new Set<string>()
  private lastInput = -Infinity
  get deforming() { return this.heldBy !== undefined || Math.hypot(this.offset.x,this.offset.y,this.velocity.x,this.velocity.y) > .3 }
  reset() {
    this.heldBy = undefined; this.closed.clear(); this.lastInput = -Infinity
    this.offset = { x: 0, y: 0 }; this.velocity = { x: 0, y: 0 }; this.target = { x: 0, y: 0 }
  }
  release() { this.heldBy = undefined; this.target = { x: 0, y: 0 } }
  input(hands: RubberHand[], polygon: RubberPoint[], now: number) {
    if (now-this.lastInput > 280) this.release()
    this.lastInput = now
    const fresh = new Set(hands.map(hand => hand.id))
    if (this.heldBy && !fresh.has(this.heldBy)) this.release()
    for (const id of this.closed) if (!fresh.has(id)) this.closed.delete(id)
    for (const hand of hands) {
      if (!Number.isFinite(hand.point.x+hand.point.y+hand.ratio)) continue
      const wasClosed = this.closed.has(hand.id)
      const pinching = hand.ratio < (wasClosed ? .48 : .28)
      if (pinching) this.closed.add(hand.id)
      else this.closed.delete(hand.id)
      if (this.heldBy === hand.id) {
        if (!pinching) this.release()
        else this.target = { x: hand.point.x-this.anchor.x, y: hand.point.y-this.anchor.y }
      } else if (pinching && !wasClosed && !this.deforming && containsPoint(hand.point, polygon)) {
        this.anchor = { ...hand.point }; this.heldBy = hand.id
        this.offset = { x: 0, y: 0 }; this.velocity = { x: 0, y: 0 }; this.target = { x: 0, y: 0 }
      }
    }
  }
  step(now: number, dt: number) {
    if (now-this.lastInput > 280) this.release()
    // Bounded substeps make the spring stable after slow frames or tab switches.
    let remaining = Math.min(.05, Math.max(0,dt))
    while (remaining > 0) {
      const h = Math.min(1/240,remaining)
      for (const axis of ['x','y'] as const) {
        const stiffness = this.heldBy ? 480 : 155, damping = this.heldBy ? 38 : 13
        this.velocity[axis] += ((this.target[axis]-this.offset[axis])*stiffness-this.velocity[axis]*damping)*h
        this.offset[axis] += this.velocity[axis]*h
      }
      remaining -= h
    }
    if (!this.deforming) { this.offset = { x: 0, y: 0 }; this.velocity = { x: 0, y: 0 } }
  }
}
