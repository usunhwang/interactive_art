import * as THREE from 'three'
import { RubberGame, faceOval, rubberRadius } from './rubber-game'
import type { RubberHand, RubberPoint } from './rubber-game'

type Input = { face: RubberPoint[]; landmarks: RubberPoint[][]; handedness: { categoryName: string }[][]; time: number }
type Bounds = { x: number; y: number; width: number; height: number }

function smoothPath(ctx: CanvasRenderingContext2D, points: RubberPoint[]) {
  ctx.beginPath()
  if (points.length < 3) return
  const first = points[0]!, last = points[points.length-1]!
  ctx.moveTo((first.x+last.x)/2,(first.y+last.y)/2)
  points.forEach((point,i) => {
    const next = points[(i+1)%points.length]!
    ctx.quadraticCurveTo(point.x,point.y,(point.x+next.x)/2,(point.y+next.y)/2)
  })
  ctx.closePath()
}

export class RubberView {
  readonly game = new RubberGame()
  private background: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private textureCanvas = document.createElement('canvas')
  private textureContext = this.textureCanvas.getContext('2d')!
  private sampleCanvas = document.createElement('canvas')
  private sampleContext = this.sampleCanvas.getContext('2d', { willReadFrequently: true })!
  private texture = new THREE.CanvasTexture(this.textureCanvas)
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.OrthographicCamera(0,1,0,1,-1,1)
  private material: THREE.ShaderMaterial
  private mesh: THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>
  private hint: HTMLElement
  private tips: HTMLElement[]
  private tipsAt = -Infinity
  private face: RubberPoint[] = []
  private polygon: RubberPoint[] = []
  private bounds?: Bounds
  private faceWidth = 200
  private lastInput = -Infinity
  private lastFrame = -1
  private last = 0
  private active = false
  private skin = [184,142,119]
  private hasSkin = false
  private wasDeforming = false
  private lastPullX = NaN
  private lastPullY = NaN
  private lastRadius = NaN
  private lastAnchorX = NaN
  private lastAnchorY = NaN
  private lastVisible = false
  private textureDirty = false
  constructor(root: HTMLElement, onStop: () => void) {
    root.innerHTML = `<canvas class="rubber-camera" aria-label="고무처럼 늘어나는 내 얼굴"></canvas><div class="rubber-stage"></div><p class="rubber-hint" role="status">얼굴 위에서 엄지와 검지를 맞대고 당겨보세요.</p><span class="rubber-tip thumb" aria-hidden="true" hidden></span><span class="rubber-tip index" aria-hidden="true" hidden></span><span class="rubber-tip thumb" aria-hidden="true" hidden></span><span class="rubber-tip index" aria-hidden="true" hidden></span><button class="rubber-stop">카메라 끄기</button>`
    this.background = root.querySelector('.rubber-camera')!
    this.ctx = this.background.getContext('2d', { alpha: false })!
    this.hint = root.querySelector('.rubber-hint')!
    this.tips = Array.from(root.querySelectorAll<HTMLElement>('.rubber-tip'))
    root.querySelector('.rubber-stop')!.addEventListener('click',onStop)
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setClearColor(0,0)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.minFilter = THREE.LinearFilter
    this.texture.generateMipmaps = false
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { image: { value: this.texture }, bounds: { value: new THREE.Vector4() }, anchor: { value: new THREE.Vector2() }, pull: { value: new THREE.Vector2() }, radius: { value: 200 } },
      vertexShader: `varying vec2 vUv; uniform vec4 bounds; uniform vec2 anchor; uniform vec2 pull; uniform float radius;
        void main(){vUv=uv;vec2 p=bounds.xy+vec2(uv.x,1.0-uv.y)*bounds.zw;
          vec2 d=p-anchor;float weight=exp(-dot(d,d)/(radius*radius));
          p+=pull*weight;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,0.0,1.0);}`,
      fragmentShader: `varying vec2 vUv; uniform sampler2D image;
        void main(){gl_FragColor=texture2D(image,vUv);if(gl_FragColor.a<0.004)discard;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1,1,128,144),this.material)
    this.mesh.frustumCulled = false
    this.scene.add(this.mesh)
    root.querySelector('.rubber-stage')!.append(this.renderer.domElement)
    this.sampleCanvas.width = 32*6
    this.sampleCanvas.height = 32
    this.resize()
  }
  start() { this.reset(); this.active = true }
  reset() {
    this.active = false; this.game.reset(); this.face = []; this.polygon = []; this.bounds = undefined
    this.lastInput = -Infinity; this.lastFrame = -1; this.last = 0; this.hasSkin = false; this.wasDeforming = false
    this.hideTips(); this.mesh.visible = false; this.renderer.clear()
    this.textureDirty = false; this.lastPullX = NaN
  }
  private hideTips() { for (const tip of this.tips) tip.hidden = true }
  clearHands() { this.game.release(); this.hideTips() }
  resize() {
    this.background.width = Math.round(innerWidth * Math.min(devicePixelRatio || 1,1.5))
    this.background.height = Math.round(innerHeight * Math.min(devicePixelRatio || 1,1.5))
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1,1.5))
    this.renderer.setSize(innerWidth,innerHeight)
    this.camera.right = innerWidth; this.camera.bottom = innerHeight; this.camera.updateProjectionMatrix()
    this.game.reset(); this.bounds = undefined
    this.lastPullX = NaN
  }
  private screen(point: RubberPoint, video: HTMLVideoElement): RubberPoint {
    const scale = Math.max(innerWidth/video.videoWidth,innerHeight/video.videoHeight)
    return { x: innerWidth/2+(.5-point.x)*video.videoWidth*scale, y: innerHeight/2+(point.y-.5)*video.videoHeight*scale }
  }
  input(data: Input, video: HTMLVideoElement) {
    if (!this.active || !video.videoWidth || performance.now()-data.time > 350) return
    this.hideTips()
    this.tipsAt = performance.now()
    data.landmarks.slice(0,2).forEach((hand,index) => {
      for (const [slot,id] of [4,8].entries()) {
        const point = hand[id], tip = this.tips[index*2+slot]
        if (!tip || !point || !Number.isFinite(point.x+point.y)) continue
        const position = this.screen(point,video)
        tip.style.left = position.x+'px'
        tip.style.top = position.y+'px'
        tip.hidden = false
      }
    })
    const face = data.face.map(point => this.screen(point,video))
    const polygon = faceOval.map(i => face[i]!).filter(Boolean)
    // Keep the last covered face through brief occlusion instead of flashing raw features.
    if (polygon.length !== faceOval.length || polygon.some(p=>!Number.isFinite(p.x+p.y))) { this.game.release(); return }
    this.lastInput = performance.now(); this.face = face; this.polygon = polygon
    const xs = this.polygon.map(p=>p.x)
    this.faceWidth = Math.max(...xs)-Math.min(...xs)
    const hands: RubberHand[] = []
    data.landmarks.forEach((hand,index) => {
      if (hand.length < 21) return
      const thumb = this.screen(hand[4]!,video), finger = this.screen(hand[8]!,video)
      const wrist = this.screen(hand[0]!,video), middle = this.screen(hand[9]!,video)
      const scale = Math.hypot(wrist.x-middle.x,wrist.y-middle.y)
      if (scale < 12) return
      hands.push({ id: data.handedness[index]?.[0]?.categoryName || String(index),
        point: { x: (thumb.x+finger.x)/2, y: (thumb.y+finger.y)/2 }, ratio: Math.hypot(thumb.x-finger.x,thumb.y-finger.y)/scale })
    })
    // A face texture must exist before a grab can begin.
    if (this.bounds) this.game.input(hands,this.polygon,data.time)
    else this.game.input([],[],data.time)
  }
  private sampleSkin(video: HTMLVideoElement) {
    const scale = Math.max(innerWidth/video.videoWidth,innerHeight/video.videoHeight)
    let sampleCount = 0
    for (const index of [50,101,205,280,330,425]) {
      const point = this.face[index]
      if (!point) continue
      const x = video.videoWidth/2-(point.x-innerWidth/2)/scale, y = video.videoHeight/2+(point.y-innerHeight/2)/scale
      const radius = Math.max(2,this.faceWidth/scale*.025)
      this.sampleContext.drawImage(video,x-radius,y-radius,radius*2,radius*2,sampleCount*32,0,32,32)
      sampleCount++
    }
    if (!sampleCount) return
    // One CPU readback contains the same six 32x32 cheek samples.
    const pixels = this.sampleContext.getImageData(0,0,192,32).data
    const samples: number[][] = []
    for (let sample = 0; sample < sampleCount; sample++) {
      const rgb = [0,0,0]
      for (let row = 0; row < 32; row++) {
        const start = (row*192+sample*32)*4
        for (let p = start; p < start+128; p+=4) {
          rgb[0]! += pixels[p]!
          rgb[1]! += pixels[p+1]!
          rgb[2]! += pixels[p+2]!
        }
      }
      samples.push(rgb.map(v=>v/1024))
    }
    if (!samples.length) return
    for (let c=0;c<3;c++) {
      const values = samples.map(rgb=>rgb[c]!).sort((a,b)=>a-b)
      const median = (values[Math.floor(values.length/2)]!+values[Math.floor((values.length-1)/2)]!)/2
      this.skin[c] = this.hasSkin ? this.skin[c]!*.92+median*.08 : median
    }
    this.hasSkin = true
  }
  private capture() {
    const xs = this.polygon.map(p=>p.x), ys = this.polygon.map(p=>p.y), pad = 6
    const x = Math.min(...xs)-pad, y = Math.min(...ys)-pad
    const width = Math.max(...xs)-x+pad, height = Math.max(...ys)-y+pad
    if (width < 10 || height < 10) return
    this.bounds = { x,y,width,height }
    // Fixed high-resolution source, with a smooth face contour and transparent edge.
    const textureHeight = Math.round(640*height/width)
    if (this.textureCanvas.width !== 640) this.textureCanvas.width = 640
    if (this.textureCanvas.height !== textureHeight) this.textureCanvas.height = textureHeight
    const ctx = this.textureContext
    ctx.setTransform(1,0,0,1,0,0)
    ctx.clearRect(0,0,this.textureCanvas.width,this.textureCanvas.height)
    ctx.setTransform(640/width,0,0,this.textureCanvas.height/height,-x*640/width,-y*this.textureCanvas.height/height)
    ctx.save(); smoothPath(ctx,this.polygon); ctx.clip()
    ctx.drawImage(this.background,0,0,this.background.width,this.background.height,0,0,innerWidth,innerHeight)
    ctx.restore(); this.texture.needsUpdate = true
    this.textureDirty = true
    this.material.uniforms.bounds!.value.set(x,y,width,height)
  }
  render(video: HTMLVideoElement, now: number) {
    if (!this.active || video.readyState < 2) return
    const dt = this.last ? (now-this.last)/1000 : 1/60; this.last = now
    this.game.step(now,dt)
    const valid = this.polygon.length === faceOval.length && now-this.lastInput < 700
    const newFrame = video.currentTime !== this.lastFrame
    if (newFrame || this.wasDeforming !== this.game.deforming) {
      this.lastFrame = video.currentTime
      const ctx = this.ctx, dpr = this.background.width/innerWidth
      ctx.setTransform(dpr,0,0,dpr,0,0)
      const scale = Math.max(innerWidth/video.videoWidth,innerHeight/video.videoHeight)
      const width = video.videoWidth*scale, height = video.videoHeight*scale
      ctx.save(); ctx.translate(innerWidth,0); ctx.scale(-1,1)
      ctx.drawImage(video,(innerWidth-width)/2,(innerHeight-height)/2,width,height); ctx.restore()
      if (valid) {
        if (!this.game.deforming) { this.sampleSkin(video); this.capture() }
        // Completely opaque skin cover under the moving mask; never the raw eyes/mouth.
        smoothPath(ctx,this.polygon); ctx.fillStyle = `rgb(${this.skin.map(Math.round).join(',')})`; ctx.fill()
      }
    }
    const visible = !!this.bounds && valid
    const { x: pullX, y: pullY } = this.game.offset
    const { x: anchorX, y: anchorY } = this.game.anchor
    const radius = rubberRadius(this.faceWidth,pullX,pullY)
    if (this.textureDirty || visible !== this.lastVisible || pullX !== this.lastPullX || pullY !== this.lastPullY || radius !== this.lastRadius || anchorX !== this.lastAnchorX || anchorY !== this.lastAnchorY) {
      this.mesh.visible = visible
      this.material.uniforms.anchor!.value.set(anchorX,anchorY)
      this.material.uniforms.pull!.value.set(pullX,pullY)
      this.material.uniforms.radius!.value = radius
      this.renderer.render(this.scene,this.camera)
      this.lastPullX = pullX; this.lastPullY = pullY; this.lastRadius = radius
      this.lastAnchorX = anchorX; this.lastAnchorY = anchorY; this.lastVisible = visible
      this.textureDirty = false
    }
    this.wasDeforming = this.game.deforming
    if (now-this.tipsAt > 280) this.hideTips()
    const message = !valid ? '얼굴 전체와 손이 카메라에 보이도록 해주세요.' : this.game.heldBy ? '쭈욱 — 손을 펼치면 탱글 돌아와요.' : '얼굴 위에서 엄지와 검지를 맞대고 당겨보세요.'
    if (this.hint.textContent !== message) this.hint.textContent = message
  }
}
