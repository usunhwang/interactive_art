import { PhotoGame, photoHand } from './photo-game'
import type { PhotoPoint, PhotoRect } from './photo-game'
import { createPhotoFrame } from './photo-frame'
import { stepPhotos } from './photo-physics'
import type { FloatingPhoto, TouchFinger } from './photo-physics'

export class PhotoView {
  readonly game=new PhotoGame()
  private root:HTMLElement
  private begin:HTMLButtonElement
  private stop:HTMLButtonElement
  private hint:HTMLElement
  private countdown:HTMLElement
  private preview:HTMLCanvasElement
  private art?:HTMLCanvasElement
  private active=false
  private last=0
  private lastVideo=-1
  private videoAt=0
  private flashAt=-Infinity
  private fingertipMarkers:HTMLElement[]=[]
  private fingertipsAt=-Infinity
  private fingers=new Map<string,TouchFinger>()
  private viewport={width:innerWidth,height:innerHeight}
  private reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
  private shots:{canvas:HTMLCanvasElement;rect:PhotoRect;time:number;body:FloatingPhoto}[]=[]
  constructor(root:HTMLElement,onStart:()=>void,onStop:()=>void){
    this.root=root
    root.innerHTML=`<canvas class="photo-live-frame" hidden aria-label="촬영할 사진 프레임"></canvas><div class="photo-flash"></div><div class="photo-countdown" role="status" aria-live="assertive"></div>
      <button class="photo-back" aria-label="예제 목록으로 돌아가기">←</button><button class="photo-stop" aria-label="카메라 끄기" hidden>■</button>
      <div class="photo-intro"><span>06 / LITTLE MEMORIES</span><h2>손끝에 담는 순간</h2><p>양손 엄지와 검지를 모았다 펼쳐 프레임을 만드세요.<br>브이 포즈를 하면 3초 뒤 사진이 찍혀요.</p><button class="photo-start">카메라로 시작하기 ↗</button><small>사진은 이 화면에만 머물러요.</small></div><p class="photo-hint" role="status"></p>`
    this.begin=root.querySelector('.photo-start')!;this.stop=root.querySelector('.photo-stop')!;this.hint=root.querySelector('.photo-hint')!;this.countdown=root.querySelector('.photo-countdown')!;this.preview=root.querySelector('.photo-live-frame')!
    this.begin.onclick=onStart;this.stop.onclick=onStop
    this.fingertipMarkers=Array.from({length:4},(_,i)=>{
      const marker=document.createElement('span')
      marker.className=`photo-fingertip ${i%2?'photo-index':'photo-thumb'}`
      marker.hidden=true;marker.setAttribute('aria-hidden','true');root.append(marker)
      return marker
    })
    root.querySelector<HTMLButtonElement>('.photo-back')!.onclick=()=>document.getElementById('water-tab')?.click()
  }
  setLoading(){this.begin.disabled=true;this.stop.hidden=false;this.hint.textContent='카메라와 손 인식을 준비하고 있어요…'}
  cameraReady(){this.root.classList.add('photo-live');this.stop.hidden=false}
  start(){this.clearHands();this.active=true;this.cameraReady();this.game.reset();this.lastVideo=-1}
  reset(){this.clearHands();this.active=false;this.game.reset();this.art=undefined;this.preview.hidden=true;this.shots.forEach(s=>s.canvas.remove());this.shots=[];this.begin.disabled=false;this.stop.hidden=true;this.root.classList.remove('photo-live');this.countdown.textContent='';this.hint.textContent='';this.root.style.setProperty('--flash','0')}
  error(message:string){this.reset();this.hint.textContent=message}
  clearHands(){this.game.cancelCountdown();this.countdown.textContent='';this.hideFingertips()}
  private hideFingertips(){this.fingers.clear();this.fingertipsAt=-Infinity;this.fingertipMarkers.forEach(marker=>marker.hidden=true)}
  resize(){
    this.clearHands()
    for(const shot of this.shots){shot.body.x*=innerWidth/this.viewport.width;shot.body.y*=innerHeight/this.viewport.height}
    this.viewport={width:innerWidth,height:innerHeight}
  }
  hands(data:{landmarks:PhotoPoint[][];handedness?:{categoryName:string}[][]},video:HTMLVideoElement){
    if(!this.active)return
    const aspect=innerWidth/innerHeight,source=video.videoWidth/video.videoHeight||aspect
    const cropX=Math.min(1,aspect/source),cropY=Math.min(1,source/aspect)
    const hands=data.landmarks.map(points=>photoHand(points.map(p=>({x:((1-p.x-.5)/cropX+.5)*innerWidth,y:((p.y-.5)/cropY+.5)*innerHeight})))).filter(h=>h!==undefined)
    // Reuse the exact mirrored cover-crop coordinates used for frame gestures.
    const now=performance.now(),sampleDt=(now-this.fingertipsAt)/1000
    const nextFingers=new Map<string,TouchFinger>()
    this.fingertipsAt=now
    const fingertips=hands.slice(0,2).flatMap(hand=>[hand.thumb,hand.index])
    this.fingertipMarkers.forEach((marker,i)=>{
      const point=fingertips[i]
      marker.hidden=!point || point.x<0 || point.x>innerWidth || point.y<0 || point.y>innerHeight
      if(point&&!marker.hidden){
        const key=(data.handedness?.[Math.floor(i/2)]?.[0]?.categoryName??String(Math.floor(i/2)))+'-'+i%2
        const old=this.fingers.get(key)
        let vx=0,vy=0
        if(old&&sampleDt>0&&sampleDt<.25&&Math.hypot(point.x-old.x,point.y-old.y)<Math.min(innerWidth,innerHeight)*.25){
          vx=(point.x-old.x)/Math.max(.016,sampleDt);vy=(point.y-old.y)/Math.max(.016,sampleDt)
          const speed=Math.hypot(vx,vy);if(speed>1200){vx*=1200/speed;vy*=1200/speed}
        }
        nextFingers.set(key,{x:point.x,y:point.y,vx,vy})
      }
      if(point){marker.style.left=`${point.x}px`;marker.style.top=`${point.y}px`}
    })
    this.fingers=nextFingers
    const before=this.game.state
    this.game.input(hands,performance.now(),innerWidth,innerHeight)
    if(this.game.state==='SIZING'&&before!=='SIZING'){this.art=undefined;this.preview.hidden=true}
  }
  private place(canvas:HTMLCanvasElement,r:PhotoRect){canvas.style.left=`${r.x*100}%`;canvas.style.top=`${r.y*100}%`;canvas.style.width=`${r.width*100}%`;canvas.style.height=`${r.height*100}%`}
  private capture(video:HTMLVideoElement,now:number){
    const r=this.game.rect
    if(!r||!this.art)return
    if(video.readyState<2||video.paused||now-this.videoAt>600){this.game.state='READY';this.hint.textContent='영상이 돌아오면 브이 포즈로 다시 촬영해주세요.';return}
    const shot=document.createElement('canvas'),ratio=Math.min(2,1200/(r.width*innerWidth),1200/(r.height*innerHeight))
    shot.width=Math.max(1,Math.round(r.width*innerWidth*ratio));shot.height=Math.max(1,Math.round(r.height*innerHeight*ratio))
    const c=shot.getContext('2d')!,sx=shot.width/(r.width*innerWidth),sy=shot.height/(r.height*innerHeight)
    const scale=Math.max(innerWidth/video.videoWidth,innerHeight/video.videoHeight)
    // Exactly the same cover crop and mirroring as the visible full-screen video.
    c.setTransform(-sx,0,0,sy,(innerWidth-r.x*innerWidth)*sx,-r.y*innerHeight*sy)
    c.drawImage(video,(innerWidth-video.videoWidth*scale)/2,(innerHeight-video.videoHeight*scale)/2,video.videoWidth*scale,video.videoHeight*scale)
    c.resetTransform();c.drawImage(this.art,0,0,shot.width,shot.height)
    shot.className='photo-memory';shot.setAttribute('aria-label','촬영한 사진');this.root.append(shot);this.place(shot,r)
    const phase=Math.random()*Math.PI*2
    this.shots.push({canvas:shot,rect:{...r},time:now,body:{
      x:(r.x+r.width/2)*innerWidth,y:(r.y+r.height/2)*innerHeight,
      width:r.width*innerWidth,height:r.height*innerHeight,
      vx:this.reducedMotion.matches?0:Math.cos(phase)*35,vy:this.reducedMotion.matches?0:Math.sin(phase)*28,angle:0,spin:0,phase,hit:0,
    }})
    // Keep GPU and canvas memory bounded during long sessions.
    if(this.shots.length>8){const old=this.shots.shift()!;old.canvas.remove();old.canvas.width=old.canvas.height=1}
    this.preview.hidden=true;this.flashAt=now
  }
  render(video:HTMLVideoElement,now:number){
    const dt=this.last?Math.min(.05,(now-this.last)/1000):1/60;this.last=now
    if(!this.active)return
    if(this.fingertipsAt!==-Infinity && now-this.fingertipsAt>250)this.hideFingertips()
    if(video.currentTime!==this.lastVideo){this.lastVideo=video.currentTime;this.videoAt=now}
    if(this.game.tick(now,dt))this.capture(video,now)
    const g=this.game,r=g.rect
    if(r&&(g.state==='READY'||g.state==='COUNTDOWN')){
      if(!this.art){
        const scale=Math.min(2,1100/(r.width*innerWidth),1100/(r.height*innerHeight))
        this.art=createPhotoFrame(Math.round(r.width*innerWidth*scale),Math.round(r.height*innerHeight*scale))
        this.preview.width=this.art.width;this.preview.height=this.art.height;this.preview.getContext('2d')!.drawImage(this.art,0,0)
      }
      this.preview.hidden=false;this.place(this.preview,r)
    }
    const count=g.state==='COUNTDOWN'?String(Math.max(1,Math.ceil((g.deadline-now)/1000))):''
    if(this.countdown.textContent!==count)this.countdown.textContent=count
    const hint=g.state==='WAITING'?'양손 엄지와 검지, 네 손끝을 한곳에 모아보세요.':g.state==='SIZING'?'네 손끝을 펼쳐 원하는 크기의 프레임을 만드세요.':g.state==='READY'?'크기를 정했다면 한 손으로 브이 ✌':g.state==='COUNTDOWN'?'프레임을 고정했어요. 포즈를 취해보세요!':'사진을 손끝으로 톡 밀어보세요. 네 손끝을 다시 모으면 새 사진을 만들어요.'
    if(this.hint.textContent!==hint)this.hint.textContent=hint
    this.root.style.setProperty('--flash',String(Math.max(0,1-(now-this.flashAt)/320)))
    const reduced=this.reducedMotion.matches
    for(const shot of this.shots){
      const age=Math.max(0,(now-shot.time)/1000),arrival=1-Math.exp(-age*2.5)
      const baseWidth=shot.rect.width*innerWidth,baseHeight=baseWidth*shot.canvas.height/shot.canvas.width
      const targetScale=Math.min(1,Math.min(innerWidth*.38,320)/baseWidth,innerHeight*.36/baseHeight)
      const scale=1+(targetScale-1)*arrival
      shot.body.width=baseWidth*scale;shot.body.height=baseHeight*scale
    }
    // A motion sample is only applied briefly; a stopped finger cannot keep injecting energy.
    const fingers=[...this.fingers.values()].map(f=>({...f,vx:now-this.fingertipsAt<100?f.vx:0,vy:now-this.fingertipsAt<100?f.vy:0}))
    stepPhotos(this.shots.map(s=>s.body),fingers,dt,innerWidth,innerHeight,now/1000,reduced)
    for(const shot of this.shots){
      const b=shot.body
      shot.canvas.style.left='0';shot.canvas.style.top='0'
      shot.canvas.style.width=`${b.width}px`;shot.canvas.style.height=`${b.height}px`
      shot.canvas.style.transform=`translate(${b.x-b.width/2}px,${b.y-b.height/2}px) rotate(${b.angle}rad)`
      shot.canvas.style.setProperty('--contact',String(b.hit))
    }
  }
}
