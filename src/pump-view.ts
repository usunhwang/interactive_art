import { PumpGame, isOpenPalm } from './pump-game'
import type { PumpPoint, PumpTarget } from './pump-game'

const rabbit = `<img class="pump-rabbit" src="${import.meta.env.BASE_URL}pump-rabbit.png" width="1312" height="1199" alt="분홍 볼과 긴 귀를 가진 노란 토끼" draggable="false">`

const pump = `<svg class="pump-machine" viewBox="0 0 280 340" aria-label="빨간 공기 펌프" role="img">
 <path d="M164 125C290 138 251 283 164 268S3 239 45 186Q62 163 106 171" fill="none" stroke="#6582b7" stroke-width="17"/>
 <path d="M126 69v124m30-124v124" stroke="#9bb6c4" stroke-width="9"/>
 <g class="pump-handle"><rect x="49" y="24" width="183" height="34" rx="12" fill="#da3429"/><rect x="121" y="12" width="38" height="75" rx="8" fill="#443c4c"/></g>
 <rect x="101" y="177" width="82" height="137" rx="4" fill="#da3429"/>
 <path d="M90 179v-42l24-22h54l26 22v42Z" fill="#443c4c"/>
 <path d="M60 314q79-23 161 0v22H60Z" fill="#443c4c"/>
 <path d="M114 195v95" stroke="#f36a53" stroke-width="4" stroke-linecap="round"/>
 </svg>`

