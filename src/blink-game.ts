export type EyeState = 'unknown' | 'open' | 'closed'

export class BlinkGame {
  phase: 'idle' | 'armed' | 'playing' | 'over' = 'idle'
  score = 0
  characterOpen = false
  eye: EyeState = 'unknown'
  paused = false
  private random: () => number
  private deadline = 0
  private pauseAt = 0
  private seenAt = -Infinity
  private candidate: EyeState = 'unknown'
  private candidateAt = 0
  private history: { at: number; open: boolean }[] = []

  constructor(random: () => number = Math.random) { this.random = random }
  start() {
    this.phase = 'armed'; this.score = 0; this.characterOpen = false
    this.eye = 'unknown'; this.candidate = 'unknown'; this.paused = false
    this.deadline = 0; this.seenAt = -Infinity; this.history = []
  }
  reset() { this.start(); this.phase = 'idle' }
  private duration() { return this.characterOpen ? 400 + this.random()*1100 : 800 + this.random()*1700 }
  pause(now: number) {
    if (this.phase === 'playing' && !this.paused) { this.paused = true; this.pauseAt = now }
    this.eye = 'unknown'; this.candidate = 'unknown'
  }
  tick(now: number) {
    if (this.phase !== 'playing' || this.paused) return
    if (now-this.seenAt > 500) { this.pause(now); return }
    while (now >= this.deadline) {
      this.characterOpen = !this.characterOpen
      this.history.push({ at: this.deadline, open: this.characterOpen })
      this.deadline += this.duration()
    }
    // Retain enough history to judge the camera frame's capture time, not its delivery time.
    if (this.history.length > 32) this.history.splice(0,this.history.length-32)
  }
  updateEyes(left: number | undefined, right: number | undefined, now: number) {
    if (this.phase === 'idle' || this.phase === 'over') return
    if (left === undefined || right === undefined || !Number.isFinite(left) || !Number.isFinite(right)) { this.pause(now); return }
    if (now-this.seenAt > 500 && this.phase === 'playing') this.pause(now)
    this.seenAt = now
    // Both lids must be closed; opening either eye counts as opening the eyes.
    const detected: EyeState = left >= .6 && right >= .6 ? 'closed' : left <= .35 || right <= .35 ? 'open' : 'unknown'
    if (detected === 'unknown') { this.candidate = 'unknown'; return }
    if (detected !== this.candidate) { this.candidate = detected; this.candidateAt = now; return }
    if (now-this.candidateAt < 45) return
    if (this.phase === 'armed') {
      this.eye = detected
      if (detected === 'closed') {
        this.phase = 'playing'; this.characterOpen = false
        this.history = [{ at: now, open: false }]; this.deadline = now+this.duration()
      }
      return
    }
    if (this.paused) {
      if (detected === 'closed') {
        this.deadline += Math.max(0,now-this.pauseAt); this.paused = false; this.eye = 'closed'
        this.history = [{ at: now, open: this.characterOpen }]
      }
      return
    }
    this.tick(now)
    const previous = this.eye
    this.eye = detected
    if (previous === 'closed' && detected === 'open') this.score++
    const atCapture = this.history.findLast(item => item.at <= now)
    if (detected === 'open' && atCapture?.open) { this.phase = 'over'; this.characterOpen = true }
  }
}
