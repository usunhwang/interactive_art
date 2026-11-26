import { BlinkGame } from './blink-game'

// Vector artwork keeps both expressions sharp without loading separate bitmap assets.
const character = `<svg class="blink-character" viewBox="0 0 320 350" role="img" aria-label="눈을 감고 있는 콧수염 캐릭터">
 <defs>
  <radialGradient id="skin" cx="45%" cy="26%" r="80%"><stop stop-color="#fff1c9"/><stop offset=".68" stop-color="#f7d9a7"/><stop offset="1" stop-color="#e9b58b"/></radialGradient>
  <radialGradient id="blush"><stop stop-color="#f4b38b" stop-opacity=".8"/><stop offset="1" stop-color="#f4b38b" stop-opacity="0"/></radialGradient>
  <linearGradient id="shirt" x2="0" y2="1"><stop stop-color="#df614e"/><stop offset="1" stop-color="#bd4035"/></linearGradient>
  <filter id="soft-shadow" x="-30%" y="-20%" width="160%" height="150%"><feDropShadow dx="0" dy="8" stdDeviation="6" flood-color="#805b3c" flood-opacity=".12"/></filter>
 </defs>
 <ellipse cx="160" cy="328" rx="92" ry="12" fill="#cfbaa0" opacity=".23"/>
 <path d="M104 350Q112 274 142 271H177Q208 282 218 350" fill="url(#shirt)"/>
 <path d="M141 266V286Q160 302 180 285V265" fill="#edc29a"/>
 <g filter="url(#soft-shadow)">
 <path d="M64 103Q38 138 48 205L75 221 82 104M249 103Q280 141 271 202L245 222 238 105" fill="#362516"/>
 <ellipse cx="68" cy="212" rx="19" ry="30" fill="#edbc91"/><ellipse cx="252" cy="212" rx="19" ry="30" fill="#edbc91"/>
 <path d="M160 49C95 49 67 105 66 168L59 225Q60 286 119 293Q160 306 203 292Q260 283 260 224L252 166C251 103 223 49 160 49" fill="url(#skin)"/>
 <path d="M67 168Q65 137 75 110L65 108Q48 139 55 181" fill="#3b2919"/>
 <path d="M252 169Q256 137 245 111L256 109Q274 142 265 182" fill="#3b2919"/>
 <ellipse cx="94" cy="232" rx="33" ry="33" fill="url(#blush)"/><ellipse cx="227" cy="232" rx="33" ry="33" fill="url(#blush)"/>
 <path d="M97 157L106 144 135 164 133 170Z M185 164L214 144 224 156 186 171Z" fill="#352617"/>
 <g class="character-open-eyes" fill="#090b0b">
  <ellipse cx="118" cy="191" rx="17" ry="18"/><ellipse cx="203" cy="191" rx="17" ry="18"/>
  <path d="M104 181l-9-5 4 10-10 2 12 5M218 181l9-5-4 10 10 2-12 5"/>
  <g fill="#fff"><path d="M114 179l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z M199 179l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/><circle cx="124" cy="198" r="3"/><circle cx="209" cy="198" r="3"/></g>
 </g>
 <g class="character-closed-eyes" fill="none" stroke="#352617" stroke-width="5" stroke-linecap="round"><path d="M101 189Q118 204 135 188M186 188Q203 204 220 189"/></g>
 <path d="M147 239Q125 240 119 263Q136 261 145 256L142 268Q158 277 166 264Q180 278 190 266L186 256 203 263Q195 238 176 237Z" fill="#342217"/>
 <path d="M140 215Q123 236 144 240H176Q196 235 181 215" fill="#ffe6b8" stroke="#21180f" stroke-width="5" stroke-linecap="round"/>
 <path d="M149 280Q161 285 174 279" fill="none" stroke="#b77757" stroke-width="3" stroke-linecap="round"/>
 </g></svg>`

