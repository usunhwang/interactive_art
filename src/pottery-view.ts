import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { PotteryGame, isFist } from './pottery-game'
import type { ClayPoint } from './pottery-game'

type Particle = { position: THREE.Vector3; velocity: THREE.Vector3; life: number }

export class PotteryView {
  readonly game = new PotteryGame()
  private root: HTMLElement
  private renderer?: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(36, 1, .1, 50)
  private wheel = new THREE.Group()
  private pot?: THREE.Mesh<THREE.LatheGeometry, THREE.MeshPhysicalMaterial>
  private wheelMaterials: THREE.MeshStandardMaterial[] = []
  private clay?: THREE.CanvasTexture
  private glaze?: THREE.CanvasTexture
  private environment?: THREE.WebGLRenderTarget
  private dust?: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  private drops?: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  private particles: Particle[] = []
  private last = 0
  private shape = ''
  private sceneDirty = true
  private stage: HTMLElement
  private subhint: HTMLElement
  private stageTop = 0
  private stageHeight = 1
  private loading = false
  private active = false
  private unavailable = false
  private errorMessage = ''
  private hint: HTMLElement
  private stateLabel: HTMLElement
  private startButton: HTMLButtonElement
  private stopButton: HTMLButtonElement
  private progress: HTMLElement
  private cursors: HTMLElement[]
  private tracked: { x:number; y:number; fist:boolean }[]=[]
  private handTime = -Infinity
  private projection = new THREE.Vector3()
  private ray = new THREE.Raycaster()
  private plane = new THREE.Plane(new THREE.Vector3(0,0,1),0)
  private clayColor = new THREE.Color('#80583f')
  private glazeColor = new THREE.Color('#d9f0db')

  constructor(root: HTMLElement, onStart:()=>void, onStop:()=>void) {
    this.root=root
    root.innerHTML=`<div class="pottery-stage"></div>
      <div class="pottery-title"><span>THE HANDMADE SERIES / 005</span><h2>손끝으로 빚는 시간</h2><p>흙의 모양에, 당신의 움직임을 담아보세요.</p></div>
      <aside class="pottery-guide"><span>A SMALL RITUAL</span><ol><li><b>01</b><div>두 손으로 시작<small>양손을 중앙의 흙 가까이</small></div></li><li><b>02</b><div>천천히 모양 만들기<small>손 간격으로 높이 · 손 위치로 곡선</small></div></li><li><b>03</b><div>주먹을 쥐어 완성<small>양손 주먹을 0.5초 유지</small></div></li></ol><p>멀리 벌리면 길고 가늘게,<br>가까이 모으면 낮고 넉넉하게.</p></aside>
      <div class="pottery-cursor" hidden></div><div class="pottery-cursor" hidden></div>
      <div class="pottery-camera" hidden><canvas aria-label="거울 모드 손 인식 미리보기"></canvas><span>HAND TRACKING · MIRRORED</span></div>
      <div class="pottery-controls"><div class="pottery-state">IDLE / 흙을 만날 준비</div><h3 role="status">양손을 흙기둥에 대보세요</h3><div class="pottery-hold" aria-label="양손 주먹 완성 진행률" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div><p class="pottery-subhint">카메라를 켜고, 화면 속 흙 양쪽에 손을 놓아주세요.</p><div class="pottery-buttons"><button class="pottery-start">카메라로 시작하기 <span>↗</span></button><button class="pottery-stop" hidden>카메라 끄기</button></div><small>영상은 저장하거나 전송하지 않습니다.</small></div>`
    this.stage=root.querySelector('.pottery-stage')!
    this.subhint=root.querySelector('.pottery-subhint')!
    this.hint=root.querySelector('h3')!; this.stateLabel=root.querySelector('.pottery-state')!
    this.startButton=root.querySelector('.pottery-start')!; this.stopButton=root.querySelector('.pottery-stop')!
    this.progress=root.querySelector('.pottery-hold')!
    this.cursors=Array.from(root.querySelectorAll<HTMLElement>('.pottery-cursor'))
    const cameraIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h11v10H4zM15 10l5-3v10l-5-3"/></svg>'
    this.startButton.innerHTML=cameraIcon;this.startButton.setAttribute('aria-label','Start camera')
    this.stopButton.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M4 7h11v10H4zM15 10l5-3v10l-5-3"/></svg>';this.stopButton.setAttribute('aria-label','Stop camera')
    const exit=document.createElement('button');exit.className='pottery-exit';exit.setAttribute('aria-label','Back to examples');exit.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5l-7 7 7 7M7 12h14"/></svg>'
    exit.addEventListener('click',()=>document.getElementById('water-tab')?.click());root.append(exit)
    this.startButton.addEventListener('click',onStart); this.stopButton.addEventListener('click',onStop)
  }

