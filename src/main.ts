import './ascension.css'
import { AscensionView } from './ascension-view'
import './style.css'
import './blink.css'
import './pump.css'
import './pottery.css'
import './photo.css'
import './themes.css'
import './rubber.css'
import { PhotoView } from './photo-view'
import { Water } from './water'
import { Snow } from './snow'
import { BlinkView } from './blink-view'
import { PumpView } from './pump-view'
import type { PotteryView } from './pottery-view'
import type { RubberView } from './rubber-view'

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <canvas id="water" aria-label="손끝에 반응하는 카메라 물 표면"></canvas>
  <canvas id="snow" aria-label="구름과 눈, 입김이 있는 카메라 화면" hidden></canvas>
  <canvas id="markers" aria-hidden="true"></canvas>
  <header>
    <a class="guestbook-link" href="${import.meta.env.BASE_URL}guestbook.html">방명록</a>
    <nav class="examples" aria-label="예제 선택"><button id="water-tab" aria-pressed="true">01 WaterTouch</button><button id="snow-tab" aria-pressed="false">02 Snow</button><button id="blink-tab" aria-pressed="false">03 눈뜨기 게임</button><button id="pump-tab" aria-pressed="false">04 펌프 게임</button><button id="pottery-tab" aria-pressed="false">05 도자기 물레</button><button id="photo-tab" aria-pressed="false">06 사진 프레임</button><button id="ascension-tab" aria-pressed="false">07 Ascension</button><button id="rubber-tab" aria-pressed="false">08 고무 인간</button></nav>
  </header>
  <main id="welcome">
    <h1>손끝이 닿는 순간,<br><em>물결이 시작됩니다.</em></h1>
    <p id="message">당신의 카메라가 하나의 수면이 됩니다.<br>양손을 펼치고, 열 손가락으로 물을 느껴보세요.</p>
    <button id="start" class="primary"><span>카메라로 시작하기</span><span>↗</span></button>
    <span class="privacy">영상은 저장하거나 전송하지 않습니다</span>
  </main>
  <div id="live-hint" hidden>손을 펼쳐 수면을 만져보세요</div>
  <section id="blink-game" aria-label="눈뜨기 게임" hidden></section>
  <section id="pump-game" aria-label="토끼 공기 펌프 게임" hidden></section>
  <section id="pottery-game" aria-label="손으로 빚는 도자기 물레" hidden></section>
  <section id="photo-game" aria-label="사진 프레임" hidden></section>
  <section id="ascension-game" aria-label="Ascension" hidden></section>
  <section id="rubber-game" aria-label="고무 인간" hidden></section>
  <aside class="panel" aria-label="물결 설정"><div class="panel-heading"><span>WATER SETTINGS</span><span class="tiny-wave">≈</span></div>
    <label class="slider-label" for="strength">물결의 세기 <output id="strength-value">70%</output></label>
    <input id="strength" type="range" min="10" max="100" value="70">
    <label class="slider-label" for="linger">잔물결의 여운 <output id="linger-value">60%</output></label>
    <input id="linger" type="range" min="0" max="100" value="60">
    <div class="toggle-row"><label for="guides">손끝 표시</label><input id="guides" type="checkbox" role="switch" checked></div>
    <div class="panel-actions"><button id="reset" title="남아 있는 물결 지우기">↻ 수면 정리</button><button id="stop" disabled>카메라 끄기</button></div>
  </aside>
  <video id="camera" autoplay muted playsinline hidden></video>