export class BlinkView {
  readonly game = new BlinkGame()
  private root: HTMLElement
  private preview: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private signature = ''
  private videoTime = -1
  private loading = false
  private errorMessage = ''
  private cameraLive: boolean | undefined
  constructor(root: HTMLElement, onStart: () => void) {
    this.root = root
    root.innerHTML = `<p class="blink-instruction" id="blink-hint" role="status">카메라를 보고 두 눈을 감으면 시작합니다!</p>
      <div class="blink-arena"><article class="character-card"><div class="card-label"><span>THE WATCHER</span><span id="character-state">눈 감음</span></div>${character}<span class="character-caption">나도 가끔은 눈을 뜰 거야.</span></article>
      <span class="blink-versus">×</span><article class="player-card"><div class="card-label"><span>YOU</span><span id="player-state">준비 중</span></div><div class="player-camera"><canvas id="blink-preview" aria-label="내 카메라 화면"></canvas><span class="camera-placeholder">◡ ◡<small>카메라로 눈을 인식해요</small></span></div><span class="character-caption">눈 감고, 타이밍을 기다려요.</span></article></div>
      <div id="blink-result" class="blink-result" hidden><div class="result-card"><span class="result-eyebrow">CAUGHT YOU!</span><div class="result-eye">◉ ◉</div><h2>동시에 눈을 떴어요!</h2><span class="final-score-label">FINAL SCORE</span><strong id="blink-final-score">0</strong><button id="blink-restart" class="blink-primary">다시 시작 <span>↻</span></button></div></div>`
    this.preview = root.querySelector<HTMLCanvasElement>('#blink-preview')!
    this.preview.width = 400; this.preview.height = 400
    this.ctx = this.preview.getContext('2d', { alpha: false })!
    root.querySelector('#blink-restart')!.addEventListener('click',onStart)
  }
  get finished() { return this.game.phase === 'over' }
  setLoading() {
    this.loading = true
    this.root.querySelector('#blink-hint')!.textContent = '카메라와 눈 인식을 준비하고 있어요…'
  }
  start() {
    this.loading = false; this.errorMessage = ''; this.game.start(); this.signature = ''
  }
  reset() {
    this.loading = false; this.errorMessage = ''; this.game.reset(); this.signature = ''; this.videoTime = -1
  }
  error(message: string) {
    this.reset()
    this.errorMessage = message
  }
  private stateKey() { const g=this.game;return `${g.phase}:${g.score}:${g.characterOpen}:${g.eye}:${g.paused}` }
  render(video: HTMLVideoElement, live: boolean, now: number) {
    const g = this.game
    g.tick(now)
    if (this.cameraLive !== live) {
      this.root.classList.toggle('has-camera',live)
      this.cameraLive = live
    }
    if(live && video.readyState >= 2 && video.currentTime !== this.videoTime) {
      const side=Math.min(video.videoWidth,video.videoHeight)
      this.ctx.save();this.ctx.translate(400,0);this.ctx.scale(-1,1)
      this.ctx.drawImage(video,(video.videoWidth-side)/2,(video.videoHeight-side)/2,side,side,0,0,400,400)
      this.ctx.restore();this.videoTime=video.currentTime
    }
    const key = this.stateKey()
    if(this.signature===key || this.loading)return
    this.signature=key
    this.root.classList.toggle('eyes-open',g.characterOpen)
    this.root.querySelector('svg')!.setAttribute('aria-label',`눈을 ${g.characterOpen?'뜨고':'감고'} 있는 콧수염 캐릭터`)
    this.root.querySelector('#character-state')!.textContent=g.characterOpen?'눈 뜸':'눈 감음'
    this.root.querySelector('#player-state')!.textContent=g.eye==='open'?'눈 뜸':g.eye==='closed'?'눈 감음':'인식 대기'
    this.root.querySelector<HTMLElement>('#blink-result')!.hidden=g.phase!=='over'
    this.root.querySelector('#blink-final-score')!.textContent=String(g.score)
    this.root.querySelector('#blink-hint')!.textContent=this.errorMessage || '카메라를 보고 두 눈을 감으면 시작합니다!'
  }
}