  private texture(glazed: boolean) {
    const canvas=document.createElement('canvas'); canvas.width=256; canvas.height=512
    const ctx=canvas.getContext('2d')!, pixels=ctx.createImageData(256,512)
    // Periodic value noise wraps around the seam of the revolved surface.
    const grid=Array.from({length:33},()=>Array.from({length:32},()=>Math.random()))
    const smooth=(t:number)=>t*t*(3-2*t)
    const noise=(x:number,y:number)=>{
      const ix=Math.floor(x)%32, iy=Math.floor(y)%32, u=smooth(x%1),v=smooth(y%1)
      const a=grid[iy]![ix]!*(1-u)+grid[iy]![(ix+1)%32]!*u
      const b=grid[(iy+1)%32]![ix]!*(1-u)+grid[(iy+1)%32]![(ix+1)%32]!*u
      return a*(1-v)+b*v
    }
    const low=new THREE.Color('#4d8b88'), high=new THREE.Color('#dfdfb4'), c=new THREE.Color()
    for(let y=0;y<512;y++)for(let x=0;x<256;x++) {
      const n=noise(x/256*32,y/512*32)*.65+noise(x/256*64,y/512*64)*.25+Math.random()*.1
      const ring=Math.sin(y*.8+noise(x/256*32,y/512*16)*.9)*.008
      const i=(y*256+x)*4
      if(glazed){c.copy(low).lerp(high,Math.min(1,y/511*.95+n*.12)); pixels.data[i]=c.r*255;pixels.data[i+1]=c.g*255;pixels.data[i+2]=c.b*255}
      else {const v=180+n*52+ring*255;pixels.data[i]=v;pixels.data[i+1]=v;pixels.data[i+2]=v}
      pixels.data[i+3]=255
    }
    ctx.putImageData(pixels,0,0)
    const texture=new THREE.CanvasTexture(canvas);texture.wrapS=THREE.RepeatWrapping;texture.colorSpace=THREE.SRGBColorSpace
    texture.anisotropy=4;return texture
  }

