import { FilesetResolver, HandLandmarker, FaceLandmarker, ImageSegmenter, PoseLandmarker } from '@mediapipe/tasks-vision'

let tracker: HandLandmarker | undefined
let face: FaceLandmarker | undefined
let segmenter: ImageSegmenter | undefined
let lastScene = -Infinity
let eyeGame = false
let rubber = false
let pose: PoseLandmarker | undefined
const portrait = new OffscreenCanvas(1, 1)
const alpha = new OffscreenCanvas(1, 1)
let rawFrame: OffscreenCanvas | undefined
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      eyeGame = data.mode === 'blink'
      rubber = data.mode === 'rubber'
      // Module workers need the ESM WASM loader rather than its classic-script build.
      const files = await FilesetResolver.forVisionTasks(`${data.base}mediapipe/wasm`, true)
      // The ESM loader is cached, but each task consumes and clears ModuleFactory.
      const loader = await import(/* @vite-ignore */ files.wasmLoaderPath)
      files.wasmLoaderPath = ''
      const prepareRuntime = () => {
        ;(self as unknown as { ModuleFactory: unknown }).ModuleFactory = loader.default
      }
      if (!eyeGame) {
        prepareRuntime()
        tracker = await HandLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: `${data.base}mediapipe/hand_landmarker.task`, delegate: 'CPU' },
          runningMode: 'VIDEO', numHands: 2,
          minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        })
      }
      if (data.mode === 'ascension') {
        prepareRuntime()
        pose = await PoseLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: `${data.base}mediapipe/pose_landmarker_lite.task`, delegate: 'CPU' },
          runningMode: 'VIDEO', numPoses: 1, outputSegmentationMasks: true,
        })
      }
      if (data.mode === 'snow' || eyeGame || rubber) {
        prepareRuntime()
        face = await FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: `${data.base}mediapipe/face_landmarker.task`, delegate: 'CPU' },
          runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: eyeGame,
        })
      }
      if (data.mode === 'snow') {
        prepareRuntime()
        segmenter = await ImageSegmenter.createFromOptions(files, {
          baseOptions: { modelAssetPath: `${data.base}mediapipe/selfie_segmenter.tflite`, delegate: 'CPU' },
          runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false,
        })
      }
      self.postMessage({ type: 'ready' })
    } else if (data.type === 'frame') {
      try {
        if (eyeGame) {
          const result = face!.detectForVideo(data.frame, data.time)
          const categories = result.faceBlendshapes[0]?.categories
          self.postMessage({ type: 'eyes', time: data.time,
            left: categories?.find(c => c.categoryName === 'eyeBlinkLeft')?.score,
            right: categories?.find(c => c.categoryName === 'eyeBlinkRight')?.score })
          return
        }
        const result = tracker!.detectForVideo(data.frame, data.time)
        if (rubber) {
          const faces = face!.detectForVideo(data.frame,data.time)
          self.postMessage({ type: 'rubber', face: faces.faceLandmarks[0] ?? [], landmarks: result.landmarks,
            handedness: result.handedness, time: data.time })
          return
        }
        if (pose) {
          const body = pose.detectForVideo(data.frame, data.time)
          try {
            const mask = body.segmentationMasks?.[0]
            let cutout: ImageBitmap | undefined
            if (mask) {
              if (alpha.width !== mask.width) alpha.width = mask.width
              if (alpha.height !== mask.height) alpha.height = mask.height
              const a = alpha.getContext('2d')!, image = a.createImageData(mask.width, mask.height)
              const confidence = mask.getAsFloat32Array()
              for (let i = 0; i < confidence.length; i++) image.data[i*4+3] = Math.round(Math.max(0, Math.min(1, (confidence[i]!-.2)/.6))*255)
              a.putImageData(image, 0, 0)
              if (portrait.width !== 640) portrait.width = 640
              const portraitHeight = Math.round(640*data.frame.height/data.frame.width)
              if (portrait.height !== portraitHeight) portrait.height = portraitHeight
              const c = portrait.getContext('2d')!
              c.clearRect(0,0,portrait.width,portrait.height)
              if (data.frame instanceof ImageData) {
                rawFrame ??= new OffscreenCanvas(data.frame.width,data.frame.height)
                if (rawFrame.width !== data.frame.width) rawFrame.width = data.frame.width
                if (rawFrame.height !== data.frame.height) rawFrame.height = data.frame.height
                rawFrame.getContext('2d')!.putImageData(data.frame, 0, 0)
                c.drawImage(rawFrame, 0, 0, portrait.width, portrait.height)
              } else c.drawImage(data.frame, 0, 0, portrait.width, portrait.height)
              c.globalCompositeOperation = 'destination-in'
              c.drawImage(alpha, 0, 0, portrait.width, portrait.height)
              c.globalCompositeOperation = 'source-over'
              cutout = portrait.transferToImageBitmap()
            }
            self.postMessage({ type: 'ascension', pose: body.landmarks[0] ?? [], hands: result.landmarks, time: data.time, cutout }, { transfer: cutout ? [cutout] : [] })
          } finally { body.close() }
          return
        }
        if (segmenter && face && data.time - lastScene >= 100) {
          lastScene = data.time
          const faces = face.detectForVideo(data.frame, data.time)
          segmenter.segmentForVideo(data.frame, data.time, scene => {
            const mask = scene.confidenceMasks![0]!
            // Preserve exactly the collision threshold while transferring 75% fewer bytes.
            const confidence = mask.getAsFloat32Array()
            const pixels = new Uint8Array(confidence.length)
            for (let i = 0; i < confidence.length; i++) pixels[i] = confidence[i]! > .6 ? 1 : 0
            self.postMessage({ type: 'scene', pixels, width: mask.width, height: mask.height,
              face: faces.faceLandmarks[0] ?? [] }, { transfer: [pixels.buffer] })
          })
        }
        self.postMessage({ type: 'result', landmarks: result.landmarks, handedness: result.handedness })
      } finally { data.frame.close?.() }
    }
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}