type BurstParticle = {x:number;y:number;vx:number;vy:number;rotation:number;spin:number;size:number;color:string;life:number}
export class PumpView {
  readonly game = new PumpGame()
  private root: HTMLElement
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private handle: SVGGElement
  private counter: HTMLElement
  private hint: HTMLElement
  private begin: HTMLButtonElement
  private again: HTMLButtonElement
  private cameraStop: HTMLButtonElement
  private particles: BurstParticle[]=[]
  private burstAt=0
  private last=0
  private lastVideo=-1
  private lastAir=-1
  private lastPressure=-1
  private live?: boolean
  private target: PumpTarget={x:0,y:0,width:160,travel:100}
  private palm?: PumpPoint
  private palmTime=0
  private loading=false
  private effects: HTMLCanvasElement
  private effectsCtx: CanvasRenderingContext2D
  private effectsPainted=false
  private paintedPalm?: PumpPoint
  private popLabel: HTMLElement
  private machine: SVGElement
  private bunnyWrap: HTMLElement
  private meterValue: HTMLElement
  private meterBar: HTMLElement
  private rabbitArt: HTMLImageElement
  constructor(root: HTMLElement,onStart:()=>void,onStop:()=>void) {
    this.root=root
    root.innerHTML=`<canvas class="pump-camera" aria-label="공기 펌프 게임 카메라"></canvas><div class="pump-wash"></div>
    <div class="pump-meter"><span>AIR LEVEL</span><strong>0<span>%</span></strong><div><i></i></div><small>0번 펌핑</small></div>
    <div class="pump-bunny-wrap">${rabbit}</div>
    <div class="pump-base"><span class="pump-hand-zone" aria-hidden="true">↓</span>${pump}</div>
    <div class="pump-actions"><p class="pump-accessible-hint" role="status">카메라를 켜고 펼친 손을 펌프 손잡이 근처로 가져오세요.</p><button class="pump-start">카메라로 시작하기 <span>↗</span></button><button class="pump-stop" hidden>카메라 끄기</button></div>
    <div class="pump-pop-label" hidden><button class="pump-again">다시 부풀리기 ↻</button></div>
    <canvas class="pump-particles" aria-hidden="true"></canvas>`
    this.canvas=root.querySelector('.pump-camera')!;this.ctx=this.canvas.getContext('2d',{alpha:false})!
    this.handle=root.querySelector('.pump-handle')!
    this.counter=root.querySelector('.pump-meter small')!;this.hint=root.querySelector('.pump-actions p')!
    this.begin=root.querySelector('.pump-start')!;this.again=root.querySelector('.pump-again')!;this.cameraStop=root.querySelector('.pump-stop')!
    this.effects=root.querySelector('.pump-particles')!;this.effectsCtx=this.effects.getContext('2d')!
    this.popLabel=root.querySelector('.pump-pop-label')!;this.machine=root.querySelector('.pump-machine')!;this.bunnyWrap=root.querySelector('.pump-bunny-wrap')!
    this.meterValue=root.querySelector('.pump-meter strong')!;this.meterBar=root.querySelector('.pump-meter i')!;this.rabbitArt=root.querySelector('.pump-rabbit')!
    this.begin.addEventListener('click',onStart);this.again.addEventListener('click',onStart);this.cameraStop.addEventListener('click',onStop)
    this.resize();this.reset()
  }
  resize() {
    const ratio=Math.min(devicePixelRatio||1,2)
    for(const c of [this.canvas,this.effects]){c.width=this.root.hidden?1:Math.round(innerWidth*ratio);c.height=this.root.hidden?1:Math.round(innerHeight*ratio)}
    this.effectsPainted=false;this.paintedPalm=undefined
    this.lastVideo=-1;this.game.release();if(!this.root.hidden)this.measure()
  }
  private measure() {
    const rect=this.machine.getBoundingClientRect()
    const scale=rect.width/280
    this.target={x:rect.left+140*scale,y:rect.top+41*scale,width:183*scale,travel:95*scale}
  }
  setLoading(){this.loading=true;this.begin.disabled=true;this.hint.textContent='카메라와 손 인식을 준비하고 있어요…'}
  start(){this.reset();this.game.start();this.begin.hidden=true;this.measure();this.hint.textContent='손을 펼쳐 손잡이를 잡고 아래로 눌러주세요.'}
  reset(){
    this.loading=false;this.game.reset();this.particles=[];this.palm=undefined;this.burstAt=0
    this.lastAir=-1;this.lastPressure=-1;this.lastVideo=-1
    this.root.classList.remove('popped','hand-grabbed');this.begin.disabled=false;this.begin.hidden=false
    this.hint.classList.remove('pump-error')
    this.popLabel.hidden=true
    this.hint.textContent='카메라를 켜고 펼친 손을 펌프 손잡이 근처로 가져오세요.'
  }
  error(message:string){this.reset();this.hint.textContent=message;this.hint.classList.add('pump-error')}
  clearHands(){this.game.release();this.palm=undefined}
  hands(data:{landmarks:PumpPoint[][];handedness:{categoryName:string}[][]},video:HTMLVideoElement){
    const aspect=innerWidth/innerHeight,source=video.videoWidth/video.videoHeight
    const cropX=Math.min(1,aspect/source),cropY=Math.min(1,source/aspect)
    const hands=data.landmarks.map((points,index)=>{
      const palm={x:0,y:0}
      for(const i of [0,5,9,13,17]){palm.x+=points[i]!.x/5;palm.y+=points[i]!.y/5}
      return {id:data.handedness[index]?.[0]?.categoryName??String(index),open:isOpenPalm(points),palm:{x:((1-palm.x-.5)/cropX+.5)*innerWidth,y:((palm.y-.5)/cropY+.5)*innerHeight}}
    })
    this.game.hands(hands,this.target,performance.now())
    this.palm=hands.find(h=>h.open)?.palm;this.palmTime=performance.now()
  }
  private burst(now:number) {
    this.burstAt=now;this.root.classList.add('popped');this.palm=undefined
    const rect=this.bunnyWrap.getBoundingClientRect(),x=rect.left+rect.width*.5,y=rect.top+rect.height*.55
    const colors=['#ef413b','#f6b5c0','#f3d877','#8dbdb6','#6c87ba','#fffaf0']
    this.particles=Array.from({length:180},(_,i)=>{
      const angle=Math.random()*Math.PI*2,speed=100+Math.random()*550
      return{x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed-140,rotation:Math.random()*6.28,spin:(Math.random()-.5)*12,size:3+Math.random()*10,color:colors[i%colors.length]!,life:2+Math.random()*1.8}
    })
    this.hint.textContent='완료'
  }
  render(video:HTMLVideoElement,live:boolean,now:number){
    const dt=Math.min(.04,this.last?(now-this.last)/1000:1/60);this.last=now;this.game.tick(now)
    if(this.live!==live){this.root.classList.toggle('pump-live',live);this.cameraStop.hidden=!live;this.live=live}
    const w=innerWidth,h=innerHeight
    if(!live&&this.lastVideo!==-2){this.ctx.fillStyle='#f4f1e7';this.ctx.fillRect(0,0,this.canvas.width,this.canvas.height);this.lastVideo=-2}
    if(live&&video.readyState>=2&&video.currentTime!==this.lastVideo){
      const scale=Math.max(w/video.videoWidth,h/video.videoHeight)
      this.ctx.setTransform(-this.canvas.width/w,0,0,this.canvas.height/h,this.canvas.width,0)
      this.ctx.drawImage(video,(w-video.videoWidth*scale)/2,(h-video.videoHeight*scale)/2,video.videoWidth*scale,video.videoHeight*scale)
      this.ctx.resetTransform();this.lastVideo=video.currentTime
    }
    const g=this.game
    if(g.popped&&!this.burstAt)this.burst(now)
    if(g.popped&&now-this.burstAt>900&&this.popLabel.hidden)this.popLabel.hidden=false
    if(this.lastAir!==g.air){
      const a=g.air
      // Inflate the reference artwork as a whole to preserve its face and colors.
      this.rabbitArt.style.transform=`scale(${1+a*.22}, ${1+a*.2})`
      const meter=`${Math.round(a*100)}<span>%</span>`
      if(this.meterValue.innerHTML!==meter)this.meterValue.innerHTML=meter
      this.meterBar.style.transform=`scaleX(${a})`
      this.counter.textContent=`${g.count}번 펌핑`
      this.lastAir=a
    }
    if(this.lastPressure!==g.pressure){this.handle.setAttribute('transform',`translate(0 ${g.pressure*95})`);this.lastPressure=g.pressure}
    const showPalm=!!this.palm&&now-this.palmTime<250&&!g.popped
    const palmMoved=showPalm && (this.paintedPalm?.x!==this.palm!.x||this.paintedPalm?.y!==this.palm!.y)
    if(this.particles.length||palmMoved||(!showPalm&&this.effectsPainted)) {
    const effects=this.effects,c=this.effectsCtx
    c.clearRect(0,0,effects.width,effects.height);c.setTransform(effects.width/w,0,0,effects.height/h,0,0)
    if(showPalm&&this.palm){
      c.strokeStyle='#79aca5';c.lineWidth=2;c.setLineDash([4,5]);c.beginPath();c.arc(this.palm.x,this.palm.y,28,0,Math.PI*2);c.stroke();c.setLineDash([])
    }
    for(const p of this.particles){p.life-=dt;p.vy+=400*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.rotation+=p.spin*dt
      c.save();c.translate(p.x,p.y);c.rotate(p.rotation);c.globalAlpha=Math.min(1,Math.max(0,p.life));c.fillStyle=p.color
      if(p.size>8){c.beginPath();c.arc(0,0,p.size*.55,0,6.283);c.fill()}else c.fillRect(-p.size/2,-p.size/2,p.size,p.size*1.8)
      c.restore()
    }
    let retained=0
    for(const p of this.particles)if(p.life>0&&p.y<h+40)this.particles[retained++]=p
    this.particles.length=retained
    c.resetTransform()
    this.paintedPalm=showPalm?{...this.palm!}:undefined
    this.effectsPainted=showPalm||retained>0
    }
    if(!this.loading&&g.active&&!g.popped&&showPalm){
      const hint=g.pressure>.08?'꾹 누르는 중… 손을 다시 올려서 한 번 더!':'펌프 위에서 손바닥을 아래로 내려주세요.'
      if(this.hint.textContent!==hint)this.hint.textContent=hint
    }
  }
}