  private initScene() {
    if(this.renderer || this.unavailable)return
    try {
      this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})
      this.renderer.setClearColor(0x000000, 0)
      this.scene.background=null
      this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75))
      this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.05
      this.stage.append(this.renderer.domElement)
      this.renderer.domElement.setAttribute('aria-label','양손으로 빚는 3D 도자기와 물레')
      const pmrem=new THREE.PMREMGenerator(this.renderer), room=new RoomEnvironment()
      this.environment=pmrem.fromScene(room,.04);this.scene.environment=this.environment.texture
      room.dispose();pmrem.dispose()
      this.scene.add(new THREE.HemisphereLight('#fff2da','#292c31',1))
      const key=new THREE.DirectionalLight('#ffe6c4',2.6);key.position.set(-3,5,4);this.scene.add(key)
      const rim=new THREE.DirectionalLight('#b5d8d5',1.8);rim.position.set(3,3,-2);this.scene.add(rim)
      this.clay=this.texture(false);this.glaze=this.texture(true)
      const material=new THREE.MeshPhysicalMaterial({color:this.clayColor,map:this.clay,bumpMap:this.clay,bumpScale:.015,roughness:.43,metalness:0,clearcoat:.3,clearcoatRoughness:.3})
      this.pot=new THREE.Mesh(new THREE.LatheGeometry(this.profile(),96),material)
      this.scene.add(this.pot);this.scene.add(this.wheel)
      const cylinder=(top:number,bottom:number,height:number,y:number,color:string,metalness:number)=>{
        const mat=new THREE.MeshStandardMaterial({color,metalness,roughness:.38,transparent:true})
        this.wheelMaterials.push(mat)
        const mesh=new THREE.Mesh(new THREE.CylinderGeometry(top,bottom,height,96),mat);mesh.position.y=y;this.wheel.add(mesh)
      }
      cylinder(1.43,1.43,.16,-.08,'#4c4945',.65)
      cylinder(1.32,1.15,.13,-.22,'#343735',.5)
      cylinder(.7,.89,.3,-.42,'#282c29',.4)
      for(const radius of [.84,1.04,1.24,1.38]) {
        const mat=new THREE.MeshStandardMaterial({color:'#aaa095',metalness:.6,roughness:.4,transparent:true})
        this.wheelMaterials.push(mat)
        const ring=new THREE.Mesh(new THREE.TorusGeometry(radius,.008,6,96),mat)
        ring.rotation.x=Math.PI/2;ring.position.y=.003;this.wheel.add(ring)
      }
      // An off-center engraved line makes the wheel's rotation legible.
      const lineMat=new THREE.MeshStandardMaterial({color:'#aaa095',transparent:true,roughness:.55})
      this.wheelMaterials.push(lineMat)
      const line=new THREE.Mesh(new THREE.BoxGeometry(.26,.006,.017),lineMat);line.position.set(1.13,.008,0);this.wheel.add(line)
      const dustGeometry=new THREE.BufferGeometry(), dustPositions=new Float32Array(90*3)
      for(let i=0;i<90;i++){dustPositions[i*3]=(Math.random()-.5)*11;dustPositions[i*3+1]=Math.random()*6-1;dustPositions[i*3+2]=-2-Math.random()*3}
      dustGeometry.setAttribute('position',new THREE.BufferAttribute(dustPositions,3))
      const sprite=document.createElement('canvas');sprite.width=sprite.height=32
      const sc=sprite.getContext('2d')!,gradient=sc.createRadialGradient(16,16,0,16,16,16)
      gradient.addColorStop(0,'#fff');gradient.addColorStop(.2,'#fff9');gradient.addColorStop(1,'#fff0');sc.fillStyle=gradient;sc.fillRect(0,0,32,32)
      const spark=new THREE.CanvasTexture(sprite)
      this.dust=new THREE.Points(dustGeometry,new THREE.PointsMaterial({color:'#ffe6b3',map:spark,size:.095,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}))
      this.scene.add(this.dust)
      const dropsGeometry=new THREE.BufferGeometry();dropsGeometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(100*3),3));dropsGeometry.setDrawRange(0,0)
      this.drops=new THREE.Points(dropsGeometry,new THREE.PointsMaterial({color:'#d1b294',map:spark,size:.045,transparent:true,opacity:.8,depthWrite:false}))
      this.scene.add(this.drops)
    } catch(error) {
      this.unavailable=true;this.renderer?.dispose();this.renderer=undefined
      this.error('이 기기에서는 3D 물레를 표시할 수 없습니다. WebGL을 지원하는 브라우저에서 열어주세요.')
      console.error(error)
    }
  }

  private profile() {
    const g=this.game, points=[new THREE.Vector2(0,0)]
    g.radii.forEach((r,i)=>points.push(new THREE.Vector2(r,g.height*i/(g.radii.length-1))))
    const top=g.radii[g.radii.length-1]!, wall=.085
    // Rounded lip, inner wall and a closed floor; IDLE starts with a solid top.
    points.push(new THREE.Vector2(top-wall*.5,g.height+.015*g.opening))
    for(let i=g.radii.length-1;i>=2;i--) points.push(new THREE.Vector2(Math.max(.001,(g.radii[i]!-wall)*g.opening),Math.max(.1,g.height*i/(g.radii.length-1))))
    points.push(new THREE.Vector2(0,.1));return points
  }

  private updateGeometry() {
    if(!this.pot)return
    if(this.shape && this.game.state!=='SHAPING')return
    const key=this.game.height.toFixed(4)+':'+this.game.opening.toFixed(4)+':'+this.game.radii.map(r=>r.toFixed(4)).join(',')
    if(key===this.shape)return
    this.shape=key;this.sceneDirty=true
    const points=this.profile(), geometry=this.pot.geometry, positions=geometry.getAttribute('position')
    for(let segment=0;segment<=96;segment++) {
      const angle=segment/96*Math.PI*2
      points.forEach((p,i)=>positions.setXYZ(segment*points.length+i,p.x*Math.sin(angle),p.y,p.x*Math.cos(angle)))
    }
    positions.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere()
    // Merge normals at the wrapped seam after deforming the lathe in place.
    const normals=geometry.getAttribute('normal'), normal=new THREE.Vector3()
    for(let i=0;i<points.length;i++) {
      const end=96*points.length+i
      normal.set(normals.getX(i)+normals.getX(end),normals.getY(i)+normals.getY(end),normals.getZ(i)+normals.getZ(end)).normalize()
      normals.setXYZ(i,normal.x,normal.y,normal.z);normals.setXYZ(end,normal.x,normal.y,normal.z)
    }
    normals.needsUpdate=true
  }

  resize() {
    if(this.root.hidden){this.renderer?.setSize(1,1,false);this.clearHands();return}
    this.initScene();if(!this.renderer)return
    const stage=this.stage.getBoundingClientRect()
    this.stageTop=stage.top;this.stageHeight=stage.height;this.sceneDirty=true
    this.renderer.setSize(stage.width,stage.height)
    this.camera.aspect=stage.width/stage.height
    // Move the composition down while retaining the full-screen transparent canvas.
    // Raycaster uses this same projection, so hand contact stays aligned.
    this.camera.setViewOffset(stage.width,stage.height,0,-stage.height*.22,stage.width,stage.height)
    // A dedicated stage keeps the wheel clear of the title and instructions.
    const distance=Math.max(7.8,4.5/this.camera.aspect)
    this.camera.position.set(0,2.9,distance);this.camera.lookAt(0,.54,0);this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld()
    this.clearHands()
  }
  setLoading(){this.loading=true;this.startButton.disabled=true;this.stopButton.hidden=false;this.setHint('카메라와 손 인식을 준비하고 있어요…')}
  cameraReady(){this.startButton.hidden=true;this.stopButton.hidden=false}
  start(){this.reset();this.active=true;this.startButton.hidden=true;this.stopButton.hidden=false;this.root.querySelector<HTMLElement>('.pottery-camera')!.hidden=false}
  reset(){
    this.game.reset(performance.now());this.loading=false;this.active=false;this.errorMessage='';this.particles=[];this.clearHands();this.shape=''
    this.startButton.disabled=this.unavailable;this.startButton.hidden=false;this.stopButton.hidden=true
    this.root.querySelector<HTMLElement>('.pottery-camera')!.hidden=true
    this.root.classList.remove('pottery-done');this.setHint('양손을 흙기둥에 대보세요')
  }
  error(message:string){this.reset();this.errorMessage=message;this.setHint(message)}
  clearHands(){this.game.release();this.tracked=[];this.cursors.forEach(c=>c.hidden=true)}
  private setHint(message:string){if(this.hint.textContent!==message)this.hint.textContent=message}

  hands(data:{landmarks:ClayPoint[][]}, video:HTMLVideoElement) {
    if(!this.active || !this.renderer)return
    const now=performance.now()
    this.tracked=data.landmarks.filter(p=>p.length>=21).slice(0,2).map(points=>{
      const palm={x:0,y:0}
      for(const i of [0,5,9,13,17]){palm.x+=points[i]!.x/5;palm.y+=points[i]!.y/5}
      return {x:1-palm.x,y:palm.y,fist:isFist(points)}
    })
    const aspect=innerWidth/innerHeight, source=video.videoWidth/video.videoHeight || aspect
    const cropX=Math.min(1,aspect/source), cropY=Math.min(1,source/aspect)
    this.tracked.forEach(h=>{h.x=(h.x-.5)/cropX+.5;h.y=(h.y-.5)/cropY+.5})
    this.handTime=now
    this.game.input(this.tracked.map(h=>{
      // Match the mirrored, object-fit: cover background video exactly.
      this.ray.setFromCamera(new THREE.Vector2(h.x*2-1,1-h.y*2),this.camera)
      this.ray.ray.intersectPlane(this.plane,this.projection)
      return {x:this.projection.x,y:this.projection.y,fist:h.fist}
    }),now)
  }

  render(_video:HTMLVideoElement,now:number) {
    if(!this.renderer || !this.pot)return
    const dt=Math.min(.05,this.last?(now-this.last)/1000:1/60);this.last=now
    const g=this.game;g.tick(now,dt);this.updateGeometry()
    // Pull back gradually as the vessel grows, keeping the rim inside the stage.
    const targetDistance=(Math.max(7.8,4.5/this.camera.aspect))+Math.max(0,g.height-1.65)*1.15
    const previousDistance=this.camera.position.z
    this.camera.position.z+=(targetDistance-this.camera.position.z)*(1-Math.exp(-dt*3))
    if(this.camera.position.z!==previousDistance)this.sceneDirty=true
    this.camera.lookAt(0,.54+Math.max(0,g.height-1.65)*.5,0);this.camera.updateMatrixWorld()
    const done=g.state==='DONE', restart=g.state==='RESTART', elapsed=(now-g.stateSince)/1000
    const lift=done?THREE.MathUtils.smoothstep(elapsed,0,1.7):0
    const fade=restart?1-THREE.MathUtils.smoothstep(elapsed,0,.3):1
    this.pot.scale.setScalar(fade)
    this.pot.position.y=done?lift*(1.05-g.height*.22)+Math.sin(now*.0015)*.055*lift:0
    this.pot.rotation.y+=dt*(done?.22:g.speed)
    this.wheel.rotation.y+=g.speed*dt
    const wheelOpacity=done?1-THREE.MathUtils.smoothstep(elapsed,0,1.3):restart?THREE.MathUtils.smoothstep(elapsed,.12,.45):1
    this.wheel.visible=wheelOpacity>.001;this.wheelMaterials.forEach(m=>{m.opacity=wheelOpacity})
    const material=this.pot.material
    const glazeMix=done?THREE.MathUtils.smoothstep(elapsed,0,1.8):0
    const nextMap=done?this.glaze!:this.clay!
    if(material.map!==nextMap){material.map=nextMap;material.needsUpdate=true}
    material.color.copy(this.clayColor).lerp(this.glazeColor,glazeMix)
    material.roughness=THREE.MathUtils.lerp(.43,.14,glazeMix)
    material.clearcoat=THREE.MathUtils.lerp(.3,1,glazeMix)
    material.clearcoatRoughness=THREE.MathUtils.lerp(.3,.08,glazeMix)
    material.bumpScale=THREE.MathUtils.lerp(.015,.004,glazeMix)
    material.envMapIntensity=THREE.MathUtils.lerp(.65,1.25,glazeMix)
    if(this.dust){
      this.dust.material.opacity=glazeMix*.75
      const positions=this.dust.geometry.getAttribute('position')
      for(let i=0;i<positions.count;i++)positions.setY(i,positions.getY(i)>5?-1:positions.getY(i)+dt*.06)
      positions.needsUpdate=true;this.dust.rotation.y+=dt*.012
    }
    if(g.contact && Math.random()<dt*42 && this.particles.length<95) {
      const y=g.contactY*g.height, r=g.radii[Math.round(g.contactY*(g.radii.length-1))]!
      for(const side of [-1,1])this.particles.push({position:new THREE.Vector3(side*r,y,.15),velocity:new THREE.Vector3(side*(.1+Math.random()*.35),Math.random()*.5,.15+Math.random()*.3),life:.4+Math.random()*.5})
    }
    if(this.drops){
      const positions=this.drops.geometry.getAttribute('position')
      let retained=0
      for(const p of this.particles){p.life-=dt;p.velocity.y-=dt*1.3;p.position.addScaledVector(p.velocity,dt);if(p.life>0){positions.setXYZ(retained,p.position.x,p.position.y,p.position.z);this.particles[retained++]=p}}
      this.particles.length=retained;positions.needsUpdate=true;this.drops.geometry.setDrawRange(0,retained)
    }
    this.root.classList.toggle('pottery-done',done)
    const label=done?'DONE / 세상에 하나뿐인 도자기':restart?'RESTART / 새로운 흙을 준비하는 중':g.state==='SHAPING'?'SHAPING / 당신의 손길을 담는 중':'IDLE / 흙을 만날 준비'
    if(this.stateLabel.textContent!==label)this.stateLabel.textContent=label
    if(!this.loading) this.setHint(this.errorMessage || (done?'작품 완성':restart?'다시, 새로운 모양으로':g.fistProgress>0?'주먹을 그대로 유지해주세요':g.contact?'천천히, 원하는 모양으로 빚어보세요':g.state==='SHAPING'?'양손을 흙 가까이 가져와 계속 빚어보세요':'양손을 흙기둥에 대보세요'))
    const sub=this.subhint
    const help=done?'양손을 펼쳐 중앙에 다시 가져오면 새 작품을 시작합니다.':this.active?'양손을 벌려 높이를, 손의 높이와 간격으로 곡선을 조절하세요.':'카메라를 켜고, 화면 속 흙 양쪽에 손을 놓아주세요.'
    if(sub.textContent!==help)sub.textContent=help
    this.progress.style.setProperty('--hold',String(g.fistProgress));this.progress.setAttribute('aria-valuenow',String(Math.round(g.fistProgress*100)))
    this.cursors.forEach((cursor,i)=>{
      const hand=this.tracked[i];cursor.hidden=!hand || now-this.handTime>220
      if(hand){cursor.style.left=`${hand.x*100}%`;cursor.style.top=`${this.stageTop+hand.y*this.stageHeight}px`;cursor.classList.toggle('touching',g.contact);cursor.textContent=hand.fist?'✦':''}
    })
    // The idle scene is static; the camera preview and cursors stay live above.
    if(g.state!=='IDLE' || this.sceneDirty){
      this.renderer.render(this.scene,this.camera);this.sceneDirty=false
    }
  }
}
