import { AscensionGame, blessings, bodyTargets } from './ascension-game'
import type { BodyPoint } from './ascension-game'

export class AscensionView {
  private root: HTMLElement
  private canvas: HTMLCanvasElement
  private c: CanvasRenderingContext2D
  private person = document.createElement('canvas')
  private wingImage = new Image()
  private hint: HTMLElement
  private steps: HTMLElement[]
  private begin: HTMLButtonElement
  private stop: HTMLButtonElement
  private again: HTMLButtonElement
  private game = new AscensionGame()
  private active = false
  private pose: BodyPoint[] = []
  private last = -Infinity
  private risen = -1
  private audio?: AudioContext
  private voices: OscillatorNode[] = []
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  get finished() { return this.risen >= 0 }
  constructor(root: HTMLElement, onStart: () => void, onStop: () => void) {
    this.root = root
    this.wingImage.src = `${import.meta.env.BASE_URL}images/ascension/white-wing.png`
    root.innerHTML = `<canvas class="ascension-art"></canvas><div class="ascension-intro"><span>07 / INTO THE LIGHT</span><div class="ascension-symbol">✧</div><h2>빛이 머무는 순간</h2><p>머리, 가슴, 왼쪽 어깨, 오른쪽 어깨, 그리고 합장.<br>금빛 후광과 날개를 펼치고 하늘에 머물러보세요.</p><button class="ascension-start">카메라로 시작하기 ↗</button><small>머리와 양쪽 어깨가 보이게 서주세요.<br>합장을 완성한 순간의 모습이 하늘에서 둥둥 떠요.</small></div><button class="ascension-back" aria-label="예제 목록으로 돌아가기">←</button><button class="ascension-stop" hidden>카메라 끄기</button><div class="ascension-steps">${blessings.map((s,i)=>`<span>${i+1} ${s}</span>`).join('')}</div><p class="ascension-hint" role="status"></p><button class="ascension-again" hidden>다시 성호 긋기 ↻</button>`
    this.canvas = root.querySelector('canvas')!; this.c = this.canvas.getContext('2d')!
    this.hint = root.querySelector('.ascension-hint')!; this.steps = [...root.querySelectorAll<HTMLElement>('.ascension-steps span')]
    this.begin = root.querySelector('.ascension-start')!; this.stop = root.querySelector('.ascension-stop')!; this.again = root.querySelector('.ascension-again')!
    this.begin.onclick = () => {
      this.unlockAudio(); this.begin.disabled = true
      this.hint.textContent = '날개를 준비하고 있어요…'
      void this.wingImage.decode().then(() => {
        if (this.root.hidden) { this.begin.disabled = false; return }
        onStart()
      }).catch(() => { this.begin.disabled = false; this.hint.textContent = '날개 이미지를 불러오지 못했어요. 다시 시작해주세요.' })
    }
    this.stop.onclick = onStop
    this.again.onclick = () => { this.stopSound(); this.game.reset(); this.risen = -1; this.again.hidden = true; this.pose = []; this.last = -Infinity; this.updateHint() }
    root.querySelector<HTMLButtonElement>('.ascension-back')!.onclick = () => document.getElementById('water-tab')?.click()
    this.resize()
  }
  private unlockAudio() {
    try { this.audio ??= new AudioContext(); void this.audio.resume().catch(()=>{}) } catch { /* Visual effect remains available. */ }
  }
  private stopSound() { for (const v of this.voices) { try { v.stop() } catch {} }; this.voices = [] }
  private fanfare() {
    const a = this.audio; if (!a) return
    this.stopSound()
    const master = a.createGain(); master.gain.value = .16; master.connect(a.destination)
    const delay = a.createDelay(1), feedback = a.createGain(); delay.delayTime.value = .31; feedback.gain.value = .28
    master.connect(delay); delay.connect(feedback); feedback.connect(delay); delay.connect(a.destination)
    const t = a.currentTime
    // Layered low organ, brass-like harmonics, and a rising major chord.
    for (const [index, frequency] of [65.406,130.813,196,261.626,329.628,392,523.251,659.255,783.991].entries()) {
      const o = a.createOscillator(), g = a.createGain(), filter = a.createBiquadFilter()
      o.type = index < 3 ? 'triangle' : 'sawtooth'; o.frequency.value = frequency; o.detune.value = (index%3-1)*4
      filter.type = 'lowpass'; filter.frequency.value = index < 3 ? 600 : 1700
      const start = t+index*.09
      g.gain.setValueAtTime(0,start); g.gain.linearRampToValueAtTime(index<3?.24:.07,start+.8)
      g.gain.setTargetAtTime(.025,start+3,1); g.gain.linearRampToValueAtTime(0,t+9)
      o.connect(filter); filter.connect(g); g.connect(master); o.start(start); o.stop(t+9.1); this.voices.push(o)
    }
    window.setTimeout(()=>{ master.disconnect(); delay.disconnect(); feedback.disconnect() },11000)
  }
  setLoading() { this.begin.disabled = true; this.stop.hidden = false; this.hint.textContent = '카메라와 몸 인식을 준비하고 있어요…' }
  cameraReady() { this.root.classList.add('ascension-live'); this.stop.hidden = false }
  start() { this.active = true; this.game.reset(); this.risen = -1; this.cameraReady(); this.updateHint() }
  reset() { this.active = false; this.clearHands(); this.game.reset(); this.risen = -1; this.stopSound(); this.root.classList.remove('ascension-live'); this.begin.disabled = false; this.stop.hidden = true; this.again.hidden = true; this.hint.textContent = ''; this.person.width = this.person.height = 1 }
  error(message: string) { this.reset(); this.hint.textContent = message }
  clearHands() { this.game.clear(); if (this.risen < 0) this.pose = []; this.last = -Infinity; this.stopSound() }
  resize() { this.canvas.width = Math.round(innerWidth*Math.min(devicePixelRatio,1.5)); this.canvas.height = Math.round(innerHeight*Math.min(devicePixelRatio,1.5)) }
  private updateHint() {
    this.steps.forEach((s,i)=>{ s.classList.toggle('done',i<this.game.step); s.classList.toggle('current',i===this.game.step) })
    this.hint.textContent = this.risen >= 0 ? '빛 속에서 잠시 머물러보세요' : `${this.game.step+1}. ${blessings[this.game.step]}${this.game.step===4?' — 두 손을 세워 모아주세요':'에 손끝을 대고 잠깐 멈춰주세요'}`
  }
  input(data: { pose: BodyPoint[]; hands: BodyPoint[][]; time: number; cutout?: ImageBitmap }) {
    try {
      if (!this.active || this.risen >= 0 || performance.now()-data.time > 700) return
      this.pose = data.pose; this.last = performance.now()
      if (!bodyTargets(data.pose)) { this.game.clear(); this.hint.textContent = '머리와 양쪽 어깨가 모두 보이게 서주세요'; return }
      const previous = this.game.step
      if (this.game.update(data.pose,data.hands,data.time) && data.cutout) {
        this.person.width = data.cutout.width; this.person.height = data.cutout.height
        this.person.getContext('2d')!.drawImage(data.cutout,0,0)
        this.risen = performance.now(); this.again.hidden = false; this.fanfare()
      } else if (this.game.step === 5) { this.game.step = 4; this.game.clear() }
      if (previous !== this.game.step || this.risen < 0) this.updateHint()
    } finally { data.cutout?.close() }
  }
  private sky(t: number, intensity: number) {
    const c = this.c, w = innerWidth, h = innerHeight
    const g = c.createRadialGradient(w*.5,h*.32,5,w*.5,h*.35,h*.85)
    g.addColorStop(0,'#fffbe0'); g.addColorStop(.15,'#f5d17a'); g.addColorStop(.43,'#987043'); g.addColorStop(1,'#181723')
    c.globalAlpha = intensity; c.fillStyle = g; c.fillRect(0,0,w,h)
    c.save(); c.translate(w*.5,h*.32); c.rotate(t*.014)
    for(let i=0;i<70;i++) {
      c.rotate(Math.PI*2/70); c.beginPath(); c.moveTo(0,0); c.lineTo(-h*.018,h*1.5); c.lineTo(h*.018,h*1.5); c.closePath()
      c.fillStyle = `rgba(255,238,175,${.025+.075*(.5+.5*Math.sin(i*2.4))})`; c.fill()
    }
    c.restore()
    c.save(); c.globalCompositeOperation = 'screen'
    const beam = c.createLinearGradient(w*.5-w*.12,0,w*.5+w*.12,0)
    beam.addColorStop(0,'#fff0'); beam.addColorStop(.5,'#fff5d899'); beam.addColorStop(1,'#fff0')
    c.fillStyle=beam; c.fillRect(w*.38,0,w*.24,h)
    c.fillStyle='#fff9d833'; c.fillRect(w*.15,h*.28,w*.7,Math.max(3,h*.008))
    c.restore()
    // Soft cloud banks frame the subject without obscuring the central silhouette.
    for(let i=0;i<48;i++) {
      const side=i%2, x=side?w+30: -30, y=((i*137)%1100)/1100*h
      const radius=50+(i*37%120), drift=Math.sin(t*.15+i)*18
      const cloud=c.createRadialGradient(x+drift,y,0,x+drift,y,radius*2)
      cloud.addColorStop(0,'#fff0c580'); cloud.addColorStop(.45,'#d8a76b55'); cloud.addColorStop(1,'#805c3900')
      c.fillStyle=cloud; c.fillRect(x+drift-radius*2,y-radius*2,radius*4,radius*4)
    }
    for(let i=0;i<70;i++) {
      const x=(Math.sin(i*187.7)*.5+.5)*w, y=(h+i*79-t*(8+i%9))%h
      c.fillStyle=`rgba(255,246,194,${.2+.5*(.5+.5*Math.sin(i+t))})`; c.beginPath(); c.arc(x,y,1+i%3*.6,0,Math.PI*2); c.fill()
    }
    c.globalAlpha=1
  }
  private wing(x: number,y: number,side: number,size: number,t: number,reveal: number) {
    if (!this.wingImage.complete || !this.wingImage.naturalWidth) return
    const c=this.c, width=size*1.9, height=width*this.wingImage.naturalHeight/this.wingImage.naturalWidth
    c.save(); c.translate(x,y); c.scale(side*(.65+.35*reveal),1)
    c.rotate((1-reveal)*.22+Math.sin(t*1.4)*.025)
    c.globalAlpha=Math.min(1,reveal*2)
    c.shadowColor='#fff2cf88'; c.shadowBlur=8
    // The feathered shoulder root is at 12% x / 80% y in the transparent sprite.
    c.drawImage(this.wingImage,-width*.12,-height*.8,width,height)
    c.restore()
  }
  render(video: HTMLVideoElement, now: number) {
    const c=this.c,w=innerWidth,h=innerHeight,t=this.reduced?0:now/1000
    c.setTransform(this.canvas.width/w,0,0,this.canvas.height/h,0,0); c.clearRect(0,0,w,h)
    if(!this.active) { this.sky(t,1); return }
    if(this.risen<0) {
      if(video.readyState>=2) {
        const scale=Math.max(w/video.videoWidth,h/video.videoHeight)
        c.save(); c.translate(w,0); c.scale(-1,1); c.drawImage(video,(w-video.videoWidth*scale)/2,(h-video.videoHeight*scale)/2,video.videoWidth*scale,video.videoHeight*scale); c.restore()
      }
      if(now-this.last>500) { this.game.clear(); this.pose=[]; this.hint.textContent='머리와 양쪽 어깨가 보이게 서주세요' }
      const body=bodyTargets(this.pose)
      if(body && this.game.step<4) {
        const p=body.targets[this.game.step]!, scale=Math.max(w/video.videoWidth,h/video.videoHeight)
        const x=w-((w-video.videoWidth*scale)/2+p.x*video.videoWidth*scale),y=(h-video.videoHeight*scale)/2+p.y*video.videoHeight*scale
        c.beginPath(); c.arc(x,y,24,0,Math.PI*2); c.strokeStyle='#ffe5a0'; c.lineWidth=2; c.stroke(); c.fillStyle='#fff7d3'; c.font='15px sans-serif'; c.textAlign='center'; c.fillText(String(this.game.step+1),x,y+5)
      }
      return
    }
    this.sky(t,1)
    const progress=Math.min(1,(now-this.risen)/2500),ease=1-(1-progress)**3
    const body=bodyTargets(this.pose)
    // Keep a frozen, segmented portrait and its shoulder anchors together during levitation.
    const points=this.pose.filter(p=>(p.visibility??1)>.5)
    const minY=Math.max(0,Math.min(...points.map(p=>p.y))-.12),maxY=Math.min(1,Math.max(...points.map(p=>p.y))+.1)
    const minX=Math.max(0,Math.min(...points.map(p=>p.x))-.1),maxX=Math.min(1,Math.max(...points.map(p=>p.x))+.1)
    const pw=this.person.width,ph=this.person.height
    const scale=Math.min(h*.66/((maxY-minY)*ph),w*.48/((maxX-minX)*pw))
    const dw=pw*scale,dh=ph*scale
    const x=w/2-(1-(minX+maxX)/2)*dw, y=h*.24-minY*dh+(1-ease)*h*.13+(this.reduced?0:Math.sin(t*1.5)*h*.009)
    const anchor=(p:BodyPoint)=>({x:x+(1-p.x)*dw,y:y+p.y*dh})
    const head=anchor(this.pose[0]!), shoulderA=anchor(this.pose[11]!),shoulderB=anchor(this.pose[12]!)
    const halo=c.createRadialGradient(head.x,head.y,10,head.x,head.y,h*.32)
    halo.addColorStop(0,'#ffffeddd');halo.addColorStop(.3,'#ffde7d88');halo.addColorStop(1,'#ffe38b00')
    c.fillStyle=halo;c.fillRect(head.x-h*.32,head.y-h*.32,h*.64,h*.64)
    const left=shoulderA.x<shoulderB.x?shoulderA:shoulderB, right=left===shoulderA?shoulderB:shoulderA
    const wingSize=Math.max(1,Math.min(w*.26,h*.30,(left.x-16)/1.8,(w-right.x-16)/1.8,(Math.min(left.y,right.y)-24)/1.12))
    this.wing(left.x,left.y,-1,wingSize,t,.2+.8*ease)
    this.wing(right.x,right.y,1,wingSize,t,.2+.8*ease)
    c.save();c.translate(x+dw,y);c.scale(-1,1);c.drawImage(this.person,0,0,dw,dh);c.restore()
    c.save();c.strokeStyle='#fff2b5';c.lineWidth=3;c.shadowColor='#ffcf68';c.shadowBlur=25
    c.beginPath();c.ellipse(head.x,head.y-(body?.span??.2)*dh*.65,Math.max(25,wingSize*.35),10,0,0,Math.PI*2);c.stroke();c.restore()
  }
}
