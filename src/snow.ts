import { blurFallback } from './blur'
type Point = { x: number; y: number }
type Flake = Point & { vx: number; vy: number; r: number; age: number; seed: number }
export type Scene = { pixels: Float32Array | Uint8Array; width: number; height: number; face: Point[] }

export class Snow {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private fog = document.createElement('canvas')
  private fogCtx = this.fog.getContext('2d')!
  private glass = document.createElement('canvas')
  private glassCtx = this.glass.getContext('2d')!
  private nativeBlur = 'filter' in this.glassCtx
  private flakes: Flake[] = []
  private clouds = Array.from({ length: 5 }, (_, i) => ({ x: 0, y: 0, r: 48 + i%3*9, until: 0, phase: i*1.9, inside: false }))
  private scene?: Scene
  private sceneTime = 0
  private mouth?: Point
  private open = false
  private last = 0
  private indices = new Map<string, Point>()
  private deposits = new Set<number>()
  private frameTime?: number
  private cropX = 1
  private cropY = 1
  private snowUntil = 0
  private fogLife = 0
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false })!
    this.resize()
  }
  resize() {
    this.canvas.width = this.canvas.hidden ? 1 : Math.round(innerWidth * Math.min(devicePixelRatio, 2))
    this.canvas.height = this.canvas.hidden ? 1 : Math.round(innerHeight * Math.min(devicePixelRatio, 2))
    this.fog.width = this.glass.width = this.canvas.hidden ? 1 : Math.ceil(innerWidth/3)
    this.fog.height = this.glass.height = this.canvas.hidden ? 1 : Math.ceil(innerHeight/3)
    this.clear()
  }
  clear() {
    this.flakes = []; this.indices.clear(); this.scene = undefined; this.open = false
    this.fogCtx.clearRect(0,0,this.fog.width,this.fog.height)
    this.fogLife = 0; this.snowUntil = 0; this.last = 0
    this.clouds.forEach(c => { c.until = 0; c.inside = false })
  }
  updateScene(scene: Scene, video: HTMLVideoElement) {
    this.scene = scene; this.sceneTime = performance.now()
    const aspect = innerWidth/innerHeight, source = video.videoWidth/video.videoHeight
    this.cropX = Math.min(1,aspect/source); this.cropY = Math.min(1,source/aspect)
    const a = scene.face[13], b = scene.face[14], l = scene.face[78], r = scene.face[308]
    if (!a || !b || !l || !r) { this.open = false; return }
    const gap = Math.hypot((a.x-b.x)*video.videoWidth,(a.y-b.y)*video.videoHeight)
    const width = Math.hypot((l.x-r.x)*video.videoWidth,(l.y-r.y)*video.videoHeight)
    this.open = gap / Math.max(width,1) > (this.open ? .16 : .23)
    this.mouth = { x: ((1-(a.x+b.x)/2)-.5)/this.cropX+.5, y: ((a.y+b.y)/2-.5)/this.cropY+.5 }
  }
  fingers(points: Map<string, Point>) {
    const now = performance.now()
    const next = new Map<string, Point>()
    points.forEach((p,key) => {
      if (!key.endsWith('-8')) return
      next.set(key,p)
      const old = this.indices.get(key)
      if (this.fogLife > 0) {
        const ctx = this.fogCtx
        ctx.save(); ctx.globalCompositeOperation = 'destination-out'
        ctx.lineWidth = 22/3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
        ctx.beginPath()
        const from = old && Math.hypot(p.x-old.x,p.y-old.y)<.25 ? old : p
        ctx.moveTo(from.x*this.fog.width,from.y*this.fog.height)
        ctx.lineTo(p.x*this.fog.width,p.y*this.fog.height); ctx.stroke()
        ctx.beginPath(); ctx.arc(p.x*this.fog.width,p.y*this.fog.height,11/3,0,Math.PI*2);ctx.fill()
        ctx.restore()
      }
    })
    const indexPoints = [...next.values()]
    this.clouds.forEach(c => {
      const hit = indexPoints.some(p => Math.hypot((p.x*innerWidth-c.x)/1.5,p.y*innerHeight-c.y)<c.r*Math.min(1,innerWidth/700))
      if(hit && !c.inside) { c.until = now + 6500; this.snowUntil = now + 10000 }
      c.inside = hit
    })
    this.indices = next
  }
  private solid(x: number, y: number) {
    if (!this.scene || (this.frameTime ?? performance.now())-this.sceneTime>500) return false
    const u = 1-((x/innerWidth-.5)*this.cropX+.5), v = (y/innerHeight-.5)*this.cropY+.5
    if(u<0||u>=1||v<0||v>=1) return false
    return this.scene.pixels[Math.floor(v*this.scene.height)*this.scene.width+Math.floor(u*this.scene.width)]! > .6
  }
  private cell(x: number, y: number) {
    const cx = Math.floor(x/4), cy = Math.floor(y/4)
    const a = cx < 0 ? -cx*2-1 : cx*2, b = cy < 0 ? -cy*2-1 : cy*2
    return (a+b)*(a+b+1)/2+b
  }
  private occupied(x: number,y: number) { return this.solid(x,y)||this.deposits.has(this.cell(x,y)) }
  render(video: HTMLVideoElement, live: boolean, now: number) {
    this.frameTime = now
    const dt = Math.min(.034, this.last ? (now-this.last)/1000 : 1/60); this.last = now
    const ctx = this.ctx, w = innerWidth, h = innerHeight
    ctx.setTransform(this.canvas.width/w,0,0,this.canvas.height/h,0,0)
    if(live && video.readyState>=2) {
      const s = Math.max(w/video.videoWidth,h/video.videoHeight)
      ctx.save();ctx.translate(w,0);ctx.scale(-1,1)
      ctx.drawImage(video,(w-video.videoWidth*s)/2,(h-video.videoHeight*s)/2,video.videoWidth*s,video.videoHeight*s);ctx.restore()
    } else { ctx.fillStyle='#152b40';ctx.fillRect(0,0,w,h) }
    this.clouds.forEach((c,i) => {
      c.x = w*(.12+i*.19)+Math.sin(now*.00012+c.phase)*w*.045
      c.y = Math.min(h*.24,180)+Math.cos(now*.0002+c.phase)*22+(i%2)*35
      const scale = Math.min(1,w/700), r = c.r*scale
      ctx.save();ctx.translate(c.x,c.y);ctx.scale(scale,scale)
      ctx.shadowColor='#a8c9e650';ctx.shadowBlur=18
      const gradient=ctx.createLinearGradient(0,-c.r,0,c.r)
      gradient.addColorStop(0,'#ffffff');gradient.addColorStop(1,c.until>now?'#bcd5ec':'#dce7f1')
      ctx.fillStyle=gradient;ctx.beginPath()
      ctx.ellipse(-c.r*.65,0,c.r*.75,c.r*.52,0,0,Math.PI*2)
      ctx.ellipse(-c.r*.1,-c.r*.28,c.r*.72,c.r*.72,0,0,Math.PI*2)
      ctx.ellipse(c.r*.65,0,c.r*.8,c.r*.55,0,0,Math.PI*2);ctx.fill();ctx.restore()
      if(live&&c.until>now&&this.flakes.length<1000) {
        const amount = 32*dt
        for(let n=0;n<Math.floor(amount)+(Math.random()<amount%1?1:0);n++) this.flakes.push({x:c.x+(Math.random()-.5)*r*2,y:c.y+r*.45,vx:(Math.random()-.5)*12,vy:15,r:1.6+Math.random()*2,age:0,seed:Math.random()*20})
      }
    })
    this.deposits.clear()
    // Bottom-up contacts let settled flakes support the next layer of snow.
    this.flakes.sort((a,b)=>b.y-a.y)
    for(const p of this.flakes) {
      p.age+=dt
      const steps=Math.max(1,Math.ceil((Math.abs(p.vy)*dt+2)/3)), sub=dt/steps
      for(let k=0;k<steps;k++) {
        p.vy=Math.min(100,p.vy+65*sub)
        p.vx+=(Math.sin(now*.001+p.seed)*8-p.vx*.5)*sub
        const x=p.x+p.vx*sub,y=p.y+p.vy*sub
        if(this.occupied(x,y+p.r)) {
          // Boundary normal from local occupancy; Coulomb friction opposes sliding.
          let nx=Number(this.occupied(x-4,y+p.r))-Number(this.occupied(x+4,y+p.r))
          let ny=Number(this.occupied(x,y+p.r-4))-Number(this.occupied(x,y+p.r+4))
          const length=Math.hypot(nx,ny);if(length){nx/=length;ny/=length}else{nx=0;ny=-1}
          const vn=p.vx*nx+p.vy*ny
          if(vn<0){p.vx-=1.12*vn*nx;p.vy-=1.12*vn*ny}
          const tx=-ny,ty=nx, tangent=p.vx*tx+p.vy*ty
          const friction=Math.min(Math.abs(tangent),.65*(Math.abs(vn)+65*sub))
          p.vx-=Math.sign(tangent)*friction*tx;p.vy-=Math.sign(tangent)*friction*ty
          p.x+=nx*.45;p.y+=ny*.45
          // Move a newly occluded particle to the boundary instead of trapping it in the body.
          if(this.solid(p.x,p.y)) { p.x+=nx*3;p.y+=ny*3 }
        } else {p.x=x;p.y=y}
      }
      if(Math.abs(p.vy)<15&&this.occupied(p.x,p.y+p.r+2)) this.deposits.add(this.cell(p.x,p.y))
      ctx.globalAlpha=Math.min(1,(35-p.age)/3);ctx.fillStyle='#f5fbff'
      ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill()
    }
    ctx.globalAlpha=1
    let retained = 0
    for (const p of this.flakes) if(p.y<h+20&&p.x>-30&&p.x<w+30&&p.age<35) this.flakes[retained++] = p
    this.flakes.length = retained
    const f=this.fogCtx,fw=this.fog.width,fh=this.fog.height
    if(live&&this.open&&this.mouth&&now-this.sceneTime<500&&now<this.snowUntil) {
      this.fogLife=12
      const x=this.mouth.x*fw,y=this.mouth.y*fh, radius=Math.max(30,Math.min(w,h)*.2/3)
      const g=f.createRadialGradient(x,y,0,x,y,radius)
      g.addColorStop(0,`rgba(255,255,255,${Math.min(.18,dt*3)})`);g.addColorStop(1,'rgba(255,255,255,0)')
      f.fillStyle=g;f.fillRect(x-radius,y-radius,2*radius,2*radius)
    }
    if(this.fogLife>0) {
      this.fogLife-=dt
      f.save();f.globalCompositeOperation='destination-out';f.fillStyle=`rgba(0,0,0,${1-Math.exp(-dt*.3)})`;f.fillRect(0,0,fw,fh);f.restore()
      const g=this.glassCtx;g.clearRect(0,0,fw,fh)
      g.filter='blur(5px)';g.drawImage(this.canvas,0,0,fw,fh);g.filter='none'
      if (!this.nativeBlur) blurFallback(g,fw,fh)
      g.fillStyle='rgba(230,242,250,.38)';g.fillRect(0,0,fw,fh)
      g.globalCompositeOperation='destination-in';g.drawImage(this.fog,0,0);g.globalCompositeOperation='source-over'
      ctx.drawImage(this.glass,0,0,w,h)
      if(this.fogLife<=0)f.clearRect(0,0,fw,fh)
    }
    this.frameTime = undefined
  }
}