`

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const video = $<HTMLVideoElement>('camera')
const canvas = $<HTMLCanvasElement>('water')
const markers = $<HTMLCanvasElement>('markers')
const ctx = markers.getContext('2d')!
const start = $<HTMLButtonElement>('start')
const stop = $<HTMLButtonElement>('stop')
const guides = $<HTMLInputElement>('guides')
const snowCanvas = $<HTMLCanvasElement>('snow')
const snow = new Snow(snowCanvas)
const blinkRoot = $('blink-game')
const blink = new BlinkView(blinkRoot, () => {
  if (running) blink.start()
  else { blink.setLoading(); start.click() }
})
const pumpRoot = $('pump-game')
const pump = new PumpView(pumpRoot, () => {
  if (running) pump.start()
  else { pump.setLoading(); start.click() }
}, () => shutdown())
const potteryRoot = $('pottery-game')
let pottery: PotteryView | undefined
let potteryLoading: Promise<void> | undefined
function loadPottery() {
  potteryLoading ??= import('./pottery-view').then(({ PotteryView }) => {
    pottery = new PotteryView(potteryRoot, () => {
      pottery?.setLoading(); start.click()
    }, () => shutdown())
    pottery.resize()
  }).catch(error => {
    potteryLoading = undefined
    throw error
  })
  return potteryLoading
}
const photoRoot = $('photo-game')
const photo = new PhotoView(photoRoot, () => { photo.setLoading(); start.click() }, () => shutdown())
const ascensionRoot = $('ascension-game')
const ascension = new AscensionView(ascensionRoot, () => { ascension.setLoading(); start.click() }, () => shutdown())
const rubberRoot = $('rubber-game')
let rubber: RubberView | undefined
let rubberLoading: Promise<void> | undefined
function loadRubber() {
  rubberLoading ??= import('./rubber-view').then(({ RubberView }) => {
    rubber = new RubberView(rubberRoot,shutdown)
  }).catch(error => { rubberLoading = undefined; throw error })
  return rubberLoading
}
let mode: 'water' | 'snow' | 'blink' | 'pump' | 'pottery' | 'photo' | 'ascension' | 'rubber' = 'water'
document.documentElement.dataset.experiment = mode
const examples = {
  water: { number: '01', name: 'WaterTouch', heading: '손끝이 닿는 순간,<br><em>물결이 시작됩니다.</em>', message: '당신의 카메라가 하나의 수면이 됩니다.<br>양손을 펼치고, 열 손가락으로 물을 느껴보세요.' },
  snow: { number: '02', name: 'Snow', heading: '구름을 톡,<br><em>나에게 내리는 눈.</em>', message: '검지로 구름을 찌르면 눈이 내립니다.<br>입김으로 서린 유리 위에 그림을 그려보세요.' },
  blink: { number: '03', name: 'Eye Contact', heading: '눈을 마주치는 순간,<br><em>눈뜨기 게임이 시작됩니다.</em>', message: '카메라를 바라보고 두 눈을 감아 시작하세요.<br>아저씨가 눈을 감았을 때만 살짝 눈을 떠보세요.' },
  pump: { number: '04', name: 'Pump It Up', heading: '손바닥으로 꾹꾹,<br><em>토끼 풍선을 부풀려요.</em>', message: '손을 펼쳐 펌프 손잡이를 잡아보세요.<br>손바닥을 위아래로 움직여 풍선에 공기를 채워주세요.' },
  pottery: { number: '05', name: 'Clay Studio', heading: '양손으로 빚는 시간,<br><em>나만의 도자기 물레.</em>', message: '카메라 앞에 양손을 펼쳐 흙을 빚어보세요.<br>손을 움직여 모양을 만들고 나만의 도자기를 완성해요.' },
  photo: { number: '06', name: 'Little Memories', heading: '손끝으로 만든 프레임,<br><em>순간을 사진으로 남겨요.</em>', message: '양손 엄지와 검지를 모았다 펼쳐 프레임을 만드세요.<br>브이 포즈를 하면 3초 뒤 사진이 찍혀요.' },
  ascension: { number: '07', name: 'Ascension', heading: '빛이 머무는 순간,<br><em>금빛 날개를 펼쳐요.</em>', message: '머리와 양쪽 어깨가 보이도록 서주세요.<br>머리 → 가슴 → 왼쪽 어깨 → 오른쪽 어깨를 짚고 합장해보세요.' },
  rubber: { number: '08', name: '고무 인간', heading: '볼을 잡고 쭈욱,<br><em>고무 인간이 되어봐요.</em>', message: '얼굴 위에서 엄지와 검지를 맞대고 당겨보세요.<br>손끝을 따라 부드럽게 늘어나고, 놓으면 탱글 돌아와요.' },
} as const
const gameRoots = { blink: blinkRoot, pump: pumpRoot, pottery: potteryRoot, photo: photoRoot, ascension: ascensionRoot, rubber: rubberRoot }
function showGame(show: boolean) {
  for (const [name, root] of Object.entries(gameRoots)) root.hidden = !show || name !== mode
  document.body.classList.toggle('example-live', show)
}
const panel = document.querySelector<HTMLElement>('.panel')!
const snowHelp = document.createElement('p')
snowHelp.className = 'snow-help'; snowHelp.hidden = true
snowHelp.textContent = '검지로 구름을 콕 찔러 눈을 내려보세요. 눈이 내릴 때 입을 벌리면 김이 서립니다. 검지로 김을 닦아 그림을 그려보세요.'
panel.prepend(snowHelp)
for (const selection of ['water', 'snow', 'blink', 'pump', 'pottery', 'photo', 'ascension', 'rubber'] as const) {
  $(`${selection}-tab`).addEventListener('click', () => {
    if (mode === selection) return
    shutdown(); mode = selection; water?.clear(); snow.clear()
    document.documentElement.dataset.experiment = mode
    canvas.hidden = mode !== 'water'; snowCanvas.hidden = mode !== 'snow'
    const ownScreen = mode !== 'water' && mode !== 'snow'
    showGame(false); panel.hidden = ownScreen
    $('welcome').hidden = false
    document.body.classList.toggle('snow-mode', mode === 'snow')
    document.body.classList.toggle('blink-mode', mode === 'blink' || mode === 'pump')
    document.body.classList.toggle('pump-mode', mode === 'pump')
    document.body.classList.toggle('pottery-mode', mode === 'pottery')
    document.body.classList.toggle('photo-mode', mode === 'photo')
    document.body.classList.toggle('ascension-mode', mode === 'ascension')
    document.body.classList.toggle('rubber-mode', mode === 'rubber')
    const example = examples[mode]
    document.title = example.number + ' ' + example.name
    document.querySelector('h1')!.innerHTML = example.heading
    $('message').innerHTML = example.message
    $(mode + '-tab').scrollIntoView({ block: 'nearest', inline: 'nearest' })
    $('live-hint').textContent = mode === 'snow' ? '검지로 구름을 찔러보세요 · 입을 벌려 입김 만들기' : '손을 펼쳐 수면을 만져보세요'
    snowHelp.hidden = mode !== 'snow'
    $('reset').textContent = mode === 'snow' ? '↻ 눈·입김 지우기' : '↻ 수면 정리'
    for (const name of ['water','snow','blink','pump','pottery','photo','ascension','rubber']) $(`${name}-tab`).setAttribute('aria-pressed', String(name === mode))
    pump.resize(); snow.resize(); pottery?.resize(); photo.resize(); ascension.resize()
  })
}
let markersDirty = true
guides.addEventListener('change', () => { markersDirty = true })
let water: Water | undefined
try { water = new Water(canvas) } catch (error) {
  $('message').textContent = String(error)
  start.disabled = true
}
if (water) { water.strength = .9; water.damping = .97 + .6 * .024 }
let stream: MediaStream | undefined
let worker: Worker | undefined
let running = false, busy = false, session = 0
let lastVideoTime = -1, lastInference = 0, lastResult = 0
let nextStep = 0
let modelTimeout: number | undefined
const captureCanvas = document.createElement('canvas')
let captureContext: CanvasRenderingContext2D | null = null
let bitmapCapture = typeof createImageBitmap === 'function'
type Tip = { x: number; y: number }
let tips = new Map<string, Tip>()
const tipIndices = [4, 8, 12, 16, 20]


function clearTracking() {
  markersDirty = true
  tips.clear()
  snow.fingers(tips)
  pump.clearHands()
  pottery?.clearHands()
  photo.clearHands()
  ascension.clearHands()
  rubber?.clearHands()
}

function shutdown() {
  clearTimeout(modelTimeout); modelTimeout = undefined
  session++
  running = false; busy = false
  worker?.terminate(); worker = undefined
  stream?.getTracks().forEach(track => track.stop()); stream = undefined
  video.pause(); video.srcObject = null
  water?.releaseVideo()
  captureCanvas.width = 0; captureCanvas.height = 0; captureContext = null
  blink.reset()
  pump.reset()
  pottery?.reset()
  photo.reset()
  ascension.reset()
  rubber?.reset()
  snow.clear()
  clearTracking()
  showGame(false)
  $('welcome').hidden = false; $('live-hint').hidden = true
  start.disabled = false; stop.disabled = true
  start.innerHTML = '<span>카메라로 시작하기</span><span>↗</span>'
}

function fail(error: unknown) {
  shutdown()
  let message = '카메라 또는 손 인식을 시작하지 못했습니다. 다시 시도해주세요.'
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') message = '카메라 접근이 차단되었습니다. 브라우저에서 카메라 권한을 허용한 뒤 다시 시작해주세요.'
    if (error.name === 'NotFoundError') message = '연결된 카메라가 없습니다. 카메라를 연결한 뒤 다시 시도해주세요.'
    if (error.name === 'NotReadableError') message = '카메라를 사용할 수 없습니다. 다른 앱에서 사용 중인지 확인해주세요.'
  } else if (error instanceof Error) message = error.message
  $('message').textContent = message
  if(mode === 'blink') blink.error(message)
  if(mode === 'pump') pump.error(message)
  if(mode === 'pottery') pottery?.error(message)
  if(mode === 'photo') photo.error(message)
  if(mode === 'ascension') ascension.error(message)
  console.error(error)
}

function processHands(data: { landmarks: Tip[][]; handedness: { categoryName: string }[][] }) {
  if (mode === 'photo') { lastResult = performance.now(); photo.hands(data, video); return }
  if (mode === 'pump') { lastResult = performance.now(); pump.hands(data, video); return }
  if (mode === 'pottery') {
    lastResult = performance.now(); pottery?.hands(data, video)
    return
  }
  const now = performance.now()
  const previousResult = lastResult
  lastResult = now
  const fresh = new Map<string, Tip>()
  const aspect = innerWidth / innerHeight
  const source = video.videoWidth / video.videoHeight
  const cropX = Math.min(1, aspect/source), cropY = Math.min(1, source/aspect)
  data.landmarks.forEach((hand, index) => {
    const label = data.handedness[index]?.[0]?.categoryName || `${index}`
    tipIndices.forEach(id => {
      const point = hand[id]!
      const key = `${label}-${id}`
      const old = now - previousResult < 250 ? tips.get(key) : undefined
      let x = ((1 - point.x) - .5) / cropX + .5
      let y = (point.y - .5) / cropY + .5
      // Light smoothing removes jitter without leaving the water behind the hand.
      if (old) { x = old.x + (x - old.x) * .7; y = old.y + (y - old.y) * .7 }
      const tip = { x, y }; fresh.set(key, tip)
      if (mode === 'snow') return
      if (!old) water?.touch(x, y, .5)
      else {
        const distance = Math.hypot((x-old.x)*innerWidth, (y-old.y)*innerHeight)
        if (distance > Math.min(innerWidth, innerHeight)*.22) water?.touch(x, y, .35)
        else if (distance > 1.3) {
          const steps = Math.min(40, Math.max(1, Math.ceil(distance/5)))
          const power = Math.min(.4, .08 + distance*.003) / Math.sqrt(steps)
          for (let step = 1; step <= steps; step++) water?.touch(old.x+(x-old.x)*step/steps, old.y+(y-old.y)*step/steps, power)
        } else water?.touch(x, y, .015)
      }
    })
  })
  tips = fresh
  if (mode === 'snow') snow.fingers(tips)
  markersDirty = true
  $('live-hint').hidden = fresh.size > 0
}

start.addEventListener('click', async () => {
  const token = ++session
  start.disabled = true; stop.disabled = false
  start.innerHTML = '<span>카메라와 인식을 준비하고 있어요…</span><span class="spinner">◌</span>'
  try {
    if (mode === 'pottery') await loadPottery()
    if (mode === 'rubber') await loadRubber()
    if (token !== session) return
    if (mode === 'water' && !water) throw new Error('이 기기에서 WebGL을 사용할 수 없습니다. Snow 또는 눈뜨기 게임을 선택해주세요.')
    if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') throw new Error('이 브라우저는 손 인식에 필요한 기능을 지원하지 않습니다. 최신 Chrome 또는 Safari에서 열어주세요.')
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('카메라는 HTTPS 또는 localhost에서 사용할 수 있습니다.')
    const acquired = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } })
    if (token !== session) { acquired.getTracks().forEach(track => track.stop()); return }
    stream = acquired; video.srcObject = stream
    await video.play()
    if (token !== session) return
    // The native full-screen video is already playing; tracking can finish later.
    if (mode === 'pottery') pottery?.cameraReady()
    if (mode === 'photo') photo.cameraReady()
    if (mode === 'ascension') ascension.cameraReady()
    worker = new Worker(new URL('./tracking.worker.ts', import.meta.url), { type: 'module' })
    const currentWorker = worker
    const timeout = modelTimeout = window.setTimeout(() => { if (token === session && !running) fail(new Error('인식 모델을 준비하는 데 시간이 초과되었습니다. 다시 시작해주세요.')) }, 45000)
    currentWorker.onmessage = ({ data }) => {
      if (token !== session) return
      if (data.type === 'ready') {
        clearTimeout(timeout)
        running = true; lastVideoTime = -1; lastResult = performance.now()
        showGame(true)
        pump.resize(); pottery?.resize(); photo.resize(); ascension.resize()
        rubber?.resize()
        $('welcome').hidden = true; $('live-hint').hidden = mode !== 'water' && mode !== 'snow'
        if(mode === 'blink') blink.start()
        if(mode === 'pump') pump.start()
        if(mode === 'pottery') pottery?.start()
        if(mode === 'photo') photo.start()
        if(mode === 'ascension') ascension.start()
        if(mode === 'rubber') rubber?.start()
        stream?.getVideoTracks().forEach(track => track.addEventListener('ended', () => { if (token === session) fail(new Error('카메라 연결이 끊어졌습니다. 다시 시작해주세요.')) }))
      } else if (data.type === 'result') { busy = false; if (!document.hidden) processHands(data) }
      else if (data.type === 'ascension') { busy = false; lastResult = performance.now(); if (!document.hidden) ascension.input(data); else data.cutout?.close() }
      else if (data.type === 'rubber') { busy = false; lastResult = performance.now(); if (!document.hidden) rubber?.input(data,video) }
      else if (data.type === 'eyes') {
        busy = false
        if (!document.hidden && performance.now()-data.time < 400) blink.game.updateEyes(data.left, data.right, data.time)
      }
      else if (data.type === 'scene' && !document.hidden) snow.updateScene(data, video)
      else if (data.type === 'error') { clearTimeout(timeout); fail(new Error(`손 인식을 실행하지 못했습니다. ${data.message}`)) }
    }
    currentWorker.onerror = () => { clearTimeout(timeout); if (token === session) fail(new Error('손 인식 모듈을 불러오지 못했습니다. 페이지를 새로고침해주세요.')) }
    currentWorker.postMessage({ type: 'init', mode, base: new URL(import.meta.env.BASE_URL, location.href).href })
  } catch (error) { if (token === session) fail(error) }
})
stop.addEventListener('click', shutdown)
$('reset').addEventListener('click', () => mode === 'snow' ? snow.clear() : water?.clear())
$('strength').addEventListener('input', event => {
  const value = Number((event.target as HTMLInputElement).value)
  if (water) water.strength = value/70*.9
  $('strength-value').textContent = `${value}%`
})
$('linger').addEventListener('input', event => {
  const value = Number((event.target as HTMLInputElement).value)
  if (water) water.damping = .97 + value/100*.024
  $('linger-value').textContent = `${value}%`
})

function resize() {
  markersDirty = true
  water?.resize(); tips.clear()
  snow.resize()
  pump.resize()
  pottery?.resize()
  photo.resize(); ascension.resize()
  rubber?.resize()
  markers.width = Math.round(innerWidth * Math.min(devicePixelRatio || 1, 2))
  markers.height = Math.round(innerHeight * Math.min(devicePixelRatio || 1, 2))
}
window.addEventListener('resize', resize)
window.addEventListener('pagehide', shutdown)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { clearTracking(); blink.game.pause(performance.now()); video.pause() }
  else if (stream) void video.play().catch(fail)
})
resize()
canvas.addEventListener('pointermove', event => {
  if (!running) water?.touch(event.clientX/innerWidth, event.clientY/innerHeight, .25)
})
canvas.addEventListener('pointerdown', event => {
  if (!running) water?.touch(event.clientX/innerWidth, event.clientY/innerHeight, 1)
})

async function sendFrame(now: number) {
  const currentWorker = worker, token = session
  if (!running || busy || !currentWorker || video.readyState < 2 || video.currentTime === lastVideoTime || now - lastInference < 33) return
  busy = true; lastVideoTime = video.currentTime; lastInference = now
  try {
    let frame: ImageBitmap | ImageData | undefined
    if (bitmapCapture) {
      try { frame = await createImageBitmap(video) }
      catch { bitmapCapture = false }
    }
    if (!frame) {
      if (captureCanvas.width !== video.videoWidth || captureCanvas.height !== video.videoHeight) {
        captureCanvas.width = video.videoWidth; captureCanvas.height = video.videoHeight
      }
      captureContext ??= captureCanvas.getContext('2d', { willReadFrequently: true })
      if (!captureContext) throw new Error('카메라 프레임을 읽을 수 없습니다.')
      captureContext.drawImage(video,0,0)
      frame = captureContext.getImageData(0,0,captureCanvas.width,captureCanvas.height)
    }
    if (token !== session || !running || document.hidden) {
      if ('close' in frame) frame.close()
      if (token === session) busy = false
      return
    }
    currentWorker.postMessage({ type: 'frame', frame, time: now }, ['close' in frame ? frame : frame.data.buffer])
  } catch (error) { if (token === session) fail(error) }
}

function animate(now: number) {
  requestAnimationFrame(animate)
  if (document.hidden) { nextStep = now; return }
  // Fixed 60Hz simulation, bounded catch-up after a suspended tab.
  if (now - nextStep > 100) nextStep = now - 16.67
  while (nextStep < now) { if (mode === 'water') water?.step(); nextStep += 1000/60 }
  if (running) {
    if ((mode !== 'blink' || !blink.finished) && (mode !== 'pump' || !pump.game.popped) && (mode !== 'ascension' || !ascension.finished)) void sendFrame(now)
    if (now - lastResult > 350 && tips.size) clearTracking()
  }
  if (mode === 'rubber' && !rubberRoot.hidden) rubber?.render(video,now)
  else if (mode === 'ascension' && !ascensionRoot.hidden) ascension.render(video, now)
  else if (mode === 'photo' && !photoRoot.hidden) photo.render(video, now)
  else if (mode === 'pottery' && !potteryRoot.hidden) pottery?.render(video, now)
  else if (mode === 'pump' && !pumpRoot.hidden) pump.render(video, running, now)
  else if (mode === 'blink' && !blinkRoot.hidden) {
    blink.render(video, running, now)
  }
  else if (mode === 'snow') snow.render(video, running, now)
  else if (mode === 'water') water?.render(video, running, now)
  if (!markersDirty) return
  markersDirty = false
  ctx.clearRect(0, 0, markers.width, markers.height)
  if (guides.checked) {
    const scale = markers.width / innerWidth
    ctx.save(); ctx.scale(scale, scale)
    tips.forEach(({ x, y }) => {
      ctx.beginPath(); ctx.arc(x*innerWidth, y*innerHeight, 8, 0, Math.PI*2)
      ctx.strokeStyle = 'rgba(191,255,241,.7)'; ctx.lineWidth = 1; ctx.stroke()
      ctx.beginPath(); ctx.arc(x*innerWidth, y*innerHeight, 2, 0, Math.PI*2)
      ctx.fillStyle = '#e6fff8'; ctx.fill()
    })
    ctx.restore()
  }
}
water?.touch(.55, .4, 1)
requestAnimationFrame(animate)
