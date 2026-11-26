export type BodyPoint = { x: number; y: number; visibility?: number }
export const blessings = ['머리', '가슴', '왼쪽 어깨', '오른쪽 어깨', '합장']
export function bodyTargets(p: BodyPoint[]) {
  if (p.length < 25 || [0, 11, 12].some(i => (p[i]!.visibility ?? 1) < .55)) return
  const left = p[11]!, right = p[12]!, nose = p[0]!
  const center = { x: (left.x+right.x)/2, y: (left.y+right.y)/2 }
  const span = Math.hypot(left.x-right.x, left.y-right.y)
  if (span < .08) return
  return { span, targets: [{ x: nose.x, y: nose.y-span*.27 }, { x: center.x, y: center.y+span*.32 }, left, right], center }
}
export class AscensionGame {
  step = 0
  private since = -1
  private last = -Infinity
  reset() { this.step = 0; this.clear() }
  clear() { this.since = -1; this.last = -Infinity }
  update(pose: BodyPoint[], hands: BodyPoint[][], now: number) {
    if (this.step === 5) return false
    if (now-this.last > 350) this.since = -1
    this.last = now
    const body = bodyTargets(pose)
    if (!body) { this.since = -1; return false }
    const distance = (a: BodyPoint, b: BodyPoint) => Math.hypot(a.x-b.x, a.y-b.y)
    const valid = hands.filter(h => h.length >= 21)
    let touching = false
    if (this.step < 4) {
      const target = body.targets[this.step]!
      touching = valid.some(h => [8, 12, 16].some(i => distance(h[i]!, target) < body.span*.34))
    } else if (valid.length === 2) {
      const [a, b] = valid as [BodyPoint[], BodyPoint[]]
      const chest = body.targets[1]!
      touching = distance(a[9]!, b[9]!) < body.span*.29 && distance(a[12]!, b[12]!) < body.span*.30
        && a[12]!.y < a[0]!.y-body.span*.12 && b[12]!.y < b[0]!.y-body.span*.12
        && distance(a[9]!, chest) < body.span*.65 && distance(b[9]!, chest) < body.span*.65
    }
    if (!touching) { this.since = -1; return false }
    if (this.since < 0) this.since = now
    if (now-this.since < (this.step === 4 ? 650 : 350)) return false
    this.step++; this.since = -1
    return this.step === 5
  }
}
